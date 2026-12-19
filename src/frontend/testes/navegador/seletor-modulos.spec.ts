import { expect, test } from './base';

/**
 * Seletor de módulos na marca do canto do menu (#956, ADR 0046), no navegador de verdade: o que o Jest não alcança
 * (Enter e Tab nativos, o foco de volta no Esc, a lista desenhada por cima do menu e a gaveta do celular). O resto está
 * no Jest (regressao/seletor-de-modulos.spec.ts).
 */
const modulo = (id: string, nome: string) => ({ id, nome, descricao: 'd', acessaInternet: false, destinos: [], ligado: true });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/modulos', (r) => r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify([modulo('trabalho', 'Trabalho'), modulo('noticias', 'Notícias')]) }));
  await page.route('**/api/trabalho/empregos', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
});

test('teclado: Enter abre a lista, Tab percorre os módulos, Esc fecha e devolve o foco', async ({ page, isMobile, problemas }) => {
  test.skip(isMobile, 'no celular, a gaveta é conferida no outro teste');
  await page.goto('/painel');
  const seletor = page.getByRole('button', { name: /trocar de módulo/ });
  await expect(seletor).toContainText('Finanças');

  await seletor.focus();
  await page.keyboard.press('Enter');
  await expect(seletor).toHaveAttribute('aria-expanded', 'true');
  const lista = page.locator('#lista-modulos');
  await expect(lista.getByRole('link')).toHaveText([/Finanças/, /Trabalho/, /Notícias/, /Gerenciar módulos/]);
  // A lista fica por cima do menu, inteira à vista.
  await expect(lista.getByRole('link', { name: /Gerenciar módulos/ })).toBeInViewport();

  await page.keyboard.press('Escape');
  await expect(lista).toHaveCount(0);
  await expect(seletor).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(lista).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(lista.getByRole('link', { name: /Finanças/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/trabalho\/salario$/);
  await expect(seletor).toContainText('Trabalho');
  const menu = page.getByRole('navigation', { name: 'Menu principal' });
  await expect(menu.getByRole('link')).toHaveText(['Salário', 'Holerites', '13º salário', 'Férias', 'FGTS', 'Rescisão', 'Manual']);
  expect(problemas.lista).toEqual([]);
});

test('celular: escolher um módulo na gaveta troca o menu e fecha a gaveta; a barra mostra o módulo', async ({ page, isMobile, problemas }) => {
  test.skip(!isMobile, 'só no projeto de celular');
  await page.goto('/painel');
  const botaoMenu = page.getByRole('button', { name: 'Menu de navegação' });
  await botaoMenu.click();
  await page.getByRole('button', { name: /trocar de módulo/ }).click();
  await page.locator('#lista-modulos').getByRole('link', { name: /Trabalho/ }).click();
  await expect(page).toHaveURL(/\/trabalho\/salario$/);
  await expect(botaoMenu).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('header').getByRole('link', { name: 'Trabalho, ir para Salário' })).toBeVisible();
  expect(problemas.lista).toEqual([]);
});
