import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { AvisosService } from '../../core/avisos.service';
import { mensagemDeErro } from '../../core/erro.interceptor';
import { ListaNoticias } from '../../core/modelos';
import { filtrarPorFonte, quandoFoiPublicada, situacaoDaFonte } from './noticias';

/**
 * #10 (ADR 0067): Notícias, um módulo (ADR 0064). As notícias guardadas do G1, da BBC News Brasil e do TabNews, em cards
 * (#958): a imagem, o título, o resumo, a fonte e quando saiu; o card inteiro abre a notícia no site dela, fora daqui. A
 * situação de cada fonte em palavras, com a que falhou sem esconder as outras (Nielsen 1). Fica dentro do portão do
 * módulo: desligado, nem é criada.
 */
@Component({
  selector: 'app-noticias',
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <header class="cabecalho-pagina">
      <h1>Notícias</h1>
      <div class="acoes">
        <button type="button" class="botao" [disabled]="ocupado()" (click)="atualizar()">Atualizar agora</button>
      </div>
    </header>

    @if (dados(); as d) {
      <nav class="segmentado" aria-label="Fonte das notícias">
        <button type="button" [class.ativo]="fonte() === ''" [attr.aria-pressed]="fonte() === ''" (click)="fonte.set('')">Todas</button>
        @for (f of d.fontes; track f.id) {
          <button type="button" [class.ativo]="fonte() === f.id" [attr.aria-pressed]="fonte() === f.id" (click)="fonte.set(f.id)">{{ f.nome }}</button>
        }
      </nav>
      <ul class="situacao-fontes texto-suave" aria-label="Situação das fontes">
        @for (f of d.fontes; track f.id) {
          <li [class.falhou]="f.erro">{{ situacao(f) }}</li>
        }
      </ul>
      @if (lista().length) {
        <!-- #958: um link só por card, no título, esticado sobre o card inteiro (alvo grande, Fitts e WCAG 2.5.8; uma
             parada só no Tab). A imagem é decorativa (alt vazio, WCAG 1.1.1): o título diz o assunto, e a fonte não dá
             a descrição da foto. A imagem que não carrega some, e o card fica como o do TabNews, sem imagem. -->
        <ul class="noticias">
          @for (n of lista(); track n.link) {
            <li class="noticia">
              @if (n.imagem && !semImagem().has(n.imagem)) {
                <img class="foto" [src]="n.imagem" alt="" loading="lazy" decoding="async" (error)="imagemFalhou(n.imagem)">
              }
              <div class="corpo">
                <h2 class="titulo"><a [href]="n.link" target="_blank" rel="noopener noreferrer">{{ n.titulo }}<span class="so-leitor"> (abre o site {{ n.fonteNome }} em outra aba)</span></a></h2>
                @if (n.resumo) {
                  <p class="resumo">{{ n.resumo }}</p>
                }
                <p class="texto-suave meta">{{ n.fonteNome }}@if (quando(n); as q) { · {{ q }}}</p>
              </div>
            </li>
          }
        </ul>
      } @else {
        <p class="vazio">Nenhuma notícia guardada ainda. Clique em “Atualizar agora”, ou espere a próxima busca (a cada 45 minutos).</p>
      }
    } @else if (erro(); as e) {
      <!-- Nielsen 9: diz o que houve e dá a saída, em vez de "Carregando…" para sempre (revisão do #705). -->
      <div class="aviso-inline" role="alert">
        <p>Não deu para ler as notícias: {{ e }}</p>
        <button type="button" class="botao" (click)="carregar()">Tentar de novo</button>
      </div>
    } @else {
      <p class="texto-suave" role="status">Carregando…</p>
    }
  `,
  styles: [`
    .situacao-fontes { list-style: none; margin: 12px 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 0.85rem; }
    .situacao-fontes .falhou { color: var(--negativo); }
    .noticias { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); }
    .noticia { position: relative; display: flex; flex-direction: column; overflow: hidden; border-radius: 12px; background: var(--superficie); }
    .noticia:has(a:focus-visible) { outline: 2px solid var(--primaria); outline-offset: 2px; }
    .foto { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; background: var(--fundo); }
    .corpo { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px 14px; flex: 1; }
    .titulo { margin: 0; font-size: 1rem; line-height: 1.35; }
    .titulo a { color: inherit; text-decoration: none; overflow-wrap: anywhere; }
    .titulo a::after { content: ''; position: absolute; inset: 0; }
    .titulo a:focus-visible { outline: none; }
    .noticia:hover .titulo a { text-decoration: underline; }
    .resumo { margin: 0; font-size: 0.9rem; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    .meta { margin: auto 0 0; font-size: 0.82rem; }
  `]
})
export class NoticiasComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly avisos = inject(AvisosService);
  readonly dados = signal<ListaNoticias | null>(null);
  readonly erro = signal<string | null>(null);
  readonly fonte = signal('');
  readonly ocupado = signal(false);
  readonly lista = computed(() => filtrarPorFonte(this.dados()?.noticias ?? [], this.fonte()));
  readonly situacao = situacaoDaFonte;
  readonly quando = quandoFoiPublicada;
  /** As imagens que não carregaram (a fonte falhou): o card fica sem a imagem, em vez do ícone de imagem quebrada. */
  readonly semImagem = signal<ReadonlySet<string>>(new Set());

  ngOnInit(): void {
    this.carregar();
  }

  imagemFalhou(imagem: string): void {
    this.semImagem.update((s) => new Set(s).add(imagem));
  }

  carregar(): void {
    this.erro.set(null);
    this.api.noticias().subscribe({ next: (d) => this.dados.set(d), error: (e) => this.erro.set(mensagemDeErro(e)) });
  }

  atualizar(): void {
    this.ocupado.set(true);
    this.api.atualizarNoticias().subscribe({
      next: (d) => {
        this.ocupado.set(false);
        this.dados.set(d);
        const falhas = d.fontes.filter((f) => f.erro).map((f) => f.nome);
        if (falhas.length) this.avisos.erro(`Não deu para atualizar: ${falhas.join(', ')}. As outras fontes foram atualizadas.`);
        else this.avisos.sucesso('Notícias atualizadas.');
      },
      error: (e) => { this.ocupado.set(false); this.avisos.erro(mensagemDeErro(e)); }
    });
  }
}
