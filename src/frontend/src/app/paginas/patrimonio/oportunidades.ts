import { Oportunidade, RegraOportunidade } from '../../core/modelos';
import { interpretarValor } from '../../compartilhado/ui/campo-valor.component';

/** #7: as contas e os textos do aviso de oportunidade em FIIs. */

/** A faixa que a API aceita para a queda, em %. */
export const QUEDA_MINIMA = 0.01;
export const QUEDA_MAXIMA = 99;

/** O percentual digitado ("12,5"), ou null se não é um número dentro da faixa. */
export function lerPercentual(texto: string): number | null {
  const n = interpretarValor(texto.replace('%', ''));
  return n !== null && n >= QUEDA_MINIMA && n <= QUEDA_MAXIMA ? Math.round(n * 100) / 100 : null;
}

export const percentualParaCampo = (valor: number): string => valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** O quanto a cotação estava abaixo do preço médio, como no texto do aviso ("15,00%"). */
export function quedaDaOportunidade(o: Oportunidade): string {
  const queda = o.precoReferencia > 0 ? (1 - o.cotacao / o.precoReferencia) * 100 : 0;
  return `${queda.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

export function tituloDaOportunidade(o: Oportunidade): string {
  return o.regra === RegraOportunidade.PrecoAlvo ? 'chegou ao preço-alvo' : `ficou ${quedaDaOportunidade(o)} abaixo do preço médio`;
}

export const nomeDaReferencia = (o: Oportunidade): string =>
  o.regra === RegraOportunidade.PrecoAlvo ? 'preço-alvo' : 'preço médio';
