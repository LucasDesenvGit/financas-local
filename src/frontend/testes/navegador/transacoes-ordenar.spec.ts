import { expect, test } from './base';

/**
 * #244: ordenar Transações pelo cabeçalho, no navegador: o cabeçalho é botão com alvo de 24 px, e a ordem vai para a URL
 * por clique e por teclado (Enter). A ordem na API, na URL ao abrir e o aria-sort estão no Jest
 * (regressao/transacoes-ordenar.spec.ts).
 */
test('Transações: ordenar pelo cabeçalho, por clique e por teclado', async ({ page }) => {
  await page.goto('/transacoes');
  const tabela = page.locator('table.tabela').first();
  const valor = tabela.getByRole('button', { name: /^Valor/ });
  await expect(valor).toBeVisible();
  const caixa = (await valor.boundingBox())!;
  // 24 px pedidos no CSS; com as fontes do Linux da CI a caixa sai 23,99997 (arredondamento): mesma folga do telas.spec.
  expect(caixa.height).toBeGreaterThanOrEqual(23.5);

  await valor.click();
  await expect(page).toHaveURL(/ordem=valor/);
  await expect(page).toHaveURL(/direcao=desc/);

  // Teclado: Tab até "Conta" e Enter (o botão é de verdade).
  await tabela.getByRole('button', { name: /^Conta/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/ordem=conta/);
});
