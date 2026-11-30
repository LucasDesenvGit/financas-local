import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { JanelaFerias, PeriodoFerias, RecomendacaoFerias, SemanaDeTrabalho } from '../../core/modelos';
import { TermoComponent } from '../../compartilhado/glossario/termo.component';
import { ListaSuspensaDirective } from '../../compartilhado/ui/lista-suspensa.directive';
import { diaMesAno, inicioDaJanela, regraDeInicio, tamanhosDoSaldo, textoDaJanela } from './ferias-datas';

/**
 * #851 (ADR 0065, ADR 0059): a lista das melhores datas de Trabalho › Férias, do maior ganho para o menor, com o filtro de
 * tamanho (Shneiderman: filtrar e ver o detalhe sob demanda; Nielsen 6: o tamanho já vem escolhido, o texto de cada opção
 * diz tudo). Escolher uma opção a mostra no calendário; "Agendar" só avisa a tela, que preenche o formulário sem gravar
 * (Nielsen 5 e 3: confirmar antes de gravar). Só recebe e avisa: a tela chama a API.
 */
@Component({
  selector: 'app-ferias-melhores-datas',
  imports: [FormsModule, ListaSuspensaDirective, TermoComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="md-filtros">
      @if (periodos().length > 1) {
        <label>Período
          <select name="periodo-datas" [ngModel]="periodoInicio()" (ngModelChange)="periodoMudou.emit($event)">
            @for (p of periodos(); track p.inicio) {
              <option [ngValue]="p.inicio">{{ dataCompleta(p.inicio) }} a {{ dataCompleta(p.fim) }} ({{ p.saldo }} dias)</option>
            }
          </select>
        </label>
      }
      <label>Dias de férias
        <select name="tamanho-datas" [ngModel]="tamanho()" (ngModelChange)="tamanhoMudou.emit(+$event)">
          @for (n of tamanhos(); track n) { <option [ngValue]="n">{{ n }} dias</option> }
        </select>
      </label>
    </div>
    <p class="texto-suave md-regra">{{ regra() }}</p>

    @if (carregando()) {
      <p class="texto-suave" role="status">Procurando as datas…</p>
    } @else if (janelas().length) {
      <p class="texto-suave md-resumo" role="status">{{ janelas().length }} {{ janelas().length === 1 ? 'opção' : 'opções' }} para {{ tamanho() }} dias, da que mais <app-termo chave="folgaEmendada">emenda folga</app-termo> para a que menos.</p>
      <ol class="md-lista">
        @for (j of janelas(); track j.inicio) {
          <li [class.escolhida]="j.inicio === escolhida()?.inicio">
            <button type="button" class="md-opcao" [attr.aria-pressed]="j.inicio === escolhida()?.inicio" (click)="escolher.emit(j)">
              <span class="etiqueta etiqueta-sucesso">+{{ j.ganho }} {{ j.ganho === 1 ? 'dia' : 'dias' }} de folga</span>
              <strong>{{ texto(j) }}</strong>
              <span class="texto-suave">{{ inicio(j) }}</span>
            </button>
            <button type="button" class="botao botao-pequeno" (click)="agendar.emit(j)">Agendar<span class="so-leitor"> {{ j.dias }} dias a partir de {{ dataCompleta(j.inicio) }}</span></button>
          </li>
        }
      </ol>
    } @else if (periodoAtual()?.vencida) {
      <p class="vazio">O prazo para tirar as férias deste período já passou (até {{ dataCompleta(periodoAtual()!.fimConcessivo) }}): não há data para
        sugerir. Agende pelo formulário.</p>
    } @else {
      <p class="vazio">Sem sugestão para {{ tamanho() }} dias neste período: não há data que emende folga, ou a divisão não respeita as frações
        (uma de 14 dias ou mais, as outras de 5 ou mais). Tente outro tamanho.</p>
    }
  `,
  styles: [`
    :host { display: grid; gap: 10px; align-content: start; }
    .md-filtros { display: flex; gap: 12px; flex-wrap: wrap; }
    .md-filtros label { min-width: 0; }
    .md-regra, .md-resumo { margin: 0; font-size: 0.88rem; }
    .md-lista { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .md-lista li { display: grid; gap: 8px; justify-items: start; border: 1px solid var(--linha); border-radius: 10px; padding: 10px; }
    .md-lista li.escolhida { border-color: var(--primaria); box-shadow: inset 0 0 0 1px var(--primaria); background: var(--primaria-suave); }
    .md-opcao {
      display: grid; gap: 4px; justify-items: start; text-align: left; width: 100%; padding: 2px; background: none; border: 0;
      font: inherit; color: inherit; cursor: pointer; border-radius: 8px;
    }
    .md-opcao:focus-visible { outline: 2px solid var(--primaria); outline-offset: 2px; }
    .md-opcao strong { font-weight: 600; overflow-wrap: anywhere; }
  `]
})
export class FeriasMelhoresDatasComponent {
  /** Os períodos com saldo: o seletor só aparece com mais de um. */
  readonly periodos = input<PeriodoFerias[]>([]);
  readonly periodoInicio = input<string | null>(null);
  readonly tamanho = input.required<number>();
  readonly semana = input<SemanaDeTrabalho>(5);
  /** A resposta do período escolhido (null enquanto não veio, ou quando o período não tem data). */
  readonly recomendacao = input<RecomendacaoFerias | null>(null);
  readonly carregando = input(false);
  readonly escolhida = input<JanelaFerias | null>(null);

  readonly periodoMudou = output<string>();
  readonly tamanhoMudou = output<number>();
  readonly escolher = output<JanelaFerias>();
  readonly agendar = output<JanelaFerias>();

  readonly periodoAtual = computed(() => this.periodos().find((p) => p.inicio === this.periodoInicio()));
  readonly tamanhos = computed(() => tamanhosDoSaldo(this.periodoAtual()?.saldo ?? 0));
  readonly janelas = computed(() => this.recomendacao()?.tamanhos.find((t) => t.dias === this.tamanho())?.janelas ?? []);
  readonly regra = computed(() => regraDeInicio(this.semana()));
  readonly texto = textoDaJanela;
  readonly inicio = inicioDaJanela;
  readonly dataCompleta = diaMesAno;
}
