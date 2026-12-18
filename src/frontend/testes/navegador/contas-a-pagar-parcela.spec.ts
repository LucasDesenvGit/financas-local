import { expect, test } from './base';
import { respostas } from './api-falsa';

/** #935: um financiamento em aberto, com a parcela atual de R$ 2.789,45. */
const contrato = {
  id: 1, natureza: 2, produto: 'Financiamento habitacional', modalidade: 'FINANCIAMENTO_HABITACIONAL_SFH',
  modalidadeDescricao: 'Financiamento habitacional (SFH)', numeroContrato: null, nomeInstituicao: 'Banco Exemplo', moeda: 'BRL',
  valorContratado: 300000, saldoDevedor: 250000, valorParcela: 2789.45, parcelaMensal: 2789.45, parcelasTotal: 360,
  parcelasPagas: 40, parcelasAVencer: 320, parcelasEmAtraso: 0, periodicidade: 'MONTHLY', sistemaAmortizacao: 'SAC',
  taxaJuros: null, periodicidadeTaxa: null, indexador: null, cet: null, dataContratacao: null, dataVencimentoFinal: null,
  proximoVencimento: null, totalPago: 0, ultimoPagamento: null, quitado: false, atualizadoEm: '2026-11-01T00:00:00'
};

/**
 * #935: a conta da prestação ligada ao financiamento fica com a parcela atual dele. Na janela, escolher o contrato
 * traz a parcela para o valor e trava o campo; o que vai para a API leva o contrato.
 */
test('Contas a pagar: prestação com o valor da parcela do financiamento (#935)', async ({ page, problemas }) => {
  const painel = respostas['/api/emprestimos'] as object;
  await page.route(/\/api\/emprestimos$/, (r) => r.fulfill({ json: { ...painel, contratos: [contrato] } }));
  let enviado: Record<string, unknown> | null = null;
  await page.route(/\/api\/contas-agendadas$/, (r) => {
    if (r.request().method() !== 'POST') return r.fallback();
    enviado = r.request().postDataJSON();
    return r.fulfill({ status: 204 });
  });
  await page.goto('/contas-a-pagar');
  await page.getByRole('button', { name: '+ Nova conta' }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.getByLabel('Descrição').fill('DEBITO PRESTACAO HAB');
  await dialogo.getByLabel('Parcela de empréstimo ou financiamento (opcional)')
    .selectOption({ label: 'Financiamento habitacional · Banco Exemplo · R$ 2.789,45' });
  await expect(dialogo.getByText('se atualiza sozinho a cada sincronização')).toBeVisible();
  const valor = dialogo.getByRole('textbox', { name: 'Valor (em reais)' });
  await expect(valor).toBeDisabled();
  await expect(valor).toHaveValue('2.789,45');
  await dialogo.getByRole('button', { name: 'Salvar' }).click();
  await expect.poll(() => enviado).toMatchObject({ emprestimoId: 1, valor: 2789.45 });
  expect(problemas.lista).toEqual([]);
});
