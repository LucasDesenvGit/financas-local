import type { Painel } from '../../src/app/core/modelos';
import { respostas } from './api-falsa';
import { expect, test } from './base';

/**
 * #885: no computador, os cards de cada linha de "Situação hoje" começam o conteúdo na mesma altura (o conteúdo começa no topo do card);
 * o card de Financiamentos não tem a borda colorida; as ações do aviso de troco ficam separadas (Nielsen 5). Também no
 * celular: sem rolagem para o lado, e "ver cartões" abre Contas e cartões.
 */
test('Painel: valores alinhados, sem borda nos contratos e ações do aviso de troco separadas', async ({ page, problemas }) => {
  const painel = { ...(respostas['/api/painel'] as Painel), patrimonioLiquido: -218297.48, dividaFinanciamentos: 230727.88 };
  await page.route(/\/api\/painel(\?|$)/, (r) => r.fulfill({ json: painel }));
  await page.goto('/painel');

  const cards = page.locator('.kpis.kpis-equilibrados .kpi');
  await expect(cards.first()).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) > 760) {
    // Por linha (o topo do card), o rótulo começa à mesma distância do topo do card: o conteúdo fica no topo, e não
    // espalhado pela altura do card maior (antes, até 35 px de diferença entre os valores de uma linha).
    const medidas = await cards.evaluateAll((els) => els.map((e) => {
      const card = e as HTMLElement;
      const valor = card.firstElementChild!.getBoundingClientRect().top - card.getBoundingClientRect().top;
      return { linha: card.offsetTop, valor };
    }));
    const porLinha = new Map<number, number[]>();
    for (const m of medidas) porLinha.set(m.linha, [...(porLinha.get(m.linha) ?? []), m.valor]);
    for (const valores of porLinha.values()) {
      expect(Math.max(...valores) - Math.min(...valores)).toBeLessThanOrEqual(5);
    }
  }

  const financiamento = cards.filter({ hasText: 'saldo devedor' });
  const borda = await financiamento.evaluate((e) => getComputedStyle(e, '::before').content);
  expect(['none', 'normal', '']).toContain(borda);

  const acoes = page.locator('.aviso-trocos .acoes-aviso');
  const desfazer = (await acoes.getByRole('button', { name: 'Desfazer' }).boundingBox())!;
  const ver = (await acoes.getByRole('link', { name: 'Ver em Transações' }).boundingBox())!;
  const ok = (await acoes.getByRole('button', { name: 'Ok, os trocos ficam em Investimentos' }).boundingBox())!;
  expect(desfazer.x - (ver.x + ver.width)).toBeGreaterThanOrEqual(12);
  expect(ok.x - (desfazer.x + desfazer.width)).toBeGreaterThanOrEqual(12);

  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);

  await page.getByRole('link', { name: 'ver cartões' }).click();
  await expect(page).toHaveURL(/\/contas$/);
  expect(problemas.lista).toEqual([]);
});
