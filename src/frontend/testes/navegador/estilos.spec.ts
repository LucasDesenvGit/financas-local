import { Locator, Page } from '@playwright/test';
import { expect, test } from './base';

/**
 * Estilo calculado de verdade (#204): o navegador aplica o CSS do build de produção e o teste mede o efeito na tela
 * (o jsdom não calcula var(), grid, subgrid nem "reduzir movimento"). #938: só ficam aqui os testes que protegem um
 * bug que aconteceu (o número no nome, ou o commit quando não houve issue) ou uma regra de acessibilidade (alvo de
 * toque, largura no celular, teclado, "reduzir movimento"). Decoração (alturas iguais, divisórias, fade, seta do
 * select, 78ch) é conferida olhando a tela: prints do Manual e skills `testar-no-navegador` e `revisar-no-celular`.
 * Teste novo aqui precisa dizer o motivo no nome ou num comentário de uma linha.
 */

type Caixa = { x: number; y: number; width: number; height: number };
const caixa = async (l: Locator): Promise<Caixa> => (await l.boundingBox())!;
const estilo = (l: Locator, prop: string) => l.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

/** Põe HTML dentro da área da página (main.pagina), onde valem as regras do site, e devolve o primeiro elemento. */
let injecoes = 0;
async function injetar(page: Page, html: string, onde = 'main.pagina'): Promise<Locator> {
  const id = String(++injecoes);
  await page.evaluate(([conteudo, seletor, marca]) => {
    const div = document.createElement('div');
    div.dataset['injetado'] = marca;
    div.innerHTML = conteudo;
    document.querySelector(seletor)!.appendChild(div);
  }, [html, onde, id] as const);
  return page.locator(`[data-injetado="${id}"] > *`).first();
}

/**
 * #747: quantos pixels mudam mais que `tolerancia` (0 a 255, em qualquer canal) entre dois prints do mesmo tamanho.
 * Os PNGs são lidos numa aba em branco do próprio navegador (sem a CSP do site e sem dependência nova). Byte a byte
 * não serve: ao redesenhar depois de um estilo injetado, o Chromium pode suavizar a borda arredondada com 1 ponto de
 * diferença em alguns pixels dos cantos, o que acontecia em parte das máquinas e não na CI.
 */
async function pixelsDiferentes(page: Page, a: Buffer, b: Buffer, tolerancia: number): Promise<number> {
  const aba = await page.context().newPage();
  try {
    return await aba.evaluate(async ([x, y, t]) => {
      const ler = async (base64: string) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const img = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const tela = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
        tela.drawImage(img, 0, 0);
        return tela.getImageData(0, 0, img.width, img.height).data;
      };
      const [p, q] = [await ler(x), await ler(y)];
      if (p.length !== q.length) return Number.POSITIVE_INFINITY;
      let n = 0;
      for (let i = 0; i < p.length; i += 4) {
        const maior = Math.max(...[0, 1, 2, 3].map((c) => Math.abs(p[i + c] - q[i + c])));
        if (maior > t) n++;
      }
      return n;
    }, [a.toString('base64'), b.toString('base64'), tolerancia] as const);
  } finally {
    await aba.close();
  }
}

async function abrir(page: Page, rota: string) {
  await page.goto(rota);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
}

test.describe('Contas e cartões: recorrentes e histórico de faturas', () => {
  test('#245: conta com "Cartões: …" e recorrentes: cada linha no seu lugar, nada em cima do rodapé', async ({ page }) => {
    await abrir(page, '/contas');
    const card = page.locator('.cartao-conta').filter({ hasText: 'Cartões: Cartão Exemplo' });
    const [cartoes, recorrentes, rodape] = [await caixa(card.locator('.cartoes-da-conta')),
      await caixa(card.locator('.linha-recorrentes')), await caixa(card.locator('footer'))];
    // Um embaixo do outro, sem sobreposição (antes, a linha de recorrentes caía na linha do rodapé).
    expect(recorrentes.y, 'recorrentes abaixo de "Cartões: …"').toBeGreaterThanOrEqual(cartoes.y + cartoes.height - 1);
    expect(rodape.y, 'rodapé abaixo das recorrentes').toBeGreaterThanOrEqual(recorrentes.y + recorrentes.height - 1);
    // O "editar" do rodapé recebe o clique no ponto dele (nada por cima).
    await card.getByRole('button', { name: /^Editar / }).click({ trial: true });
  });

  test('#245: abrir o histórico de faturas de um cartão aumenta só ele; o vizinho não estica', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no celular é uma coluna, sem vizinho na mesma linha');
    await abrir(page, '/contas');
    const blocos = page.locator('.grade-cartoes-credito .cartao-credito-bloco');
    // O Cartão Exemplo (o que tem histórico na API falsa) e um vizinho na mesma linha da grade.
    const a = blocos.filter({ hasText: 'Cartão Exemplo' });
    const ya = (await caixa(a)).y;
    let b = blocos.first();
    for (const outro of await blocos.all()) {
      if ((await outro.textContent())!.includes('Cartão Exemplo')) continue;
      if (Math.abs((await caixa(outro)).y - ya) < 2) { b = outro; break; }
    }
    expect(Math.abs((await caixa(b)).y - ya), 'mesma linha').toBeLessThan(2);
    const vizinhoAntes = await caixa(b.locator('.cartao-credito-historico'));
    const frenteAntes = await caixa(b.locator('.cartao-credito-frente'));

    await a.getByRole('button', { name: 'Histórico de faturas' }).click();
    await expect(a.locator('.tabela-historico')).toBeVisible();
    const aberto = await caixa(a.locator('.cartao-credito-historico'));
    expect(aberto.height, 'o histórico aberto cresceu').toBeGreaterThan(vizinhoAntes.height + 100);
    // O vizinho: a frente e o pé do card continuam do mesmo tamanho (sem espaço vazio dentro do card).
    expect(Math.abs((await caixa(b.locator('.cartao-credito-historico'))).height - vizinhoAntes.height)).toBeLessThan(2);
    expect(Math.abs((await caixa(b.locator('.cartao-credito-frente'))).height - frenteAntes.height)).toBeLessThan(2);
  });
});

test.describe('Painel (#246, #258)', () => {
  test('#246: "posição em …" fica à direita, na linha do título, como o seletor de mês da seção de baixo', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no celular o texto desce para baixo do título');
    await abrir(page, '/painel');
    const [hoje, mes] = [page.locator('.secao-titulo').first(), page.locator('.secao-titulo').nth(1)];
    // Mede o texto em si (Range), e não a caixa do <p>: com flex: 1 a caixa ia até a borda e o texto ficava à esquerda.
    const texto = await hoje.locator('p').evaluate((el) => {
      const intervalo = document.createRange();
      intervalo.selectNodeContents(el);
      const r = intervalo.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const [cabecalho, titulo] = [await caixa(hoje), await caixa(hoje.locator('h2'))];
    const [cabecalhoMes, seletor] = [await caixa(mes), await caixa(mes.locator('app-seletor-mes'))];
    // Encostado à direita, como o seletor (mesma folga em relação à borda).
    expect(cabecalho.x + cabecalho.width - (texto.x + texto.width)).toBeLessThanOrEqual(2);
    expect(cabecalhoMes.x + cabecalhoMes.width - (seletor.x + seletor.width)).toBeLessThanOrEqual(2);
    // Na mesma linha do título, e não esticado até ele.
    expect(texto.y).toBeLessThan(titulo.y + titulo.height);
    expect(texto.x - (titulo.x + titulo.width)).toBeGreaterThan(40);
  });

  test('#258: o aviso discreto do topo usa a largura toda, sem o limite de 78ch dos parágrafos', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no celular a tela é mais estreita que 78ch');
    await abrir(page, '/painel');
    const aviso = page.locator('.nota-discreta.aviso-trocos');
    const [nota, secao] = [await caixa(aviso), await caixa(page.locator('.secao-painel').first())];
    // A nota tem 4 px de margem de cada lado; o limite de 78ch a deixaria bem mais estreita que a seção.
    expect(nota.width).toBeGreaterThan(secao.width - 12);
  });
});

test.describe('Largura e centralização que já quebraram', () => {
  // b5d053db (sem issue): em Metas sem nenhuma meta, o aviso ficava preso na 1ª coluna da grade (270 px) e quebrado em duas linhas.
  test('Metas sem metas: o aviso ocupa a linha toda da grade, não só a 1ª coluna (b5d053db)', async ({ page }) => {
    // A API falsa tem metas desde a #316: aqui, a lista vazia (a rota registrada depois vale primeiro).
    await page.route(/\/api\/metas(\?|$)/, (r) => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback());
    await abrir(page, '/metas');
    const aviso = page.locator('.grade-cartoes > .vazio').first();
    await expect(aviso).toBeVisible();
    const [grade, a] = [await caixa(page.locator('.grade-cartoes').first()), await caixa(aviso)];
    expect(Math.abs((a.x + a.width / 2) - (grade.x + grade.width / 2)), 'centralizado na grade').toBeLessThan(3);
    expect(await estilo(aviso, 'text-align')).toBe('center');
  });

  test('#46: o aviso de vazio centraliza a caixa (margens iguais), não só o texto', async ({ page }) => {
    await abrir(page, '/emprestimos');
    const p = await injetar(page, '<section class="painel-bloco"><p class="vazio">Nenhum empréstimo encontrado.</p></section>');
    const [bloco, aviso] = [await caixa(p), await caixa(p.locator('.vazio'))];
    const esquerda = aviso.x - bloco.x;
    const direita = bloco.x + bloco.width - (aviso.x + aviso.width);
    expect(Math.abs(esquerda - direita)).toBeLessThan(3);
    expect(await estilo(p.locator('.vazio'), 'text-align')).toBe('center');
  });

  // 8d497b49 (sem issue): em Contas a pagar, no celular, a página ficava com 607 px numa tela de 390 px e o formulário abria cortado.
  test('a tabela com rolagem segura o texto só de leitor e não alarga a página no celular (8d497b49)', async ({ page }) => {
    await abrir(page, '/transacoes');
    const rolagem = page.locator('.tabela-rolagem').first();
    expect(await estilo(rolagem, 'position')).toBe('relative');
    expect(await estilo(rolagem, 'overflow-x')).toBe('auto');
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sobra).toBeLessThanOrEqual(1);
  });
});

test.describe('Acessos recentes (#284)', () => {
  test('a data com hora não fica por cima do evento', async ({ page }) => {
    await abrir(page, '/configuracoes?aba=seguranca');
    const linhas = page.locator('.lista-simples li').filter({ has: page.locator('.data-curta') });
    await expect(linhas).toHaveCount(3);
    // Mede o texto, não a caixa: com a largura fixa antiga, a caixa tinha 3,8em e o texto vazava por cima do evento.
    const fimDoTexto = (l: Locator) => l.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return r.getBoundingClientRect().right;
    });
    const inicioDoTexto = (l: Locator) => l.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return r.getBoundingClientRect().left;
    });
    for (const linha of await linhas.all()) {
      const fimData = await fimDoTexto(linha.locator('.data-curta'));
      const inicioEvento = await inicioDoTexto(linha.locator('.cresce'));
      expect(fimData, 'o texto da data termina antes de o do evento começar').toBeLessThanOrEqual(inicioEvento + 0.5);
    }
  });
});

test.describe('Campo de número (#283)', () => {
  test('sem as setinhas do sistema: o desenho não muda quando elas são escondidas à força', async ({ page }) => {
    await abrir(page, '/configuracoes');
    // Sem transição nem animação: o print não pode pegar a cor do hover ou o fade de entrada pela metade.
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    const numero = await injetar(page, '<input type="number" value="5" style="width:140px">');
    // As setinhas do Chromium aparecem com o mouse em cima. Print do campo como o site desenha, e de novo com as
    // setinhas escondidas à força: se o site já as esconde, os dois são iguais (sem a regra, o primeiro tem setinha).
    await numero.hover();
    const comoOSiteDesenha = await numero.screenshot();
    await page.addStyleTag({ content: 'input::-webkit-inner-spin-button, input::-webkit-outer-spin-button { -webkit-appearance: none !important; display: none !important; }' });
    await numero.hover();
    const semSetinhas = await numero.screenshot();
    // #747: até 2 pontos por canal é a suavização da borda redesenhada (medida: no máximo 1); a setinha muda cerca de
    // 330 pixels com mais de 8 pontos no projeto "computador".
    expect(await pixelsDiferentes(page, comoOSiteDesenha, semSetinhas, 2), 'o campo de número não pode ter setinhas').toBe(0);
  });

  // Acessibilidade de teclado: esconder as setinhas do mouse não pode tirar o ArrowUp.
  test('a seta do teclado continua subindo o valor', async ({ page }) => {
    await abrir(page, '/configuracoes');
    const numero = await injetar(page, '<input type="number" value="5">');
    await numero.focus();
    await page.keyboard.press('ArrowUp');
    await expect(numero).toHaveValue('6');
  });
});

test.describe('Acessibilidade: movimento e alvo de toque', () => {
  // Preferência do sistema, WCAG 2.3.3: com "reduzir movimento" nada anima.
  test('"reduzir movimento" desliga animações e transições', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await abrir(page, '/painel');
    for (const seletor of ['main.pagina > :not(router-outlet)', '.painel-bloco', '.kpi', 'header button']) {
      const el = page.locator(seletor).first();
      expect(await estilo(el, 'animation-name'), seletor).toBe('none');
      expect(await estilo(el, 'transition-duration'), seletor).toMatch(/^0s(, 0s)*$/);
    }
  });

  // WCAG 2.5.8 (alvo mínimo de 24 px); folga de 0,5 px porque na CI 24 px mede 23,99997 (#271).
  test('o ☰ tem alvo de pelo menos 24×24 px', async ({ page }) => {
    await abrir(page, '/painel');
    const c = await caixa(page.getByRole('button', { name: 'Menu de navegação' }));
    expect(c.width).toBeGreaterThanOrEqual(23.5);
    expect(c.height).toBeGreaterThanOrEqual(23.5);
  });

  // c69998c7 (sem issue): a área clicável da marca só ocupava a largura do texto; agora é o topo do menu todo.
  test('a marca do menu é clicável além do texto (c69998c7)', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no celular o menu é a gaveta fechada');
    await abrir(page, '/painel');
    const marca = page.getByRole('button', { name: /trocar de módulo/ });
    // O texto é o nome e o subtítulo (#956: depois dele vem a seta do seletor, que fica na ponta do botão).
    const texto = await marca.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el.querySelector('.marca-nome small')!);
      return r.getBoundingClientRect().width;
    });
    expect((await caixa(marca)).width, 'a área clicável passa do texto').toBeGreaterThan(texto + 20);
  });
});
