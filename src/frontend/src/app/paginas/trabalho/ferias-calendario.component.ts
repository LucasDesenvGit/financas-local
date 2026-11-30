import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { FeriadoDoAno, JanelaFerias } from '../../core/modelos';
import { DiaDaGrade, Intervalo, MesAno, ORIGENS, diaMes, diaDaSemana, feriadosDoMes, focoDepoisDaTecla, marcasDoDia, mesDe, nomeDoMesAno, origemDoFeriado, rotuloDoDia, semanasDoMes, somarMeses } from './ferias-datas';

let proximoId = 0;

/**
 * #851 (ADR 0065, ADR 0059): o calendário de Trabalho › Férias, um mês por vez (cabe na largura do celular sem rolar para
 * o lado, WCAG 1.4.10). Marca os feriados (letra N, M ou L, além do texto do nome), as férias já agendadas (F) e a opção
 * escolhida na lista (as férias cheias e a folga emendada tracejada): a legenda diz tudo em texto, não só em cor (WCAG
 * 1.4.1). A grade é uma `grid` do WAI-ARIA com foco que anda (setas, Home/End, PageUp/PageDown) e cada dia tem o nome
 * completo (WCAG 2.1.1). Só recebe e avisa: a tela busca os feriados e guarda o mês.
 */
@Component({
  selector: 'app-ferias-calendario',
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="cal-topo">
      <button type="button" class="botao-icone" (click)="ir(-1)" aria-label="Mês anterior">‹</button>
      <strong [id]="idTitulo" aria-live="polite">{{ titulo() }}</strong>
      <button type="button" class="botao-icone" (click)="ir(1)" aria-label="Próximo mês">›</button>
    </div>
    <table class="calendario-grade cal-grade" role="grid" [attr.aria-labelledby]="idTitulo" (keydown)="tecla($event)">
      <thead>
        <tr>@for (d of cabecalho; track $index) { <th scope="col" [attr.abbr]="d.nome">{{ d.letra }}</th> }</tr>
      </thead>
      <tbody>
        @for (semana of semanas(); track $index) {
          <tr>
            @for (dia of semana; track dia.iso) {
              @let m = marcas(dia);
              <td class="cal-dia" role="gridcell" [class.fora]="!dia.doMes" [class.ferias]="m.ferias" [class.folga]="m.folga"
                [attr.aria-current]="dia.iso === hoje() ? 'date' : null" [attr.data-iso]="dia.iso"
                [attr.tabindex]="dia.iso === foco() ? 0 : -1" [attr.aria-label]="rotulo(dia, m)">
                <span class="cal-numero">{{ dia.numero }}</span>
                <span class="cal-marcas" aria-hidden="true">
                  @for (f of m.feriados; track $index) { <b class="cal-marca">{{ letra(f) }}</b> }
                  @if (m.agendado) { <b class="cal-marca">F</b> }
                </span>
              </td>
            }
          </tr>
        }
      </tbody>
    </table>

    <ul class="cal-legenda" aria-label="Legenda do calendário">
      @for (o of origens; track o.origem) { <li><b class="cal-marca">{{ o.letra }}</b> {{ o.nome }}</li> }
      <li><b class="cal-marca">F</b> férias que você já agendou</li>
      <li><span class="cal-amostra ferias">12</span> férias da opção escolhida (preenchido)</li>
      <li><span class="cal-amostra folga">12</span> folga emendada nelas: fim de semana ou feriado (tracejado)</li>
    </ul>

    <h3 class="cal-mes-titulo">Feriados em {{ titulo() }}</h3>
    @if (doMes().length) {
      <ul class="cal-feriados">
        @for (f of doMes(); track f.data + f.nome) {
          <li><strong>{{ dia(f) }}</strong> ({{ semana(f) }}) {{ f.nome }}, {{ nomeOrigem(f) }}</li>
        }
      </ul>
    } @else {
      <p class="texto-suave cal-vazio">Nenhum feriado neste mês.</p>
    }
  `,
  styles: [`
    :host { display: grid; gap: 10px; }
    .cal-topo { display: flex; align-items: center; gap: 4px; }
    .cal-topo strong { flex: 1; text-align: center; font-family: var(--fonte-titulo); color: var(--texto-forte); }
    .cal-grade { max-width: 460px; width: 100%; margin: 0 auto; border-collapse: separate; border-spacing: 2px; table-layout: fixed; }
    .cal-dia {
      height: 50px; padding: 3px 1px; border: 1px solid transparent; border-radius: 9px; vertical-align: top;
      font-variant-numeric: tabular-nums; font-size: 0.88rem; cursor: default;
    }
    .cal-dia.fora { color: var(--texto-suave); opacity: 0.6; }
    .cal-dia[aria-current="date"] { box-shadow: inset 0 0 0 1px var(--primaria); font-weight: 600; }
    .cal-dia.ferias { background: var(--primaria); color: var(--primaria-texto); font-weight: 600; opacity: 1; }
    .cal-dia.folga { background: var(--primaria-suave); border: 1px dashed var(--primaria-forte); opacity: 1; }
    .cal-dia:focus-visible { outline: 2px solid var(--texto-forte); outline-offset: 1px; }
    .cal-numero { display: block; }
    .cal-marcas { display: flex; justify-content: center; flex-wrap: wrap; gap: 2px; margin-top: 2px; }
    .cal-marca {
      display: inline-block; min-width: 1.3em; padding: 0 3px; border: 1px solid currentColor; border-radius: 4px;
      font-size: 0.66rem; line-height: 1.3; text-align: center; font-weight: 700;
    }
    .cal-legenda { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: 0.85rem; color: var(--texto-suave); }
    .cal-legenda li { display: flex; align-items: center; gap: 8px; }
    .cal-amostra { display: inline-grid; place-items: center; width: 30px; height: 26px; border-radius: 7px; border: 1px solid transparent; font-size: 0.8rem; flex: none; }
    .cal-amostra.ferias { background: var(--primaria); color: var(--primaria-texto); }
    .cal-amostra.folga { background: var(--primaria-suave); border: 1px dashed var(--primaria-forte); color: var(--texto); }
    .cal-mes-titulo { margin: 4px 0 0; font-size: 0.95rem; }
    .cal-feriados { margin: 0; padding-left: 18px; display: grid; gap: 4px; font-size: 0.9rem; }
    .cal-vazio { margin: 0; }
  `]
})
export class FeriasCalendarioComponent {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly mes = input.required<MesAno>();
  /** Os feriados dos anos que a tela já buscou (o mês mostrado pode ser de qualquer um). */
  readonly feriados = input<FeriadoDoAno[]>([]);
  readonly agendadas = input<Intervalo[]>([]);
  readonly janela = input<JanelaFerias | null>(null);
  /** O dia de hoje ('AAAA-MM-DD'), vindo da tela. */
  readonly hoje = input<string>('');
  readonly mudarMes = output<MesAno>();

  readonly idTitulo = `ferias-cal-titulo-${++proximoId}`;
  readonly origens = ORIGENS;
  readonly cabecalho = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'].map((nome) => ({ nome, letra: nome[0].toUpperCase() }));
  readonly titulo = computed(() => nomeDoMesAno(this.mes()));
  readonly semanas = computed(() => semanasDoMes(this.mes()));
  readonly doMes = computed(() => feriadosDoMes(this.feriados(), this.mes()));
  private readonly escolhido = signal<string | null>(null);
  /** O dia com tabindex 0: o que o teclado escolheu, se está no mês mostrado; senão o começo da opção escolhida, se cai nele, ou o dia 1. */
  readonly foco = computed(() => {
    const m = this.mes();
    const noMes = (iso: string) => mesDe(iso).ano === m.ano && mesDe(iso).mes === m.mes;
    const e = this.escolhido();
    const j = this.janela();
    if (e && noMes(e)) return e;
    return j && noMes(j.inicio) ? j.inicio : `${m.ano}-${String(m.mes).padStart(2, '0')}-01`;
  });

  marcas(d: DiaDaGrade) { return marcasDoDia(d.iso, this.feriados(), this.agendadas(), this.janela()); }
  rotulo(d: DiaDaGrade, m: ReturnType<FeriasCalendarioComponent['marcas']>): string { return rotuloDoDia(d.iso, m); }
  letra(f: FeriadoDoAno): string { return origemDoFeriado(f).letra; }
  nomeOrigem(f: FeriadoDoAno): string { return origemDoFeriado(f).nome; }
  dia(f: FeriadoDoAno): string { return diaMes(f.data); }
  semana(f: FeriadoDoAno): string { return this.cabecalho[diaDaSemana(f.data)].nome; }

  ir(passo: number): void {
    this.mudarMes.emit(somarMeses(this.mes(), passo));
  }

  tecla(e: KeyboardEvent): void {
    const novo = focoDepoisDaTecla(this.foco(), e.key, e.shiftKey);
    if (!novo) return;
    e.preventDefault();
    this.escolhido.set(novo);
    const m = mesDe(novo);
    if (m.ano !== this.mes().ano || m.mes !== this.mes().mes) this.mudarMes.emit(m);
    // O foco real só vai depois de a grade ser desenhada com o mês novo.
    afterNextRender(() => this.elemento.nativeElement.querySelector<HTMLElement>(`[data-iso="${novo}"]`)?.focus(), { injector: this.injector });
  }
}
