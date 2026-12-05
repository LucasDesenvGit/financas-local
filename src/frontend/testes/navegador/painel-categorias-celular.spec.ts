import type { Page } from '@playwright/test';
import type { Painel } from '../../src/app/core/modelos';
import { respostas } from './api-falsa';
import { expect, test } from './base';

/**
 * #890: em "Gastos por categoria", o nome da categoria aparece inteiro no celular (Alimentação não vira "Aliment"):
 * ele quebra a linha em vez de ser cortado, e a página não rola para o lado (WCAG 1.4.10, Nielsen 6). No computador,
 * a lista fica como era: o nome em uma linha só.
 */
const LONGA = 'Alimentação e restaurantes fora de casa';

async function abrir(page: Page) {
  const base = respostas['/api/painel'] as Painel;
  const painel = { ...base, gastosPorCategoria: [...base.gastosPorCategoria,
    { categoriaId: 9, nome: LONGA, cor: '#c9a0dc', valor: 300 }] } as Painel;
  await page.route(/\/api\/painel(\?|$)/, (r) => r.fulfill({ json: painel }));
  await page.goto('/painel');
  await expect(page.locator('.lista-categorias .link-categoria').first()).toBeVisible();
}

const cortados = (page: Page) => page.locator('.lista-categorias .link-categoria')
  .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));

/** As alturas (sem repetir) dos nomes de uma palavra só: as primeiras `quantas` categorias. */
const alturas = async (page: Page, quantas: number) => [...new Set(await page.locator('.lista-categorias .link-categoria')
  .evaluateAll((els, n) => els.slice(0, n).map((e) => Math.round(e.getBoundingClientRect().height)), quantas))];

for (const largura of [360, 320]) {
  test(`celular ${largura} px: nome da categoria inteiro em "Gastos por categoria", sem rolagem para o lado`, async ({ page, isMobile, problemas }) => {
    test.skip(!isMobile, 'só no celular');
    await page.setViewportSize({ width: largura, height: 900 });
    await abrir(page);
    await expect(page.locator('.lista-categorias .link-categoria', { hasText: LONGA })).toBeVisible();
    expect(await cortados(page)).toEqual([]);
    // Um nome de uma palavra só não é quebrado no meio ("Alimentaçã" + "o"): fica numa linha, como "Lazer".
    expect(await alturas(page, 3)).toHaveLength(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(problemas.lista).toEqual([]);
  });
}

test('computador: o nome da categoria continua numa linha só', async ({ page, isMobile }) => {
  test.skip(isMobile, 'no celular, os testes de cima');
  await page.setViewportSize({ width: 1366, height: 860 });
  await abrir(page);
  const alturas = await page.locator('.lista-categorias .link-categoria').evaluateAll((els) =>
    els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(new Set(alturas).size).toBe(1);
});
