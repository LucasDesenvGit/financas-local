/**
 * Funções puras do roteiro de primeiro uso (#194, ADR 0076): o "já visto" no navegador e onde fica o balão. O componente (`roteiro.component.ts`) só liga isto ao DOM.
 */

/** Preferência de exibição (ADR 0017): as telas cujo roteiro já foi visto, uma lista JSON de chaves ("painel"). */
export const CHAVE_ROTEIROS = 'financas.roteiros';

/** Lê as telas vistas. Qualquer coisa diferente de uma lista de textos (ou sem armazenamento) vale "nenhuma". */
export function lerVistos(): string[] {
  try {
    const salvo: unknown = JSON.parse(localStorage.getItem(CHAVE_ROTEIROS) ?? '[]');
    return Array.isArray(salvo) ? salvo.filter((c): c is string => typeof c === 'string') : [];
  } catch {
    return [];
  }
}

/** O texto do passo serve ao balão e ao Manual ("“título” → texto"), então começa em minúscula; no balão, depois do título, vai com a inicial maiúscula. */
export function primeiraMaiuscula(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
}

export function foiVisto(chave: string): boolean {
  return lerVistos().includes(chave);
}

/** Marca a tela como vista. Sem armazenamento, o roteiro volta na próxima vez e nada quebra. */
export function marcarVisto(chave: string): void {
  try {
    const vistos = lerVistos();
    if (!vistos.includes(chave)) localStorage.setItem(CHAVE_ROTEIROS, JSON.stringify([...vistos, chave]));
  } catch {
    /* armazenamento indisponível: vale só até recarregar */
  }
}

export interface Retangulo { top: number; left: number; width: number; height: number; }
export interface Medida { largura: number; altura: number; }

const FOLGA = 12;
const MARGEM = 8;

/**
 * Onde pôr o balão (posição fixa na janela): abaixo do alvo, senão acima, à direita, à esquerda; se nenhum lado couber
 * (alvo alto, celular), colado ao pé da janela, por cima da parte de baixo do alvo. Sempre dentro da janela, com 8 px de
 * margem (WCAG 1.4.10: nada fora da tela). O alvo é rolado para o alto antes, então o começo dele continua à vista.
 */
export function posicaoDoBalao(alvo: Retangulo, balao: Medida, janela: Medida): { top: number; left: number } {
  const entre = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));
  const esquerdaCentrada = entre(alvo.left + alvo.width / 2 - balao.largura / 2, MARGEM, janela.largura - balao.largura - MARGEM);
  const topoCentrado = entre(alvo.top + alvo.height / 2 - balao.altura / 2, MARGEM, janela.altura - balao.altura - MARGEM);

  const abaixo = alvo.top + alvo.height + FOLGA;
  if (abaixo + balao.altura <= janela.altura - MARGEM) return { top: abaixo, left: esquerdaCentrada };

  const acima = alvo.top - FOLGA - balao.altura;
  if (acima >= MARGEM) return { top: acima, left: esquerdaCentrada };

  const direita = alvo.left + alvo.width + FOLGA;
  if (direita + balao.largura <= janela.largura - MARGEM) return { top: topoCentrado, left: direita };

  const esquerda = alvo.left - FOLGA - balao.largura;
  if (esquerda >= MARGEM) return { top: topoCentrado, left: esquerda };

  return { top: Math.max(MARGEM, janela.altura - balao.altura - MARGEM), left: esquerdaCentrada };
}
