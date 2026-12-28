import { expect, test } from './base';

/**
 * #7: o aviso de oportunidade na aba FIIs, pela rota que o texto do aviso promete. Os textos e as regras estão no Jest
 * (usabilidade/investimentos-oportunidades.spec.ts); aqui, o caminho de verdade: abrir, salvar a regra e o preço-alvo
 * pelos nomes acessíveis, sob a CSP, e sem sobrar para o lado.
 */
test('FIIs: abre as regras, salva a queda e o preço-alvo', async ({ page, api, problemas }) => {
  await page.goto('/investimentos?aba=fii');
  const bloco = page.getByRole('region', { name: 'Avisos de oportunidade' });
  await expect(bloco.getByRole('list', { name: 'Oportunidades valendo agora' })).toContainText('chegou ao preço-alvo');
  await expect(bloco.getByLabel('Queda mínima (%)')).toBeHidden();

  await bloco.getByRole('button', { name: 'Regras e histórico' }).click();
  await bloco.getByLabel('Queda mínima (%)').fill('12,5');
  await bloco.getByRole('button', { name: 'Salvar regra' }).click();
  await expect.poll(() => api.chamadas).toContain('PUT /api/oportunidades/queda');

  const alvo = bloco.getByRole('textbox', { name: 'Preço-alvo de MXRF11' });
  await alvo.fill('9,50');
  await alvo.press('Enter');
  await expect.poll(() => api.chamadas).toContain('PUT /api/oportunidades/fiis/1');

  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(0);
  expect(problemas.lista).toEqual([]);
});
