import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AvisosService } from '../../core/avisos.service';
import { mensagemDeErro } from '../../core/erro.interceptor';
import { FiiOportunidade, Oportunidade, RegrasOportunidade } from '../../core/modelos';
import { TermoComponent } from '../../compartilhado/glossario/termo.component';
import { MoedaPipe } from '../../compartilhado/moeda.pipe';
import { CampoValorComponent } from '../../compartilhado/ui/campo-valor.component';
import {
  QUEDA_MAXIMA, lerPercentual, nomeDaReferencia, percentualParaCampo, tituloDaOportunidade
} from './oportunidades';

/**
 * #7: o aviso de oportunidade em FIIs, na aba FIIs (o texto do aviso no sino manda para cá).
 * - À vista, só a resposta: o que está valendo agora (Shneiderman: overview first; Nielsen 1). As regras e o histórico
 *   ficam a um clique (NN/g, Progressive Disclosure; WAI-ARIA, Disclosure).
 * - A regra geral tem "Salvar", então é caixa de marcar e não interruptor (NN/g, Toggle-Switch Guidelines; ADR 0032).
 * - O preço-alvo é salvo na própria linha, com o preço médio e a cotação ao lado para decidir (Nielsen 6).
 */
@Component({
  selector: 'app-investimentos-oportunidades',
  imports: [FormsModule, DatePipe, MoedaPipe, CampoValorComponent, TermoComponent],
  templateUrl: './investimentos-oportunidades.component.html',
  styleUrl: './investimentos-oportunidades.component.css',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class InvestimentosOportunidadesComponent {
  private readonly api = inject(ApiService);
  private readonly avisos = inject(AvisosService);

  /** Incrementado pela página quando a carteira muda, para recarregar. */
  readonly versao = input(0);

  readonly QUEDA_MAXIMA = QUEDA_MAXIMA;
  readonly tituloDe = tituloDaOportunidade;
  readonly referencia = nomeDaReferencia;

  readonly regras = signal<RegrasOportunidade | null>(null);
  readonly historico = signal<Oportunidade[]>([]);
  readonly aberto = signal(false);
  readonly salvando = signal(false);
  readonly valendo = computed(() => this.historico().filter((o) => o.ativa));
  readonly algumaRegra = computed(() => {
    const r = this.regras();
    return !!r && (r.quedaLigada || r.fiis.some((f) => f.precoAlvo !== null));
  });
  /** Sem FII em carteira e sem histórico, não há o que mostrar. */
  readonly temOQueMostrar = computed(() => !!this.regras()?.fiis.length || this.historico().length > 0);

  /* O formulário e os campos de alvo: o que está digitado, até a API confirmar. */
  quedaLigada = false;
  percentual = '';
  erroPercentual = false;
  readonly alvos = signal<Record<number, number | null>>({});

  constructor() {
    effect(() => {
      this.versao();
      untracked(() => this.carregar());
    });
  }

  carregar(): void {
    this.api.oportunidades().subscribe({
      next: (r) => {
        this.regras.set(r);
        this.quedaLigada = r.quedaLigada;
        this.percentual = percentualParaCampo(r.quedaPercentual);
        this.erroPercentual = false;
        this.alvos.set(Object.fromEntries(r.fiis.map((f) => [f.ativoId, f.precoAlvo])));
      },
      error: (e) => this.avisos.erro(mensagemDeErro(e))
    });
    this.carregarHistorico();
  }

  private carregarHistorico(): void {
    this.api.historicoOportunidades().subscribe({
      next: (h) => this.historico.set(h),
      error: (e) => this.avisos.erro(mensagemDeErro(e))
    });
  }

  salvarQueda(): void {
    const percentual = lerPercentual(this.percentual);
    this.erroPercentual = percentual === null;
    if (percentual === null) return;
    this.salvando.set(true);
    const ligada = this.quedaLigada;
    this.api.definirQueda(ligada, percentual).subscribe({
      next: () => {
        this.salvando.set(false);
        this.avisos.sucesso(ligada ? 'Aviso de queda ligado.' : 'Aviso de queda desligado.');
        this.percentual = percentualParaCampo(percentual);
        // Sem reler as regras: a resposta chegaria por cima de um preço-alvo que a pessoa já esteja digitando.
        this.regras.update((r) => r && { ...r, quedaLigada: ligada, quedaPercentual: percentual });
        this.carregarHistorico();
      },
      error: (e) => {
        this.salvando.set(false);
        this.avisos.erro(mensagemDeErro(e));
      }
    });
  }

  digitarAlvo(f: FiiOportunidade, valor: number | null): void {
    this.alvos.update((a) => ({ ...a, [f.ativoId]: valor }));
  }

  salvarAlvo(f: FiiOportunidade, valor: number | null): void {
    if (valor === f.precoAlvo) return;
    this.api.definirPrecoAlvo(f.ativoId, valor).subscribe({
      next: () => {
        this.avisos.sucesso(valor === null ? `Preço-alvo de ${f.ticker} removido.` : `Preço-alvo de ${f.ticker} salvo.`);
        // Só este fundo: o que está digitado nos outros campos e no percentual fica.
        this.regras.update((r) => r && { ...r, fiis: r.fiis.map((x) => (x.ativoId === f.ativoId ? { ...x, precoAlvo: valor } : x)) });
        this.carregarHistorico();
      },
      error: (e) => {
        // O campo volta ao valor que está gravado: não parece salvo o que não foi.
        this.digitarAlvo(f, f.precoAlvo);
        this.avisos.erro(mensagemDeErro(e));
      }
    });
  }
}
