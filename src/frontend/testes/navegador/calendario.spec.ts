import { expect, test } from './base';

/**
 * #264: no navegador, o calendário do campo de data troca de nível pelo título; meses com alvo de pelo menos 24 × 24 px
 * (WCAG 2.5.8), também no celular; nada passa da tela. A troca de nível e a escolha do ano e do mês estão no Jest
 * (regressao/calendario-meses-anos.spec.ts).
 */
test('calendário: alvos de 24 px nos meses e dentro da tela', async ({ page, problemas }) => {
  await page.goto('/transacoes');
  const campoDe = page.locator('app-campo-data').first();
  await campoDe.getByRole('button', { name: 'Escolher a data no calendário' }).click();
  const calendario = page.getByRole('dialog');

  await calendario.locator('.calendario-titulo-botao').click();
  const celulas = calendario.locator('.calendario-celula');
  await expect(celulas).toHaveCount(12);
  for (const c of await celulas.all()) {
    const caixa = (await c.boundingBox())!;
    expect(caixa.width).toBeGreaterThanOrEqual(23.5);
    expect(caixa.height).toBeGreaterThanOrEqual(23.5);
  }

  const caixa = (await calendario.boundingBox())!;
  expect(caixa.x).toBeGreaterThanOrEqual(0);
  expect(caixa.x + caixa.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(problemas.lista).toEqual([]);
});
