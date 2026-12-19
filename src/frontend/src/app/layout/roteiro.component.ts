import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, Injector, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { AvisosService } from '../core/avisos.service';
import { PassoRoteiro, ROTEIROS } from '../compartilhado/roteiro/roteiros';
import { foiVisto, primeiraMaiuscula, marcarVisto, posicaoDoBalao } from './roteiro';

/**
 * Roteiro de primeiro uso de uma tela (#194, ADR 0076): um balão que passa pelos elementos marcados com `data-roteiro`,
 * "1 de 4", Voltar, Próximo e "Pular o roteiro". Abre sozinho na primeira vez que a pessoa entra na tela e a pedido
 * ("Roteiro", na barra de cima). Os passos estão em `compartilhado/roteiro/roteiros.ts`.
 *
 * - Não bloqueia a tela: nada escurece nem trava, e a pessoa segue usando a página (Nielsen 3). O elemento do passo
 *   ganha um contorno (`data-roteiro-ativo`, styles.css) e o balão fica na top layer, como o do glossário (ADR 0020).
 * - Teclado e leitor de tela (WCAG 2.1.1, 2.4.3, 2.4.7, 4.1.3): o foco vai para "Próximo" e a troca de passo é anunciada
 *   na região `aria-live`; Esc fecha e o foco volta para onde estava. O balão não depende de hover e cabe em 320 px.
 * - Sem animação própria e com a rolagem instantânea: "reduzir movimento" não tem o que reduzir.
 * - Passo cujo elemento não existe ou não está à vista é pulado e o "N de M" conta só os que cabem. Sem nenhum, o roteiro
 *   não abre e não conta como visto. Terminar, "Pular" e Esc marcam como visto; sair da tela no meio, não.
 */
@Component({
  selector: 'app-roteiro',
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    @if (aberto() && passo(); as p) {
      <div #balao class="roteiro-balao" popover="manual" role="dialog" aria-labelledby="roteiro-titulo"
        [style.top.px]="posicao().top" [style.left.px]="posicao().left" [style.opacity]="medido() ? null : 0">
        <div class="roteiro-texto" aria-live="polite" aria-atomic="true">
          <p class="roteiro-contagem">{{ indice() + 1 }} de {{ passos().length }}</p>
          <h2 id="roteiro-titulo">{{ p.titulo }}</h2>
          <p>{{ maiuscula(p.texto) }}</p>
        </div>
        <div class="roteiro-acoes">
          <button type="button" class="link roteiro-pular" (click)="encerrar()">Pular o roteiro</button>
          <button type="button" class="botao botao-pequeno" [disabled]="indice() === 0" (click)="voltar()">Voltar</button>
          <button #proximo type="button" class="botao botao-primario botao-pequeno" (click)="avancar()">{{
            indice() === passos().length - 1 ? 'Concluir' : 'Próximo' }}</button>
        </div>
      </div>
    }
  `
})
export class RoteiroComponent {
  /** Chave da tela aberta no `ROTEIROS` (a do `AJUDA_POR_ROTA`); null quando a tela não tem roteiro. */
  readonly chave = input<string | null>(null);
  /** O passo é do menu: o shell abre o grupo da tela e, no celular, a gaveta (`mostrarTelaNoMenu`). */
  readonly menuPedido = output<string>();
  /** O roteiro saiu do passo do menu: o shell fecha a gaveta que o roteiro abriu. */
  readonly menuLiberado = output<void>();

  readonly aberto = signal(false);
  /** Os passos que cabem agora (os que sumiram saem da lista). */
  readonly passos = signal<PassoRoteiro[]>([]);
  readonly indice = signal(0);
  readonly maiuscula = primeiraMaiuscula;
  readonly passo = computed(() => this.passos()[this.indice()] ?? null);
  readonly posicao = signal({ top: 0, left: 0 });
  /** O balão só aparece depois de medido e posicionado (senão piscaria no canto da janela); invisível por opacity, que ainda aceita o foco, e não por visibility. */
  readonly medido = signal(false);

  /** Espera do menu: a gaveta do celular desliza em 220 ms (ShellComponent.DURACAO_MS) e o alvo só vale depois. */
  static readonly ESPERA_DO_MENU_MS = 260;
  /** Quanto esperar o alvo do 1º passo aparecer na abertura automática (a tela ainda carrega os dados). */
  static readonly ESPERA_DO_ALVO_MS = 3000;
  private static readonly INTERVALO_MS = 150;

  private readonly injector = inject(Injector);
  private readonly avisos = inject(AvisosService);
  private readonly balao = viewChild<ElementRef<HTMLElement>>('balao');
  private readonly proximo = viewChild<ElementRef<HTMLButtonElement>>('proximo');
  private focoAnterior: HTMLElement | null = null;
  private espera: ReturnType<typeof setInterval> | null = null;
  private menuAtivo = false;
  /** Cada abertura, passo e fechamento troca a geração: o que estava esperando (o menu, o alvo) vê que ficou velho. */
  private geracao = 0;
  private readonly aoRolar = () => this.posicionar();

  constructor() {
    // Trocar de tela fecha o roteiro (sem marcar) e, se a nova tem roteiro ainda não visto, abre sozinho.
    effect(() => {
      const chave = this.chave();
      untracked(() => {
        this.parar(false);
        if (chave && ROTEIROS[chave] && !foiVisto(chave)) this.iniciar(chave, false);
      });
    });
    // Destruído, o shell não ouve mais: a gaveta já não é assunto do roteiro, e emitir avisaria de saída destruída.
    inject(DestroyRef).onDestroy(() => { this.menuAtivo = false; this.parar(false); });
  }

  /** "Roteiro", na barra de cima: abre de novo, do primeiro passo. */
  rever(): void {
    const chave = this.chave();
    if (!chave || !ROTEIROS[chave]) return;
    const foco = document.activeElement;
    this.parar(false);
    this.focoAnterior = foco instanceof HTMLElement ? foco : null;
    this.iniciar(chave, true);
  }

  avancar(): void {
    if (this.indice() >= this.passos().length - 1) this.encerrar();
    else void this.chegarAo(this.indice() + 1, 1);
  }

  voltar(): void {
    if (this.indice() > 0) void this.chegarAo(this.indice() - 1, -1);
  }

  /** Concluir, "Pular o roteiro" e Esc: a tela conta como vista e o foco volta para onde estava. */
  encerrar(): void {
    const chave = this.chave();
    if (chave) marcarVisto(chave);
    this.parar(true);
  }

  @HostListener('document:keydown.escape', ['$event'])
  aoApertarEsc(ev: Event): void {
    if (this.aberto() && !ev.defaultPrevented) this.encerrar();
  }

  @HostListener('window:resize')
  aoRedimensionar(): void {
    this.posicionar();
  }

  /**
   * Abre quando o alvo do 1º passo está à vista. A abertura automática espera até 3 s por ele (os dados chegam depois da
   * tela); a pedida só olha uma vez. Passa o prazo, abre com os passos que couberem, e sem nenhum, não abre.
   */
  private iniciar(chave: string, aPedido: boolean): void {
    const todos = ROTEIROS[chave];
    const geracao = ++this.geracao;
    if (!aPedido) this.focoAnterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const limite = Date.now() + (aPedido ? 0 : RoteiroComponent.ESPERA_DO_ALVO_MS);
    const tentar = () => {
      if (geracao !== this.geracao) return this.pararEspera();
      const cabem = todos.filter((p) => this.cabe(p));
      if (!this.cabe(todos[0]) && Date.now() < limite) return;
      this.pararEspera();
      // O passo do menu só se confirma ao abrir o menu: sozinho, não faz roteiro.
      if (!cabem.some((p) => !p.menu)) {
        if (aPedido) this.avisos.info('Nada para mostrar nesta tela agora.');
        return;
      }
      document.addEventListener('scroll', this.aoRolar, true);
      this.passos.set(cabem);
      void this.chegarAo(0, 1);
    };
    // A pedido, a tela já está pronta: olha na hora. Na abertura automática o primeiro olhar é depois de um intervalo,
    // para a tela terminar de desenhar os blocos de dentro dela (o alvo do 1º passo não vem antes dos outros).
    if (aPedido) tentar();
    if (geracao === this.geracao && this.espera === null && !this.aberto() && !aPedido) {
      this.espera = setInterval(tentar, RoteiroComponent.INTERVALO_MS);
    }
  }

  /** Mostra o passo `i`, pulando os que sumiram no caminho (`sentido`: 1 vai, -1 volta). */
  private async chegarAo(i: number, sentido: 1 | -1): Promise<void> {
    const geracao = ++this.geracao;
    const lista = this.passos();
    const p = lista[i];
    if (!p) return;
    if (p.menu) {
      this.menuAtivo = true;
      this.menuPedido.emit(p.menu);
      await new Promise((r) => setTimeout(r, RoteiroComponent.ESPERA_DO_MENU_MS));
      if (geracao !== this.geracao) return;
    } else if (this.menuAtivo) {
      this.menuAtivo = false;
      this.menuLiberado.emit();
      // A gaveta aberta deixa a página em `inert`: espera o DOM refletir o fechamento antes de medir o alvo.
      await new Promise((r) => setTimeout(r));
      if (geracao !== this.geracao) return;
    }
    const el = this.elemento(p.alvo);
    if (!el || !this.visivel(el)) {
      // Sumiu (ou o menu não pôde abrir): sai da lista, e o "N de M" passa a contar sem ele.
      const resto = lista.filter((x) => x !== p);
      this.passos.set(resto);
      if (!resto.length) return this.parar(false);
      if (sentido === 1) return i < resto.length ? this.chegarAo(i, 1) : this.encerrar();
      return i > 0 ? this.chegarAo(i - 1, -1) : this.chegarAo(0, 1);
    }
    this.marcarAlvo(el);
    if (!p.menu) el.scrollIntoView({ block: el.getBoundingClientRect().height > window.innerHeight / 2 ? 'start' : 'center', behavior: 'instant' });
    this.indice.set(i);
    this.aberto.set(true);
    afterNextRender(() => this.depoisDeDesenhar(), { injector: this.injector });
  }

  private depoisDeDesenhar(): void {
    const balao = this.balao()?.nativeElement;
    if (!balao) return;
    if (!balao.matches(':popover-open')) balao.showPopover();
    this.posicionar();
    // O foco fica em "Próximo": o balão é o que se lê e Enter segue o roteiro. "Voltar" some do Tab no 1º passo.
    if (!balao.contains(document.activeElement)) this.proximo()?.nativeElement.focus({ preventScroll: true });
  }

  private posicionar(): void {
    const p = this.passo();
    const balao = this.balao()?.nativeElement;
    const el = p ? this.elemento(p.alvo) : null;
    if (!p || !balao || !el) return;
    const r = el.getBoundingClientRect();
    const b = balao.getBoundingClientRect();
    // Só a parte do alvo que está na janela conta: um alvo alto não empurra o balão para fora dela.
    const topo = Math.max(r.top, 0);
    const base = Math.min(r.bottom, window.innerHeight);
    const esquerda = Math.max(r.left, 0);
    const direita = Math.min(r.right, window.innerWidth);
    this.posicao.set(posicaoDoBalao(
      { top: topo, left: esquerda, width: Math.max(0, direita - esquerda), height: Math.max(0, base - topo) },
      { largura: b.width, altura: b.height }, { largura: window.innerWidth, altura: window.innerHeight }));
    this.medido.set(true);
  }

  /** Fecha tudo: espera, contorno, gaveta do menu e, se foi a pessoa quem fechou, o foco volta. */
  private parar(devolverFoco: boolean): void {
    this.geracao++;
    this.pararEspera();
    document.removeEventListener('scroll', this.aoRolar, true);
    document.querySelectorAll('[data-roteiro-ativo]').forEach((e) => e.removeAttribute('data-roteiro-ativo'));
    // Fechando a gaveta, a página volta de `inert` só depois do próximo desenho: o foco espera por ele.
    const gavetaAberta = this.menuAtivo;
    if (gavetaAberta) {
      this.menuAtivo = false;
      this.menuLiberado.emit();
    }
    this.aberto.set(false);
    this.medido.set(false);
    this.passos.set([]);
    this.indice.set(0);
    const foco = this.focoAnterior;
    this.focoAnterior = null;
    if (devolverFoco && foco) {
      const devolver = () => { if (foco.isConnected) foco.focus({ preventScroll: true }); };
      if (gavetaAberta) setTimeout(devolver);
      else devolver();
    }
  }

  private pararEspera(): void {
    if (this.espera !== null) clearInterval(this.espera);
    this.espera = null;
  }

  private marcarAlvo(el: HTMLElement): void {
    document.querySelectorAll('[data-roteiro-ativo]').forEach((e) => e.removeAttribute('data-roteiro-ativo'));
    el.setAttribute('data-roteiro-ativo', '');
  }

  private elemento(alvo: string): HTMLElement | null {
    return document.querySelector<HTMLElement>(`[data-roteiro="${alvo}"]`);
  }

  /** O passo cabe agora: o alvo existe e está à vista (o de menu só se sabe depois de abrir o menu). */
  private cabe(p: PassoRoteiro): boolean {
    if (p.menu) return true;
    const el = this.elemento(p.alvo);
    return !!el && this.visivel(el);
  }

  /** À vista: fora de um `inert` (gaveta fechada, menu recolhido) e visível pelo CSS. O jsdom não tem `checkVisibility`. */
  private visivel(el: HTMLElement): boolean {
    if (el.closest('[inert]')) return false;
    return typeof el.checkVisibility === 'function' ? el.checkVisibility() : true;
  }
}
