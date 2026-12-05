import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Page } from '@playwright/test';
import { expect, test } from './base';

/** #213 (ADR 0065): Trabalho › Férias (API falsa, dados fictícios): os períodos, a conta, a comparação e o agendamento. */
const trabalho = { id: 'trabalho', nome: 'Trabalho', descricao: 'd', acessaInternet: false, destinos: [], ligado: true };
const emprego = { id: 1, empregador: 'Empresa Fictícia Ltda', cnpj: null, admissao: '2024-03-11', saida: null, regime: 1,
  jornadaMensalHoras: 220, dependentes: 0, contaId: null, contaNome: null, adiantamentoQuinzenal: false, semanaDeTrabalho: 5,
  salarios: [{ id: 1, inicio: '2024-03-01', salarioBruto: 6000 }] };
const conta = (dias: number, vendidos: number, liquido: number) => ({
  inicio: '2026-12-01', retorno: '2026-12-31', pagamento: '2026-11-29', dias, diasVendidos: vendidos, remuneracao: 6000, mediaVariaveis: 0,
  ferias: 6000 * dias / 30, tercoFerias: 2000 * dias / 30, abono: vendidos ? 2000 : 0, tercoAbono: vendidos ? 666.67 : 0,
  inss: { valor: dias === 30 ? 921.51 : 548.18 }, irrf: { valor: dias === 30 ? 1037.85 : 122.45 }, adiantamentoDecimo: 0, liquido });
const periodos = [
  { inicio: '2024-03-11', fim: '2025-03-10', fimConcessivo: '2026-03-10', completo: true, faltas: 0, diasDireito: 30,
    diasAgendados: 0, diasVendidos: 0, saldo: 30, vencida: true, vencendo: false, agendamentos: [] },
  { inicio: '2025-03-11', fim: '2026-03-10', fimConcessivo: '2027-03-10', completo: true, faltas: 0, diasDireito: 30,
    diasAgendados: 0, diasVendidos: 0, saldo: 30, vencida: false, vencendo: false, agendamentos: [] },
  { inicio: '2026-03-11', fim: '2027-03-10', fimConcessivo: '2028-03-10', completo: false, faltas: 0, diasDireito: 30,
    diasAgendados: 0, diasVendidos: 0, saldo: 30, vencida: false, vencendo: false, agendamentos: [] }];

const json = (corpo: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });

/** #851: as melhores datas e os feriados (datas fixas, para o teste não depender do dia em que roda). */
const feriado = (data: string, nome: string, origem = 'nacional', id: number | null = null) => ({ data, nome, origem, id });
const janela = (campos: object = {}) => ({ inicio: '2026-11-23', fim: '2026-12-02', dias: 10, folgaInicio: '2026-11-20', folgaFim: '2026-12-02',
  folgaTotal: 13, ganho: 3, feriados: [feriado('2026-11-20', 'Consciência Negra')], ...campos });
const JANELAS = [janela(), janela({ inicio: '2026-12-14', fim: '2026-12-23', folgaInicio: '2026-12-12', folgaFim: '2026-12-23', folgaTotal: 12,
  ganho: 2, feriados: [] })];

/** Liga as rotas das melhores datas e dos feriados locais; devolve o que a tela pediu e gravou. */
async function ligarDatas(page: Page, locaisIniciais: object[] = []) {
  const pedidos = { recomendacoes: [] as string[], locais: [] as string[] };
  let locais = locaisIniciais as { id: number; data: string; nome: string; repeteTodoAno: boolean }[];
  await page.route('**/api/trabalho/empregos/1/ferias/recomendacoes**', (r) => {
    const dias = new URL(r.request().url()).searchParams.get('dias');
    pedidos.recomendacoes.push(`${dias}`);
    // O período vencido não tem data (o prazo passou): a tela começa no primeiro que tem.
    return r.fulfill(json(periodos.map((p) => ({ periodoInicio: p.inicio, fim: p.fim, fimConcessivo: p.fimConcessivo, saldo: 30,
      tamanhos: p.vencida ? [] : [{ dias: Number(dias), janelas: JANELAS }] }))));
  });
  await page.route('**/api/trabalho/feriados?**', (r) => {
    const ano = new URL(r.request().url()).searchParams.get('ano');
    return r.fulfill(json([feriado(`${ano}-11-20`, 'Consciência Negra'), feriado(`${ano}-12-25`, 'Natal'),
      ...locais.filter((l) => l.data.startsWith(`${ano}-`)).map((l) => feriado(l.data, l.nome, 'local', l.id))]));
  });
  await page.route('**/api/trabalho/feriados/locais**', (r) => {
    const m = r.request().method();
    pedidos.locais.push(`${m} ${r.request().postData() ?? ''}`.trim());
    if (m === 'POST') {
      const novo = { id: 20, ...JSON.parse(r.request().postData()!) };
      if (novo.nome === 'Duplicado') return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ mensagem: 'Esse feriado já está cadastrado.' }) });
      locais = [...locais, novo];
      return r.fulfill({ ...json(novo), status: 201 });
    }
    if (m === 'DELETE') { locais = locais.filter((l) => !r.request().url().endsWith(`/${l.id}`)); return r.fulfill({ status: 204 }); }
    return r.fulfill(json(locais));
  });
  return pedidos;
}

test('Trabalho › Férias: períodos, a conta, 30 × vender 10 e agendar', async ({ page }) => {
  const pedidos: string[] = [];
  await ligarDatas(page);
  await page.route('**/api/modulos', (r) => r.fulfill(json([trabalho])));
  await page.route('**/api/trabalho/empregos', (r) => r.fulfill(json([emprego])));
  await page.route('**/api/trabalho/empregos/1/ferias', (r) => {
    pedidos.push(`${r.request().method()} ${r.request().postData() ?? ''}`.trim());
    if (r.request().method() === 'POST') {
      const agendado = { ...periodos[1], diasAgendados: 20, diasVendidos: 10, saldo: 0,
        agendamentos: [{ id: 7, inicio: '2026-12-01', dias: 20, diasVendidos: 10, adiantarDecimo: false, calculo: conta(20, 10, 7329.37) }] };
      return r.fulfill(json([periodos[0], agendado, periodos[2]]));
    }
    return r.fulfill(json(periodos));
  });
  await page.route('**/api/trabalho/empregos/1/ferias/simular**', (r) => {
    const q = new URL(r.request().url()).searchParams;
    pedidos.push(`simular ${q.get('periodo')} ${q.get('dias')} ${q.get('vendidos')}`);
    return r.fulfill(json(q.get('dias') === '30' ? conta(30, 0, 6040.64) : conta(20, 10, 7329.37)));
  });

  await page.goto('/trabalho/ferias');
  const lista = page.locator('section', { has: page.getByRole('heading', { name: 'Períodos' }) });
  await expect(lista.locator('.periodo')).toHaveCount(3);
  await expect(lista.locator('.periodo').first()).toContainText('Vencida');
  await expect(lista).toContainText('a empresa paga essas férias em dobro');
  await expect(lista.locator('.periodo').nth(2)).toContainText('Em aquisição');

  const agendar = page.locator('section', { has: page.getByRole('heading', { name: 'Agendar', exact: true }) });
  await agendar.getByLabel('Começa em').fill('01/12/2026');
  await agendar.getByRole('button', { name: 'Comparar 30 dias × vender 10' }).click();
  await expect(agendar.locator('.comparacao')).toContainText('R$ 6.040,64');
  await expect(agendar.locator('.comparacao')).toContainText('R$ 7.329,37');
  await expect(agendar.locator('.comparacao')).toContainText('R$ 1.288,73 a mais');

  await agendar.getByLabel('Dias de férias').fill('20');
  await agendar.getByLabel('Dias vendidos').fill('10');
  await agendar.getByRole('button', { name: 'Ver a conta' }).click();
  await expect(agendar.locator('.conta')).toContainText('Cai na conta até 29/11');
  // A simulação vai com o período escolhido, para a dobra sair como no agendado (revisão do #701).
  expect(pedidos.filter((p) => p.startsWith('simular'))).toEqual(['simular 2024-03-11 30 0', 'simular 2024-03-11 20 10', 'simular 2024-03-11 20 10']);

  const pasta = process.env['FOTOS_PASTA'];
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    await page.screenshot({ path: join(pasta, `trabalho-ferias-${test.info().project.name}.png`), fullPage: true });
  }

  await agendar.getByRole('button', { name: 'Agendar', exact: true }).click();
  await expect(page.getByText('Férias agendadas.')).toBeVisible();
  expect(pedidos.find((p) => p.startsWith('POST'))).toBe(
    'POST {"periodoInicio":"2024-03-11","inicio":"2026-12-01","dias":20,"diasVendidos":10,"adiantarDecimo":false}');
  await expect(lista.locator('.periodo').nth(1)).toContainText('Recebe R$ 7.329,37 até 29/11');
});

/** #851 (ADR 0065): Trabalho › Férias, melhores datas. A lista, o calendário (teclado e legenda) e "Agendar" que só preenche. */
test.describe('Trabalho › Férias: melhores datas', () => {
  async function abrir(page: Page, locais: object[] = []) {
    const pedidos = await ligarDatas(page, locais);
    await page.route('**/api/modulos', (r) => r.fulfill(json([trabalho])));
    await page.route('**/api/trabalho/empregos', (r) => r.fulfill(json([emprego])));
    await page.route('**/api/trabalho/empregos/1/ferias', (r) => r.fulfill(json(periodos)));
    await page.goto('/trabalho/ferias');
    const secao = page.locator('section', { has: page.getByRole('heading', { name: 'Melhores datas' }) });
    await expect(secao.locator('.md-lista li')).toHaveCount(2);
    return { pedidos, secao };
  }

  async function foto(page: Page, nome: string, so?: import('@playwright/test').Locator) {
    const pasta = process.env['FOTOS_PASTA'];
    if (!pasta) return;
    mkdirSync(pasta, { recursive: true });
    for (const tema of ['claro', 'escuro'] as const) {
      await page.emulateMedia({ colorScheme: tema === 'escuro' ? 'dark' : 'light' });
      const arquivo = join(pasta, `trabalho-ferias-${nome}-${tema}-${test.info().project.name}.png`);
      if (so) await so.screenshot({ path: arquivo }); else await page.screenshot({ path: arquivo, fullPage: true });
    }
  }

  test('a lista, o calendário com a opção marcada e a legenda em texto', async ({ page }) => {
    const { pedidos, secao } = await abrir(page);
    expect(pedidos.recomendacoes).toEqual(['30']); // o tamanho já vem com o saldo inteiro
    const primeira = secao.locator('.md-lista li').first();
    await expect(primeira).toContainText('10 dias de férias → 13 de folga (20/11 a 02/12), emenda o feriado de 20/11 (Consciência Negra)');
    await expect(primeira).toContainText('Férias de seg 23/11 a qua 02/12');
    await expect(primeira.locator('.md-opcao')).toHaveAttribute('aria-pressed', 'true');
    await expect(secao.locator('.cal-topo strong')).toHaveText('novembro de 2026');
    // A folga emendada e as férias da opção aparecem no nome do dia, em texto, e a legenda os explica.
    await expect(secao.getByRole('gridcell', { name: /20 de novembro de 2026, feriado nacional: Consciência Negra, folga emendada/ })).toBeVisible();
    await expect(secao.getByRole('gridcell', { name: /25 de novembro de 2026, férias da opção escolhida/ })).toBeVisible();
    await expect(secao.getByRole('list', { name: 'Legenda do calendário' })).toContainText('feriado local, o que você cadastrou');
    await expect(secao.locator('.cal-feriados')).toContainText('20/11 (sexta) Consciência Negra, feriado nacional');
    await foto(page, 'melhores-datas');
    await foto(page, 'secao', secao);

    // A segunda opção leva o calendário ao mês dela.
    await secao.locator('.md-lista li').nth(1).locator('.md-opcao').click();
    await expect(secao.locator('.cal-topo strong')).toHaveText('dezembro de 2026');
    await expect(secao.getByRole('gridcell', { name: /14 de dezembro de 2026, férias da opção escolhida/ })).toBeVisible();
    await expect(secao.getByRole('gridcell', { name: /25 de dezembro de 2026, feriado nacional: Natal/ })).toBeVisible();
    await foto(page, 'segunda-opcao');
  });

  test('o filtro de tamanho pede só aquele tamanho', async ({ page }) => {
    const { pedidos, secao } = await abrir(page);
    await secao.getByLabel('Dias de férias').selectOption({ label: '14 dias' });
    await expect(secao.locator('.md-resumo')).toContainText('para 14 dias');
    expect(pedidos.recomendacoes).toEqual(['30', '14']);
  });

  test('o calendário anda pelo teclado: setas, mudança de mês e Home/End', async ({ page }) => {
    const { secao } = await abrir(page);
    const dia = (nome: RegExp) => secao.getByRole('gridcell', { name: nome });
    await dia(/, 23 de novembro de 2026/).focus();
    await page.keyboard.press('ArrowRight');
    await expect(dia(/, 24 de novembro de 2026/)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(dia(/, 1 de dezembro de 2026/)).toBeFocused();
    await expect(secao.locator('.cal-topo strong')).toHaveText('dezembro de 2026');
    await page.keyboard.press('Home');
    await expect(dia(/, 29 de novembro de 2026/)).toBeFocused();
    await expect(secao.locator('.cal-topo strong')).toHaveText('novembro de 2026');
    await page.keyboard.press('PageDown');
    await expect(secao.locator('.cal-topo strong')).toHaveText('dezembro de 2026');
    await expect(dia(/, 29 de dezembro de 2026/)).toBeFocused();
  });

  test('"Agendar" preenche o formulário e não grava; quem grava é o botão dele', async ({ page }) => {
    const { secao } = await abrir(page);
    const posts: string[] = [];
    await page.route('**/api/trabalho/empregos/1/ferias', (r) => {
      if (r.request().method() === 'POST') posts.push(r.request().postData() ?? '');
      return r.fulfill(json(periodos));
    });
    await secao.locator('.md-lista li').nth(1).getByRole('button', { name: /^Agendar/ }).click();
    const form = page.locator('section', { has: page.getByRole('heading', { name: 'Agendar', exact: true }) });
    await expect(form.getByLabel('Começa em')).toHaveValue('14/12/2026');
    await expect(form.getByLabel('Dias de férias')).toHaveValue('10');
    await expect(page.getByText('Formulário preenchido: 10 dias a partir de 14/12/2026.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Agendar', exact: true })).toBeFocused();
    expect(posts).toEqual([]);
    await form.getByRole('button', { name: 'Agendar', exact: true }).click();
    await expect(page.getByText('Férias agendadas.')).toBeVisible();
    expect(JSON.parse(posts[0])).toMatchObject({ inicio: '2026-12-14', dias: 10 });
  });

  test('feriados locais: cadastrar, o erro em texto e apagar', async ({ page, problemas }) => {
    problemas.ignorar('status of 400'); // o "já cadastrado" de propósito
    const { pedidos } = await abrir(page, [{ id: 7, data: '2026-12-08', nome: 'Aniversário da cidade', repeteTodoAno: true }]);
    const secao = page.locator('section', { has: page.getByRole('heading', { name: 'Feriados locais' }) });
    await expect(secao.locator('.fl-lista')).toContainText('08/12/2026 Aniversário da cidade (todo ano)');
    await secao.getByLabel('Data', { exact: true }).fill('15/12/2026');
    await secao.getByLabel('Nome', { exact: true }).fill('Duplicado');
    await secao.getByRole('button', { name: 'Adicionar o feriado' }).click();
    await expect(secao.getByRole('alert')).toHaveText('Esse feriado já está cadastrado.');
    await secao.getByLabel('Nome', { exact: true }).fill('Padroeiro');
    await secao.getByRole('button', { name: 'Adicionar o feriado' }).click();
    await expect(secao.locator('.fl-lista')).toContainText('15/12/2026 Padroeiro (todo ano)');
    expect(pedidos.locais.filter((p) => p.startsWith('POST')).pop()).toBe('POST {"data":"2026-12-15","nome":"Padroeiro","repeteTodoAno":true}');
    await foto(page, 'feriados-locais');

    await secao.getByRole('button', { name: 'Apagar o feriado Aniversário da cidade' }).click();
    await page.getByRole('alertdialog', { name: 'Apagar feriado' }).getByRole('button', { name: 'Apagar' }).click();
    await expect(secao.locator('.fl-lista')).not.toContainText('Aniversário da cidade');
    expect(pedidos.locais).toContain('DELETE');
  });

  /** #857: os três botões do fim do formulário "Agendar" não quebram o texto; no celular, ficam um embaixo do outro, com espaço de toque. */
  test('os botões do formulário Agendar cabem sem quebrar o texto', async ({ page, isMobile }) => {
    await abrir(page);
    const form = page.locator('section', { has: page.getByRole('heading', { name: 'Agendar', exact: true }) });
    const campo = form.getByLabel('Começa em');
    for (const preenchido of [false, true]) {
      await campo.fill(preenchido ? '01/12/2026' : '');
      await foto(page, preenchido ? 'botoes-agendar' : 'botoes-agendar-vazio', form);
      const caixas = [];
      for (const nome of ['Ver a conta', /^Comparar/, 'Agendar']) {
        const botao = form.getByRole('button', { name: nome, exact: typeof nome === 'string' });
        // Uma linha de texto só: o Range devolve um retângulo por linha.
        const linhas = await botao.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getClientRects().length; });
        expect(linhas, `o texto de "${nome}" quebrou em ${linhas} linhas`).toBe(1);
        const caixa = (await botao.boundingBox())!;
        expect(caixa.height, `alvo de "${nome}"`).toBeGreaterThanOrEqual(24);
        caixas.push(caixa);
      }
      // No celular, um embaixo do outro, na largura toda (WCAG 2.5.8: alvo de 24 px e espaço entre eles).
      if (isMobile) {
        for (let i = 1; i < caixas.length; i++) expect(caixas[i].y - (caixas[i - 1].y + caixas[i - 1].height)).toBeGreaterThanOrEqual(8);
        expect(new Set(caixas.map((c) => Math.round(c.width))).size, 'larguras diferentes').toBe(1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'a tela rola para o lado').toBeLessThanOrEqual(1);
    }
  });

  test('sem rolagem para o lado e com alvos que cabem no toque', async ({ page, isMobile }) => {
    await abrir(page);
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sobra, 'a tela rola para o lado').toBeLessThanOrEqual(1);
    const celula = await page.getByRole('gridcell', { name: /, 23 de novembro de 2026/ }).boundingBox();
    expect(celula!.width).toBeGreaterThanOrEqual(isMobile ? 30 : 40);
    expect(celula!.height).toBeGreaterThanOrEqual(44);
  });
});
