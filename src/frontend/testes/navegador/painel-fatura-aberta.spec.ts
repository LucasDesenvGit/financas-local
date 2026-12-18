import type { Page } from '@playwright/test';
import { expect, test } from './base';

/**
 * Quantos cards há em cada linha da grade, pelo topo de cada um no layout (offsetTop). O getBoundingClientRect conta a
 * animação de entrada ("surgir", translateY de 4 px): o card que acabou de entrar parecia estar em outra linha.
 */
async function cardsPorLinha(page: Page, grade: string): Promise<number[]> {
  const topos = await page.locator(`${grade} .kpi`).evaluateAll((els) => els.map((e) => (e as HTMLElement).offsetTop));
  const linhas = new Map<number, number>();
  for (const y of topos) linhas.set(y, (linhas.get(y) ?? 0) + 1);
  return [...linhas.values()];
}

/**
 * #322: o interruptor "Fatura no Painel" de um cartão, em Contas e cartões, soma a fatura em aberto dele no card
 * "Fatura em aberto", no resumo de Contas e no Painel ("Situação hoje"). O total, o "ver detalhes" e os links estão no Jest
 * (regressao/painel-fatura-aberta.spec.ts); aqui, o que só o navegador mede: alvos de 24 px, nenhum card sozinho numa
 * linha, sem alargar a página, sem erro de console nem bloqueio de CSP.
 */
test('Contas › "Fatura no Painel": alvos de 24 px e grade sem card sozinho, em Contas e no Painel', async ({ page, problemas }) => {
  await page.goto('/contas');
  const interruptor = page.getByRole('switch', { name: 'Fatura no Painel (Cartão Crédito)' });
  const caixa = (await interruptor.locator('xpath=..').boundingBox())!;
  expect(caixa.height).toBeGreaterThanOrEqual(23.5);
  await interruptor.click();
  await expect(interruptor).toBeChecked();
  await expect(page.locator('.kpis-contas .kpi-fatura-aberta')).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) > 760) expect(await cardsPorLinha(page, '.kpis-contas')).not.toContain(1);

  await page.goto('/painel');
  const card = page.locator('.kpi-fatura-aberta');
  await expect(card).toHaveCount(1);
  const detalhes = card.getByRole('button', { name: 'ver detalhes' });
  expect((await detalhes.boundingBox())!.height).toBeGreaterThanOrEqual(23.5);
  await detalhes.click();
  await expect(card.getByRole('button', { name: 'esconder detalhes' })).toBeVisible();
  // Nenhuma linha com um card sozinho (no celular, um por linha é o normal).
  if ((page.viewportSize()?.width ?? 0) > 760) {
    expect(await cardsPorLinha(page, '.kpis.kpis-equilibrados')).not.toContain(1);
  }
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);
  expect(problemas.lista).toEqual([]);
});
