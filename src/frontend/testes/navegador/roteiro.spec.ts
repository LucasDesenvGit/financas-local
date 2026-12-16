import type { Page } from '@playwright/test';
import { Painel } from '../../src/app/core/modelos';
import { ROTEIROS } from '../../src/app/compartilhado/roteiro/roteiros';
import { CHAVE_ROTEIROS } from '../../src/app/layout/roteiro';
import { respostas } from './api-falsa';
import { expect, test } from './base';

/**
 * Roteiro de primeiro uso (#194, ADR 0076), com o Painel: aparece na primeira vez e não na segunda, "Roteiro" abre de
 * novo, funciona por teclado, sair da tela no meio não marca como visto, e todo passo tem alvo na tela. O resto dos
 * testes começa com o Painel já visto (`roteiroVisto` em base.ts); aqui cada teste diz o que precisa.
 */
const vistos = (page: Page) => page.evaluate((chave) => JSON.parse(localStorage.getItem(chave) ?? '[]') as string[], CHAVE_ROTEIROS);
const balao = (page: Page) => page.getByRole('dialog');
/** O balão está inteiro dentro da janela e a página não rola para o lado (WCAG 1.4.10). */
async function cabeNaTela(page: Page) {
  const caixa = (await balao(page).boundingBox())!;
  const { largura, altura } = await page.evaluate(() => ({ largura: window.innerWidth, altura: window.innerHeight }));
  expect(caixa.x).toBeGreaterThanOrEqual(0);
  expect(caixa.y).toBeGreaterThanOrEqual(0);
  expect(caixa.x + caixa.width).toBeLessThanOrEqual(largura);
  expect(caixa.y + caixa.height).toBeLessThanOrEqual(altura);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
}
const proximo = (page: Page) => balao(page).getByRole('button', { name: 'Próximo', exact: true });

test.describe('primeira vez', () => {
  test.use({ roteiroVisto: false });

  test('abre sozinho, passa pelos passos, conta como visto e não volta na segunda', async ({ page, problemas }) => {
    await page.goto('/painel');
    await expect(balao(page)).toBeVisible();
    await expect(balao(page)).toContainText('1 de 4');
    await expect(balao(page).getByRole('heading', { name: 'Situação hoje' })).toBeVisible();
    // O elemento do passo ganha o contorno, e o foco já está em "Próximo".
    await expect(page.locator('[data-roteiro="painel-situacao-hoje"]')).toHaveAttribute('data-roteiro-ativo', '');
    await expect(proximo(page)).toBeFocused();
    await expect(balao(page).getByRole('button', { name: 'Voltar' })).toBeDisabled();

    await proximo(page).click();
    await expect(balao(page)).toContainText('2 de 4');
    await expect(page.locator('[data-roteiro-ativo]')).toHaveAttribute('data-roteiro', 'painel-mes');
    await balao(page).getByRole('button', { name: 'Voltar' }).click();
    await expect(balao(page)).toContainText('1 de 4');
    for (let i = 0; i < 3; i++) await proximo(page).click();
    await expect(balao(page)).toContainText('4 de 4');
    await balao(page).getByRole('button', { name: 'Concluir' }).click();

    await expect(balao(page)).toHaveCount(0);
    await expect(page.locator('[data-roteiro-ativo]')).toHaveCount(0);
    expect(await vistos(page)).toEqual(['painel']);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Situação hoje' }).first()).toBeVisible();
    await page.waitForTimeout(600);
    await expect(balao(page)).toHaveCount(0);
    expect(problemas.lista).toEqual([]);
  });

  test('o passo "Mês" destaca o título e o seletor de mês, e os dois ficam à vista (também no celular)', async ({ page }) => {
    await page.goto('/painel');
    await proximo(page).click();
    await expect(balao(page)).toContainText('2 de 4');
    const alvo = page.locator('[data-roteiro-ativo]');
    await expect(alvo.getByRole('heading', { name: /^Mês de/ })).toBeVisible();
    await expect(alvo.getByRole('button', { name: 'Próximo mês' })).toBeVisible();
    const altura = await page.evaluate(() => window.innerHeight);
    for (const caixa of [await alvo.getByRole('heading', { name: /^Mês de/ }).boundingBox(), await alvo.getByRole('button', { name: 'Próximo mês' }).boundingBox()]) {
      expect(caixa!.y).toBeGreaterThanOrEqual(56);   // abaixo da barra de cima, que é fixa
      expect(caixa!.y + caixa!.height).toBeLessThanOrEqual(altura);
    }
  });

  test('não bloqueia a tela: dá para trocar o mês no meio do roteiro, e ele continua no mesmo passo', async ({ page }) => {
    await page.goto('/painel');
    await proximo(page).click();
    await expect(balao(page)).toContainText('2 de 4');
    const titulo = page.getByRole('heading', { name: /^Mês de/ });
    const antes = await titulo.textContent();
    await page.getByRole('button', { name: 'Próximo mês' }).click();
    await expect(titulo).not.toHaveText(antes!);
    await expect(balao(page)).toContainText('2 de 4');
    await expect(page.locator('[data-roteiro-ativo]')).toHaveAttribute('data-roteiro', 'painel-mes');
    await proximo(page).click();
    await expect(balao(page)).toContainText('3 de 4');
  });

  test('"Pular o roteiro" conta como visto', async ({ page }) => {
    await page.goto('/painel');
    await balao(page).getByRole('button', { name: 'Pular o roteiro' }).click();
    await expect(balao(page)).toHaveCount(0);
    expect(await vistos(page)).toEqual(['painel']);
  });

  test('sair da tela no meio fecha o roteiro e não conta como visto', async ({ page, isMobile }) => {
    await page.goto('/painel');
    await expect(balao(page)).toBeVisible();
    if (isMobile) await page.getByRole('button', { name: 'Menu de navegação' }).click();
    await page.getByRole('navigation').getByRole('link', { name: 'Metas' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Metas/);
    await expect(balao(page)).toHaveCount(0);
    await expect(page.locator('[data-roteiro-ativo]')).toHaveCount(0);
    expect(await vistos(page)).toEqual([]);
    // Na volta ao Painel, o roteiro abre de novo.
    if (isMobile) await page.getByRole('button', { name: 'Menu de navegação' }).click();
    await page.getByRole('navigation').getByRole('link', { name: 'Painel' }).click();
    await expect(balao(page)).toBeVisible();
  });

  test('por teclado: Enter avança, Esc fecha, e o roteiro não prende o foco', async ({ page }) => {
    await page.goto('/painel');
    await expect(proximo(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(balao(page)).toContainText('2 de 4');
    await expect(proximo(page)).toBeFocused();
    // Tab sai do balão para a página; o roteiro continua aberto até a pessoa fechar (WCAG 1.4.13).
    await page.keyboard.press('Tab');
    await expect(proximo(page)).not.toBeFocused();
    await expect(balao(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(balao(page)).toHaveCount(0);
    expect(await vistos(page)).toEqual(['painel']);
  });

  test('Painel vazio: abre do mesmo jeito, os alvos existem sem dados', async ({ page }) => {
    const vazio = { ...(respostas['/api/painel'] as Painel), gastosPorCategoria: [], faturasDoMes: [], totalFaturasDoMes: 0, orcamentos: [],
      proximasContas: [], ultimasTransacoes: [], transacoesFuturas: [], quantidadeFuturas: 0, alertas: [], orcamentosEstourados: [],
      trocosAutomaticos: null, saldoContas: 0, dividaCartoes: 0, totalInvestido: 0, patrimonioFinanceiro: 0, patrimonioLiquido: 0,
      patrimonioSemRendaVariavel: 0, rendaVariavel: 0, receitasMes: 0, despesasMes: 0 } as unknown as Painel;
    await page.route(/\/api\/painel(\?|$)/, (r) => r.fulfill({ json: vazio }));
    await page.goto('/painel');
    await expect(balao(page)).toContainText('1 de 4');
    for (let i = 0; i < 3; i++) await proximo(page).click();
    await expect(balao(page)).toContainText('4 de 4');
  });
});

test('"Roteiro" abre de novo, mesmo já visto, e Esc devolve o foco ao botão', async ({ page, isMobile }) => {
  test.skip(isMobile, 'no celular o atalho é o menu do usuário, no teste de baixo');
  await page.goto('/painel');
  await expect(page.getByRole('heading', { name: 'Situação hoje' }).first()).toBeVisible();
  await expect(balao(page)).toHaveCount(0);
  const botao = page.getByRole('button', { name: 'Rever o roteiro desta tela' });
  await botao.click();
  await expect(balao(page)).toContainText('1 de 4');
  await expect(proximo(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(balao(page)).toHaveCount(0);
  await expect(botao).toBeFocused();
});

test('celular: o roteiro abre pelo menu do usuário, o balão cabe na tela e a gaveta abre e fecha no passo do menu', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'só no celular');
  await page.goto('/painel');
  await expect(page.getByRole('heading', { name: 'Situação hoje' }).first()).toBeVisible();
  await page.getByRole('button', { name: /Menu do usuário/ }).click();
  await page.getByRole('menuitem', { name: 'Rever o roteiro desta tela' }).click();
  await expect(balao(page)).toContainText('1 de 4');

  const menu = page.getByRole('button', { name: 'Menu de navegação' });
  for (let i = 1; i <= 3; i++) {
    await cabeNaTela(page);
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await proximo(page).click();
  }
  await expect(balao(page)).toContainText('4 de 4');
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-roteiro-ativo]')).toHaveAttribute('data-roteiro', 'menu');
  await expect(balao(page).getByRole('button', { name: 'Concluir' })).toBeFocused();
  await cabeNaTela(page);
  // Voltar sai do passo do menu: a gaveta que o roteiro abriu fecha.
  await balao(page).getByRole('button', { name: 'Voltar' }).click();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(balao(page)).toContainText('3 de 4');
  // Esc no passo do menu fecha o roteiro e a gaveta, e o foco volta ao botão do menu do usuário.
  await proximo(page).click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(balao(page)).toHaveCount(0);
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: /Menu do usuário/ })).toBeFocused();
});

for (const largura of [320, 360]) {
  test(`celular ${largura} px: a barra de cima cabe, o roteiro tem caminho e o balão cabe em cada passo`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'só no celular');
    await page.setViewportSize({ width: largura, height: 800 });
    await page.goto('/painel');
    await expect(page.getByRole('heading', { name: 'Situação hoje' }).first()).toBeVisible();
    const sobra = await page.evaluate(() => {
      const direita = document.documentElement.clientWidth;
      return Math.max(...[...document.querySelectorAll('.barra-acoes > *')].map((e) => e.getBoundingClientRect().right)) - direita;
    });
    expect(sobra, 'algum botão da barra passa da borda direita').toBeLessThanOrEqual(0.5);
    // Em 320 px o botão da barra some e o menu do usuário tem o item; a partir de 360 px os dois existem.
    await expect(page.getByRole('button', { name: 'Rever o roteiro desta tela' })).toHaveCount(largura >= 360 ? 1 : 0);
    await page.getByRole('button', { name: /Menu do usuário/ }).click();
    await page.getByRole('menuitem', { name: 'Rever o roteiro desta tela' }).click();
    // O balão cabe em toda a largura, em cada um dos passos (o do menu abre a gaveta).
    for (let i = 1; i <= 4; i++) {
      await expect(balao(page)).toContainText(`${i} de 4`);
      await cabeNaTela(page);
      if (i < 4) await proximo(page).click();
    }
  });
}

for (const largura of [901, 960, 1024, 1180]) {
  test(`computador ${largura} px: com o botão "Roteiro", a barra de cima não quebra o "Atualizado …" nem sobrepõe botões`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'só no computador');
    await page.setViewportSize({ width: largura, height: 860 });
    await page.goto('/painel');
    const botao = page.getByRole('button', { name: 'Rever o roteiro desta tela' });
    await expect(botao).toBeVisible();
    // Sem o texto (até 1020 px), a dica diz o que cada ícone faz.
    for (const b of [botao, page.getByRole('link', { name: 'Ajuda: como usar esta tela' })]) {
      await expect(b.locator('.rotulo-ajuda')).toBeVisible({ visible: largura > 1020 });
      await expect(b).toHaveAttribute('data-dica', /esta tela$/);
    }
    // A medida só vale com o texto já carregado (antes é "Sincronizar", curto) e com a fonte mais larga, a da CI.
    await page.addStyleTag({ content: ':root { --fonte: "DejaVu Sans", sans-serif !important; }' });
    await expect(page.locator('.botao-sincronizar .rotulo-barra')).toHaveText('Atualizado agora há pouco');
    const barra = await page.evaluate(() => {
      const caixas = [...document.querySelectorAll('.barra-acoes > *')].map((e) => e.getBoundingClientRect()).filter((c) => c.width > 0);
      return {
        linhas: Math.round((document.querySelector('.botao-sincronizar .rotulo-barra') as HTMLElement).getBoundingClientRect().height / 21),
        sobrepostos: caixas.some((c, i) => i > 0 && c.left < caixas[i - 1].right - 0.5)
      };
    });
    expect(barra.linhas, 'o texto da sincronização quebrou em mais de uma linha').toBe(1);
    expect(barra.sobrepostos).toBe(false);
  });
}

test('toda tela sem roteiro não tem o botão "Roteiro" nem o item no menu do usuário', async ({ page, isMobile }) => {
  await page.goto('/metas');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Metas/);
  await expect(page.getByRole('button', { name: 'Rever o roteiro desta tela' })).toHaveCount(0);
  if (!isMobile) {
    await page.getByRole('button', { name: /Menu do usuário/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Rever o roteiro desta tela' })).toHaveCount(0);
  }
});

// Os passos são dados: se um `data-roteiro` for renomeado ou sumir de um template, o roteiro quebra em silêncio. Aqui
// cada alvo de cada roteiro precisa existir na tela (a rota é a própria chave, como a do `AJUDA_POR_ROTA`).
for (const [chave, passos] of Object.entries(ROTEIROS)) {
  test(`roteiro "${chave}": todo alvo existe na tela`, async ({ page }) => {
    await page.goto('/' + chave);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    for (const passo of passos) {
      await expect(page.locator(`[data-roteiro="${passo.alvo}"]`), `alvo "${passo.alvo}" do passo "${passo.titulo}"`).toHaveCount(1);
    }
  });
}
