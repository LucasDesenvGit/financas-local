import { abrirPainel, painel } from '../apoio/painel';

/**
 * Usabilidade do Painel em duas seções (UX-12, #88). Shneiderman: a posição de hoje primeiro, o mês escolhido depois;
 * Nielsen 4: cada valor fica na seção da pergunta que responde (o que não depende do mês não aparece no mês, e vice-
 * versa); Nielsen 2 e 10: "Dívida total nos cartões" com ⓘ do glossário, para não ser confundida com a fatura do mês.
 * #883: o destaque é o patrimônio financeiro, sem o crédito de longo prazo; o líquido só aparece quando há contrato.
 */
describe('Usabilidade: Painel em "Situação hoje" e "Mês de …"', () => {
  const secao = (raiz: HTMLElement, id: string) => raiz.querySelector<HTMLElement>(`section[aria-labelledby="${id}"]`)!;

  it('duas seções, cada uma com o seu <h2>', async () => {
    const { raiz } = await abrirPainel(painel(), '/painel?ano=2026&mes=9');
    expect(secao(raiz, 'titulo-hoje').querySelector('h2')!.textContent!.trim()).toBe('Situação hoje');
    expect(secao(raiz, 'titulo-mes').querySelector('h2')!.textContent!.trim()).toBe('Mês de setembro/2026');
  });

  it('o seletor de mês fica só na seção do mês', async () => {
    const { raiz } = await abrirPainel(painel());
    expect(secao(raiz, 'titulo-mes').querySelector('app-seletor-mes')).not.toBeNull();
    expect(secao(raiz, 'titulo-hoje').querySelector('app-seletor-mes')).toBeNull();
  });

  it('"Dívida total nos cartões" fica em "Situação hoje", com ⓘ; "Faturas do mês" fica no mês', async () => {
    const { raiz } = await abrirPainel(painel({ dividaCartoes: 2950, totalFaturasDoMes: 820 }));
    const hoje = secao(raiz, 'titulo-hoje');
    const mes = secao(raiz, 'titulo-mes');
    expect(hoje.textContent).toContain('Dívida total nos cartões');
    expect(hoje.querySelector('[aria-label="O que é Dívida total nos cartões?"]')!.tagName).toBe('BUTTON');
    expect(mes.textContent).not.toContain('Dívida total');
    expect(mes.textContent).toContain('Faturas do mês');
    expect(hoje.textContent).not.toContain('Faturas do mês');
    expect(raiz.textContent).not.toContain('Faturas de cartão');
  });

  it('"Faturas do mês" explica o que soma e diz quando não há nada no mês', async () => {
    const { raiz } = await abrirPainel(painel());
    const card = raiz.querySelector('.kpi-faturas')!;
    expect(card.textContent).toContain('a fatura de cada cartão que fecha no mês');
    expect(card.textContent).toContain('Nada lançado nos cartões neste mês.');
  });

  const titulos = (raiz: HTMLElement) => [...secao(raiz, 'titulo-hoje').querySelectorAll('.kpi > span')]
    .map(s => s.textContent!.trim());

  it('#883: o destaque é o patrimônio financeiro; sem financiamento nem empréstimo, não há card do líquido', async () => {
    const { raiz } = await abrirPainel(painel({ patrimonioFinanceiro: 63566.31, patrimonioLiquido: 63566.31 }));
    expect(raiz.querySelector('.kpi-destaque')!.textContent).toContain('Patrimônio financeiro');
    expect(raiz.querySelector('.kpi-destaque strong')!.textContent).toContain('63.566,31');
    expect(titulos(raiz).some(t => t.startsWith('Patrimônio líquido'))).toBe(false);
  });

  it('#883: com financiamento, o destaque não muda e o líquido aparece no fim, depois das dívidas', async () => {
    const { raiz } = await abrirPainel(painel({ patrimonioFinanceiro: 63566.31, patrimonioLiquido: -218297.48,
      dividaFinanciamentos: 281863.79 }));
    expect(raiz.querySelector('.kpi-destaque strong')!.textContent).toContain('63.566,31');
    const liquido = [...secao(raiz, 'titulo-hoje').querySelectorAll('.kpi')].find(k => k.textContent!.includes('Patrimônio líquido'))!;
    expect(liquido.querySelector('strong')!.textContent).toContain('218.297,48');
    expect(liquido.querySelector('strong')!.classList).toContain('negativo');
    expect(titulos(raiz).at(-1)).toMatch(/^Patrimônio líquido/);
  });

  it('#885: primeiro o que se tem, depois o que se deve, e o patrimônio líquido por último', async () => {
    const { raiz } = await abrirPainel(painel({ patrimonioLiquido: -1, dividaFinanciamentos: 10, dividaEmprestimos: 5 }));
    expect(titulos(raiz).map(t => t.replace('ⓘ', '').trim())).toEqual(['Patrimônio financeiro',
      'Patrimônio sem renda variável', 'Saldo em contas', 'Investimentos', 'Dívida total nos cartões', 'Financiamentos',
      'Empréstimos', 'Patrimônio líquido']);
  });
});
