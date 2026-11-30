import {
  diaMesSemana, focoDepoisDaTecla, inicioDaJanela, intervalosAgendados, marcasDoDia, regraDeInicio, rotuloDoDia, semanasDoMes,
  somarMeses, tamanhoPadrao, tamanhosDoSaldo, textoDaJanela
} from '../../../src/app/paginas/trabalho/ferias-datas';
import { feriado, janela, periodo } from '../apoio/ferias';

/** #851 (ADR 0065): as regras das melhores datas de Trabalho › Férias que não precisam de tela (a busca das janelas é da API). */
describe('Trabalho › Férias: melhores datas (#851)', () => {
  describe('texto da janela', () => {
    it('diz os dias de férias, a folga, a faixa da folga e o feriado que emenda', () => {
      const j = janela({ dias: 10, folgaTotal: 13, folgaInicio: '2026-11-23', folgaFim: '2026-12-05', feriados: [feriado('2026-11-20', 'Consciência Negra')] });
      expect(textoDaJanela(j)).toBe('10 dias de férias → 13 de folga (23/11 a 05/12), emenda o feriado de 20/11 (Consciência Negra)');
    });
    it('vários feriados no plural, e sem feriado emenda o fim de semana', () => {
      const dois = janela({ feriados: [feriado('2026-12-24', 'Véspera'), feriado('2026-12-25', 'Natal')] });
      expect(textoDaJanela(dois)).toContain('emenda os feriados de 24/12 (Véspera) e 25/12 (Natal)');
      expect(textoDaJanela(janela({ feriados: [] }))).toMatch(/, emenda o fim de semana$/);
    });
    it('a linha do começo traz o dia da semana, que importa para a regra de começar', () => {
      expect(inicioDaJanela(janela())).toBe('Férias de seg 23/11 a qua 02/12');
      expect(diaMesSemana('2026-11-20')).toBe('sex 20/11');
    });
  });

  it('o seletor vai de 5 dias ao saldo e já vem com o saldo inteiro', () => {
    expect(tamanhosDoSaldo(30)).toHaveLength(26);
    expect(tamanhosDoSaldo(30)[0]).toBe(5);
    expect(tamanhosDoSaldo(12)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
    expect(tamanhosDoSaldo(3)).toEqual([]);
    expect(tamanhoPadrao(30)).toBe(30);
    expect(tamanhoPadrao(18)).toBe(18);
    expect(tamanhoPadrao(2)).toBe(5);
  });

  it('a regra de começar muda com a semana de trabalho', () => {
    expect(regraDeInicio(5)).toContain('de segunda a quarta');
    expect(regraDeInicio(5)).toContain('art. 134, § 3º');
    expect(regraDeInicio(6)).toContain('de segunda a quinta');
  });

  it('as férias já agendadas viram intervalos de início a fim (o último dia conta)', () => {
    const p = periodo({ agendamentos: [{ id: 1, inicio: '2026-12-14', dias: 14, diasVendidos: 0, adiantarDecimo: false, calculo: null }] });
    expect(intervalosAgendados([p])).toEqual([{ inicio: '2026-12-14', fim: '2026-12-27' }]);
  });

  describe('grade do mês', () => {
    it('novembro de 2026 começa no domingo e tem 5 semanas de 7 dias; dezembro completa com novembro e janeiro', () => {
      const nov = semanasDoMes({ ano: 2026, mes: 11 });
      expect(nov).toHaveLength(5);
      expect(nov.every((s) => s.length === 7)).toBe(true);
      expect(nov[0][0]).toEqual({ iso: '2026-11-01', numero: 1, doMes: true });
      expect(nov[4][1]).toMatchObject({ iso: '2026-11-30', doMes: true });
      expect(nov[4][2]).toMatchObject({ iso: '2026-12-01', doMes: false });
      const dez = semanasDoMes({ ano: 2026, mes: 12 });
      expect(dez[0][0]).toMatchObject({ iso: '2026-11-29', doMes: false });
      expect(dez[0][2]).toMatchObject({ iso: '2026-12-01', doMes: true });
      expect(dez[dez.length - 1][6].iso >= '2026-12-31').toBe(true);
    });
    it('fevereiro de 2026 (28 dias, começa no domingo) cabe em 4 semanas', () => {
      expect(semanasDoMes({ ano: 2026, mes: 2 })).toHaveLength(4);
    });
    it('somarMeses passa da virada do ano nos dois sentidos', () => {
      expect(somarMeses({ ano: 2026, mes: 12 }, 1)).toEqual({ ano: 2027, mes: 1 });
      expect(somarMeses({ ano: 2026, mes: 1 }, -1)).toEqual({ ano: 2025, mes: 12 });
      expect(somarMeses({ ano: 2026, mes: 3 }, 12)).toEqual({ ano: 2027, mes: 3 });
    });
  });

  describe('o que marca cada dia', () => {
    const feriados = [feriado('2026-11-20', 'Consciência Negra'), feriado('2026-12-08', 'Aniversário da cidade', 'local')];
    const agendadas = [{ inicio: '2026-12-14', fim: '2026-12-27' }];
    const j = janela();

    it('separa feriado, férias agendadas, férias da opção e folga emendada', () => {
      expect(marcasDoDia('2026-11-20', feriados, agendadas, j)).toMatchObject({ agendado: false, ferias: false, folga: true });
      expect(marcasDoDia('2026-11-20', feriados, agendadas, j).feriados).toHaveLength(1);
      expect(marcasDoDia('2026-11-25', feriados, agendadas, j)).toMatchObject({ ferias: true, folga: false });
      expect(marcasDoDia('2026-11-21', feriados, agendadas, j)).toMatchObject({ ferias: false, folga: true });
      expect(marcasDoDia('2026-11-19', feriados, agendadas, j)).toMatchObject({ ferias: false, folga: false });
      expect(marcasDoDia('2026-12-03', feriados, agendadas, j)).toMatchObject({ ferias: false, folga: false });
      expect(marcasDoDia('2026-12-20', feriados, agendadas, null)).toMatchObject({ agendado: true, ferias: false, folga: false });
    });

    it('o nome do dia diz tudo em texto: não depende de cor nem de letra', () => {
      expect(rotuloDoDia('2026-11-20', marcasDoDia('2026-11-20', feriados, agendadas, j)))
        .toBe('sexta-feira, 20 de novembro de 2026, feriado nacional: Consciência Negra, folga emendada da opção escolhida');
      expect(rotuloDoDia('2026-12-08', marcasDoDia('2026-12-08', feriados, agendadas, j)))
        .toContain('feriado local, o que você cadastrou: Aniversário da cidade');
      expect(rotuloDoDia('2026-12-20', marcasDoDia('2026-12-20', feriados, agendadas, null))).toContain('férias agendadas');
      expect(rotuloDoDia('2026-11-25', marcasDoDia('2026-11-25', feriados, agendadas, j))).toContain('férias da opção escolhida');
    });
  });

  describe('teclado da grade', () => {
    it('setas andam um dia ou uma semana, atravessando o mês', () => {
      expect(focoDepoisDaTecla('2026-11-30', 'ArrowRight', false)).toBe('2026-12-01');
      expect(focoDepoisDaTecla('2026-12-01', 'ArrowLeft', false)).toBe('2026-11-30');
      expect(focoDepoisDaTecla('2026-12-03', 'ArrowDown', false)).toBe('2026-12-10');
      expect(focoDepoisDaTecla('2026-12-03', 'ArrowUp', false)).toBe('2026-11-26');
    });
    it('Home e End vão ao domingo e ao sábado da semana', () => {
      expect(focoDepoisDaTecla('2026-11-25', 'Home', false)).toBe('2026-11-22');
      expect(focoDepoisDaTecla('2026-11-25', 'End', false)).toBe('2026-11-28');
    });
    it('PageUp e PageDown trocam o mês (Shift, o ano), no mesmo dia ou no último que existe', () => {
      expect(focoDepoisDaTecla('2026-12-15', 'PageDown', false)).toBe('2027-01-15');
      expect(focoDepoisDaTecla('2026-03-31', 'PageDown', false)).toBe('2026-04-30');
      expect(focoDepoisDaTecla('2026-01-31', 'PageDown', false)).toBe('2026-02-28');
      expect(focoDepoisDaTecla('2026-11-15', 'PageUp', true)).toBe('2025-11-15');
    });
    it('outra tecla não faz nada', () => {
      expect(focoDepoisDaTecla('2026-11-15', 'a', false)).toBeNull();
      expect(focoDepoisDaTecla('2026-11-15', 'Tab', false)).toBeNull();
    });
  });
});
