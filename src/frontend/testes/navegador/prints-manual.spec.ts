import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Locator, Page } from '@playwright/test';
import { DATA_DOS_PRINTS } from './api-falsa';
import { expect, test } from './base';

/**
 * Prints do Manual (#752, ADR 0071). Só roda pelo `npm run prints:manual` (PRINTS_MANUAL=1): para cada linha da tabela
 * abaixo, abre a rota com a API falsa e a data fixa, corta o trecho e guarda `<id>-claro.webp` e `<id>-escuro.webp`
 * em public/imagens/manual/, mais a largura e a altura de cada id em src/app/paginas/manual/prints-manual.ts.
 * O trecho tem a largura da coluna do Manual (viewport estreito de computador: o menu continua na tela), em escala 1,
 * e o WebP sai do próprio Chromium (canvas.toBlob). Print novo: uma linha aqui e `print: { id, alt }` na seção.
 */
interface Print {
  id: string;
  rota: string;
  /** Cliques e esperas antes do print (abrir uma janela, escolher uma aba). */
  preparo?: (p: Page) => Promise<void>;
  /** Começa no topo deste elemento, na largura da página (sem ele, no topo da página, abaixo da barra de cima). */
  de?: (p: Page) => Locator;
  /** A janela inteira do navegador, da esquerda (menu e barra de cima incluídos). */
  inteira?: boolean;
  /** O print é só esta janela aberta (recorte justo no elemento). */
  janela?: boolean;
  /** Altura máxima do corte, em px (padrão 480). */
  altura?: number;
  /** Largura da janela do navegador, em px (padrão 1012: o menu mais a coluna de 760). */
  viewport?: number;
  /** Largura máxima do corte, em px (padrão 760); tabelas largas pedem `viewport` maior junto. */
  largura?: number;
  /** Respostas a mais da API falsa (caminho exato → JSON, ou um `<svg>` servido como imagem): as telas dos módulos. */
  api?: Record<string, unknown>;
}

const abas = (p: Page) => p.getByRole('tablist').first();
const janela = async (p: Page, botao: string | RegExp) => { await p.getByRole('button', { name: botao }).click(); };

// #197: os módulos ligados, com os dados fictícios dos testes de cada tela (trabalho-*.spec.ts e noticias.spec.ts).
const modulo = (id: string, nome: string) => ({ id, nome, descricao: '', acessaInternet: false, destinos: [], ligado: true });
const emprego = { id: 1, empregador: 'Empresa Fictícia Ltda', cnpj: null, admissao: '2024-03-11', saida: null, regime: 1,
  jornadaMensalHoras: 220, dependentes: 0, contaId: null, contaNome: null, adiantamentoQuinzenal: false, semanaDeTrabalho: 5,
  salarios: [{ id: 2, inicio: '2026-06-01', salarioBruto: 6000 }, { id: 1, inicio: '2024-03-01', salarioBruto: 5000 }] };
const TRABALHO = { '/api/modulos': [modulo('trabalho', 'Trabalho')], '/api/trabalho/empregos': [emprego] };
const inss = { base: 6000, valor: 641.51, noTeto: false, fonte: 'Portaria Interministerial MPS/MF nº 13, de 09/01/2026', parcelas: [
  { de: 0, ate: 1621, aliquota: 0.075, valor: 121.58 }, { de: 1621, ate: 2902.84, aliquota: 0.09, valor: 115.37 },
  { de: 2902.84, ate: 4354.27, aliquota: 0.12, valor: 174.17 }, { de: 4354.27, ate: 6000, aliquota: 0.14, valor: 230.40 }] };
const irrf = { rendimento: 6000, deducoesLegais: 641.51, simplificado: 607.2, deducaoUsada: 'legal', base: 5358.49, aliquota: 0.275,
  parcelaADeduzir: 908.73, impostoDaTabela: 564.85, reducaoLei15270: 179.75, valor: 385.10,
  fonte: 'Lei nº 15.191/2025 (tabela mensal) e Lei nº 15.270/2025 (redução até R$ 7.350,00)' };
const holerite = { id: 5, empregoId: 1, mes: '2026-10-01', situacao: 1, diasUteis: 27, diasDescanso: 4, fechadoEm: null, aviso: null,
  lancamentos: [
    { id: 1, tipo: 1, descricao: '', quantidade: 10, percentual: 50, valor: null, incideInss: true, incideIrrf: true, deduzIrrf: false, recorrente: false },
    { id: 2, tipo: 12, descricao: '', quantidade: null, percentual: null, valor: 250, incideInss: false, incideIrrf: false, deduzIrrf: false, recorrente: true }],
  calculo: { mes: '2026-10-01', salarioContratual: 6000, diasTrabalhados: 30, valorHora: 27.27, baseInss: 6409.06, fgtsDoMes: 512.72,
    semEncargos: false, inss: null, irrf: null, totalProventos: 6409.06, totalDescontos: 1687.38, liquido: 4721.68,
    proventos: [{ tipo: 0, descricao: 'Salário', referencia: '30 dias', valor: 6000 },
      { tipo: 1, descricao: 'Horas extras', referencia: '10 h a 50%', valor: 409.06 }],
    descontos: [{ tipo: 20, descricao: 'INSS', referencia: '', valor: 698.71 }, { tipo: 21, descricao: 'IRRF', referencia: '', valor: 378.67 },
      { tipo: 10, descricao: 'Vale-transporte', referencia: '6% do salário (o limite)', valor: 360 },
      { tipo: 12, descricao: 'Plano de saúde', referencia: '', valor: 250 }] } };
const periodo = (inicio: string, fim: string, fimConcessivo: string, completo: boolean) => ({ inicio, fim, fimConcessivo, completo,
  faltas: 0, diasDireito: 30, diasAgendados: 0, diasVendidos: 0, saldo: 30, vencida: false, vencendo: false, agendamentos: [] });
const periodos = [periodo('2025-03-11', '2026-03-10', '2027-03-10', true), periodo('2026-03-11', '2027-03-10', '2028-03-10', false)];
const feriado = (data: string, nome: string) => ({ data, nome, origem: 'nacional', id: null });
const janelaFerias = (inicio: string, fim: string, folgaInicio: string, folgaTotal: number, ganho: number, feriados: unknown[]) =>
  ({ inicio, fim, dias: 10, folgaInicio, folgaFim: fim, folgaTotal, ganho, feriados });
const fgtsMeses = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'].map((m, i) => ({
  mes: `2026-${m}-01`, correcao: i ? 8.4 : 0, deposito: 480, distribuicao: 0, saques: 0, saldo: 7200 + i * 488.4, conferido: m === '10' }));
const rescisao = { tipo: 1, nomeDoTipo: 'Dispensa sem justa causa', aviso: 2, saida: '2026-12-15', dataProjetada: '2027-01-20', diasDeAviso: 36,
  remuneracao: 6000, totalVerbas: 30866.67, totalDescontos: 4275.21, liquido: 26591.46, seguroDesemprego: true,
  verbas: [{ descricao: 'Saldo de salário', referencia: '15 dias', valor: 3000 }, { descricao: 'Aviso prévio indenizado', referencia: '36 dias', valor: 7200 },
    { descricao: '13º proporcional', referencia: '12/12', valor: 6000 }],
  descontos: [{ descricao: 'INSS', referencia: 'sobre o saldo de salário', valor: 248.6 }],
  fgts: { saldo: 10000, depositoRescisao: 1296, percentualMulta: 40, multa: 4518.4, percentualSaque: 100, sacavel: 15814.4, saqueAniversario: false } };
const contrato = (id: number, natureza: number, produto: string, valorContratado: number, saldoDevedor: number, parcela: number,
  total: number, pagas: number, sistemaAmortizacao: string, dataContratacao: string) => ({ id, natureza, produto, modalidade: null,
  modalidadeDescricao: produto, numeroContrato: null, nomeInstituicao: 'Banco Exemplo', moeda: 'BRL', valorContratado, saldoDevedor,
  valorParcela: parcela, parcelaMensal: parcela, parcelasTotal: total, parcelasPagas: pagas, parcelasAVencer: total - pagas,
  parcelasEmAtraso: 0, periodicidade: 'MENSAL', sistemaAmortizacao, taxaJuros: null, periodicidadeTaxa: null, indexador: null, cet: null,
  dataContratacao, dataVencimentoFinal: null, proximoVencimento: '2026-12-10', totalPago: parcela * pagas, ultimoPagamento: '2026-11-10',
  quitado: false, atualizadoEm: '2026-11-15T08:00:00' });
/** Imagem fictícia de uma notícia: um degradê com a cor da fonte (a CSP deixa: vem do próprio site). */
const foto = (cor: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g">` +
  `<stop offset="0" stop-color="${cor}"/><stop offset="1" stop-color="#b5b5c3"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/></svg>`;
const noticia = (fonte: string, fonteNome: string, titulo: string, resumo: string, hora: string, imagem: string | null) => ({ fonte, fonteNome,
  titulo, link: 'https://www.tabnews.com.br/exemplo', publicadaEm: `2026-11-15T${hora}:00`, resumo, imagem });

const PRINTS: Print[] = [
  // O menu, a barra de cima e o começo da página, inteiros: um pouco mais largo que a coluna do Manual (a escala é de CSS).
  { id: 'conhecendo-a-tela', rota: '/painel', viewport: 901, largura: 901, altura: 480, inteira: true },
  { id: 'painel', rota: '/painel' },
  { id: 'visao-anual', rota: '/anual' },
  { id: 'relatorios-tela', rota: '/relatorios' },
  { id: 'projecao', rota: '/projecao' },
  { id: 'tipos-de-conta', rota: '/contas' },
  { id: 'conferir-banco', rota: '/conferir-banco' },
  { id: 'filtros', rota: '/transacoes', altura: 520 },
  { id: 'etiquetas', rota: '/transacoes', viewport: 1100, largura: 848, de: (p) => p.getByRole('table').first() },
  { id: 'modo-edicao', rota: '/transacoes?categoria=sem&editar=1', viewport: 1100, largura: 848, de: (p) => p.getByRole('table').first() },
  { id: 'lancamento-manual', rota: '/transacoes', janela: true, altura: 900,
    preparo: (p) => janela(p, '+ Lançamento') },
  { id: 'criar-categoria', rota: '/categorias', janela: true, altura: 900, preparo: (p) => janela(p, '+ Categoria') },
  { id: 'criar-regra', rota: '/categorias', de: abas, preparo: (p) => p.getByRole('tab', { name: 'Regras automáticas' }).click() },
  { id: 'definir-limites', rota: '/orcamentos', altura: 600 },
  { id: 'criar-meta', rota: '/metas', janela: true, altura: 900, preparo: (p) => janela(p, '+ Nova meta') },
  { id: 'cadastrar-conta', rota: '/contas-a-pagar', janela: true, altura: 900, preparo: (p) => janela(p, '+ Nova conta') },
  { id: 'assinaturas-recorrentes', rota: '/contas-a-pagar?aba=recorrentes', de: abas },
  { id: 'carteira', rota: '/investimentos' },
  { id: 'emprestimos', rota: '/emprestimos', api: { '/api/emprestimos': {
    financiamentos: { natureza: 1, contratosAbertos: 1, contratosQuitados: 0, saldoDevedor: 182400, valorContratado: 240000,
      parcelaMensal: 2350, totalPago: 79900, parcelasEmAtraso: 0 },
    emprestimos: { natureza: 2, contratosAbertos: 1, contratosQuitados: 0, saldoDevedor: 6200, valorContratado: 12000,
      parcelaMensal: 610, totalPago: 7320, parcelasEmAtraso: 0 },
    contratos: [contrato(1, 1, 'Financiamento imobiliário', 240000, 182400, 2350, 360, 34, 'SAC', '2024-01-15'),
      contrato(2, 2, 'Crédito pessoal', 12000, 6200, 610, 24, 12, 'PRICE', '2025-11-05')],
    pagamentosPorMes: [5, 4, 3, 2, 1, 0].map((n) => ({ ano: 2026, mes: 11 - n, financiamentos: 2350, emprestimos: 610 })) } } },
  { id: 'mes-a-mes', rota: '/investimentos?aba=fii', de: (p) => p.getByRole('heading', { name: 'Mês a mês' }) },
  { id: 'oportunidades-fii', rota: '/investimentos?aba=fii', altura: 640, de: (p) => p.getByRole('region', { name: 'Avisos de oportunidade' }),
    preparo: (p) => p.getByRole('button', { name: 'Regras e histórico' }).click() },
  { id: 'reservas', rota: '/investimentos?aba=reservas', viewport: 1100, largura: 848, de: abas },
  { id: 'salario', rota: '/trabalho/salario', api: { ...TRABALHO, '/api/trabalho/empregos/1/estimativa': { mes: '2026-11-01',
    salarioBruto: 6000, vigenciaDe: '2026-06-01', semEncargos: false, liquido: 4973.39, inss, irrf } } },
  { id: 'holerites', rota: '/trabalho/holerites', preparo: (p) => p.getByRole('button', { name: /outubro de 2026/ }).click(), api: { ...TRABALHO, '/api/trabalho/holerites/5': holerite,
    '/api/trabalho/empregos/1/holerites': [
      { id: 5, mes: '2026-10-01', situacao: 1, totalProventos: 6409.06, totalDescontos: 1687.38, liquido: 4721.68 },
      { id: 4, mes: '2026-09-01', situacao: 2, totalProventos: 6000, totalDescontos: 1026.61, liquido: 4973.39 }],
    '/api/trabalho/holerites/5/recebimentos': { liquido: 4721.68, adiantamento: null, esperado: 4721.68, recebido: 4721.68, diferenca: 0,
      sugestoes: [], outros: [], recebimentos: [{ id: 31, data: '2026-11-05', descricao: 'CREDITO FOLHA', contaId: 1, conta: 'Conta Exemplo',
        valor: 4721.68, livre: 0, valorLigado: 4721.68 }] } } },
  { id: 'decimo-terceiro', rota: '/trabalho/decimo-terceiro', api: { ...TRABALHO, '/api/trabalho/empregos/1/decimo-terceiro/2026': {
    ano: 2026, avos: 12, salarioBase: 6000, mediaVariaveis: 0, total: 6000, liquido: 4973.39, saida: null, segundaCalculada: 1973.39,
    recebido: 0, excedente: 0, mesesComHolerite: 12, lidoDoPdf: [], inss, irrf,
    primeira: { valor: 3000, data: '2026-11-30', informada: false, valorInformado: false, dataInformada: false },
    segunda: { valor: 1973.39, data: '2026-12-20', informada: false, valorInformado: false, dataInformada: false } } } },
  { id: 'ferias', rota: '/trabalho/ferias', api: { ...TRABALHO, '/api/trabalho/empregos/1/ferias': periodos,
    '/api/trabalho/empregos/1/ferias/recomendacoes': periodos.map((p) => ({ periodoInicio: p.inicio, fim: p.fim,
      fimConcessivo: p.fimConcessivo, saldo: 30, tamanhos: [{ dias: 10, janelas: [
        janelaFerias('2026-11-23', '2026-12-02', '2026-11-20', 13, 3, [feriado('2026-11-20', 'Consciência Negra')]),
        janelaFerias('2026-12-14', '2026-12-23', '2026-12-12', 12, 2, [])] }] })),
    '/api/trabalho/feriados': [feriado('2026-11-20', 'Consciência Negra'), feriado('2026-12-25', 'Natal')],
    '/api/trabalho/feriados/locais': [] } },
  { id: 'fgts', rota: '/trabalho/fgts', api: { ...TRABALHO, '/api/trabalho/empregos/1/fgts': { saldo: 11595.6, ate: '2026-10-01',
    meses: fgtsMeses, conferencias: [{ data: '2026-11-10', informado: 11600, estimado: 11595.6, diferenca: 4.4, pendente: 0 }],
    lancamentos: [{ id: 1, data: '2026-11-10', tipo: 1, valor: 11600, motivo: null }] } } },
  { id: 'rescisao', rota: '/trabalho/rescisao', preparo: async (p) => {
    await p.getByLabel('Data de saída').fill('15/12/2026');
    await p.getByRole('button', { name: 'Simular', exact: true }).click();
    await p.getByText('Cai na conta').waitFor();
  }, api: { ...TRABALHO, '/api/trabalho/empregos/1/rescisao': { registrada: null },
    '/api/trabalho/empregos/1/rescisao/simular': rescisao } },
  { id: 'noticias', rota: '/noticias', api: { '/api/modulos': [modulo('noticias', 'Notícias')],
    '/api/noticias': { fontes: [{ id: 'g1', nome: 'G1', atualizadoEm: '2026-11-15T11:50:00', erro: null },
      { id: 'bbc', nome: 'BBC News Brasil', atualizadoEm: '2026-11-15T11:50:00', erro: null },
      { id: 'tabnews', nome: 'TabNews', atualizadoEm: '2026-11-15T11:50:00', erro: null }],
    noticias: [
      noticia('g1', 'G1', 'Notícia fictícia: juros do cartão caem pelo terceiro mês', 'Resumo fictício, para mostrar o card com a imagem, o título e o começo do texto da notícia.', '11:30', '/api/noticias/imagens/a'),
      noticia('bbc', 'BBC News Brasil', 'Notícia fictícia: como montar uma reserva de emergência', 'Resumo fictício da BBC, com duas ou três linhas de texto.', '10:45', '/api/noticias/imagens/b'),
      noticia('tabnews', 'TabNews', 'Artigo fictício sobre planilhas e orçamento', 'Resumo fictício do artigo, sem imagem.', '09:20', null)] },
    '/api/noticias/imagens/a': foto('#92c8f0'), '/api/noticias/imagens/b': foto('#f2b880') } },
  { id: 'credenciais', rota: '/configuracoes' },
  { id: 'modulos', rota: '/configuracoes?aba=modulos' },
  { id: 'aparencia', rota: '/configuracoes?aba=aparencia' },
  { id: 'seguranca', rota: '/configuracoes?aba=seguranca' },
  { id: 'acesso-pelo-celular', rota: '/configuracoes?aba=seguranca', de: (p) => p.getByRole('heading', { name: 'Acesso pelo celular' }) },
  { id: 'erros-do-sistema', rota: '/configuracoes?aba=erros' }
];

const ativo = !!process.env['PRINTS_MANUAL'];
const LARGURA = 760;
// Janela bem alta: tudo cabe sem rolar, e o print não usa `fullPage` (que redimensiona a janela e apaga os gráficos).
const ALTURA_DA_JANELA = 2400;
const pastaImagens = join(__dirname, '..', '..', 'public', 'imagens', 'manual');
const arquivoMedidas = join(__dirname, '..', '..', 'src', 'app', 'paginas', 'manual', 'prints-manual.ts');
const medidas: Record<string, { largura: number; altura: number }> = {};

test.skip(!ativo, 'só com `npm run prints:manual`');
test.skip(({ isMobile }) => isMobile, 'só o computador, em escala 1');
test.describe.configure({ mode: 'serial' });
// 1012 = 252 (menu) + 760 (a coluna do Manual): o trecho sai inteiro, sem cortar a tela no meio.
test.use({ viewport: { width: 1012, height: ALTURA_DA_JANELA }, deviceScaleFactor: 1 });

/** PNG do trecho. Página: da posição de `de` (ou do topo) na largura da área de conteúdo, com 16 px de respiro. */
async function recortar(p: Page, print: Print): Promise<Buffer> {
  const altura = print.altura ?? 480;
  const caixa = await p.evaluate(async ({ janela }) => {
    const ret = (r: DOMRect) => ({ x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height });
    if (janela) return ret(document.querySelector('.modal')!.getBoundingClientRect());
    const pagina = document.querySelector('main')!;
    const c = getComputedStyle(pagina);
    const r = ret(pagina.getBoundingClientRect());
    const esq = parseFloat(c.paddingLeft) - 16, dir = parseFloat(c.paddingRight) - 16;
    const cima = parseFloat(c.paddingTop) - 16;
    return { x: r.x + esq, y: r.y + cima, width: r.width - esq - dir, height: r.height - cima };
  }, { janela: !!print.janela });
  let y = caixa.y;
  let x = caixa.x;
  let largura = caixa.width;
  if (print.de) {
    const ponto = await print.de(p).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY }; });
    y = ponto.y - 8;
  }
  if (print.inteira) { x = 0; y = 0; largura = print.viewport!; }
  const clip = { x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), width: Math.round(Math.min(print.largura ?? LARGURA, largura)),
    height: Math.round(Math.min(altura, print.inteira ? altura : print.de ? caixa.y + caixa.height - y : caixa.height)) };
  return p.screenshot({ clip, animations: 'disabled', caret: 'hide' });
}

/** Converte o PNG em WebP no próprio Chromium (ADR 0071: sem ferramenta nova), numa aba sem a CSP do site. */
async function paraWebp(p: Page, png: Buffer): Promise<Buffer> {
  const aba = await p.context().newPage();
  try {
    const base64 = await aba.evaluate(async (origem) => {
      const img = new Image();
      img.src = `data:image/png;base64,${origem}`;
      await img.decode();
      const tela = document.createElement('canvas');
      tela.width = img.width;
      tela.height = img.height;
      tela.getContext('2d')!.drawImage(img, 0, 0);
      const blob = await new Promise<Blob | null>((ok) => tela.toBlob(ok, 'image/webp', 0.8));
      if (!blob) throw new Error('o navegador não gerou WebP');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let texto = '';
      for (let i = 0; i < bytes.length; i += 0x8000) texto += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(texto);
    }, png.toString('base64'));
    return Buffer.from(base64, 'base64');
  } finally {
    await aba.close();
  }
}

for (const print of PRINTS) {
  test(`print do Manual: ${print.id}`, async ({ page }) => {
    mkdirSync(pastaImagens, { recursive: true });
    // O "hoje" do site é sempre o dia fixo, mas o relógio anda: o clock do Playwright congela o Date.now e os
    // gráficos (Chart.js anima pelo Date.now) ou os timers, e o print saía com o gráfico vazio.
    await page.addInitScript((fixo) => {
      const Original = Date;
      const desvio = fixo - Original.now();
      class DataFixa extends Original {
        constructor(...args: unknown[]) { super(...(args.length ? (args as [number]) : [Original.now() + desvio])); }
        static override now() { return Original.now() + desvio; }
      }
      window.Date = DataFixa as DateConstructor;
    }, DATA_DOS_PRINTS.getTime());
    // Registrada depois da API falsa, vale antes dela; o que não está aqui segue para ela.
    if (print.api) {
      await page.route('**/api/**', (r) => {
        const corpo = print.api![new URL(r.request().url()).pathname];
        if (corpo === undefined || r.request().method() !== 'GET') return r.fallback();
        const svg = typeof corpo === 'string' && corpo.startsWith('<svg');
        return r.fulfill({ status: 200, contentType: svg ? 'image/svg+xml' : 'application/json', body: svg ? corpo : JSON.stringify(corpo) });
      });
    }
    for (const tema of ['claro', 'escuro'] as const) {
      await page.emulateMedia({ colorScheme: tema === 'escuro' ? 'dark' : 'light', reducedMotion: 'reduce' });
      await page.setViewportSize({ width: print.viewport ?? 1012, height: ALTURA_DA_JANELA });
      await page.goto(print.rota);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await print.preparo?.(page);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1500); // os gráficos (Chart.js) terminam de desenhar
      const png = await recortar(page, print);
      const largura = png.readUInt32BE(16);
      const altura = png.readUInt32BE(20);
      if (medidas[print.id]) expect({ largura, altura }, `${print.id}: os dois temas têm o mesmo tamanho`).toEqual(medidas[print.id]);
      medidas[print.id] = { largura, altura };
      writeFileSync(join(pastaImagens, `${print.id}-${tema}.webp`), await paraWebp(page, png));
    }
  });
}

// Um arquivo só com as medidas (o <img> precisa de width e height, para a página não pular ao rolar). Com filtro (-g),
// os ids que não rodaram ficam como estavam.
test.afterAll(() => {
  if (!ativo || Object.keys(medidas).length === 0) return;
  const todas: Record<string, { largura: number; altura: number }> = {};
  try {
    for (const m of readFileSync(arquivoMedidas, 'utf8').matchAll(/'([^']+)': \{ largura: (\d+), altura: (\d+) \}/g)) {
      todas[m[1]] = { largura: Number(m[2]), altura: Number(m[3]) };
    }
  } catch { /* primeira vez */ }
  Object.assign(todas, medidas);
  const linhas = Object.keys(todas).sort().map((id) => `  '${id}': { largura: ${todas[id].largura}, altura: ${todas[id].altura} }`);
  writeFileSync(arquivoMedidas, `// Gerado por \`npm run prints:manual\` (testes/navegador/prints-manual.spec.ts): não edite à mão.\n` +
    `// Largura e altura de cada print do Manual, em px (o <img> as usa para a página não pular).\n` +
    `export const MEDIDAS_PRINTS: Record<string, { largura: number; altura: number }> = {\n${linhas.join(',\n')}\n};\n`);
});
