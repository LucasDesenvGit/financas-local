import { expect, test } from './base';

/**
 * #881: as transações com data depois de hoje ficam escondidas por padrão. A tela diz quantas, e "Mostrar" (ou a caixa
 * do filtro) as traz: o pedido leva `futuras=true`, e a URL guarda a escolha.
 */
test('Transações: futuras escondidas por padrão, com "Mostrar"', async ({ page, api }) => {
  await page.goto('/transacoes');
  const caixa = page.getByRole('checkbox', { name: 'Mostrar futuras' });
  const mostrar = page.getByRole('button', { name: 'Mostrar as futuras' });
  await expect(page.getByText('3 futuras escondidas')).toBeVisible();
  await expect(caixa).not.toBeChecked();
  expect((await mostrar.boundingBox())!.height).toBeGreaterThanOrEqual(23.5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

  await mostrar.click();
  await expect(page).toHaveURL(/futuras=1/);
  await expect(caixa).toBeChecked();
  await expect(caixa).toBeFocused();
  await expect.poll(() => api.chamadasComQuery.some((c) => c.startsWith('GET /api/transacoes?') && c.includes('futuras=true'))).toBe(true);

  await page.getByRole('button', { name: 'Remover filtro: Com futuras' }).click();
  await expect(caixa).not.toBeChecked();
  await expect(page).toHaveURL(/\/transacoes$/);
  // Era o único filtro: a faixa "Filtrando:" some junto (Nielsen 8).
  await expect(page.getByRole('region', { name: 'Filtros ativos' })).toHaveCount(0);
});
