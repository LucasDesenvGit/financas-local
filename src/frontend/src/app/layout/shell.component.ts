import { Component, DestroyRef, ElementRef, HostListener, Injector, afterNextRender, computed, inject, signal, viewChild, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ajudaDaUrl } from '../paginas/manual/ajuda-por-rota';
import { BotaoPrivacidadeComponent } from './botao-privacidade.component';
import { CalculadoraComponent } from './calculadora.component';
import { StatusSincronizacaoComponent } from './status-sincronizacao.component';
import { NotificacoesComponent } from './notificacoes.component';
import { ConfirmacaoComponent } from '../compartilhado/ui/confirmacao.component';
import { IconeComponent } from '../compartilhado/ui/icone.component';
import { Icones } from '../compartilhado/ui/icones';
import { MenuUsuarioComponent } from './menu-usuario.component';
import { ModulosService, listarDestinos } from '../core/modulos.service';
import { LucideIcon } from '@lucide/angular';

export interface ItemMenu { rota: string; rotulo: string; icone: LucideIcon; }

/**
 * Grupo do menu (#227, ADR 0046): telas do mesmo assunto, atrás de um cabeçalho que abre e fecha. São os mesmos
 * grupos, com os mesmos nomes e a mesma ordem, dos módulos do roteiro de primeiro uso (#193). No código é "grupo",
 * nunca "modulo": "módulo" é a funcionalidade que se liga e desliga (#190).
 */
export interface GrupoMenu { id: string; rotulo: string; icone: LucideIcon; telas: ItemMenu[]; }

/** Uma linha do menu: uma tela solta (o Painel) ou um grupo de telas. */
export type EntradaMenu = ItemMenu | GrupoMenu;

export function ehGrupo(entrada: EntradaMenu): entrada is GrupoMenu {
  return 'telas' in entrada;
}

/**
 * Menu lateral do Finanças, o núcleo. Toda tela daqui precisa de seção no manual (AJUDA_POR_ROTA; teste de
 * regressão). Tela nova entra no grupo do assunto dela; grupo novo só quando nenhum serve e ele junta duas telas ou
 * mais (ADR 0046). O Manual fica fora, solto no rodapé do menu: é a ajuda de tudo.
 */
export const MENU: EntradaMenu[] = [
  { rota: '/painel', rotulo: 'Painel', icone: Icones.painel },
  {
    id: 'movimentacao', rotulo: 'Movimentação', icone: Icones.grupoMovimentacao, telas: [
      { rota: '/transacoes', rotulo: 'Transações', icone: Icones.transacoes },
      { rota: '/contas', rotulo: 'Contas e cartões', icone: Icones.contas },
      { rota: '/contas-a-pagar', rotulo: 'Contas a pagar', icone: Icones.contasAPagar }
    ]
  },
  {
    id: 'planejamento', rotulo: 'Planejamento', icone: Icones.grupoPlanejamento, telas: [
      { rota: '/orcamentos', rotulo: 'Orçamentos', icone: Icones.orcamentos },
      { rota: '/metas', rotulo: 'Metas', icone: Icones.metas }
    ]
  },
  {
    id: 'patrimonio', rotulo: 'Patrimônio', icone: Icones.grupoPatrimonio, telas: [
      { rota: '/investimentos', rotulo: 'Investimentos', icone: Icones.investimentos },
      { rota: '/emprestimos', rotulo: 'Empréstimos e financiamentos', icone: Icones.emprestimos }
    ]
  },
  {
    id: 'analises', rotulo: 'Análises', icone: Icones.grupoAnalises, telas: [
      { rota: '/relatorios', rotulo: 'Relatórios', icone: Icones.relatorios },
      { rota: '/anual', rotulo: 'Visão anual', icone: Icones.visaoAnual },
      { rota: '/projecao', rotulo: 'Projeção', icone: Icones.projecao }
    ]
  },
  {
    id: 'ajustes', rotulo: 'Ajustes', icone: Icones.grupoAjustes, telas: [
      { rota: '/categorias', rotulo: 'Categorias e regras', icone: Icones.categorias },
      { rota: '/configuracoes', rotulo: 'Configurações', icone: Icones.configuracoes }
    ]
  }
];

/**
 * Uma área do site no seletor do canto do menu (#956, ADR 0046): o Finanças (o núcleo) ou um módulo (#190, ADR 0064).
 * Cada uma tem o menu lateral dele; escolher uma abre a primeira tela do menu. Área de módulo (`modulo`) só aparece
 * com ele ligado.
 */
export interface AreaDoSite { id: string; rotulo: string; subtitulo: string; icone: LucideIcon; menu: EntradaMenu[]; modulo?: string; }

/** O Finanças primeiro; depois os módulos, na ordem em que entraram (Trabalho é o primeiro, #190). */
export const AREAS: AreaDoSite[] = [
  { id: 'financas', rotulo: 'Finanças', subtitulo: 'local e privado', icone: Icones.marca, menu: MENU },
  {
    // #209, #210: o módulo Trabalho. Seis telas: uma lista simples, sem grupos.
    id: 'trabalho', rotulo: 'Trabalho', subtitulo: 'salário e emprego', icone: Icones.grupoTrabalho, modulo: 'trabalho', menu: [
      { rota: '/trabalho/salario', rotulo: 'Salário', icone: Icones.trabalhoSalario },
      { rota: '/trabalho/holerites', rotulo: 'Holerites', icone: Icones.trabalhoHolerites },
      { rota: '/trabalho/decimo-terceiro', rotulo: '13º salário', icone: Icones.trabalhoDecimo },
      { rota: '/trabalho/ferias', rotulo: 'Férias', icone: Icones.trabalhoFerias },
      { rota: '/trabalho/fgts', rotulo: 'FGTS', icone: Icones.trabalhoFgts },
      { rota: '/trabalho/rescisao', rotulo: 'Rescisão', icone: Icones.trabalhoRescisao }
    ]
  },
  // #10: o módulo Notícias, uma tela só.
  { id: 'noticias', rotulo: 'Notícias', subtitulo: 'as do dia', icone: Icones.noticias, modulo: 'noticias', menu: [
    { rota: '/noticias', rotulo: 'Notícias', icone: Icones.noticias }
  ] }
];

/** Todas as telas de um menu, na ordem em que aparecem (as soltas e as de dentro dos grupos); sem menu, as de todas as áreas. */
export function telasDoMenu(menu?: EntradaMenu[]): ItemMenu[] {
  if (!menu) return AREAS.flatMap((a) => telasDoMenu(a.menu));
  return menu.flatMap((e) => (ehGrupo(e) ? e.telas : [e]));
}

/** A primeira tela da área: onde se chega ao escolhê-la no seletor (Painel no Finanças, Salário no Trabalho). */
export function inicioDaArea(area: AreaDoSite): string {
  return telasDoMenu(area.menu)[0].rota;
}

/** Caminho da URL, sem filtros nem âncora ("/transacoes?categoria=sem" → "/transacoes"). */
function caminho(url: string): string {
  return url.split(/[?#]/)[0];
}

/** O grupo em que fica a tela da URL (null para tela solta, como o Painel e o Manual). */
export function grupoDaUrl(url: string, menu: EntradaMenu[] = MENU): GrupoMenu | null {
  const atual = caminho(url);
  return menu.filter(ehGrupo)
    .find((g) => g.telas.some((t) => atual === t.rota || atual.startsWith(`${t.rota}/`))) ?? null;
}

/** A área da tela da URL ("/trabalho/ferias" → Trabalho); null para tela de nenhuma, como o Manual. */
export function areaDaUrl(url: string, areas: AreaDoSite[] = AREAS): AreaDoSite | null {
  const atual = caminho(url);
  return areas.find((a) => telasDoMenu(a.menu).some((t) => atual === t.rota || atual.startsWith(`${t.rota}/`))) ?? null;
}

/** Nome estável da tela para o roteiro (#194): "/contas-a-pagar" → "menu-tela-contas-a-pagar". */
export function roteiroDaTela(rota: string): string {
  return `menu-tela-${rota.slice(1)}`;
}

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, BotaoPrivacidadeComponent, CalculadoraComponent, MenuUsuarioComponent,
    IconeComponent, StatusSincronizacaoComponent, NotificacoesComponent, ConfirmacaoComponent],
  template: `
    <div class="app" [class.menu-aberto]="menuAberto()" [class.menu-recolhido]="recolhidoNoComputador()">
      <!-- #131: menu escondido (recolhido no computador, gaveta fechada no celular) fica fora do Tab (inert). -->
      <aside id="menu-lateral" class="lateral" [attr.inert]="menuVisivel() ? null : ''"
        (pointerdown)="inicioArraste($event)" (pointerup)="fimArraste($event)">
        <div class="lateral-topo">
          <!-- #956 (ADR 0046): a marca é o seletor de módulos. Mostra a área atual (Nielsen 1) e abre a lista do
               Finanças e dos módulos ligados; escolher um troca o menu lateral. Botão que mostra e esconde uma lista
               de links (WAI-ARIA APG, Disclosure Navigation), não role="menu": cada item leva a outra página. -->
          <div #seletor class="seletor-modulos">
            <button #botaoSeletor type="button" class="marca" aria-controls="lista-modulos"
              [attr.aria-expanded]="seletorAberto()" data-roteiro="seletor-modulos" (click)="seletorAberto.set(!seletorAberto())">
              <span class="marca-simbolo" aria-hidden="true"><app-icone [icone]="area().icone" [tamanho]="22" [traco]="2" /></span>
              <span class="marca-nome">
                <strong>{{ area().rotulo }}</strong>&ngsp;<small>{{ area().subtitulo }}</small>
              </span>
              <span class="so-leitor">, trocar de módulo</span>
              <app-icone class="marca-seta" [icone]="Icones.trocarModulo" [tamanho]="16" />
            </button>
            @if (seletorAberto()) {
              <div id="lista-modulos" class="lista-modulos">
                <ul>
                  @for (a of areasVisiveis(); track a.id) {
                    <li>
                      <a [routerLink]="inicioDaArea(a)" [attr.aria-current]="a.id === area().id ? 'true' : null"
                        [attr.data-roteiro]="'seletor-' + a.id" (click)="escolherArea()">
                        <span class="marca-simbolo" aria-hidden="true"><app-icone [icone]="a.icone" [tamanho]="18" [traco]="2" /></span>
                        <span class="marca-nome">
                          <strong>{{ a.rotulo }}</strong>&ngsp;<small>{{ a.subtitulo }}</small>
                        </span>
                        @if (a.id === area().id) {
                          <app-icone class="lista-modulos-atual" [icone]="Icones.marcado" [tamanho]="16" />
                        }
                      </a>
                    </li>
                  }
                </ul>
                <!-- Sem módulo ligado, a lista diz quais existem: quem não abre Configurações descobre (Nielsen 6). -->
                @if (areasVisiveis().length === 1) {
                  <p class="lista-modulos-dica">Nenhum módulo ligado. {{ modulosDesligados() }} ficam em Configurações › Módulos.</p>
                }
                <a class="lista-modulos-gerenciar" routerLink="/configuracoes" [queryParams]="{ aba: 'modulos' }"
                  (click)="escolherArea()">
                  <app-icone [icone]="Icones.configuracoes" [tamanho]="16" />
                  {{ areasVisiveis().length === 1 ? 'Ligar módulos' : 'Gerenciar módulos' }}
                </a>
              </div>
            }
          </div>
          <!-- Celular: saída visível da gaveta sem escolher uma tela (Nielsen 3); Esc e tocar fora também fecham. -->
          <button #botaoFechar type="button" class="botao-barra botao-fechar-menu so-celular" aria-label="Fechar menu"
            (click)="fecharGaveta()">
            <app-icone [icone]="Icones.fechar" [tamanho]="20" />
          </button>
        </div>

        <!-- #227 (ADR 0046): grupos que abrem e fecham. O cabeçalho é um botão (WAI-ARIA APG, Disclosure Pattern);
             as telas continuam links. Vários grupos podem ficar abertos (NN/g, Accordions on Desktop). Tocar num
             grupo não fecha a gaveta do celular; tocar numa tela, sim. data-roteiro: alvos estáveis do roteiro (#194). -->
        <nav class="menu" aria-label="Menu principal" data-roteiro="menu">
          <!-- #750: sem a lista, os módulos somem do menu; quem não abre Configurações › Módulos nem a tela de um
               módulo precisa ver por quê e poder tentar de novo ali (Nielsen 1 e 9). No topo: no fim do menu, ficava
               abaixo da dobra, no computador e no celular. -->
          @if (modulos.falhou()) {
            <p class="menu-aviso" role="status">
              Não deu para ler os módulos: eles estão fora da lista do canto.
              <button type="button" class="link" [disabled]="modulos.carregando()" (click)="modulos.carregar()">
                {{ modulos.carregando() ? 'Tentando…' : 'Tentar de novo' }}</button>
            </p>
          }
          @for (entrada of entradas(); track entrada.rotulo) {
            @if (grupoDe(entrada); as grupo) {
              <div class="grupo-menu">
                <button type="button" class="grupo-cabecalho" [id]="'menu-grupo-' + grupo.id + '-botao'"
                  [attr.aria-expanded]="estaAberto(grupo.id)" [attr.aria-controls]="'menu-grupo-' + grupo.id"
                  [class.contem-atual]="!estaAberto(grupo.id) && grupoAtual() === grupo.id"
                  [attr.data-roteiro]="'menu-grupo-' + grupo.id" (click)="alternarGrupo(grupo.id)">
                  <app-icone class="menu-icone" [icone]="grupo.icone" />
                  <span class="grupo-nome">{{ grupo.rotulo }}</span>
                  <!-- Grupo fechado com a tela aberta dentro: a pessoa vê (e ouve) onde está (Nielsen 1). -->
                  @if (!estaAberto(grupo.id) && grupoAtual() === grupo.id) {
                    <span class="grupo-marca-atual" aria-hidden="true"></span>
                    <span class="so-leitor">, tela atual está aqui</span>
                  }
                  <app-icone class="grupo-seta" [icone]="Icones.setaGrupo" [tamanho]="16" />
                </button>
                <!-- Fechado: fora do Tab e do leitor de tela (inert + visibility no CSS), sem sair do DOM, para animar. -->
                <div class="grupo-telas" role="group" [id]="'menu-grupo-' + grupo.id"
                  [attr.aria-labelledby]="'menu-grupo-' + grupo.id + '-botao'"
                  [class.fechado]="!estaAberto(grupo.id)" [attr.inert]="estaAberto(grupo.id) ? null : ''">
                  <div class="grupo-telas-dentro">
                    @for (item of grupo.telas; track item.rota) {
                      <a [routerLink]="item.rota" routerLinkActive="ativo" [attr.data-roteiro]="roteiroDaTela(item.rota)"
                        (click)="menuAberto.set(false)">
                        <app-icone class="menu-icone" [icone]="item.icone" />
                        {{ item.rotulo }}
                      </a>
                    }
                  </div>
                </div>
              </div>
            } @else if (telaDe(entrada); as item) {
              <a [routerLink]="item.rota" routerLinkActive="ativo" [attr.data-roteiro]="roteiroDaTela(item.rota)"
                (click)="menuAberto.set(false)">
                <app-icone class="menu-icone" [icone]="item.icone" />
                {{ item.rotulo }}
              </a>
            }
          }
          <!-- Manual solto no rodapé: o espaço empurra para baixo quando sobra altura e some quando não sobra. -->
          <div class="menu-espaco" aria-hidden="true"></div>
          <a routerLink="/manual" routerLinkActive="ativo" class="item-manual" data-roteiro="menu-tela-manual"
            (click)="menuAberto.set(false)">
            <app-icone class="menu-icone" [icone]="Icones.manual" />
            Manual
          </a>
        </nav>

      </aside>
      <!-- Fundo escuro da gaveta: tocar fora fecha. Para teclado, há o ✕ e o Esc. -->
      <div class="fundo-gaveta" aria-hidden="true" (click)="fecharGaveta()"></div>

      <!-- Com a gaveta aberta, o conteúdo atrás fica fora do Tab: o foco não se perde embaixo do escurecimento. -->
      <div class="conteudo" [attr.inert]="celular() && menuAberto() ? '' : null">
        <!-- UX-7: ações globais numa barra só, fixa no topo e na mesma posição no desktop e no celular. -->
        <header class="barra-superior">
          <!-- #131: o mesmo ☰ no computador (esconde/mostra o menu) e no celular (abre a gaveta); nome fixo,
               o estado vai no aria-expanded. -->
          <div #barraInicio class="barra-inicio">
            <button #botaoMenu type="button" class="botao-barra botao-menu" (click)="alternarMenu()"
              [attr.aria-expanded]="menuVisivel()" aria-controls="menu-lateral" aria-label="Menu de navegação">
              <app-icone [icone]="Icones.menuLateral" [tamanho]="20" />
            </button>
            <!-- #956: o nome da área atual (Finanças ou o módulo), que leva à primeira tela dela. -->
            <a class="barra-titulo so-celular" [routerLink]="inicio().rota" [attr.aria-label]="area().rotulo + ', ir para ' + inicio().rotulo">
              <span class="barra-titulo-simbolo" aria-hidden="true"><app-icone [icone]="area().icone" [tamanho]="16" [traco]="2" /></span>
              <span class="barra-titulo-nome">{{ area().rotulo }}</span>
            </a>
          </div>
          <div class="barra-acoes">
            <!-- #113: a seção do manual que explica a tela aberta (Nielsen 10: ajuda no contexto). -->
            @if (ajuda(); as a) {
              <a class="botao-barra botao-ajuda" [routerLink]="['/manual', a.capitulo]" [fragment]="a.secao"
                aria-label="Ajuda: como usar esta tela">
                <app-icone [icone]="Icones.ajuda" [tamanho]="18" /><span class="rotulo-ajuda">Ajuda</span>
              </a>
            }
            <!-- #327: avisos e orçamentos estourados, em qualquer tela (saíram do topo do Painel). -->
            <app-notificacoes />
            <app-status-sincronizacao />
            <app-botao-privacidade />
            <app-calculadora />
            <app-menu-usuario />
          </div>
        </header>
        <main #pagina class="pagina">
          <router-outlet />
        </main>
      </div>
    </div>
    <!-- #631 (ADR 0057): a confirmação do site, no lugar do confirm() do navegador; as telas a pedem ao ConfirmacaoService. -->
    <app-confirmacao />
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    .botao-ajuda { text-decoration: none; }
    .menu-espaco { flex: 1 0 10px; }
    .menu-aviso { margin: 0 12px 8px; font-size: 0.85rem; color: var(--texto-suave); }
    .menu-aviso .link { padding-left: 0; }
    .item-manual { border-top: 1px solid var(--linha); padding-top: 12px; }
    /* #956: o seletor de módulos. A lista abre por cima do menu, na largura do topo. */
    .seletor-modulos { position: relative; flex: 1; min-width: 0; display: flex; }
    .marca { border: 0; background: none; font: inherit; text-align: left; cursor: pointer; }
    .marca[aria-expanded="true"] { background: var(--superficie-2); }
    .marca-nome { min-width: 0; flex: 1; }
    .marca-seta { color: var(--texto-suave); flex-shrink: 0; }
    .lista-modulos {
      position: absolute; top: calc(100% + 4px); left: 0; right: 0; z-index: 30; padding: 6px;
      background: var(--superficie); border: 1px solid var(--linha); border-radius: var(--raio-pequeno);
      box-shadow: var(--sombra);
    }
    .lista-modulos ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
    .lista-modulos a {
      display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: var(--raio-pequeno);
      color: inherit; text-decoration: none;
    }
    .lista-modulos a:hover { background: var(--superficie-2); text-decoration: none; }
    .lista-modulos a[aria-current] { background: var(--primaria-suave); }
    .lista-modulos .marca-simbolo { width: 32px; height: 32px; border-radius: 10px; flex-shrink: 0; }
    .lista-modulos strong { display: block; font-weight: 600; color: var(--texto-forte); }
    .lista-modulos small { color: var(--texto-suave); font-size: 0.8rem; }
    .lista-modulos-atual { color: var(--primaria-forte); flex-shrink: 0; }
    .lista-modulos-dica { margin: 6px 8px; font-size: 0.85rem; color: var(--texto-suave); }
    .lista-modulos .lista-modulos-gerenciar {
      margin-top: 4px; border-top: 1px solid var(--linha); border-radius: 0 0 var(--raio-pequeno) var(--raio-pequeno);
      padding: 10px 8px 6px; font-size: 0.9rem; color: var(--texto-suave);
    }
    @media (max-width: 760px) { .rotulo-ajuda { display: none; } }
  `]
})
export class ShellComponent {
  /** Preferência de exibição (ADR 0017): menu recolhido no computador; padrão aberto. */
  static readonly CHAVE_RECOLHIDO = 'financas.menuRecolhido';
  /** Preferência de exibição (ADR 0017, #227): grupos do menu fechados; padrão todos abertos. */
  static readonly CHAVE_GRUPOS = 'financas.menuGrupos';
  /** Mesma quebra do styles.css (@media max-width: 900px), em que o menu vira gaveta. */
  static readonly MIDIA_CELULAR = '(max-width: 900px)';

  /** Duração do deslize do menu (a mesma do styles.css). */
  private static readonly DURACAO_MS = 220;

  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly pagina = viewChild.required<ElementRef<HTMLElement>>('pagina');
  private readonly barraInicio = viewChild.required<ElementRef<HTMLElement>>('barraInicio');
  private readonly botaoMenu = viewChild.required<ElementRef<HTMLButtonElement>>('botaoMenu');
  private readonly botaoFechar = viewChild.required<ElementRef<HTMLButtonElement>>('botaoFechar');
  /** Distância (px) que um arraste para a esquerda precisa para fechar a gaveta. */
  private static readonly ARRASTE_MINIMO = 60;
  private arraste: { x: number; y: number } | null = null;
  /** Gaveta do celular: sempre começa fechada. */
  readonly menuAberto = signal(false);
  /** Escolha do computador, lembrada no navegador. */
  readonly menuRecolhido = signal(this.lerRecolhido());
  readonly celular = signal(false);

  /** No celular a preferência não vale: lá quem manda é a gaveta. */
  readonly recolhidoNoComputador = computed(() => !this.celular() && this.menuRecolhido());
  readonly menuVisivel = computed(() => (this.celular() ? this.menuAberto() : !this.menuRecolhido()));

  readonly Icones = Icones;
  readonly roteiroDaTela = roteiroDaTela;

  readonly inicioDaArea = inicioDaArea;

  protected readonly modulos = inject(ModulosService);
  private readonly seletor = viewChild.required<ElementRef<HTMLElement>>('seletor');
  private readonly botaoSeletor = viewChild.required<ElementRef<HTMLButtonElement>>('botaoSeletor');
  /** A lista do seletor de módulos (#956) está aberta. */
  readonly seletorAberto = signal(false);
  /**
   * As áreas do seletor (#956): o Finanças e os módulos ligados (#191, ADR 0064). Ligar ou desligar em
   * Configurações › Módulos muda a lista na hora. Enquanto a lista de módulos não chega, só o Finanças.
   */
  readonly areasVisiveis = computed(() => {
    this.modulos.lista(); // muda junto com a lista
    return AREAS.filter((a) => !a.modulo || this.modulos.ligado(a.modulo));
  });
  /** Os módulos desligados, numa frase ("Trabalho e Notícias"), para a lista sem nenhum módulo ligado. */
  readonly modulosDesligados = computed(() =>
    listarDestinos(AREAS.filter((a) => a.modulo && !this.areasVisiveis().includes(a)).map((a) => a.rotulo)));
  /** Área da última tela aberta: o Manual, que é de todas, não troca o menu. */
  private readonly areaDaTela = signal(areaDaUrl(this.router.url)?.id ?? 'financas');
  /**
   * A área atual, cujo menu aparece. Módulo desligado fica de fora (a rota dele mostra o aviso do portão), mas enquanto
   * a lista de módulos não chega vale a URL, para quem entra direto numa tela do Trabalho não ver o menu trocar.
   */
  readonly area = computed(() => {
    const id = this.areaDaTela();
    const areas = this.modulos.lista() === null ? AREAS : this.areasVisiveis();
    return areas.find((a) => a.id === id) ?? AREAS[0];
  });
  readonly entradas = computed(() => this.area().menu);
  /** A primeira tela da área atual: o título da barra no celular leva a ela. */
  readonly inicio = computed(() => telasDoMenu(this.area().menu)[0]);

  /**
   * Grupos fechados, lembrados no navegador (ADR 0017). Guarda os fechados, não os abertos: o padrão é tudo aberto,
   * e um grupo novo (Trabalho, #209) aparece aberto para quem já tinha fechado outros.
   */
  readonly gruposFechados = signal<ReadonlySet<string>>(this.lerGruposFechados());

  private readonly url = toSignal(
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map(() => this.router.url)),
    { initialValue: this.router.url });
  /** Capítulo e seção do manual da tela aberta (null no próprio manual). */
  readonly ajuda = computed(() => ajudaDaUrl(this.url()));
  /** Grupo da tela aberta (null no Painel e no Manual). */
  readonly grupoAtual = computed(() => grupoDaUrl(this.url())?.id ?? null);
  /** Última tela em que o grupo foi aberto sozinho: trocar só o filtro (mesma tela) não reabre o que a pessoa fechou. */
  private ultimaTela: string | null = null;

  constructor() {
    this.modulos.carregar();
    // O grupo da tela aberta abre sozinho ao entrar nela: pelo menu, por link de outra tela, pelo voltar ou pela URL.
    this.abrirGrupoDaTelaAtual(this.router.url);
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => {
        this.abrirGrupoDaTelaAtual(this.router.url);
        const area = areaDaUrl(this.router.url);
        if (area) this.areaDaTela.set(area.id);
      });

    // Acompanha a largura da tela: girar o celular ou redimensionar a janela troca entre gaveta e menu fixo.
    const midia = typeof window.matchMedia === 'function' ? window.matchMedia(ShellComponent.MIDIA_CELULAR) : null;
    if (midia) {
      this.celular.set(midia.matches);
      const mudou = (e: MediaQueryListEvent) => this.celular.set(e.matches);
      midia.addEventListener('change', mudou);
      inject(DestroyRef).onDestroy(() => midia.removeEventListener('change', mudou));
    }
  }

  alternarMenu(): void {
    if (this.celular()) {
      this.menuAberto.update((v) => !v);
      // Gaveta aberta: o foco vai para o ✕ (o conteúdo atrás fica inert).
      if (this.menuAberto()) afterNextRender(() => this.botaoFechar().nativeElement.focus(), { injector: this.injector });
      return;
    }
    const voltando = this.menuRecolhido();
    // A página e o começo da barra (☰ + título); os botões da direita não mudam de lugar.
    const elementos = [this.pagina().nativeElement, this.barraInicio().nativeElement];
    const antes = voltando ? elementos.map((el) => el.getBoundingClientRect().left) : [];
    this.menuRecolhido.update((v) => !v);
    try {
      localStorage.setItem(ShellComponent.CHAVE_RECOLHIDO, this.menuRecolhido() ? '1' : '0');
    } catch {
      /* armazenamento indisponível: vale só até recarregar */
    }
    if (voltando) {
      afterNextRender(() => elementos.forEach((el, i) => this.deslizar(el, antes[i])), { injector: this.injector });
    }
  }

  /**
   * Volta do menu sem pulo (FLIP): a coluna abre de uma vez (layout refeito uma vez só) e o elemento desliza da
   * posição antiga até a nova, junto com o menu. Só transform: animar a largura refazia o layout a cada quadro.
   */
  private deslizar(el: HTMLElement, antes: number): void {
    const deslocamento = antes - el.getBoundingClientRect().left;
    if (!deslocamento || typeof el.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ transform: `translateX(${deslocamento}px)` }, { transform: 'none' }],
      { duration: ShellComponent.DURACAO_MS, easing: 'ease' });
  }

  /** Fecha a gaveta do celular (✕, tocar fora, Esc, arrastar) e devolve o foco ao ☰, que abriu a gaveta. */
  fecharGaveta(): void {
    if (!this.menuAberto()) return;
    this.menuAberto.set(false);
    afterNextRender(() => this.botaoMenu().nativeElement.focus(), { injector: this.injector });
  }

  @HostListener('document:keydown.escape')
  aoApertarEsc(): void {
    if (this.seletorAberto()) {
      // Esc fecha só a lista do seletor e devolve o foco a ele (APG, Disclosure Navigation); o próximo fecha a gaveta.
      this.seletorAberto.set(false);
      this.botaoSeletor().nativeElement.focus();
      return;
    }
    if (this.celular()) this.fecharGaveta();
  }

  /** Clicar fora da lista do seletor a fecha. */
  @HostListener('document:click', ['$event'])
  aoClicar(e: MouseEvent): void {
    if (this.seletorAberto() && !this.seletor().nativeElement.contains(e.target as Node)) this.seletorAberto.set(false);
  }

  /** Escolher uma área (ou "Gerenciar módulos") fecha a lista e, no celular, a gaveta, como tocar numa tela. */
  escolherArea(): void {
    this.seletorAberto.set(false);
    this.menuAberto.set(false);
  }

  /** Arrastar a gaveta para a esquerda fecha, como nos apps de celular. */
  inicioArraste(e: PointerEvent): void {
    this.arraste = this.celular() && this.menuAberto() ? { x: e.clientX, y: e.clientY } : null;
  }

  fimArraste(e: PointerEvent): void {
    if (!this.arraste) return;
    const dx = e.clientX - this.arraste.x;
    const dy = e.clientY - this.arraste.y;
    this.arraste = null;
    if (dx < -ShellComponent.ARRASTE_MINIMO && Math.abs(dx) > Math.abs(dy) * 1.5) this.fecharGaveta();
  }

  grupoDe(entrada: EntradaMenu): GrupoMenu | null {
    return ehGrupo(entrada) ? entrada : null;
  }

  telaDe(entrada: EntradaMenu): ItemMenu | null {
    return ehGrupo(entrada) ? null : entrada;
  }

  estaAberto(id: string): boolean {
    return !this.gruposFechados().has(id);
  }

  /** Clique, Enter ou Espaço no cabeçalho do grupo. Não fecha a gaveta do celular: a pessoa ainda vai escolher a tela. */
  alternarGrupo(id: string): void {
    this.mudarGrupo(id, !this.estaAberto(id));
  }

  /**
   * Mostra a tela no menu: abre o grupo dela e, no celular, a gaveta. Para o roteiro (#194) destacar uma tela do
   * menu que estaria escondida.
   */
  mostrarTelaNoMenu(rota: string): void {
    const grupo = grupoDaUrl(rota);
    if (grupo) this.mudarGrupo(grupo.id, true);
    if (this.celular()) this.menuAberto.set(true);
  }

  private abrirGrupoDaTelaAtual(url: string): void {
    const tela = url.split(/[?#]/)[0];
    if (tela === this.ultimaTela) return;
    this.ultimaTela = tela;
    const grupo = grupoDaUrl(url);
    if (grupo && !this.estaAberto(grupo.id)) this.mudarGrupo(grupo.id, true);
  }

  private mudarGrupo(id: string, aberto: boolean): void {
    if (this.estaAberto(id) === aberto) return;
    const fechados = new Set(this.gruposFechados());
    if (aberto) fechados.delete(id);
    else fechados.add(id);
    this.gruposFechados.set(fechados);
    try {
      localStorage.setItem(ShellComponent.CHAVE_GRUPOS, JSON.stringify([...fechados]));
    } catch {
      /* armazenamento indisponível: vale só até recarregar */
    }
  }

  /** Lista de ids de grupos fechados (JSON). Qualquer coisa diferente disso vale o padrão: tudo aberto. */
  private lerGruposFechados(): ReadonlySet<string> {
    try {
      const salvo: unknown = JSON.parse(localStorage.getItem(ShellComponent.CHAVE_GRUPOS) ?? '[]');
      return new Set(Array.isArray(salvo) ? salvo.filter((id): id is string => typeof id === 'string') : []);
    } catch {
      return new Set();
    }
  }

  private lerRecolhido(): boolean {
    try {
      return localStorage.getItem(ShellComponent.CHAVE_RECOLHIDO) === '1';
    } catch {
      return false;
    }
  }
}
