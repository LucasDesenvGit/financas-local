import { Emprestimo } from '../../../src/app/core/modelos';
import {
  contratosParaConta, formularioDaConta, formularioVazio, ligarContrato, nomeContrato
} from '../../../src/app/paginas/movimentacao/contas-agendadas';
import { abrirContasAPagar, contaAgendada } from '../apoio/contas-agendadas';

/** Contrato de exemplo: financiamento habitacional em aberto, parcela de R$ 2.789,45. */
function contrato(campos: Partial<Emprestimo> = {}): Emprestimo {
  return {
    id: 4, natureza: 2, produto: 'Financiamento habitacional', modalidade: null, modalidadeDescricao: 'Financiamento',
    numeroContrato: null, nomeInstituicao: 'Caixa', moeda: 'BRL', valorContratado: 300000, saldoDevedor: 250000,
    valorParcela: 2789.45, parcelaMensal: 2789.45, parcelasTotal: 360, parcelasPagas: 40, parcelasAVencer: 320,
    parcelasEmAtraso: 0, periodicidade: 'MONTHLY', sistemaAmortizacao: 'SAC', taxaJuros: null, periodicidadeTaxa: null,
    indexador: null, cet: null, dataContratacao: null, dataVencimentoFinal: null, proximoVencimento: null, totalPago: 0,
    ultimoPagamento: null, quitado: false, atualizadoEm: '2026-12-01T00:00:00', ...campos
  };
}

/** #935: a conta a pagar ligada a um empréstimo ou financiamento fica com a parcela atual do contrato. */
describe('Regressão: conta a pagar com a parcela do empréstimo (#935)', () => {
  it('oferece os contratos em aberto com parcela, e o já ligado mesmo quitado', () => {
    const contratos = [contrato(), contrato({ id: 5, quitado: true }), contrato({ id: 6, valorParcela: null })];
    expect(contratosParaConta(contratos, null).map((e) => e.id)).toEqual([4]);
    expect(contratosParaConta(contratos, 5).map((e) => e.id)).toEqual([4, 5]);
    expect(nomeContrato(contrato())).toBe('Financiamento habitacional · Caixa');
    expect(nomeContrato(contrato({ nomeInstituicao: null }))).toBe('Financiamento habitacional');
  });

  it('ligar traz a parcela para o valor; desligar deixa o valor para editar', () => {
    const fm = { ...formularioVazio('2026-12-05'), valor: 2800 };
    ligarContrato(fm, 4, [contrato()]);
    expect(fm).toMatchObject({ emprestimoId: 4, valor: 2789.45 });
    ligarContrato(fm, null, [contrato()]);
    expect(fm).toMatchObject({ emprestimoId: null, valor: 2789.45 });
    expect(formularioDaConta(contaAgendada({ emprestimoId: 4 })).emprestimoId).toBe(4);
  });

  it('a lista diz de onde vem o valor, e o formulário trava o valor da conta ligada', async () => {
    const t = abrirContasAPagar([], [contaAgendada({ descricao: 'DEBITO PRESTACAO HAB', valor: 2789.45, emprestimoId: 4,
      emprestimoNome: 'Financiamento habitacional' })], [contrato()]);
    await t.atualizar();
    expect(t.raiz.querySelector('tbody')!.textContent).toContain('valor da parcela atual de Financiamento habitacional');
    t.tela.editar(t.tela.itens()[0]);
    await t.atualizar();
    const lista = t.raiz.querySelector<HTMLSelectElement>('select[name=emprestimo]')!;
    expect(lista.selectedOptions[0].textContent).toContain('Financiamento habitacional · Caixa');
    expect(t.raiz.querySelector<HTMLInputElement>('app-campo-valor input')!.disabled).toBe(true);
    expect(t.raiz.textContent).toContain('se atualiza sozinho a cada sincronização');
  });

  it('sem contrato, o formulário não mostra a lista', async () => {
    const t = abrirContasAPagar([], []);
    await t.atualizar();
    t.tela.nova();
    await t.atualizar();
    expect(t.raiz.querySelector('select[name=emprestimo]')).toBeNull();
    expect(t.raiz.querySelector<HTMLInputElement>('app-campo-valor input')!.disabled).toBe(false);
  });
});
