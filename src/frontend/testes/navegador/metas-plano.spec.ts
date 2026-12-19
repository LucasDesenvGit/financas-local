import type { Page } from '@playwright/test';
import { expect, test } from './base';

/** Um plano do assistente com 10 anos de caixa igual (para a API falsa, que não tem histórico de caixa). */
async function comPlano(page: Page) {
  const hoje = new Date();
  const meses = Array.from({ length: 120 }, (_, k) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() + k, 1);
    return { ano: d.getFullYear(), mes: d.getMonth() + 1, receitas: 10000, despesas: 4000, faturas: 2500, parcelas: 0, sobra: 3500 };
  });
  await page.route(/\/api\/metas\/plano$/, (r) => r.fulfill({ json: {
    disponivel: true, mesesConsiderados: 6, ano: hoje.getFullYear(), mes: hoje.getMonth() + 1, margemPercentual: 10,
    saldoContas: 9000, faturaAPagar: 0, saldoFimDoMes: 9000, melhorMesRecente: 5000, meses
  } }));
}

/**
 * #335: sem a lista "Depois:", o plano mês a mês já vem aberto, com 5 meses e "Mostrar mais". Sem erro de console nem
 * rolagem para o lado.
 */
test('Metas: o plano mês a mês aberto com 5 meses', async ({ page, problemas }) => {
  await comPlano(page);
  await page.goto('/metas');
  const viagem = page.locator('.cartao-meta').filter({ hasText: 'Viagem' });
  const linha = viagem.locator('.recomendado');
  await expect(linha).toContainText('Este mês: guarde');
  await expect(viagem.locator('.degraus')).toHaveCount(0);
  await expect(viagem.getByRole('button', { name: /Plano mês a mês/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(viagem.locator('.tabela-plano tbody tr')).toHaveCount(5);
  await viagem.getByRole('button', { name: 'Mostrar mais 5 meses' }).click();
  await expect(viagem.locator('.tabela-plano tbody tr')).toHaveCount(10);
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);
  expect(problemas.lista).toEqual([]);
});

/** #359: a recomendação do topo diz quanto guardar, com o valor em negrito. */
test('Metas: o aviso "Recomendo guardar" com o valor', async ({ page, problemas }) => {
  await comPlano(page);
  await page.goto('/metas');
  const aviso = page.locator('.aviso-recomendacao');
  await expect(aviso).toContainText('Recomendo guardar');
  await expect(aviso.locator('strong').first()).toHaveText(/R\$/);
  expect(problemas.lista).toEqual([]);
});

/**
 * #359: valor por mês maior que a sobra para as metas não passa: o erro aparece ao digitar e "Salvar" fica desabilitado.
 * Valor gravado antes do bloqueio mostra o aviso amarelo, com o essencial em negrito.
 */
test('Metas: valor por mês acima da sobra é bloqueado no formulário, e o aviso amarelo mostra o que importa', async ({ page, problemas }) => {
  await comPlano(page);
  const ano = new Date().getFullYear();
  await page.route(/\/api\/metas(\?|$)/, (r) => r.request().method() === 'GET' ? r.fulfill({ json: [
    { id: 6, nome: 'Teste', valorAlvo: 50000, valorAtual: 0, dataAlvo: `${ano}-12-01`, contaId: null, contaNome: null, cor: '#f0d58c',
      concluida: false, percentual: 0, aporteMensalSugerido: null, valorInicial: 0, saldoConta: 0, reservaNome: null, saldoReserva: null,
      reservaConferir: false, reservaNaoEncontrada: false, prioridade: 1, icone: null, guardarPorMes: 22200 }
  ] }) : r.fallback());
  await page.goto('/metas');
  const avisos = page.locator('.cartao-meta .aviso-prazo');
  await expect(avisos.first()).toContainText('não cabem');
  await expect(avisos.first().locator('strong').first()).toHaveText(/R\$\s22\.200,00 por mês/);

  await page.getByRole('button', { name: /Nova meta/ }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.locator('input[name="nome"]').fill('Outra');
  await dialogo.locator('app-campo-valor[name="alvo"] input').fill('1000');
  // A outra meta já guarda R$ 22.200 (mais que a sobra): não sobra nada para esta.
  await dialogo.locator('app-campo-valor[name="porMes"] input').fill('100');
  await expect(dialogo.locator('app-campo-valor[name="porMes"] .campo-valor-mensagem')).toContainText('Não sobra nada para as metas');
  await expect(dialogo.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  await expect(dialogo.locator('.nota-por-mes')).toHaveCount(0);
  expect(problemas.lista).toEqual([]);
});
