import { expect, test } from './base';

/**
 * #173 b) (ADR 0044): o aviso do Painel dos trocos classificados na sincronização leva a Transações só com eles (chip,
 * ADR 0018) e o voltar traz de novo o Painel. O texto do aviso, o "Desfazer" e o "Ok" estão no Jest
 * (regressao/trocos-automaticos.spec.ts).
 */
test('Painel: "Ver em Transações" abre só os trocos classificados, e o voltar leva ao Painel', async ({ page, problemas }) => {
  await page.goto('/painel');
  const aviso = page.locator('.aviso-trocos');
  await aviso.getByRole('link', { name: 'Ver em Transações' }).click();
  await expect(page).toHaveURL(/\/transacoes\?.*de=trocos-automaticos/);
  await expect(page.getByRole('region', { name: 'Filtros ativos' })).toContainText('Trocos classificados na sincronização: 2 lançamentos');
  await page.goBack();
  await expect(page).toHaveURL(/\/painel$/);
  await expect(page.locator('.aviso-trocos')).toBeVisible();
  expect(problemas.lista).toEqual([]);
});
