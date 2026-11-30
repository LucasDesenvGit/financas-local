import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, linkedSignal, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FeriadoLocal, SalvarFeriadoLocal } from '../../core/modelos';
import { CampoDataComponent } from '../../compartilhado/ui/campo-data.component';

/** O que a pessoa preenche; `id` é o do feriado em edição, ou null ao cadastrar. */
export interface RascunhoFeriadoLocal { id: number | null; data: string; nome: string; repeteTodoAno: boolean; }

export function rascunhoVazio(): RascunhoFeriadoLocal { return { id: null, data: '', nome: '', repeteTodoAno: true }; }

export function corpoDoFeriado(r: RascunhoFeriadoLocal): SalvarFeriadoLocal {
  return { data: r.data, nome: r.nome.trim(), repeteTodoAno: r.repeteTodoAno };
}

/**
 * #851 (ADR 0065, ADR 0059): o cadastro dos feriados locais (estaduais e municipais) de Trabalho › Férias. Eles entram nas
 * melhores datas e no calendário. A lista e o formulário ficam juntos, e editar traz o feriado para o formulário (Nielsen 3 e
 * 6: dá para cancelar, e o que vale está à vista). A cópia de edição volta ao vazio sempre que a tela troca a lista (depois de
 * gravar ou apagar). Só recebe e avisa: a tela chama a API e confirma o "Apagar".
 */
@Component({
  selector: 'app-ferias-feriados-locais',
  imports: [FormsModule, DatePipe, CampoDataComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    @if (locais().length) {
      <ul class="fl-lista">
        @for (l of locais(); track l.id) {
          <li>
            <span><strong>{{ l.data | date: 'dd/MM/yyyy' }}</strong> {{ l.nome }} <span class="texto-suave">({{ l.repeteTodoAno ? 'todo ano' : 'só neste ano' }})</span></span>
            <span class="fl-acoes">
              <button type="button" class="botao botao-pequeno" (click)="editar(l)">Editar<span class="so-leitor"> o feriado {{ l.nome }}</span></button>
              <button type="button" class="botao botao-pequeno botao-perigo" (click)="apagar.emit(l)">Apagar<span class="so-leitor"> o feriado {{ l.nome }}</span></button>
            </span>
          </li>
        }
      </ul>
    } @else {
      <p class="texto-suave fl-vazio">Nenhum feriado local cadastrado. Os nacionais e os de data móvel já vêm no site.</p>
    }

    @let r = rascunho();
    <form class="formulario fl-form" (ngSubmit)="salvar.emit(r)" #f="ngForm" [attr.aria-label]="r.id ? 'Editar feriado local' : 'Novo feriado local'">
      <div class="fl-campos">
        <label>Data <app-campo-data name="data-feriado" [(ngModel)]="r.data" obrigatorio /></label>
        <label>Nome <input name="nome-feriado" [(ngModel)]="r.nome" required maxlength="100" placeholder="Aniversário da cidade"></label>
      </div>
      <label class="checkbox"><input type="checkbox" name="repete-feriado" [(ngModel)]="r.repeteTodoAno"> Repete todo ano, no mesmo dia e mês</label>
      @if (erro(); as msg) { <p class="aviso-inline" role="alert">{{ msg }}</p> }
      <div class="rodape-form">
        <span class="cresce"></span>
        @if (r.id) { <button type="button" class="botao" (click)="limpar()">Cancelar</button> }
        <button class="botao botao-primario" [disabled]="f.invalid || !r.data || ocupado()">{{ r.id ? 'Salvar o feriado' : 'Adicionar o feriado' }}</button>
      </div>
    </form>
  `,
  styles: [`
    :host { display: grid; gap: 12px; }
    .fl-lista { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .fl-lista li { display: flex; justify-content: space-between; align-items: center; gap: 8px 12px; flex-wrap: wrap; border: 1px solid var(--linha); border-radius: 10px; padding: 8px 12px; }
    .fl-acoes { display: flex; gap: 8px; }
    .fl-vazio { margin: 0; }
    .fl-form { border-top: 1px solid var(--linha); padding-top: 12px; }
    .fl-campos { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
  `]
})
export class FeriasFeriadosLocaisComponent {
  readonly locais = input<FeriadoLocal[]>([]);
  /** O 400 da API, em texto: qual campo e o que está errado (WCAG 3.3.1). */
  readonly erro = input<string | null>(null);
  readonly ocupado = input(false);
  readonly salvar = output<RascunhoFeriadoLocal>();
  readonly apagar = output<FeriadoLocal>();

  readonly rascunho = linkedSignal<RascunhoFeriadoLocal>(() => { this.locais(); return rascunhoVazio(); });

  editar(l: FeriadoLocal): void {
    this.rascunho.set({ id: l.id, data: l.data, nome: l.nome, repeteTodoAno: l.repeteTodoAno });
  }

  limpar(): void { this.rascunho.set(rascunhoVazio()); }
}
