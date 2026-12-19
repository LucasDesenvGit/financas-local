import type { Painel } from '../../src/app/core/modelos';
import { respostas } from './api-falsa';
import { expect, test } from './base';

/**
 * #885: as ações do aviso de troco ficam separadas, para "Desfazer" não ser tocado no lugar de "Ok" (Nielsen 5,
 * prevenção de erro). Também no celular: sem rolagem para o lado. Os links "ver contas" e "ver cartões" estão no Jest
 * (usabilidade/painel-ajustes.spec.ts).
 */
test('Painel: ações do aviso de troco separadas, sem tocar uma pela outra', async ({ page, problemas }) => {
  const painel = { ...(respostas['/api/painel'] as Painel), patrimonioLiquido: -218297.48, dividaFinanciamentos: 230727.88 };
  await page.route(/\/api\/painel(\?|$)/, (r) => r.fulfill({ json: painel }));
  await page.goto('/painel');

  const acoes = page.locator('.aviso-trocos .acoes-aviso');
  const desfazer = (await acoes.getByRole('button', { name: 'Desfazer' }).boundingBox())!;
  const ver = (await acoes.getByRole('link', { name: 'Ver em Transações' }).boundingBox())!;
  const ok = (await acoes.getByRole('button', { name: 'Ok, os trocos ficam em Investimentos' }).boundingBox())!;
  expect(desfazer.x - (ver.x + ver.width)).toBeGreaterThanOrEqual(12);
  expect(ok.x - (desfazer.x + desfazer.width)).toBeGreaterThanOrEqual(12);

  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);
  expect(problemas.lista).toEqual([]);
});
