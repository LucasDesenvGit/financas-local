import { expect, test } from './base';

/**
 * #335: em Metas, cada meta é uma sanfona. O título abre e fecha (aria-expanded), com alvo de 24 px (WCAG 2.5.8), e a
 * escolha continua ao recarregar.
 */
test('Metas: cada meta em sanfona, e a escolha continua ao recarregar', async ({ page, problemas }) => {
  await page.goto('/metas');
  const cartoes = page.locator('.cartao-meta');
  await expect(cartoes).toHaveCount(2);

  const viagem = cartoes.filter({ hasText: 'Viagem' });
  const titulo = viagem.getByRole('button', { name: /^Viagem/ });
  await expect(titulo).toHaveAttribute('aria-expanded', 'true');
  expect((await titulo.boundingBox())!.height).toBeGreaterThanOrEqual(23.5);

  await titulo.click();
  await expect(titulo).toHaveAttribute('aria-expanded', 'false');
  await expect(viagem.locator('.anel')).toBeHidden();
  await page.reload();
  await expect(page.locator('.cartao-meta').filter({ hasText: 'Viagem' }).getByRole('button', { name: /^Viagem/ }))
    .toHaveAttribute('aria-expanded', 'false');
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);
  expect(problemas.lista).toEqual([]);
});
