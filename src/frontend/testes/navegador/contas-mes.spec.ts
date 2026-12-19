import { expect, test } from './base';

/**
 * #323: Contas e cartões em outro mês, como o Painel: a URL (?ano=&mes=) traz as faturas do mês pela API, sem rolagem
 * para o lado, e "Voltar para o mês atual" volta à rota sem o mês. A nota, o seletor e a URL gravada estão no Jest
 * (regressao/contas-mes.spec.ts). Sem erro de console nem de CSP.
 */
test('Contas e cartões: as faturas de outro mês, e a volta ao mês atual', async ({ page, problemas }) => {
  await page.goto('/contas?ano=2025&mes=9');
  const cartao = page.locator('#cartao-3');
  await expect(cartao.locator('.valor-fatura-mes')).toContainText('R$ 1.234,56');
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);

  await page.getByRole('button', { name: 'Voltar para o mês atual' }).click();
  await expect(page).toHaveURL(/\/contas$/);
  await expect(cartao.locator('.valor-fatura-mes')).toContainText('R$ 612,30');
  expect(problemas.lista).toEqual([]);
});
