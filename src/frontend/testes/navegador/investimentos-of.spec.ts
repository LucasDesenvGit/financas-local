import type { Page } from '@playwright/test';
import { expect, test } from './base';

/**
 * #173 e) (ADR 0045) e #331: a aba Open Finance de Investimentos mostra o rendimento por mês (API falsa, valores
 * fictícios), com o mês mais recente já aberto por investimento, e a grade dos investimentos recolhe, lembrada ao
 * recarregar. Sem erro nem rolagem para o lado.
 */
test('Investimentos › Open Finance: rendimento por mês com o detalhe por investimento já aberto', async ({ page, problemas }) => {
  await page.goto('/investimentos?aba=of');
  const secao = page.locator('section.rendimento-of');
  await expect(secao.getByRole('heading', { name: 'Rendimento por mês' })).toBeVisible();
  await expect(secao.locator('.resumo-rendimento-of')).toContainText('os investimentos renderam R$ 41');
  const porInvestimento = secao.getByRole('button', { name: /^Rendimento por investimento em/ }).first();
  await expect(porInvestimento).toHaveAttribute('aria-expanded', 'true');
  await expect(secao.locator('.linha-por-investimento')).toContainText('Fundo Y');
  await expect(secao.locator('.linha-por-investimento .etiqueta')).toHaveText('sem o valor aplicado');
  await expect(secao.locator('.linha-por-investimento .trilho-investimento').first()).toBeVisible();
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);
  expect(problemas.lista).toEqual([]);
});

test('Investimentos › Open Finance: a grade recolhe e continua recolhida ao recarregar', async ({ page, problemas }) => {
  await page.goto('/investimentos?aba=of');
  const botao = page.getByRole('button', { name: 'Investimentos do Open Finance', exact: true });
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
  expect((await botao.boundingBox())!.height).toBeGreaterThanOrEqual(23.5); // alvo de 24 px (WCAG 2.5.8)
  await expect(page.locator('#grade-of table')).toBeVisible();
  await botao.click();
  await expect(botao).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#grade-of table')).toHaveCount(0);
  // O rendimento por mês continua à vista.
  await expect(page.getByRole('heading', { name: 'Rendimento por mês' })).toBeVisible();
  await page.reload();
  const depois = page.getByRole('button', { name: 'Investimentos do Open Finance', exact: true });
  await expect(depois).toHaveAttribute('aria-expanded', 'false');
  await depois.click();
  await expect(page.locator('#grade-of table')).toBeVisible();
  expect(problemas.lista).toEqual([]);
});

/** #877: um investimento do Open Finance com o mínimo que a grade usa (valores fictícios). */
const investimentoOf = (id: number, nomeExibicao: string, saldo: number) => ({
  id, nome: nomeExibicao, nomeExibicao, nomePersonalizado: null, tipo: 'FIXED_INCOME', subtipo: 'CDB', codigo: null, emissor: null,
  nomeInstituicao: 'Banco Fictício', moeda: 'BRL', saldo, saldoEmReais: saldo, valorAplicado: null, dataAplicacao: null,
  dataVencimento: null, taxaAnual: null, rentabilidade: null, selicNoPeriodo: null, percentualDaSelic: null, rendaVariavel: false,
  jaNaCarteira: false, atualizadoEm: new Date().toISOString()
});

async function comInvestimentosOf(page: Page, lista: ReturnType<typeof investimentoOf>[]) {
  await page.goto('/investimentos?aba=of');
  const base = await page.evaluate(async () => (await fetch('/api/carteira')).json());
  const total = lista.reduce((soma, i) => soma + i.saldo, 0);
  await page.route(/\/api\/carteira$/, (r) => r.fulfill({ json: { ...base, openFinance: lista, totalOpenFinance: total } }));
  await page.reload();
}

test('Investimentos › Open Finance: os zerados ficam ocultos até pedir, e a escolha é lembrada ao recarregar (#877)', async ({ page, problemas }) => {
  await comInvestimentosOf(page, [investimentoOf(1, 'CDB Banco A', 1500), investimentoOf(2, 'CDB Resgatado', 0),
    investimentoOf(3, 'Caixinha', 250), investimentoOf(4, 'LCI Vencida', 0), investimentoOf(5, 'Fundo Antigo', 0)]);
  const grade = page.locator('#grade-of');
  const resumo = page.locator('.cabecalho-grade-of');
  const interruptor = page.getByRole('switch', { name: 'Mostrar zerados (3)' });
  const aba = page.getByRole('tab', { name: /^Open Finance/ });

  // Padrão: só os com saldo, e o texto diz o que está oculto; o total é o mesmo (zerado soma zero).
  await expect(grade.locator('tbody tr')).toHaveCount(2);
  await expect(grade).toContainText('CDB Banco A');
  await expect(grade).not.toContainText('CDB Resgatado');
  await expect(resumo).toContainText('2 investimentos');
  await expect(resumo).toContainText('3 zerados ocultos');
  await expect(resumo).toContainText('R$ 1.750,00');
  await expect(interruptor).not.toBeChecked();
  await expect(aba).toHaveText('Open Finance (2)');
  expect((await interruptor.boundingBox())!.height).toBeGreaterThanOrEqual(23.5);

  await interruptor.check();
  await expect(grade.locator('tbody tr')).toHaveCount(5);
  await expect(grade).toContainText('CDB Resgatado');
  await expect(resumo).toContainText('5 investimentos');
  await expect(resumo).not.toContainText('ocultos');
  await expect(aba).toHaveText('Open Finance (5)');
  await expect(resumo).toContainText('R$ 1.750,00');

  await page.reload();
  await expect(page.getByRole('switch', { name: 'Mostrar zerados (3)' })).toBeChecked();
  await expect(grade).toContainText('LCI Vencida');
  await page.getByRole('switch', { name: 'Mostrar zerados (3)' }).uncheck();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Mostrar zerados (3)' })).not.toBeChecked();
  await expect(grade).not.toContainText('LCI Vencida');
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);
  expect(problemas.lista).toEqual([]);
});

test('Investimentos › Open Finance: com todos zerados a grade diz isso e oferece mostrar (#877)', async ({ page, problemas }) => {
  await comInvestimentosOf(page, [investimentoOf(1, 'CDB Resgatado', 0), investimentoOf(2, 'LCI Vencida', 0)]);
  const grade = page.locator('#grade-of');
  await expect(grade).toContainText('Todos os 2 investimentos estão zerados.');
  await expect(grade).not.toContainText('Nenhum investimento importado');
  // A frase e o botão cabem na tela (no celular, a tabela rola para o lado e esconderia a frase).
  const caixa = (await grade.locator('.vazio-zerados').boundingBox())!;
  expect(caixa.x + caixa.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  const botao = (await grade.getByRole('button', { name: 'Mostrar zerados' }).boundingBox())!;
  expect(botao.x + botao.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  await grade.getByRole('button', { name: 'Mostrar zerados' }).click();
  await expect(grade).toContainText('CDB Resgatado');
  await expect(page.getByRole('switch', { name: 'Mostrar zerados (2)' })).toBeChecked();
  expect(problemas.lista).toEqual([]);
});

test('Investimentos › Open Finance: sem zerados não há controle (#877)', async ({ page, problemas }) => {
  await comInvestimentosOf(page, [investimentoOf(1, 'CDB Banco A', 1500)]);
  await expect(page.locator('#grade-of')).toContainText('CDB Banco A');
  await expect(page.getByRole('switch', { name: /Mostrar zerados/ })).toHaveCount(0);
  expect(problemas.lista).toEqual([]);
});

/**
 * #898: a frase de tabela vazia aparece inteira no celular. A tabela rola para o lado, e a frase centralizada na largura
 * toda dela ficava fora da parte visível ("Nenhum investimento" e o resto cortado). No computador, o cabeçalho continua.
 */
for (const largura of [320, 360, 412]) {
  test(`Investimentos › Open Finance: sem investimento, a frase cabe na tela a ${largura} px (#898)`, async ({ page, isMobile, problemas }) => {
    test.skip(!isMobile, 'no computador, o teste de baixo');
    await page.setViewportSize({ width: largura, height: 800 });
    await comInvestimentosOf(page, []);
    const vazio = page.locator('#grade-of td.vazio');
    await expect(vazio).toHaveText('Nenhum investimento importado pelo Open Finance.');
    await vazio.scrollIntoViewIfNeeded();
    const [texto, caixa] = await vazio.evaluate((td) => {
      const intervalo = document.createRange();
      intervalo.selectNodeContents(td);
      const r = intervalo.getBoundingClientRect();
      const c = td.closest('.tabela-rolagem')!.getBoundingClientRect();
      return [{ esquerda: r.left, direita: r.right }, { esquerda: c.left, direita: c.right }];
    });
    expect(texto.esquerda).toBeGreaterThanOrEqual(caixa.esquerda);
    expect(texto.direita).toBeLessThanOrEqual(caixa.direita);
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sobra).toBeLessThanOrEqual(1);
    expect(problemas.lista).toEqual([]);
  });
}

test('Investimentos › Open Finance: no computador, a tabela vazia continua com o cabeçalho (#898)', async ({ page, isMobile, problemas }) => {
  test.skip(isMobile, 'só no computador');
  await comInvestimentosOf(page, []);
  await expect(page.locator('#grade-of td.vazio')).toBeVisible();
  await expect(page.locator('#grade-of thead')).toBeVisible();
  expect(problemas.lista).toEqual([]);
});
