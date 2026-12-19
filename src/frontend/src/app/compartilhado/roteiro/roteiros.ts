/**
 * Roteiros de primeiro uso das telas (#194, ADR 0076): os passos como dados, num lugar só. O balão (`layout/roteiro.component.ts`)
 * e o Manual (`topicosDoRoteiro`) leem daqui, então o texto é um só.
 *
 * A chave é a mesma do `AJUDA_POR_ROTA` ("painel", "trabalho/holerites"). Escrever um passo:
 * - 3 a 4 passos por tela (o teto de tópicos do Manual, ADR 0071; Nielsen 8, minimalismo);
 * - `alvo` é o valor do `data-roteiro` do elemento, que existe mesmo com a tela vazia (a primeira vez costuma ser sem dados);
 * - `titulo` é o nome da coisa como aparece na tela, e `texto`, o que ela responde ou onde agir, numa frase, sem
 *   "aqui", "abaixo" ou "ao lado": no Manual o elemento não está à vista (Nielsen 2: a linguagem de quem usa);
 * - nenhum valor em reais no texto: o passo é texto fixo e o "ocultar valores" não precisa agir sobre ele.
 */
export interface PassoRoteiro {
  /** Valor do `data-roteiro` do elemento destacado. */
  alvo: string;
  titulo: string;
  texto: string;
  /** Rota do menu que o passo mostra: o grupo dela abre e, no celular, a gaveta (`ShellComponent.mostrarTelaNoMenu`). */
  menu?: string;
}

export const ROTEIROS: Record<string, PassoRoteiro[]> = {
  painel: [
    { alvo: 'painel-situacao-hoje', titulo: 'Situação hoje',
      texto: 'patrimônio, saldo em contas, investimentos e dívidas de hoje; não muda com o mês escolhido.' },
    { alvo: 'painel-mes', titulo: 'Mês',
      texto: 'receitas, despesas e resultado do mês; troque o mês com ‹ › ou clicando no nome do mês.' },
    { alvo: 'painel-gastos-categoria', titulo: 'Gastos por categoria',
      texto: 'para onde foi o dinheiro do mês; clique num valor para ver as transações por trás dele.' },
    { alvo: 'menu', menu: '/painel', titulo: 'Menu',
      texto: 'as outras telas, agrupadas por assunto; o Manual fica no fim da lista.' }
  ]
};

/** O roteiro como tópicos do Manual ("o quê → onde", ADR 0071): o mesmo texto do balão, sem copiá-lo. */
export function topicosDoRoteiro(chave: string): string[] {
  return (ROTEIROS[chave] ?? []).map((p) => `“${p.titulo}” → ${p.texto}`);
}
