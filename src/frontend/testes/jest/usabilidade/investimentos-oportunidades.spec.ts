import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { ApiService } from '../../../src/app/core/api.service';
import { Oportunidade, RegraOportunidade, RegrasOportunidade } from '../../../src/app/core/modelos';
import { AvisosService } from '../../../src/app/core/avisos.service';
import { InvestimentosOportunidadesComponent } from '../../../src/app/paginas/patrimonio/investimentos-oportunidades.component';
import { lerPercentual, tituloDaOportunidade } from '../../../src/app/paginas/patrimonio/oportunidades';

/**
 * #7: o aviso de oportunidade em FIIs, na aba FIIs.
 * - À vista o que está valendo; regras e histórico atrás de um botão com aria-expanded (NN/g, Progressive Disclosure).
 * - O preço-alvo é salvo na própria linha; se a API recusar, o campo volta ao gravado (Nielsen 1).
 * - Percentual fora da faixa diz o erro em texto (WCAG 3.3.1) e não chama a API (Nielsen 5).
 */
const oportunidade = (campos: Partial<Oportunidade>): Oportunidade => ({
  id: 1, ativoId: 1, ticker: 'AAAA11', regra: RegraOportunidade.Queda, data: '2026-10-14', cotacao: 85, precoReferencia: 100,
  ativa: true, encerradaEm: null, ...campos
});

const regras = (campos: Partial<RegrasOportunidade> = {}): RegrasOportunidade => ({
  quedaLigada: false, quedaPercentual: 10,
  fiis: [{ ativoId: 1, ticker: 'AAAA11', nome: null, precoMedio: 100, precoAtual: null, precoAlvo: 90 }], ...campos
});

function abrir(r: RegrasOportunidade, historico: Oportunidade[] = []) {
  const api = {
    oportunidades: jest.fn(() => of(r)), historicoOportunidades: jest.fn(() => of(historico)),
    definirQueda: jest.fn(() => of(undefined)), definirPrecoAlvo: jest.fn(() => of(undefined))
  };
  TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: api }] });
  const fixture = TestBed.createComponent(InvestimentosOportunidadesComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const texto = () => (el.textContent ?? '').replace(/\s+/g, ' ');
  return { fixture, tela: fixture.componentInstance, el, texto, api };
}

describe('Usabilidade: aviso de oportunidade em FIIs (#7)', () => {
  it('lê o percentual com vírgula e recusa fora de 0,01 a 99', () => {
    expect(lerPercentual('12,5')).toBe(12.5);
    expect(lerPercentual('99%')).toBe(99);
    expect(lerPercentual('0,01')).toBe(0.01);
    for (const ruim of ['', 'abc', '0', '99,5']) expect(lerPercentual(ruim)).toBeNull();
  });

  it('o título diz a regra: o quanto caiu, ou que chegou ao alvo', () => {
    expect(tituloDaOportunidade(oportunidade({}))).toBe('ficou 15,00% abaixo do preço médio');
    expect(tituloDaOportunidade(oportunidade({ regra: RegraOportunidade.PrecoAlvo }))).toBe('chegou ao preço-alvo');
  });

  it('à vista o que está valendo; as regras e o histórico só ao abrir', () => {
    const { fixture, el, texto } = abrir(regras(), [oportunidade({}), oportunidade({ id: 2, ticker: 'BBBB11', ativa: false, encerradaEm: '2026-10-20' })]);
    const botao = el.querySelector<HTMLButtonElement>('button[aria-controls="regras-oportunidades"]')!;
    const recolhido = () => el.querySelector<HTMLElement>('#regras-oportunidades')!.hidden;
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    expect(recolhido()).toBe(true);
    const valendo = el.querySelector('.valendo')!.textContent!;
    expect(valendo).toContain('AAAA11');
    expect(valendo).not.toContain('BBBB11');
    botao.click();
    fixture.detectChanges();
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    expect(recolhido()).toBe(false);
    expect(texto()).toContain('encerrada em 20/10/2026');
    expect(texto()).toContain('sem cotação');
  });

  it('sem regra nenhuma, diz como ligar; sem FII e sem histórico, o bloco não aparece', () => {
    const semRegra = abrir(regras({ fiis: [{ ...regras().fiis[0], precoAlvo: null }] }));
    expect(semRegra.texto()).toContain('Avisos desligados');
    TestBed.resetTestingModule();
    expect(abrir(regras({ fiis: [] })).el.querySelector('section')).toBeNull();
  });

  it('percentual inválido mostra o erro e não salva; válido salva os dois campos', () => {
    const { fixture, tela, texto, api } = abrir(regras());
    tela.quedaLigada = true;
    tela.percentual = '150';
    tela.salvarQueda();
    fixture.detectChanges();
    expect(texto()).toContain('Informe um percentual de 0,01 a 99.');
    expect(api.definirQueda).not.toHaveBeenCalled();
    tela.percentual = '12,5';
    tela.salvarQueda();
    expect(api.definirQueda).toHaveBeenCalledWith(true, 12.5);
  });

  it('o alvo salva só quando muda, vazio tira, e o erro da API devolve o valor gravado', () => {
    const { tela, api } = abrir(regras());
    const fundo = () => tela.regras()!.fiis[0];
    tela.salvarAlvo(fundo(), 90);
    expect(api.definirPrecoAlvo).not.toHaveBeenCalled();
    tela.digitarAlvo(fundo(), null);
    tela.salvarAlvo(fundo(), null);
    expect(api.definirPrecoAlvo).toHaveBeenCalledWith(1, null);
    expect(fundo().precoAlvo).toBeNull();

    const erro = jest.spyOn(TestBed.inject(AvisosService), 'erro');
    api.definirPrecoAlvo.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    tela.digitarAlvo(fundo(), 80);
    tela.salvarAlvo(fundo(), 80);
    expect(tela.alvos()[1]).toBeNull();
    expect(erro).toHaveBeenCalled();
  });
});
