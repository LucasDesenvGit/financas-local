import { AJUDA_POR_ROTA, chaveDaRota } from '../../../src/app/paginas/manual/ajuda-por-rota';
import { MANUAL } from '../../../src/app/paginas/manual/manual-conteudo';
import { ROTEIROS, topicosDoRoteiro } from '../../../src/app/compartilhado/roteiro/roteiros';
import { CHAVE_ROTEIROS, foiVisto, lerVistos, marcarVisto, posicaoDoBalao, primeiraMaiuscula } from '../../../src/app/layout/roteiro';

/**
 * Roteiro de primeiro uso (#194, ADR 0076): o "já visto" no navegador, onde o balão fica e as regras dos passos como
 * dados. O balão em si (foco, teclado, aria) está em testes/jest/usabilidade/roteiro.spec.ts.
 */
describe('Regressão: "já visto" do roteiro no navegador (ADR 0017)', () => {
  it('começa vazio e guarda a lista de telas vistas, sem repetir', () => {
    expect(lerVistos()).toEqual([]);
    marcarVisto('painel');
    marcarVisto('painel');
    marcarVisto('metas');
    expect(JSON.parse(localStorage.getItem(CHAVE_ROTEIROS)!)).toEqual(['painel', 'metas']);
    expect(foiVisto('painel')).toBe(true);
    expect(foiVisto('transacoes')).toBe(false);
  });

  it('qualquer coisa que não seja uma lista de textos vale "nada visto"', () => {
    for (const lixo of ['', 'não é json', '{"painel":true}', '42', 'null']) {
      localStorage.setItem(CHAVE_ROTEIROS, lixo);
      expect(lerVistos()).toEqual([]);
    }
    localStorage.setItem(CHAVE_ROTEIROS, '["painel", 3, null, "metas"]');
    expect(lerVistos()).toEqual(['painel', 'metas']);
  });

  it('sem armazenamento (modo privado, bloqueado), nada quebra: o roteiro só volta na próxima vez', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    expect(lerVistos()).toEqual([]);
    expect(() => marcarVisto('painel')).not.toThrow();
    expect(foiVisto('painel')).toBe(false);
  });
});

describe('Regressão: onde o balão do roteiro fica', () => {
  const janela = { largura: 1000, altura: 700 };
  const balao = { largura: 340, altura: 180 };
  const dentro = (p: { top: number; left: number }) => {
    expect(p.left).toBeGreaterThanOrEqual(8);
    expect(p.top).toBeGreaterThanOrEqual(8);
    expect(p.left + balao.largura).toBeLessThanOrEqual(janela.largura - 8);
    expect(p.top + balao.altura).toBeLessThanOrEqual(janela.altura - 8);
  };

  it('abaixo do alvo, centrado nele, quando cabe', () => {
    const p = posicaoDoBalao({ top: 100, left: 400, width: 200, height: 60 }, balao, janela);
    expect(p).toEqual({ top: 172, left: 330 });
  });

  it('acima do alvo quando embaixo não cabe', () => {
    const p = posicaoDoBalao({ top: 560, left: 400, width: 200, height: 60 }, balao, janela);
    expect(p.top).toBe(560 - 12 - 180);
    dentro(p);
  });

  it('à direita de um alvo alto (o menu), e à esquerda se for ele que está no canto direito', () => {
    const direita = posicaoDoBalao({ top: 0, left: 0, width: 240, height: 700 }, balao, janela);
    expect(direita.left).toBe(252);
    dentro(direita);
    const esquerda = posicaoDoBalao({ top: 0, left: 760, width: 240, height: 700 }, balao, janela);
    expect(esquerda.left).toBe(760 - 12 - 340);
    dentro(esquerda);
  });

  it('nunca sai da janela: alvo colado na borda e janela de celular', () => {
    dentro(posicaoDoBalao({ top: 100, left: 0, width: 50, height: 40 }, balao, janela));
    dentro(posicaoDoBalao({ top: 100, left: 960, width: 40, height: 40 }, balao, janela));
    const celular = { largura: 360, altura: 760 };
    const p = posicaoDoBalao({ top: 0, left: 0, width: 360, height: 760 }, { largura: 340, altura: 200 }, celular);
    // Alvo do tamanho da janela: o balão cola no pé dela, por cima do alvo.
    expect(p).toEqual({ top: 760 - 200 - 8, left: 10 });
  });
});

describe('Regressão: a frase do passo no balão', () => {
  it('começa com maiúscula, sem mudar o resto (o Manual segue com a frase em minúscula)', () => {
    expect(primeiraMaiuscula('receitas, despesas e resultado do mês; troque ‹ ›.')).toBe('Receitas, despesas e resultado do mês; troque ‹ ›.');
    expect(primeiraMaiuscula('as outras telas')).toBe('As outras telas');
    expect(primeiraMaiuscula('')).toBe('');
  });
});

describe('Regressão: os passos do roteiro são dados num lugar só (ADR 0076)', () => {
  const roteiros = Object.entries(ROTEIROS);

  it('toda chave é de uma tela do AJUDA_POR_ROTA, e o Painel tem roteiro', () => {
    expect(roteiros.length).toBeGreaterThan(0);
    for (const [chave] of roteiros) expect(Object.keys(AJUDA_POR_ROTA)).toContain(chave);
    expect(ROTEIROS['painel']).toBeDefined();
  });

  it('de 3 a 4 passos por tela (o teto de tópicos do Manual), com alvo único', () => {
    for (const [chave, passos] of roteiros) {
      expect([chave, passos.length >= 3 && passos.length <= 4]).toEqual([chave, true]);
      const alvos = passos.map((p) => p.alvo);
      expect(new Set(alvos).size).toBe(alvos.length);
    }
  });

  it('o texto serve ao balão e ao Manual: curto, sem "aqui" nem "abaixo" e sem valor em reais', () => {
    for (const [chave, passos] of roteiros) {
      for (const p of passos) {
        const onde = `${chave}/${p.alvo}`;
        expect([onde, `“${p.titulo}” → ${p.texto}`.length <= 120]).toEqual([onde, true]);
        expect([onde, /\b(aqui|abaixo|acima|ao lado|nesta tela)\b/i.test(p.texto)]).toEqual([onde, false]);
        expect([onde, /R\$|\d/.test(p.titulo + p.texto)]).toEqual([onde, false]);
        expect([onde, p.alvo.length > 0 && p.titulo.length > 0 && p.texto.length > 0]).toEqual([onde, true]);
      }
    }
  });

  it('o Manual não copia o texto: os tópicos da seção do Painel saem dos passos', () => {
    const secao = MANUAL.find((c) => c.id === 'relatorios')!.secoes.find((s) => s.id === 'painel')!;
    expect(secao.topicos).toEqual(topicosDoRoteiro('painel'));
    expect(secao.topicos).toEqual(ROTEIROS['painel'].map((p) => `“${p.titulo}” → ${p.texto}`));
  });
});

describe('Regressão: a chave da tela é a do AJUDA_POR_ROTA', () => {
  it('acha a tela pela URL, com filtros e âncoras, e é null fora das telas do menu', () => {
    expect(chaveDaRota('/painel')).toBe('painel');
    expect(chaveDaRota('/transacoes?categoria=sem')).toBe('transacoes');
    expect(chaveDaRota('/trabalho/holerites#x')).toBe('trabalho/holerites');
    expect(chaveDaRota('/trabalho/qualquer')).toBe('trabalho');
    expect(chaveDaRota('/manual/contas')).toBeNull();
    expect(chaveDaRota('/constructor')).toBeNull();
    expect(chaveDaRota('/')).toBeNull();
  });
});
