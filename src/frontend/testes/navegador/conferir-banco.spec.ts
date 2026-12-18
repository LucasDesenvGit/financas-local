import { expect, test } from './base';

/**
 * #172: "Conferir com o banco" no navegador: a tela abre pelo botão de Contas e cartões e aceita o valor digitado pelo
 * campo de verdade. A comparação, a pista e o link para o detalhe estão no Jest (regressao/conferir-banco.spec.ts).
 */
test('abre por Contas e cartões e aceita o valor digitado', async ({ page, problemas }) => {
  await page.goto('/contas');
  await page.getByRole('link', { name: 'Conferir com o banco' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Conferir com o banco');

  const cartao = page.getByRole('textbox', { name: 'Valor no app: Cartão Roxo' });
  await cartao.fill('511,72');
  await cartao.blur();
  await expect(page.locator('#cartao-2')).toContainText('bate');
  expect(problemas.lista).toEqual([]);
});
