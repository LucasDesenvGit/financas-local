import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './base';

/** #10 (ADR 0067): Notícias (API falsa, dados fictícios): desligado, o aviso diz para onde acessa; ligado, os cards (#958). */
const modulo = { id: 'noticias', nome: 'Notícias', descricao: 'As notícias do dia.', acessaInternet: true,
  destinos: ['g1.globo.com', 's2-g1.glbimg.com', 'feeds.bbci.co.uk', 'ichef.bbci.co.uk', 'www.tabnews.com.br'], ligado: false };
// Um PNG de 1×1 fictício, servido pela rota da imagem (o site repassa a imagem da fonte).
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const textoLongo = 'Resumo fictício e comprido, que passa de três linhas no card e tem de ser cortado com reticências pelo CSS, '.repeat(4);
const lista = {
  fontes: [{ id: 'g1', nome: 'G1', atualizadoEm: '2026-11-14T14:50:00', erro: null },
    { id: 'bbc', nome: 'BBC News Brasil', atualizadoEm: null, erro: 'BBC News Brasil: respondeu 500' },
    { id: 'tabnews', nome: 'TabNews', atualizadoEm: '2026-11-14T14:50:00', erro: null }],
  noticias: [
    { fonte: 'g1', fonteNome: 'G1', titulo: 'Notícia fictícia do G1', link: 'https://g1.globo.com/ficticia.ghtml', publicadaEm: '2026-11-14T12:30:00',
      resumo: textoLongo, imagem: '/api/noticias/imagens/aaaaaaaaaaaaaaaaaaaaaaaa' },
    { fonte: 'bbc', fonteNome: 'BBC News Brasil', titulo: 'Notícia fictícia da BBC com a imagem que não carrega', link: 'https://www.bbc.com/portuguese/articles/ficticia',
      publicadaEm: '2026-11-14T12:10:00', resumo: 'Resumo fictício da BBC.', imagem: '/api/noticias/imagens/bbbbbbbbbbbbbbbbbbbbbbbb' },
    { fonte: 'tabnews', fonteNome: 'TabNews', titulo: 'Artigo fictício', link: 'https://www.tabnews.com.br/autor/artigo', publicadaEm: '2026-11-14T12:00:00',
      resumo: 'Resumo fictício do artigo do TabNews.', imagem: null }]
};

test('Notícias desligado: o aviso diz para onde o módulo acessa', async ({ page }) => {
  await page.route('**/api/modulos', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([modulo]) }));
  await page.goto('/noticias');
  await expect(page.getByRole('heading', { name: 'Este módulo está desligado' })).toBeVisible();
  await expect(page.getByText('Ligado, ele acessa a internet: g1.globo.com, s2-g1.glbimg.com, feeds.bbci.co.uk, ichef.bbci.co.uk e www.tabnews.com.br.')).toBeVisible();
  await expect(page.locator('nav.menu')).not.toContainText('Notícias');
});

test('Notícias: os cards, a fonte que falhou e o filtro', async ({ page, problemas }) => {
  problemas.ignorar('status of 502');
  const json = (corpo: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  let atualizou = false;
  await page.route('**/api/modulos', (r) => r.fulfill(json([{ ...modulo, ligado: true }])));
  await page.route('**/api/noticias', (r) => r.fulfill(json(lista)));
  await page.route('**/api/noticias/atualizar', (r) => { atualizou = true; return r.fulfill(json(lista)); });
  await page.route('**/api/noticias/imagens/aaaaaaaaaaaaaaaaaaaaaaaa', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));
  await page.route('**/api/noticias/imagens/bbbbbbbbbbbbbbbbbbbbbbbb', (r) => r.fulfill({ status: 502 }));

  await page.goto('/noticias');
  await expect(page.locator('nav.menu')).toContainText('Notícias');
  const link = page.getByRole('link', { name: /Notícia fictícia do G1/ });
  await expect(link).toHaveAttribute('href', 'https://g1.globo.com/ficticia.ghtml');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.locator('.situacao-fontes .falhou')).toHaveText('BBC News Brasil: ainda não atualizado; a última tentativa falhou');

  // #958: o card com a imagem (decorativa, alt vazio), o título e o resumo cortado em três linhas; o card inteiro é o link.
  const cards = page.locator('.noticia');
  await expect(cards).toHaveCount(3);
  const g1 = cards.filter({ hasText: 'Notícia fictícia do G1' });
  await expect(g1.locator('img.foto')).toHaveAttribute('alt', '');
  await expect.poll(() => g1.locator('img.foto').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  const resumo = g1.locator('.resumo');
  await expect(resumo).toContainText('Resumo fictício e comprido');
  expect(await resumo.evaluate((p) => p.scrollHeight > p.clientHeight)).toBe(true);
  const caixa = (await g1.boundingBox())!;
  // O clique na imagem, longe do título, cai no link (o ::after dele cobre o card), sem abrir a aba de verdade no teste.
  const alvo = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('a')?.getAttribute('href'),
    [caixa.x + caixa.width / 2, caixa.y + 20]);
  expect(alvo).toBe('https://g1.globo.com/ficticia.ghtml');
  // Sem rolagem para o lado no celular (WCAG 1.4.10), com o título e o resumo compridos.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  // A imagem que não carrega some; o TabNews nem tem imagem: os dois ficam com o título e o resumo.
  await expect(cards.filter({ hasText: 'BBC' }).locator('img')).toHaveCount(0);
  await expect(cards.filter({ hasText: 'TabNews' }).locator('img')).toHaveCount(0);
  await expect(cards.filter({ hasText: 'TabNews' }).locator('.resumo')).toHaveText('Resumo fictício do artigo do TabNews.');

  const pasta = process.env['FOTOS_PASTA'];
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    await page.screenshot({ path: join(pasta, `noticias-${test.info().project.name}.png`), fullPage: true });
  }

  await page.getByRole('button', { name: 'TabNews' }).click();
  await expect(page.locator('.noticia')).toHaveCount(1);
  await expect(page.locator('.noticia')).toContainText('Artigo fictício');
  await page.getByRole('button', { name: 'Atualizar agora' }).click();
  await expect(page.getByText('Não deu para atualizar: BBC News Brasil. As outras fontes foram atualizadas.')).toBeVisible();
  expect(atualizou).toBe(true);
});

// Revisão do #705: a leitura que falha mostra o erro e "Tentar de novo", em vez de "Carregando…" para sempre.
test('Notícias: a leitura que falha dá para tentar de novo', async ({ page, problemas }) => {
  problemas.ignorar('status of 409');
  const json = (status: number, corpo: unknown) => ({ status, contentType: 'application/json', body: JSON.stringify(corpo) });
  let falhar = true;
  await page.route('**/api/modulos', (r) => r.fulfill(json(200, [{ ...modulo, ligado: true }])));
  await page.route('**/api/noticias', (r) => r.fulfill(falhar
    ? json(409, { mensagem: 'O módulo Notícias está desligado. Ligue em Configurações › Módulos.' })
    : json(200, { ...lista, noticias: lista.noticias.map((n) => ({ ...n, imagem: null })) })));
  await page.goto('/noticias');
  const aviso = page.getByRole('alert');
  await expect(aviso).toContainText('Não deu para ler as notícias: O módulo Notícias está desligado.');
  falhar = false;
  await aviso.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('link', { name: /Notícia fictícia do G1/ })).toBeVisible();
});
