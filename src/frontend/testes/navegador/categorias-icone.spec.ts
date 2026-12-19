import { expect, test } from './base';

/**
 * #336: as categorias com o ícone na cor delas no lugar da bolinha, e a rosca do Painel com o total no centro. O que
 * aparece na lista e na rosca está no Jest (regressao/categorias-icone.spec.ts); aqui, o que só o navegador mede: o
 * total no meio da rosca, o tamanho do ícone, sem erro de console nem de CSP e sem rolagem para o lado no celular.
 */
test('Painel: rosca com o total no centro e ícone do tamanho combinado', async ({ page, problemas }) => {
  await page.goto('/painel');
  const lista = page.locator('.lista-categorias li');
  const centro = page.locator('.rosca-centro');
  await expect(centro).toBeVisible();
  const [caixaCentro, caixaGrafico] = [(await centro.locator('strong').boundingBox())!, (await page.locator('.rosca canvas').boundingBox())!];
  // O total fica no meio da rosca (folga de alguns px pela altura da linha de baixo).
  expect(Math.abs((caixaCentro.x + caixaCentro.width / 2) - (caixaGrafico.x + caixaGrafico.width / 2))).toBeLessThan(2);
  // O ícone é um alvo decorativo, mas do tamanho combinado: 28 px.
  const icone = (await lista.first().locator('.icone-categoria').boundingBox())!;
  expect(icone.width).toBeGreaterThanOrEqual(27.5);
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);
  expect(problemas.lista).toEqual([]);
});

test('Categorias e regras: cada categoria com o ícone, sem bolinha', async ({ page, problemas }) => {
  await page.goto('/categorias');
  await expect(page.locator('main app-icone-categoria').first()).toBeVisible();
  await expect(page.locator('main .lista-simples .ponto')).toHaveCount(0);
  expect(problemas.lista).toEqual([]);
});
