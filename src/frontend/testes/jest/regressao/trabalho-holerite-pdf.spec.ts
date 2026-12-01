import { PreviaHoleritePdf, RubricaLida, TipoLinhaHolerite as T } from '../../../src/app/core/modelos';
import {
  LinhaPrevia, TAMANHO_MAXIMO, escolhaDoDecimo, faltaNoDecimo, TIPOS_LINHA_DESCONTO, TIPOS_LINHA_PROVENTO, ehReciboDoAdiantamento, faltaParaConfirmar,
  linhasDaPrevia, mesDoPdf,
  motivoDaRecusa, paraBase64, paraConfirmar, precisaEscolher, problemaDoArquivo, provasAtuais, situacaoDaLinha, textoDaProva,
  tipoEhProvento
} from '../../../src/app/paginas/trabalho/holerite-pdf';

/** #228 (ADR 0068): as regras do holerite em PDF na tela (a leitura é da API, testada no Go). Dados fictícios. */
const rubrica = (descricao: string, valor: number, provento: boolean, tipo: T, como: RubricaLida['como'] = 'dicionario'): RubricaLida =>
  ({ codigo: '001', descricao, referencia: '', valor, provento, trecho: `001 ${descricao}`, tipo, como });

const previa = (rubricas: RubricaLida[], totais: Partial<PreviaHoleritePdf> = {}): PreviaHoleritePdf => ({
  empregador: 'EMPRESA FICTÍCIA LTDA', cnpj: '12345678000195', mes: '2026-10-01', rubricas, totalVencimentos: 5000.1,
  totalDescontos: 600.3, liquido: 4399.8, salarioBase: 5000, baseInss: 5000.1, baseFgts: null, fgtsDoMes: 400, baseIrrf: null,
  provas: [], comparacoes: [], avisos: [], existente: null, decimo: null, ...totais
});

describe('Trabalho › Holerite em PDF (#228)', () => {
  const p = previa([rubrica('SALARIO', 5000.1, true, T.Salario), rubrica('INSS', 500.1, false, T.Inss),
    rubrica('Seguro de vida', 100.1, false, T.OutroDesconto, 'desconhecida'), rubrica('ASSIST', 0.1, false, T.PlanoDeSaude, 'escolha')]);

  /** As linhas com a desconhecida já escolhida (o tipo que o site sugeria). */
  const escolhidas = (): LinhaPrevia[] => linhasDaPrevia(p).map((l) => (l.tipo === null ? { ...l, tipo: T.OutroDesconto } : l));

  it('a prova real, refeita com o que a pessoa corrigiu, em centavos', () => {
    const linhas = linhasDaPrevia(p);
    // A desconhecida, ainda sem tipo, conta do lado do PDF (o desconto): a prova bate.
    expect(provasAtuais(p, linhas).map((x) => [x.descricao, x.bateu, x.diferenca])).toEqual([
      ['Total de vencimentos', true, 0], ['Total de descontos', true, 0], ['Líquido', true, 0]]);
    expect(provasAtuais(p, escolhidas())).toEqual(provasAtuais(p, linhas));
    // Deixar uma linha de fora e trocar outra de lado: a prova mostra qual total e por quanto.
    const mudadas: LinhaPrevia[] = linhas.map((l, i) => (i === 2 ? { ...l, ignorar: true } : i === 3 ? { ...l, tipo: T.OutroProvento } : l));
    expect(provasAtuais(p, mudadas).map((x) => [x.descricao, x.encontrado, x.diferenca, x.bateu])).toEqual([
      ['Total de vencimentos', 5000.2, 0.1, false], ['Total de descontos', 500.1, -100.2, false], ['Líquido', 4500.1, 100.3, false]]);
    // Sem o valor, a linha não soma; sem o total no PDF, não há prova dele.
    const semValor = linhas.map((l, i) => (i === 0 ? { ...l, valor: null } : l));
    expect(provasAtuais(previa(p.rubricas, { totalVencimentos: null, liquido: null }), semValor)).toEqual([
      { descricao: 'Total de descontos', impresso: 600.3, encontrado: 600.3, diferenca: 0, bateu: true }]);
  });

  it('o texto da prova diz se bate, ou de que lado ficou a diferença', () => {
    const base = { descricao: 'Líquido', impresso: 10, encontrado: 10, diferenca: 0, bateu: true };
    expect(textoDaProva(base)).toBe('bate com o PDF');
    expect(textoDaProva({ ...base, diferenca: 0.5, bateu: false })).toBe('a mais que o impresso');
    expect(textoDaProva({ ...base, diferenca: -0.5, bateu: false })).toBe('a menos que o impresso');
  });

  it('a situação de cada linha, em texto', () => {
    const [salario, , seguro, assist] = linhasDaPrevia(p);
    expect(situacaoDaLinha(salario)).toBe('reconhecido');
    expect(situacaoDaLinha(assist)).toBe('reconhecido pelo que você escolheu antes');
    expect(situacaoDaLinha(seguro)).toBe('escolha o tipo');
    expect(situacaoDaLinha({ ...seguro, tipo: T.PlanoDeSaude })).toBe('você escolheu: o site lembra no próximo mês');
    // Revisão do #706: a desconhecida começa sem tipo; escolher o mesmo que o site sugeria também é escolha.
    expect(seguro.tipo).toBeNull();
    expect(situacaoDaLinha({ ...seguro, tipo: T.OutroDesconto })).toBe('você escolheu: o site lembra no próximo mês');
    expect(precisaEscolher({ ...seguro, tipo: T.OutroDesconto })).toBe(false);
    expect(situacaoDaLinha({ ...salario, ignorar: true })).toBe('fica de fora');
    expect(precisaEscolher(seguro)).toBe(true);
    expect(precisaEscolher({ ...seguro, tipo: T.PlanoDeSaude })).toBe(false);
    expect(precisaEscolher({ ...seguro, ignorar: true })).toBe(false);
    expect(precisaEscolher(salario)).toBe(false);
  });

  it('confirmar pede o mês, uma linha, o tipo da desconhecida e o valor de cada uma', () => {
    const semEscolha = linhasDaPrevia(p);
    expect(faltaParaConfirmar(semEscolha, '2026-10-01')).toBe('Escolha o tipo de cada linha marcada “escolha o tipo”, ou deixe a linha de fora.');
    expect(faltaParaConfirmar(semEscolha.map((l, i) => (i === 2 ? { ...l, ignorar: true } : l)), '2026-10-01')).toBeNull();
    const linhas = escolhidas();
    expect(faltaParaConfirmar(linhas, '2026-10-01')).toBeNull();
    expect(faltaParaConfirmar(linhas, null)).toBe('Escolha o mês do holerite.');
    expect(faltaParaConfirmar(linhas.map((l) => ({ ...l, ignorar: true })), '2026-10-01')).toBe('Deixe pelo menos uma linha no holerite.');
    expect(faltaParaConfirmar(linhas.map((l, i) => (i === 1 ? { ...l, valor: null } : l)), '2026-10-01')).toBe('Cada linha precisa de um valor.');
    expect(faltaParaConfirmar(linhas.map((l, i) => (i === 1 ? { ...l, valor: 0 } : l)), '2026-10-01')).toBe('Cada linha precisa de um valor.');
    // A linha de fora sem valor não atrapalha.
    expect(faltaParaConfirmar(linhas.map((l, i) => (i === 1 ? { ...l, valor: null, ignorar: true } : l)), '2026-10-01')).toBeNull();
  });

  it('o corpo do "Confirmar": só as linhas que ficam, como a pessoa deixou, e o rodapé do PDF', () => {
    const linhas = linhasDaPrevia(p).map((l, i) => (i === 2 ? { ...l, tipo: '12' as unknown as T, valor: 99.9 } : i === 3 ? { ...l, ignorar: true } : l));
    expect(paraConfirmar(p, linhas, '2026-09-01', false)).toEqual({
      mes: '2026-09-01', salarioBase: 5000, baseInss: 5000.1, baseFgts: null, fgtsDoMes: 400, gravarSemAdiantamento: false,
      rubricas: [
        { codigo: '001', descricao: 'SALARIO', referencia: '', valor: 5000.1, provento: true, tipo: T.Salario },
        { codigo: '001', descricao: 'INSS', referencia: '', valor: 500.1, provento: false, tipo: T.Inss },
        { codigo: '001', descricao: 'Seguro de vida', referencia: '', valor: 99.9, provento: false, tipo: T.PlanoDeSaude }]
    });
  });

  it('#866: o recibo do adiantamento (dia 15) é o do emprego que paga em duas vezes, sem linha de adiantamento', () => {
    const linhas = escolhidas();
    expect(ehReciboDoAdiantamento(true, linhas)).toBe(true);
    expect(ehReciboDoAdiantamento(false, linhas)).toBe(false);
    // A pessoa dá o tipo "Adiantamento" a uma linha: é o holerite do fim do mês. Deixada de fora, não conta.
    const comAdiantamento = linhas.map((l, i) => (i === 2 ? { ...l, tipo: T.Adiantamento } : l));
    expect(ehReciboDoAdiantamento(true, comAdiantamento)).toBe(false);
    expect(ehReciboDoAdiantamento(true, comAdiantamento.map((l, i) => (i === 2 ? { ...l, ignorar: true } : l)))).toBe(true);
    // "Gravar mesmo assim" só existe no recibo: o corpo diz que a pessoa confirmou.
    expect(paraConfirmar(p, linhas, '2026-10-01', true).gravarSemAdiantamento).toBe(true);
    expect(paraConfirmar(p, comAdiantamento, '2026-10-01', true).gravarSemAdiantamento).toBe(false);
  });

  it('os tipos da linha, dos dois lados', () => {
    expect(TIPOS_LINHA_PROVENTO.every((t) => tipoEhProvento(t.valor))).toBe(true);
    expect(TIPOS_LINHA_DESCONTO.some((t) => tipoEhProvento(t.valor))).toBe(false);
    expect(tipoEhProvento(T.Dsr)).toBe(true);
    expect(tipoEhProvento(T.ValeTransporte)).toBe(false);
    expect(TIPOS_LINHA_DESCONTO.map((t) => t.valor)).toContain(T.Adiantamento);
  });

  it('o arquivo: base64, o limite e a recusa da API', () => {
    expect(paraBase64(new TextEncoder().encode('%PDF-1.4'))).toBe('JVBERi0xLjQ=');
    const grande = new Uint8Array(0x8000 * 2 + 3).fill(65);
    expect(atob(paraBase64(grande))).toBe('A'.repeat(0x8000 * 2 + 3));
    expect(problemaDoArquivo('a.pdf', TAMANHO_MAXIMO)).toBeNull();
    expect(problemaDoArquivo('a.pdf', TAMANHO_MAXIMO + 1)).toBe('a.pdf: o PDF passa do limite de 700 KB. Mande só o holerite.');
    expect(problemaDoArquivo('a.pdf', 0)).toBe('a.pdf: o arquivo está vazio.');
    expect(motivoDaRecusa({ error: { mensagem: 'x', motivo: 'senha' } })).toBe('senha');
    expect(motivoDaRecusa({ error: { motivo: 'semTexto' } })).toBe('semTexto');
    expect(motivoDaRecusa({ error: { motivo: 'outro' } })).toBeNull();
    expect(motivoDaRecusa({ error: null })).toBeNull();
    expect(motivoDaRecusa(null)).toBeNull();
    expect(mesDoPdf(p)).toBe('2026-10-01');
    expect(mesDoPdf({ ...p, mes: null })).toBeNull();
  });

  it('o PDF do 13º (#766): o que vai para o 13º do ano, e o que falta para confirmar', () => {
    const decimo = (d: Partial<NonNullable<PreviaHoleritePdf['decimo']>>): PreviaHoleritePdf =>
      previa(p.rubricas, { decimo: { junto: false, ano: 2026, parcela: 1, em: '2026-11-30', ...d } });
    expect(escolhaDoDecimo(p)).toBeNull();
    expect(escolhaDoDecimo(decimo({ junto: true, parcela: 0, em: null }))).toBeNull(); // junto: fica no holerite do mês
    const escolha = escolhaDoDecimo(decimo({}))!;
    expect(escolha).toEqual({ ano: 2026, parcela: 1, em: '2026-11-30' });
    expect(faltaNoDecimo(escolha)).toBeNull();
    expect(faltaNoDecimo({ ...escolha, ano: null })).toBe('Informe o ano do 13º (de 1900 a 2200).');
    expect(faltaNoDecimo({ ...escolha, ano: 1800 })).toBe('Informe o ano do 13º (de 1900 a 2200).');
    expect(faltaNoDecimo({ ...escolha, em: null })).toBe('Informe quando a 1ª parcela veio, em 2026.');
    expect(faltaNoDecimo({ ...escolha, em: '2025-11-30' })).toBe('Informe quando a 1ª parcela veio, em 2026.');
    expect(faltaNoDecimo({ ano: 2026, parcela: 2, em: null })).toBeNull(); // a 2ª não tem data
    // No 13º o mês não vale; o resto continua valendo.
    const linhas = linhasDaPrevia(p).map((l) => (l.tipo === null ? { ...l, tipo: T.OutroDesconto } : l));
    expect(faltaParaConfirmar(linhas, null, escolha)).toBeNull();
    expect(faltaParaConfirmar(linhas, null, { ...escolha, em: null })).toBe('Informe quando a 1ª parcela veio, em 2026.');
    expect(faltaParaConfirmar(linhas, null)).toBe('Escolha o mês do holerite.');
    // O corpo leva o ano, a parcela e a data (só na 1ª); o mês é dezembro do ano, que a API ignora.
    // No emprego que paga em duas vezes, o 13º não é o recibo do adiantamento (#866): nada de "gravar mesmo assim".
    const c1 = paraConfirmar(p, linhas, '2026-09-01', true, escolha);
    expect(c1.mes).toBe('2026-12-01');
    expect(c1.decimo).toEqual({ ano: 2026, parcela: 1, em: '2026-11-30' });
    expect(c1.gravarSemAdiantamento).toBe(false);
    expect(paraConfirmar(p, linhas, '2026-09-01', false, { ano: 2026, parcela: 2, em: '2026-12-20' }).decimo).toEqual({ ano: 2026, parcela: 2, em: null });
  });
});
