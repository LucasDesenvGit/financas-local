import { expect, test } from './base';

/**
 * #247: o câmbio na aba Resumo de Investimentos (API falsa: USD 5,4321, EUR 6,3012, JPY 0,0362, GBP 7,2154 e
 * CHF 6,7012 de compra). O que cada linha mostra (valores, datas, bandeiras, "Mais moedas" e a escolha lembrada) está no
 * Jest (usabilidade/investimentos-cambio.spec.ts); aqui, só o que o navegador confere: o ⓘ da PTAX abre por clique,
 * #278: a bandeira carrega do próprio site (sem bloqueio de CSP) e fica à direita do código, e "Mais moedas" abre pelo teclado.
 */
test('Investimentos: câmbio com o ⓘ da PTAX abrindo por clique', async ({ page, problemas }) => {
  await page.goto('/investimentos');
  const bloco = page.getByRole('region', { name: 'Câmbio' });
  await expect(bloco).toBeVisible();
  await expect(bloco.getByRole('listitem')).toHaveCount(3);

  // O ⓘ da PTAX abre a definição por clique (funciona no toque e no teclado, não só no title=).
  await bloco.getByRole('button', { name: /PTAX/ }).click();
  await expect(page.getByText('A cotação oficial do dólar')).toBeVisible();
  expect(problemas.lista).toEqual([]);
});

test('#278: bandeira de cada moeda, à direita do código, carregada do próprio site', async ({ page, problemas }) => {
  await page.goto('/investimentos');
  const bloco = page.getByRole('region', { name: 'Câmbio' });
  const bandeiras = bloco.locator('li:visible img.bandeira');
  await expect(bandeiras).toHaveCount(3);
  for (const img of await bandeiras.all()) {
    // A imagem carregou de verdade (largura natural > 0): o arquivo existe e a CSP deixou.
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
    await expect(img).toHaveAttribute('alt', '');
  }
  const primeira = bloco.locator('li').first();
  const codigo = await primeira.locator('.codigo-moeda').boundingBox();
  const bandeira = await primeira.locator('img.bandeira').boundingBox();
  expect(bandeira!.x, 'a bandeira fica à direita do código').toBeGreaterThan(codigo!.x + codigo!.width - 0.5);
  expect(problemas.lista).toEqual([]);
});

test('#278: "Mais moedas" abre pelo teclado e mostra as outras da PTAX', async ({ page, problemas }) => {
  await page.goto('/investimentos');
  const bloco = page.getByRole('region', { name: 'Câmbio' });
  const botao = bloco.getByRole('button', { name: /Mais 7 moedas/ });
  await botao.focus();
  await page.keyboard.press('Enter');
  await expect(bloco.getByRole('button', { name: 'Menos moedas' })).toBeVisible();
  await expect(bloco.getByRole('listitem')).toHaveCount(10);
  expect(problemas.lista).toEqual([]);
});
