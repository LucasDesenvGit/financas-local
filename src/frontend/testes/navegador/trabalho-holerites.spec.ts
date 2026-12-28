import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './base';

/**
 * #211 (ADR 0065): Trabalho › Holerites (API falsa, dados fictícios). A lista dos meses, o holerite com os lançamentos,
 * "Salvar e calcular" manda o que vale para cada tipo, e "Fechar o mês" congela (só depois de salvar).
 */
const trabalho = { id: 'trabalho', nome: 'Trabalho', descricao: 'Salário e holerite.', acessaInternet: false, destinos: [], ligado: true };
const emprego = { id: 1, empregador: 'Empresa Fictícia Ltda', cnpj: null, admissao: '2024-03-11', saida: null, regime: 1,
  jornadaMensalHoras: 220, dependentes: 0, contaId: null, contaNome: null, salarios: [{ id: 1, inicio: '2024-03-01', salarioBruto: 5500 }] };
const calculo = { mes: '2026-10-01', salarioContratual: 5500, diasTrabalhados: 30, valorHora: 25, baseInss: 6045.37, fgtsDoMes: 483.63,
  semEncargos: false, inss: null, irrf: null, totalProventos: 7045.37, totalDescontos: 1992.24, liquido: 5053.13,
  proventos: [{ tipo: 0, descricao: 'Salário', referencia: '30 dias', valor: 5500 },
    { tipo: 1, descricao: 'Horas extras', referencia: '10 h a 50%', valor: 375 },
    { tipo: 2, descricao: 'Adicional noturno', referencia: '20 h a 20%', valor: 100 },
    { tipo: 3, descricao: 'PLR', referencia: '', valor: 1000 },
    { tipo: 4, descricao: 'DSR sobre horas extras e adicional noturno', referencia: '÷ 27 dias úteis × 4 de descanso', valor: 70.37 }],
  descontos: [{ tipo: 20, descricao: 'INSS', referencia: '', valor: 647.87 }, { tipo: 21, descricao: 'IRRF', referencia: '', valor: 264.37 },
    { tipo: 10, descricao: 'Vale-transporte', referencia: '6% do salário (o limite)', valor: 330 },
    { tipo: 12, descricao: 'Plano de saúde', referencia: '', valor: 250 },
    { tipo: 13, descricao: 'Pensão alimentícia', referencia: '', valor: 500 }] };
const lancamentos = [
  { id: 1, tipo: 1, descricao: '', quantidade: 10, percentual: 50, valor: null, incideInss: true, incideIrrf: true, deduzIrrf: false, recorrente: false },
  { id: 2, tipo: 12, descricao: '', quantidade: null, percentual: null, valor: 250, incideInss: false, incideIrrf: false, deduzIrrf: false, recorrente: true }];
const holerite = { id: 5, empregoId: 1, mes: '2026-10-01', situacao: 1, diasUteis: 27, diasDescanso: 4, fechadoEm: null,
  lancamentos, calculo, aviso: null };

test('Trabalho › Holerites: o mês, os lançamentos e fechar', async ({ page }) => {
  const pedidos: string[] = [];
  const responder = (corpo: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  await page.route('**/api/modulos', (r) => r.fulfill(responder([trabalho])));
  await page.route('**/api/trabalho/empregos', (r) => r.fulfill(responder([emprego])));
  await page.route('**/api/trabalho/empregos/1/holerites', (r) => r.fulfill(responder([
    { id: 5, mes: '2026-10-01', situacao: 1, totalProventos: 7045.37, totalDescontos: 1992.24, liquido: 5053.13 },
    { id: 4, mes: '2026-09-01', situacao: 2, totalProventos: 5500, totalDescontos: 761.98, liquido: 4738.02 }])));
  await page.route('**/api/trabalho/holerites/5', (r) => {
    pedidos.push(`${r.request().method()} ${r.request().postData() ?? ''}`.trim());
    return r.fulfill(responder(holerite));
  });
  const credito = { id: 31, data: '2026-11-05', descricao: 'CREDITO FOLHA', contaId: 1, conta: 'Conta salário', valor: 5053.13, livre: 5053.13 };
  await page.route('**/api/trabalho/holerites/5/recebimentos', (r) => {
    if (r.request().method() === 'POST') {
      pedidos.push(`ligar ${r.request().postData()}`);
      return r.fulfill(responder({ liquido: 5053.13, adiantamento: null, esperado: 5053.13, recebido: 5053.13, diferenca: 0, sugestoes: [], outros: [],
        recebimentos: [{ ...credito, livre: 0, valorLigado: 5053.13 }] }));
    }
    return r.fulfill(responder({ liquido: 5053.13, adiantamento: null, esperado: 5053.13, recebido: 0, diferenca: -5053.13, recebimentos: [], outros: [],
      sugestoes: [{ ...credito, motivos: ['Valor perto do líquido do holerite', 'O banco marcou como salário'] }] }));
  });
  await page.route('**/api/trabalho/holerites/5/fechar', (r) => {
    pedidos.push('fechar');
    return r.fulfill(responder({ ...holerite, situacao: 2, fechadoEm: '2026-11-13T23:00:00' }));
  });

  await page.goto('/trabalho/holerites?holerite=5');
  await expect(page.getByRole('heading', { name: 'Holerites', level: 1 })).toBeVisible();
  const lista = page.locator('section', { has: page.getByRole('heading', { name: 'Empresa Fictícia Ltda' }) });
  await expect(lista.getByRole('button', { name: /outubro de 2026/ })).toHaveAttribute('aria-current', 'true');
  await expect(lista).toContainText('setembro de 2026');
  const holeriteBloco = page.locator('section', { has: page.getByRole('heading', { name: /outubro de 2026 Aberto/ }) });
  await expect(holeriteBloco.locator('table')).toContainText('DSR sobre horas extras e adicional noturno');
  await expect(holeriteBloco.locator('tfoot')).toContainText('R$ 5.053,13');
  await expect(holeriteBloco).toContainText('FGTS do mês');

  const pasta = process.env['FOTOS_PASTA'];
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    await page.screenshot({ path: join(pasta, `trabalho-holerites-${test.info().project.name}.png`), fullPage: true });
  }

  // #212: o crédito sugerido, com o motivo, e ligar.
  const recebido = page.locator('section.recebimento');
  await expect(recebido).toContainText('Valor perto do líquido do holerite · O banco marcou como salário');
  await recebido.getByRole('button', { name: /^Ligar/ }).click();
  await expect(recebido).toContainText('Recebido igual ao líquido estimado.');
  expect(pedidos).toContain('ligar {"transacaoId":31,"valor":null}');

  // Mexeu: "Fechar o mês" espera o salvar.
  await holeriteBloco.getByRole('button', { name: '+ Lançamento' }).click();
  await expect(holeriteBloco.getByRole('button', { name: 'Fechar o mês' })).toBeDisabled();
  const novo = holeriteBloco.locator('fieldset.lancamento').nth(2);
  await novo.getByLabel('Tipo').selectOption({ label: 'Outro provento (bônus, PLR, comissão…)' });
  await novo.getByLabel('Descrição (opcional)').fill('Bônus');
  await novo.getByLabel('Valor').fill('800');
  await holeriteBloco.getByRole('button', { name: 'Salvar e calcular' }).click();
  await expect(page.getByText('Holerite calculado.')).toBeVisible();
  const enviado = JSON.parse(pedidos.find((p) => p.startsWith('PUT'))!.slice(4));
  expect(enviado.lancamentos[2]).toEqual({ tipo: 3, descricao: 'Bônus', quantidade: null, percentual: null, valor: 800,
    incideInss: true, incideIrrf: true, deduzIrrf: false, recorrente: false });
  expect(enviado.diasUteis).toBe(27);

  await holeriteBloco.getByRole('button', { name: 'Fechar o mês' }).click();
  await expect(page.getByText('Holerite de outubro de 2026 fechado: os números ficam como estão.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reabrir' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Salvar e calcular' })).toHaveCount(0);
});

test('Trabalho › Holerites: sem emprego, leva ao Salário', async ({ page }) => {
  await page.route('**/api/modulos', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([trabalho]) }));
  await page.route('**/api/trabalho/empregos', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('/trabalho/holerites');
  await expect(page.getByRole('link', { name: 'Trabalho › Salário' })).toHaveAttribute('href', '/trabalho/salario');
});

/**
 * #228 (ADR 0068): "Ler holerite em PDF". O PDF com senha pede a senha; a prévia mostra cada linha com o tipo, a
 * situação e a prova real; trocar o tipo refaz a prova; "Confirmar e gravar" manda o que a pessoa deixou, e o aviso
 * traz "Desfazer". Dados e PDF fictícios (a leitura de verdade é testada no Go).
 */
test('Trabalho › Holerites: ler o holerite em PDF', async ({ page, problemas }) => {
  problemas.ignorar('status of 400'); // o PDF com senha responde 400 de propósito
  const pedidos: string[] = [];
  const responder = (corpo: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(corpo) });
  const rubrica = (codigo: string, descricao: string, valor: number, provento: boolean, tipo: number, como = 'dicionario') =>
    ({ codigo, descricao, referencia: '', valor, provento, trecho: `${codigo} ${descricao} ${valor}`, tipo, como });
  const previa = { empregador: 'EMPRESA FICTÍCIA DE TESTES LTDA', cnpj: '12345678000195', mes: '2026-09-01',
    rubricas: [rubrica('001', 'SALARIO', 5000, true, 0), rubrica('998', 'INSS', 501.51, false, 20),
      rubrica('610', 'Seguro de Vida', 12.5, false, 14, 'desconhecida')],
    totalVencimentos: 5000, totalDescontos: 514.01, liquido: 4485.99, salarioBase: 5000, baseInss: 5000, baseFgts: 5000,
    fgtsDoMes: 400, baseIrrf: null, provas: [], existente: null,
    comparacoes: [{ descricao: 'INSS', lido: 501.51, calculado: 501.51, diferenca: 0 }, { descricao: 'IRRF', lido: 0, calculado: 0, diferenca: 0 },
      { descricao: 'Líquido', lido: 4485.99, calculado: 4498.49, diferenca: -12.5 }],
    avisos: ['Este emprego não tem CNPJ cadastrado; o do PDF é 12.345.678/0001-95 (EMPRESA FICTÍCIA DE TESTES LTDA).'] };
  const gravado = { ...holerite, id: 9, mes: '2026-09-01', situacao: 2, origem: 2, fechadoEm: '2026-11-14T10:00:00', lancamentos: [],
    calculo: { ...calculo, mes: '2026-09-01', liquido: 4485.99, adiantamento: 2000 } };
  await page.route('**/api/modulos', (r) => r.fulfill(responder([trabalho])));
  await page.route('**/api/trabalho/empregos', (r) => r.fulfill(responder([emprego])));
  await page.route('**/api/trabalho/empregos/1/holerites', (r) => r.fulfill(responder([])));
  await page.route('**/api/trabalho/empregos/1/holerites/pdf', (r) => {
    const corpo = JSON.parse(r.request().postData()!);
    pedidos.push(`ler ${corpo.senha}`);
    if (!corpo.senha) return r.fulfill(responder({ mensagem: 'O PDF tem senha: digite a senha para abrir.', motivo: 'senha' }, 400));
    expect(atob(corpo.arquivo)).toBe('%PDF-1.4 holerite fictício');
    return r.fulfill(responder(previa));
  });
  await page.route('**/api/trabalho/empregos/1/holerites/pdf/confirmar', (r) => {
    pedidos.push(`confirmar ${r.request().postData()}`);
    return r.fulfill(responder({ holerite: gravado, desfazer: 'abc123' }, 201));
  });
  await page.route('**/api/trabalho/empregos/1/holerites/pdf/desfazer/abc123', (r) => {
    pedidos.push('desfazer');
    return r.fulfill({ status: 204 });
  });
  await page.route('**/api/trabalho/holerites/9', (r) => r.fulfill(responder(gravado)));
  await page.route('**/api/trabalho/holerites/9/recebimentos', (r) => r.fulfill(responder({ liquido: 4485.99, adiantamento: null, esperado: 4485.99, recebido: 0, diferenca: -4485.99,
    recebimentos: [], sugestoes: [], outros: [] })));

  await page.goto('/trabalho/holerites');
  await page.getByLabel('Ler holerite em PDF').setInputFiles({ name: 'holerite-setembro.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 holerite fictício', 'latin1') });
  const senha = page.locator('section', { has: page.getByRole('heading', { name: 'O PDF tem senha' }) });
  await senha.getByLabel('Senha de holerite-setembro.pdf').fill('12345678900');
  await senha.getByRole('button', { name: 'Abrir' }).click();

  const bloco = page.locator('section.previa-pdf');
  await expect(bloco.getByRole('heading', { name: 'Prévia do holerite em PDF' })).toBeVisible();
  await expect(bloco).toContainText('Este emprego não tem CNPJ cadastrado');
  const linhas = bloco.locator('table.previa tbody tr');
  await expect(linhas.nth(0)).toContainText('reconhecido');
  await expect(linhas.nth(2)).toContainText('escolha o tipo');
  await expect(linhas.nth(2)).toContainText('No PDF: “610 Seguro de Vida 12.5”');
  const provas = bloco.locator('ul.provas');
  await expect(provas).toContainText('Líquido: R$ 4.485,99 somado, R$ 4.485,99 no PDF: bate com o PDF.');

  const pasta = process.env['FOTOS_PASTA'];
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    await page.screenshot({ path: join(pasta, `trabalho-holerite-pdf-${test.info().project.name}.png`), fullPage: true });
  }

  // Deixar o seguro de fora: a prova diz qual total não bateu e por quanto.
  await linhas.nth(2).getByLabel('Deixar de fora').check();
  await expect(provas).toContainText('Total de descontos: R$ 501,51 somado, R$ 514,01 no PDF: R$ 12,50 a menos que o impresso.');
  await linhas.nth(2).getByLabel('Deixar de fora').uncheck();
  // A desconhecida começa sem tipo: o "Confirmar" espera a escolha (revisão do #706).
  await expect(bloco).toContainText('Escolha o tipo de cada linha marcada “escolha o tipo”, ou deixe a linha de fora.');
  await expect(bloco.getByRole('button', { name: 'Confirmar e gravar' })).toBeDisabled();
  await linhas.nth(2).getByLabel('Tipo de Seguro de Vida').selectOption({ label: 'Plano de saúde' });
  await expect(linhas.nth(2)).toContainText('você escolheu: o site lembra no próximo mês');

  await bloco.getByRole('button', { name: 'Confirmar e gravar' }).click();
  await expect(page.getByText('Holerite de setembro de 2026 gravado, lido do PDF.')).toBeVisible();
  const enviado = JSON.parse(pedidos.find((p) => p.startsWith('confirmar'))!.slice(10));
  expect(enviado.mes).toBe('2026-09-01');
  expect(enviado.rubricas[2]).toEqual({ codigo: '610', descricao: 'Seguro de Vida', referencia: '', valor: 12.5, provento: false, tipo: 12 });
  expect(enviado.fgtsDoMes).toBe(400);
  const aberto = page.locator('section', { has: page.getByRole('heading', { name: /setembro de 2026 Fechado/ }) });
  await expect(aberto.getByText('Lido do PDF', { exact: true })).toBeVisible();
  await expect(aberto.locator('tfoot')).toContainText('Líquido');
  // O adiantamento já caiu na conta: aparece antes do líquido, que é o mês inteiro, e sem o saldo à parte.
  await expect(aberto.locator('tfoot')).toContainText('Adiantamento (já recebido)R$ 2.000,00LíquidoR$ 4.485,99');
  await expect(aberto.locator('tfoot')).not.toContainText('Saldo');

  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('Desfeito: o holerite de setembro de 2026 voltou ao que era antes do PDF.')).toBeVisible();
  expect(pedidos).toEqual(['ler ', 'ler 12345678900', expect.stringMatching(/^confirmar /), 'desfazer']);
});

/**
 * #866: o emprego paga em duas vezes e o PDF não desconta o adiantamento: é o recibo do dia 15. A prévia diz isso e
 * troca "Confirmar e gravar" por "Gravar mesmo assim"; dar o tipo "Adiantamento" a uma linha volta ao normal.
 */
test('Trabalho › Holerites: o recibo do adiantamento (dia 15) não é gravado sem confirmar', async ({ page }) => {
  const responder = (corpo: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(corpo) });
  const previa = { empregador: 'EMPRESA FICTÍCIA DE TESTES LTDA', cnpj: null, mes: '2026-09-01',
    rubricas: [{ codigo: '/B01', descricao: 'Base adiantamento salário', referencia: '0,00', valor: 2000, provento: true,
      trecho: '/B01 0,00 Base adiantamento salário 2.000,00', tipo: 9, como: 'desconhecida' }],
    totalVencimentos: 2000, totalDescontos: null, liquido: 2000, salarioBase: 5000, baseInss: 0, baseFgts: 0, fgtsDoMes: 0,
    baseIrrf: 0, provas: [], existente: null, comparacoes: [], avisos: [] };
  const gravado = { ...holerite, id: 9, mes: '2026-09-01', situacao: 2, origem: 2, fechadoEm: '2026-11-14T10:00:00', lancamentos: [],
    calculo: { ...calculo, mes: '2026-09-01', liquido: 2000 } };
  const enviados: { gravarSemAdiantamento: boolean }[] = [];
  await page.route('**/api/modulos', (r) => r.fulfill(responder([trabalho])));
  await page.route('**/api/trabalho/empregos', (r) => r.fulfill(responder([{ ...emprego, adiantamentoQuinzenal: true }])));
  await page.route('**/api/trabalho/empregos/1/holerites', (r) => r.fulfill(responder([])));
  await page.route('**/api/trabalho/empregos/1/holerites/pdf', (r) => r.fulfill(responder(previa)));
  await page.route('**/api/trabalho/empregos/1/holerites/pdf/confirmar', (r) => {
    enviados.push(JSON.parse(r.request().postData()!));
    return r.fulfill(responder({ holerite: gravado, desfazer: 'abc123' }, 201));
  });
  await page.route('**/api/trabalho/holerites/9', (r) => r.fulfill(responder(gravado)));
  await page.route('**/api/trabalho/holerites/9/recebimentos', (r) => r.fulfill(responder({ liquido: 2000, recebido: 0, diferenca: -2000,
    recebimentos: [], sugestoes: [], outros: [] })));

  await page.goto('/trabalho/holerites');
  await page.getByLabel('Ler holerite em PDF').setInputFiles({ name: 'adiantamento-setembro.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 recibo fictício', 'latin1') });
  const bloco = page.locator('section.previa-pdf');
  const linha = bloco.locator('table.previa tbody tr').first();
  await linha.getByLabel('Tipo de Base adiantamento salário').selectOption({ label: 'Outro provento' });
  await expect(bloco.getByRole('status').filter({ hasText: 'recibo do adiantamento' }))
    .toContainText('Este parece ser o recibo do adiantamento (o do dia 15): não é gravado.');
  await expect(bloco.getByRole('button', { name: 'Confirmar e gravar' })).toHaveCount(0);

  const pasta = process.env['FOTOS_PASTA'];
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    await page.screenshot({ path: join(pasta, `trabalho-holerite-recibo-${test.info().project.name}.png`), fullPage: true, animations: 'disabled' });
  }

  // O adiantamento numa linha com outro tipo: trocar para "Adiantamento" é o holerite do fim do mês.
  await linha.getByLabel('Tipo de Base adiantamento salário').selectOption({ label: 'Adiantamento' });
  await expect(bloco).not.toContainText('recibo do adiantamento');
  await expect(bloco.getByRole('button', { name: 'Confirmar e gravar' })).toBeVisible();
  await linha.getByLabel('Tipo de Base adiantamento salário').selectOption({ label: 'Outro provento' });

  // O mês sem adiantamento (admissão depois do dia 15, férias): "Gravar mesmo assim" diz à API que a pessoa confirmou.
  await bloco.getByRole('button', { name: 'Gravar mesmo assim' }).click();
  await expect(page.getByText('Holerite de setembro de 2026 gravado, lido do PDF.')).toBeVisible();
  expect(enviados.map((e) => e.gravarSemAdiantamento)).toEqual([true]);
});

// Revisão do #703: o crédito ligado que sumiu na sincronização ou virou débito aparece com o aviso, e dá para desligar.
// #751: o que o banco baixou de valor, abaixo da parte ligada, também.
test('Trabalho › Holerites: crédito que sumiu, virou débito ou mudou de valor', async ({ page }) => {
  const responder = (corpo: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  await page.route('**/api/modulos', (r) => r.fulfill(responder([trabalho])));
  await page.route('**/api/trabalho/empregos', (r) => r.fulfill(responder([emprego])));
  await page.route('**/api/trabalho/empregos/1/holerites', (r) => r.fulfill(responder([])));
  await page.route('**/api/trabalho/holerites/5', (r) => r.fulfill(responder(holerite)));
  const base = { contaId: 1, conta: 'Conta salário', livre: 0 };
  await page.route('**/api/trabalho/holerites/5/recebimentos', (r) => r.fulfill(responder({ liquido: 5053.13, adiantamento: null, esperado: 5053.13, recebido: 3000, diferenca: -2053.13,
    sugestoes: [], outros: [], recebimentos: [
      { ...base, id: 1, data: '2026-11-05', descricao: 'CREDITO', valor: 3000, valorLigado: 3000, sumiu: true, debito: false, valorMudou: false },
      { ...base, id: 2, data: '2026-10-20', descricao: 'ESTORNO', valor: -2000, valorLigado: 2000, sumiu: false, debito: true, valorMudou: false },
      { ...base, id: 3, data: '2026-10-21', descricao: 'PIX', valor: 800, valorLigado: 1000, sumiu: false, debito: false, valorMudou: true }] })));
  await page.goto('/trabalho/holerites?holerite=5');
  const recebido = page.locator('section.recebimento');
  await expect(recebido).toContainText('A transação sumiu na sincronização');
  await expect(recebido).toContainText('Virou débito: não conta como recebido.');
  await expect(recebido).toContainText('O banco mudou o valor desta transação para R$ 800,00, abaixo da parte ligada');
  await expect(recebido.getByRole('button', { name: /^Desligar/ })).toHaveCount(3);
});

/**
 * #766: o PDF do 13º. A prévia diz que é do 13º e pede o ano, a parcela e a data da 1ª, no lugar do mês; "Confirmar e
 * gravar" manda o `decimo` e leva para Trabalho › 13º, sem gravar holerite do mês; o que traz o 13º junto fica no mês.
 */
test('Trabalho › Holerites: o PDF do 13º vai para o 13º, e o que traz o 13º junto fica no mês', async ({ page }) => {
  const pedidos: string[] = [];
  const responder = (corpo: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(corpo) });
  const rubrica = (codigo: string, descricao: string, valor: number, provento: boolean, tipo: number) =>
    ({ codigo, descricao, referencia: '', valor, provento, trecho: `${codigo} ${descricao} ${valor}`, tipo, como: 'dicionario' });
  const base = { empregador: 'EMPRESA FICTÍCIA DE TESTES LTDA', cnpj: '12345678000195', totalVencimentos: 2500, totalDescontos: 0,
    liquido: 2500, salarioBase: 5000, baseInss: null, baseFgts: 2500, fgtsDoMes: 200, baseIrrf: null, provas: [], existente: null };
  const doDecimo = { ...base, mes: '2026-11-01', rubricas: [rubrica('050', '13º SALARIO 1ª PARCELA', 2500, true, 4)],
    comparacoes: [{ descricao: '1ª parcela', lido: 2500, calculado: 2500, diferenca: 0 }],
    decimo: { junto: false, ano: 2026, parcela: 1, em: '2026-11-30' },
    avisos: ['Este é o holerite do 13º salário (1ª parcela): ele vai para Trabalho › 13º, e o holerite de dezembro não muda.'] };
  const junto = { ...base, mes: '2026-12-01', rubricas: [rubrica('001', 'SALARIO', 5000, true, 0), rubrica('050', '13º SALARIO 2ª PARCELA', 2500, true, 4)],
    comparacoes: [], decimo: { junto: true, ano: 2026, parcela: 0, em: null },
    avisos: ['Este holerite traz o 13º junto com o mês; ele fica no holerite do mês, e o FGTS do 13º desse mês não é contado de novo.'] };
  let previa: unknown = doDecimo;
  await page.route('**/api/modulos', (r) => r.fulfill(responder([trabalho])));
  await page.route('**/api/trabalho/empregos', (r) => r.fulfill(responder([emprego])));
  await page.route('**/api/trabalho/empregos/1/holerites', (r) => r.fulfill(responder([])));
  await page.route('**/api/trabalho/empregos/1/holerites/pdf', (r) => r.fulfill(responder(previa)));
  await page.route('**/api/trabalho/empregos/1/holerites/pdf/confirmar', (r) => {
    pedidos.push(r.request().postData()!);
    return r.fulfill(responder({ holerite: null, decimo: null, desfazer: 'dec1' }, 201));
  });
  await page.route('**/api/trabalho/empregos/1/holerites/pdf/desfazer/dec1', (r) => r.fulfill({ status: 204 }));
  await page.route('**/api/trabalho/empregos/1/decimo-terceiro/2026', (r) => r.fulfill(responder({ ano: 2026, avos: 12, salarioBase: 5000,
    mediaVariaveis: 0, total: 5000, liquido: 3900, saida: null, excedente: 0, mesesComHolerite: 0,
    primeira: { valor: 2500, data: '2026-11-30', informada: true, valorInformado: true, dataInformada: true },
    segunda: { valor: 1400, data: '2026-12-20', informada: false, valorInformado: false, dataInformada: false },
    inss: { base: 5000, valor: 500, noTeto: false, parcelas: [], fonte: '' },
    irrf: { rendimento: 5000, deducoesLegais: 500, simplificado: 0, deducaoUsada: 'legal', base: 4500, aliquota: 0.225, parcelaADeduzir: 675, impostoDaTabela: 337, reducaoLei15270: 0, valor: 337, fonte: '' },
    lidoDoPdf: [{ descricao: '1ª parcela', lido: 2500, calculado: 2500, diferenca: 0 }] })));

  await page.goto('/trabalho/holerites');
  const escolher = () => page.getByLabel('Ler holerite em PDF').setInputFiles({ name: 'decimo.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 fictício', 'latin1') });
  await escolher();
  const bloco = page.locator('section.previa-pdf');
  await expect(bloco).toContainText('É o 13º salário: vai para Trabalho › 13º, não para um mês.');
  await expect(bloco).toContainText('Este é o holerite do 13º salário (1ª parcela)');
  await expect(bloco.getByText('Mês do holerite')).toHaveCount(0);
  await expect(bloco.getByLabel('Ano')).toHaveValue('2026');
  await expect(bloco.getByLabel('Recebida em')).toHaveValue('30/11/2026');
  await expect(bloco.getByRole('button', { name: 'Confirmar e gravar' })).toBeEnabled();

  const pasta = process.env['FOTOS_PASTA'];
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    await page.screenshot({ path: join(pasta, `trabalho-holerite-pdf-decimo-${test.info().project.name}.png`), fullPage: true });
  }

  // Sem a data, a 1ª parcela não confirma; na 2ª, a data não vale.
  await bloco.getByLabel('Recebida em').fill('');
  await expect(bloco).toContainText('Informe quando a 1ª parcela veio, em 2026.');
  await expect(bloco.getByRole('button', { name: 'Confirmar e gravar' })).toBeDisabled();
  await bloco.getByLabel('Parcela do 13º').selectOption({ label: '2ª parcela' });
  await expect(bloco.getByLabel('Recebida em')).toHaveCount(0);
  await bloco.getByLabel('Parcela do 13º').selectOption({ label: '1ª parcela' });
  await bloco.getByLabel('Recebida em').fill('28/11/2026');

  await bloco.getByRole('button', { name: 'Confirmar e gravar' }).click();
  await expect(page).toHaveURL(/\/trabalho\/decimo-terceiro\?ano=2026/);
  const enviado = JSON.parse(pedidos[0]);
  expect(enviado.decimo).toEqual({ ano: 2026, parcela: 1, em: '2026-11-28' });
  const lido = page.locator('section', { has: page.getByRole('heading', { name: 'Lido do PDF × calculado' }) });
  await expect(lido).toContainText('1ª parcela');
  await expect(lido).toContainText('R$ 2.500,00');

  // O que traz o 13º junto fica no mês: a prévia tem o mês, e não o ano e a parcela.
  previa = junto;
  await page.goto('/trabalho/holerites');
  await escolher();
  await expect(bloco).toContainText('Este holerite traz o 13º junto com o mês; ele fica no holerite do mês');
  await expect(bloco.getByText('Mês do holerite')).toBeVisible();
  await expect(bloco.getByText('É o 13º salário')).toHaveCount(0);
});

// #768: o holerite que desconta o adiantamento: o esperado em partes, e os dois créditos explicados (adiantamento e saldo).
test('Trabalho › Holerites: recebido com o adiantamento descontado', async ({ page }) => {
  const responder = (corpo: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  await page.route('**/api/modulos', (r) => r.fulfill(responder([trabalho])));
  await page.route('**/api/trabalho/empregos', (r) => r.fulfill(responder([emprego])));
  await page.route('**/api/trabalho/empregos/1/holerites', (r) => r.fulfill(responder([])));
  await page.route('**/api/trabalho/holerites/5', (r) => r.fulfill(responder(holerite)));
  const base = { contaId: 1, conta: 'Conta salário' };
  await page.route('**/api/trabalho/holerites/5/recebimentos', (r) => r.fulfill(responder({ liquido: 3723.75, adiantamento: 3200, esperado: 6923.75,
    recebido: 3200, diferenca: -3723.75, outros: [],
    recebimentos: [{ ...base, id: 1, data: '2026-10-15', descricao: 'ADIANTAMENTO', valor: 3200, livre: 0, valorLigado: 3200, sumiu: false,
      debito: false, valorMudou: false }],
    sugestoes: [{ ...base, id: 31, data: '2026-10-30', descricao: 'SALARIO', valor: 3723.75, livre: 3723.75,
      motivos: ['Parece o saldo (o líquido do holerite)'] }] })));
  await page.goto('/trabalho/holerites?holerite=5');
  const recebido = page.locator('section.recebimento');
  await expect(recebido).toContainText(/Esperado: adiantamento R\$\s3\.200,00 \+ saldo R\$\s3\.723,75 = R\$\s6\.923,75/);
  await expect(recebido).toContainText('Parece o saldo (o líquido do holerite)');
  await expect(recebido).toContainText('ADIANTAMENTO (Conta salário)'); // o nome da conta separado da descrição
  await expect(recebido).toContainText(/Faltam R\$\s3\.723,75 para o esperado/);
  await expect(recebido).toContainText(/Recebido: R\$\s3\.200,00 de R\$\s6\.923,75 esperados/);
  const pasta = process.env['FOTOS_PASTA'];
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    await recebido.screenshot({ path: join(pasta, `trabalho-recebido-adiantamento-${test.info().project.name}.png`) });
  }
});

// #966: na janela do print do Manual, a coluna da lista fica no mínimo dela, e o seletor do mês passava da borda do card.
test('Trabalho › Holerites: o seletor do mês cabe no card na janela estreita', async ({ page }) => {
  const responder = (corpo: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  await page.route('**/api/modulos', (r) => r.fulfill(responder([trabalho])));
  await page.route('**/api/trabalho/empregos', (r) => r.fulfill(responder([emprego])));
  await page.route('**/api/trabalho/empregos/1/holerites', (r) => r.fulfill(responder([])));
  await page.setViewportSize({ width: 1012, height: 900 });
  await page.goto('/trabalho/holerites');
  const card = page.locator('section', { has: page.getByRole('heading', { name: emprego.empregador }) });
  const seletor = card.getByRole('group', { name: 'Selecionar mês' });
  await expect(seletor).toBeVisible();
  // A borda de dentro do card (sem o respiro), contra a borda direita do seletor.
  const sobra = async () => {
    const limite = await card.evaluate((e) => e.getBoundingClientRect().right - parseFloat(getComputedStyle(e).paddingRight));
    const caixa = (await seletor.boundingBox())!;
    return caixa.x + caixa.width - limite;
  };
  expect(await sobra()).toBeLessThanOrEqual(0.5);
  // O quadro de meses, mais largo que a caixa, abre dentro da janela e sem passar da borda esquerda do card.
  await seletor.getByRole('button', { name: /escolher outro mês/ }).click();
  const quadro = (await page.getByRole('dialog', { name: 'Escolher mês e ano' }).boundingBox())!;
  expect(quadro.x).toBeGreaterThanOrEqual((await card.boundingBox())!.x);
  expect(quadro.x + quadro.width).toBeLessThanOrEqual(1012);
});
