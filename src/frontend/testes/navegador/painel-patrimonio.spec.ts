import type { Painel } from '../../src/app/core/modelos';
import { respostas } from './api-falsa';
import { expect, test } from './base';

/**
 * #883: o destaque do Painel é o "Patrimônio financeiro", sem o crédito de longo prazo; com financiamento, o
 * "Patrimônio líquido" aparece num card comum, logo antes de "Financiamentos". Shneiderman ("overview first"): o número
 * do dia a dia em destaque, o detalhe ao lado. Sem card sozinho numa linha nem rolagem para o lado.
 */
test('Painel com financiamento: destaque no patrimônio financeiro e o líquido ao lado dos contratos', async ({ page, problemas }) => {
  const painel = { ...(respostas['/api/painel'] as Painel), patrimonioLiquido: -218297.48, dividaFinanciamentos: 230727.88 };
  await page.route(/\/api\/painel(\?|$)/, (r) => r.fulfill({ json: painel }));
  await page.goto('/painel');

  const hoje = page.locator('.kpis.kpis-equilibrados');
  await expect(hoje.locator('.kpi-destaque')).toContainText('Patrimônio financeiro');
  await expect(hoje.locator('.kpi-destaque strong')).toHaveText(/12\.430,40/);
  const cards = hoje.locator('.kpi');
  const titulos = (await cards.locator('> span').allTextContents()).map((t) => t.trim());
  const liquido = titulos.findIndex((t) => t.startsWith('Patrimônio líquido'));
  expect(titulos[liquido + 1]).toContain('Financiamentos');
  await expect(cards.nth(liquido).locator('strong')).toHaveText(/218\.297,48/);
  await expect(hoje.getByRole('button', { name: 'O que é Patrimônio líquido?' })).toBeVisible();

  if ((page.viewportSize()?.width ?? 0) > 760) {
    const topos = await cards.evaluateAll((els) => els.map((e) => (e as HTMLElement).offsetTop));
    const porLinha = [...topos.reduce((m, y) => m.set(y, (m.get(y) ?? 0) + 1), new Map<number, number>()).values()];
    expect(porLinha).not.toContain(1);
  }
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);
  expect(problemas.lista).toEqual([]);
});
