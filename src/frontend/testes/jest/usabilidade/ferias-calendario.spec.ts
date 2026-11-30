import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FeriasCalendarioComponent } from '../../../src/app/paginas/trabalho/ferias-calendario.component';
import { MesAno } from '../../../src/app/paginas/trabalho/ferias-datas';
import { feriado, janela } from '../apoio/ferias';

@Component({
  imports: [FeriasCalendarioComponent],
  template: `<app-ferias-calendario [mes]="mes()" [feriados]="feriados" [agendadas]="agendadas" [janela]="janela()" hoje="2026-11-29"
    (mudarMes)="mes.set($event)" />`
})
class Hospedeiro {
  readonly mes = signal<MesAno>({ ano: 2026, mes: 11 });
  readonly janela = signal<ReturnType<typeof janela> | null>(janela());
  readonly feriados = [feriado('2026-11-20', 'Consciência Negra'), feriado('2026-12-08', 'Aniversário da cidade', 'local'),
    feriado('2026-12-25', 'Natal')];
  readonly agendadas = [{ inicio: '2026-12-14', fim: '2026-12-20' }];
}

async function montar() {
  const fixture = TestBed.createComponent(Hospedeiro);
  const assentar = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  await assentar();
  const raiz = fixture.nativeElement as HTMLElement;
  const celula = (iso: string) => raiz.querySelector<HTMLElement>(`[data-iso="${iso}"]`)!;
  const tecla = async (iso: string, key: string, shiftKey = false) => {
    celula(iso).dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
    await assentar();
  };
  return { fixture, raiz, assentar, celula, tecla, h: fixture.componentInstance };
}

/**
 * Usabilidade do calendário de Férias (#851). WCAG 2.1.1 (teclado): grade do WAI-ARIA com foco que anda; WCAG 1.1.1 e 1.4.1
 * (a informação não está só na cor): cada dia tem o nome completo, cada marca tem letra e legenda em texto; WCAG 1.4.10
 * (reflow): um mês por vez.
 */
describe('Usabilidade: calendário de Férias (#851)', () => {
  it('é uma grade com título ligado, colunas com o nome do dia por extenso e um só dia no Tab (foco que anda)', async () => {
    const t = await montar();
    const grade = t.raiz.querySelector('table[role="grid"]')!;
    expect(grade.getAttribute('aria-labelledby')).toBe(t.raiz.querySelector('.cal-topo strong')!.id);
    expect(t.raiz.querySelector('.cal-topo strong')!.textContent).toBe('novembro de 2026');
    expect([...grade.querySelectorAll('th')].map((th) => th.getAttribute('abbr'))).toEqual(
      ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']);
    const noTab = [...grade.querySelectorAll('td[role="gridcell"]')].filter((c) => c.getAttribute('tabindex') === '0');
    expect(noTab).toHaveLength(1);
    expect(noTab[0].getAttribute('data-iso')).toBe('2026-11-23'); // o começo da opção escolhida
    expect(t.celula('2026-11-29').getAttribute('aria-current')).toBe('date');
  });

  it('cada dia diz em texto o que tem; as letras são só o complemento visual e ficam fora da leitura', async () => {
    const t = await montar();
    expect(t.celula('2026-11-20').getAttribute('aria-label'))
      .toBe('sexta-feira, 20 de novembro de 2026, feriado nacional: Consciência Negra, folga emendada da opção escolhida');
    expect(t.celula('2026-11-25').getAttribute('aria-label')).toContain('férias da opção escolhida');
    expect(t.celula('2026-11-20').querySelector('.cal-marcas')!.getAttribute('aria-hidden')).toBe('true');
    expect(t.celula('2026-11-20').querySelector('.cal-marca')!.textContent).toBe('N');
  });

  it('a legenda explica cada marca em palavras, com o preenchido e o tracejado', async () => {
    const t = await montar();
    const legenda = t.raiz.querySelector('.cal-legenda')!;
    expect(legenda.getAttribute('aria-label')).toBe('Legenda do calendário');
    for (const texto of ['feriado nacional', 'feriado de data móvel', 'feriado local', 'férias que você já agendou', '(preenchido)', '(tracejado)']) {
      expect(legenda.textContent).toContain(texto);
    }
  });

  it('as marcas valem para o mês seguinte: feriado local (L) e férias agendadas (F) em dezembro', async () => {
    const t = await montar();
    t.h.mes.set({ ano: 2026, mes: 12 });
    await t.assentar();
    expect(t.celula('2026-12-08').querySelector('.cal-marca')!.textContent).toBe('L');
    expect(t.celula('2026-12-15').querySelector('.cal-marca')!.textContent).toBe('F');
    expect(t.celula('2026-12-25').getAttribute('aria-label')).toContain('feriado nacional: Natal');
  });

  it('a lista de baixo repete os feriados do mês em texto (o toque não tem foco nem hover)', async () => {
    const t = await montar();
    expect(t.raiz.querySelector('.cal-feriados')!.textContent).toContain('20/11 (sexta) Consciência Negra, feriado nacional');
    t.h.mes.set({ ano: 2027, mes: 6 });
    await t.assentar();
    expect(t.raiz.querySelector('.cal-feriados')).toBeNull();
    expect(t.raiz.querySelector('.cal-vazio')!.textContent).toContain('Nenhum feriado neste mês');
  });

  it('as setas movem o foco; passar do fim do mês troca o mês e leva o foco ao dia certo', async () => {
    const t = await montar();
    await t.tecla('2026-11-23', 'ArrowRight');
    expect(document.activeElement).toBe(t.celula('2026-11-24'));
    expect(t.celula('2026-11-24').getAttribute('tabindex')).toBe('0');
    expect(t.celula('2026-11-23').getAttribute('tabindex')).toBe('-1');
    await t.tecla('2026-11-24', 'ArrowDown');
    expect(document.activeElement).toBe(t.celula('2026-12-01'));
    expect(t.raiz.querySelector('.cal-topo strong')!.textContent).toBe('dezembro de 2026');
    await t.tecla('2026-12-01', 'ArrowUp');
    expect(t.raiz.querySelector('.cal-topo strong')!.textContent).toBe('novembro de 2026');
    expect(document.activeElement).toBe(t.celula('2026-11-24'));
  });

  it('Home, End, PageDown e Shift+PageUp', async () => {
    const t = await montar();
    await t.tecla('2026-11-23', 'Home');
    expect(document.activeElement).toBe(t.celula('2026-11-22'));
    await t.tecla('2026-11-22', 'End');
    expect(document.activeElement).toBe(t.celula('2026-11-28'));
    await t.tecla('2026-11-28', 'PageDown');
    expect(document.activeElement).toBe(t.celula('2026-12-28'));
    await t.tecla('2026-12-28', 'PageUp', true);
    expect(t.raiz.querySelector('.cal-topo strong')!.textContent).toBe('dezembro de 2025');
  });

  it('os botões ‹ › têm nome e trocam o mês', async () => {
    const t = await montar();
    const [anterior, proximo] = [...t.raiz.querySelectorAll<HTMLButtonElement>('.cal-topo button')];
    expect(anterior.getAttribute('aria-label')).toBe('Mês anterior');
    proximo.click();
    await t.assentar();
    expect(t.raiz.querySelector('.cal-topo strong')!.textContent).toBe('dezembro de 2026');
  });
});
