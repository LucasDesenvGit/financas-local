import type { Page } from '@playwright/test';
import type { Painel } from '../../src/app/core/modelos';
import { CHAVE_FATURAS_NO_PAINEL } from '../../src/app/compartilhado/lancamentos/faturas-no-painel';
import { respostas } from './api-falsa';
import { expect, test } from './base';

/**
 * #888: o resultado do mês na primeira tela (Shneiderman, "overview first"). Cenário cheio: 8 cards em "Situação hoje"
 * (fatura em aberto e financiamento) e 3 vencimentos. No celular, nenhum valor cortado nem rolagem para o lado.
 */
async function abrirCheio(page: Page) {
  const painel = { ...(respostas['/api/painel'] as Painel), patrimonioLiquido: -218297.48, dividaFinanciamentos: 230727.88,
    proximasContas: [1, 2, 3].map((i) => ({ id: i, descricao: `Conta ${i}`, valor: 100, diasParaVencer: i, textoCobranca: null,
      categoriaNome: null })) } as Painel;
  await page.route(/\/api\/painel(\?|$)/, (r) => r.fulfill({ json: painel }));
  await page.addInitScript(([chave]) => localStorage.setItem(chave, '[3]'), [CHAVE_FATURAS_NO_PAINEL]);
  await page.goto('/painel');
  await expect(page.locator('.kpis.kpis-equilibrados .kpi')).toHaveCount(8);
}

test('computador: Receitas, Despesas e Resultado na primeira tela', async ({ page, isMobile, problemas }) => {
  test.skip(isMobile, 'no celular, o teste de baixo');
  await page.setViewportSize({ width: 1366, height: 860 });
  await abrirCheio(page);
  const resultado = (await page.locator('.kpis-mes > .kpi').nth(2).boundingBox())!;
  expect(resultado.y + resultado.height).toBeLessThanOrEqual(860);
  await expect(page.locator('.bloco-vencimentos li')).toHaveCount(3);
  expect(problemas.lista).toEqual([]);
});

for (const largura of [412, 360, 320]) {
  test(`celular ${largura} px: sem valor cortado nem rolagem para o lado`, async ({ page, isMobile, problemas }) => {
    test.skip(!isMobile, 'só no celular');
    await page.setViewportSize({ width: largura, height: 900 });
    await abrirCheio(page);
    const cards = page.locator('.kpis.kpis-equilibrados .kpi');
    const caixas = await cards.evaluateAll((els) => els.map((e) => {
      const valor = e.querySelector('strong')!;
      return { cortado: valor.scrollWidth > valor.clientWidth + 1 };
    }));
    expect(caixas.filter((c) => c.cortado)).toEqual([]);
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sobra).toBeLessThanOrEqual(1);
    expect(problemas.lista).toEqual([]);
  });
}
