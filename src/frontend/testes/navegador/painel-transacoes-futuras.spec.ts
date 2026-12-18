import { expect, test } from './base';

/**
 * #334: no Painel, "Futuras (N)" troca as últimas transações pelas parcelas já lançadas com data futura (o que cada
 * lista mostra está no Jest, regressao/painel-transacoes-futuras.spec.ts). O botão tem alvo de 24 px (WCAG 2.5.8) e o
 * cabeçalho cabe no celular. Sem erro de console nem de CSP.
 */
test('Painel › Últimas transações: botão "Futuras" com alvo de 24 px e o cabeçalho cabe na tela', async ({ page, problemas }) => {
  await page.goto('/painel');
  const mais = page.getByRole('button', { name: /Mais análises/ });
  if ((await mais.getAttribute('aria-expanded')) !== 'true') await mais.click();
  const bloco = page.locator('.painel-bloco', { has: page.getByRole('heading', { name: /transações$/ }) });
  const futuras = bloco.getByRole('button', { name: 'Futuras (1)' });
  expect((await futuras.boundingBox())!.height).toBeGreaterThanOrEqual(23.5);
  await futuras.click();
  await expect(bloco.getByRole('heading')).toHaveText('Próximas transações');
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);
  expect(problemas.lista).toEqual([]);
});
