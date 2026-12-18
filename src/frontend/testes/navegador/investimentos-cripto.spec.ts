import { expect, test } from './base';

/**
 * #279 (ADR 0073): criptomoedas em Investimentos, logo abaixo do Câmbio (API falsa: BTC +2,04%, ETH −1,37%, SOL sem
 * variação ainda, USDT sem cotação). A tela só lê o que a API guardou: nada sai do navegador para a internet. Os
 * valores, as variações e os textos estão no Jest (usabilidade/investimentos-cripto.spec.ts); aqui, os ícones que
 * carregam do próprio site, o lugar na tela e o ⓘ abrindo por clique.
 */
test('Investimentos: criptomoedas com ícones carregados, abaixo do Câmbio, e o ⓘ de "criptomoeda"', async ({ page, problemas }) => {
  await page.goto('/investimentos');
  const bloco = page.getByRole('region', { name: 'Criptomoedas' });
  await expect(bloco).toBeVisible();
  const linhas = bloco.getByRole('listitem');
  await expect(linhas).toHaveCount(4);

  // Os ícones carregam de verdade (arquivo do próprio site, sem bloqueio de CSP), à direita do código.
  const icones = bloco.locator('img.icone-cripto');
  await expect(icones).toHaveCount(4);
  for (const img of await icones.all()) {
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  }
  const codigo = await linhas.first().locator('.codigo-cripto').boundingBox();
  const icone = await linhas.first().locator('img.icone-cripto').boundingBox();
  expect(icone!.x, 'o ícone fica à direita do código').toBeGreaterThan(codigo!.x + codigo!.width - 0.5);

  // Logo abaixo do Câmbio.
  const cambio = await page.getByRole('region', { name: 'Câmbio' }).boundingBox();
  const cripto = await bloco.boundingBox();
  expect(cripto!.y).toBeGreaterThan(cambio!.y);

  await bloco.getByRole('button', { name: 'O que é Criptomoeda?' }).click();
  await expect(page.getByText('Dinheiro digital negociado pela internet')).toBeVisible();
  expect(problemas.lista).toEqual([]);
});
