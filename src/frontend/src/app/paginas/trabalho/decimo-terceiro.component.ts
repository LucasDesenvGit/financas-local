import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AvisosService } from '../../core/avisos.service';
import { mensagemDeErro } from '../../core/erro.interceptor';
import { DecimoTerceiro, Emprego } from '../../core/modelos';
import { MoedaPipe } from '../../compartilhado/moeda.pipe';
import { CampoDataComponent } from '../../compartilhado/ui/campo-data.component';
import { CampoValorComponent } from '../../compartilhado/ui/campo-valor.component';
import { aliquota, empregoAtual } from './salario';
import { anoDaUrl, camposDaParcela } from './decimo-terceiro';

/**
 * #214 (ADR 0065): Trabalho › 13º salário. O 13º do ano (proporcional, com a média das horas extras), as duas parcelas
 * com as datas e "como calculei" (Nielsen 10), e o que a pessoa recebeu de cada parcela (a 1ª adiantada nas férias, por
 * exemplo; a 2ª, #941). O
 * ano fica na URL (?ano=, ADR 0018). Estimativa; não é receita.
 */
@Component({
  selector: 'app-trabalho-decimo-terceiro',
  imports: [FormsModule, DatePipe, RouterLink, MoedaPipe, CampoDataComponent, CampoValorComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <header class="cabecalho-pagina">
      <h1>13º salário</h1>
      <div class="seletor-ano" role="group" aria-label="Ano">
        <button type="button" class="botao-icone" aria-label="Ano anterior" (click)="mudarAno(-1)">‹</button>
        <strong aria-live="polite">{{ ano() }}</strong>
        <button type="button" class="botao-icone" aria-label="Próximo ano" (click)="mudarAno(1)">›</button>
      </div>
    </header>

    @if (carregando()) {
      <p class="texto-suave" role="status">Carregando…</p>
    } @else if (!emprego()) {
      <section class="painel-bloco">
        <p>Cadastre o emprego antes, em <a routerLink="/trabalho/salario">Trabalho › Salário</a>.</p>
      </section>
    } @else if (erro(); as msg) {
      <section class="painel-bloco"><p class="aviso-inline">{{ msg }}</p></section>
    } @else if (decimo(); as d) {
      <p class="texto-suave aviso-estimativa">Estimativa, não holerite: confira com o da empresa. Nada daqui entra nos relatórios.</p>
      @if (d.saida) {
        <p class="aviso-inline">Você saiu em {{ d.saida | date: 'dd/MM/yyyy' }}: o 13º proporcional vem na rescisão, e não nas datas abaixo.</p>
      }
      @if (d.excedente > 0) {
        <p class="aviso-inline">A 1ª parcela informada passa do 13º líquido em {{ d.excedente | currency }}: a 2ª fica zero, e a empresa
          desconta essa diferença (na rescisão ou na folha). Confira o valor da 1ª.</p>
      }
      @if (d.mesesComHolerite < d.avos) {
        <p class="aviso-inline">A média das horas extras conta {{ d.mesesComHolerite }} {{ d.mesesComHolerite === 1 ? 'mês' : 'meses' }} com
          holerite de {{ d.avos }}: os meses sem holerite entram como zero. Abra os holerites que faltam em Trabalho › Holerites para a média
          ficar certa.</p>
      }
      <div class="grade-2">
        <section class="painel-bloco" aria-labelledby="titulo-parcelas">
          <h2 id="titulo-parcelas">{{ emprego()!.empregador }}</h2>
          <dl class="resumo">
            <dt>1ª parcela, {{ d.primeira.comFerias ? 'paga com as férias em' : d.primeira.informada ? 'recebida em' : 'até' }} {{ d.primeira.data | date: 'dd/MM' }}</dt>
            <dd>{{ d.primeira.valor | currency }}</dd>
            <dt>2ª parcela, @if (d.segunda.dataInformada) {recebida em {{ d.segunda.data | date: 'dd/MM' }}} @else if (d.segunda.informada) {recebida} @else {até {{ d.segunda.data | date: 'dd/MM' }}}</dt>
            <dd>{{ d.segunda.valor | currency }}</dd>
            @if (d.segunda.valorInformado) {
              <dt class="total">O que veio do 13º</dt><dd class="total">{{ d.recebido | currency }}</dd>
            } @else {
              <dt class="total">O 13º líquido</dt><dd class="total">{{ d.liquido | currency }}</dd>
            }
          </dl>
          @if (d.segunda.valorInformado) {
            <p class="texto-suave">Pela conta, a 2ª seria {{ d.segundaCalculada | currency }}, e o 13º líquido, {{ d.liquido | currency }}.</p>
          }
          <details class="como-calculei">
            <summary>Como calculei</summary>
            <ul>
              <li>{{ d.avos }}/12 avos: cada mês do ano em que você trabalhou 15 dias ou mais.</li>
              <li>Salário de {{ d.salarioBase | currency }}{{ d.saida ? ' (o do mês da saída)' : ' (o de dezembro)' }} mais a média das horas
                extras, do adicional noturno e do DSR dos holerites do ano ({{ d.mediaVariaveis | currency }}). As horas de cada mês valem pelo
                salário de agora (Súmula 347 do TST): um aumento no ano não deixa a média menor.</li>
              <li>13º bruto: ({{ d.salarioBase | currency }} + {{ d.mediaVariaveis | currency }}) × {{ d.avos }}/12 = {{ d.total | currency }}.</li>
              <li>1ª parcela: {{ d.primeira.comFerias ? 'a que veio com as férias, metade da remuneração do mês em que elas começam' : d.primeira.informada ? 'o que você informou' : 'metade do 13º, sem desconto' }}.</li>
              <li>2ª parcela: @if (d.segunda.valorInformado) {<span>a que você informou. Pela conta, seria {{ d.segundaCalculada | currency }}:</span>} o 13º, menos o INSS ({{ d.inss.valor | currency }}), o IRRF ({{ d.irrf.valor | currency }}) e a 1ª parcela (nunca
                abaixo de zero).
                O IR do 13º é separado do salário: base de {{ d.irrf.base | currency }}, na faixa de {{ aliquota(d.irrf.aliquota) }}@if (d.irrf.reducaoLei15270 > 0) {<span>, menos a redução da Lei 15.270/2025 ({{ d.irrf.reducaoLei15270 | currency }})</span>}.</li>
            </ul>
          </details>
        </section>

        <section class="painel-bloco" aria-roledescription="carrossel" aria-label="As parcelas que vieram">
          <div class="bloco-titulo">
            <h2 aria-live="polite">A {{ parcela() }}ª parcela que veio</h2>
            <div class="seletor-ano" role="group" aria-label="Parcela">
              <button type="button" class="botao-icone" aria-label="Parcela anterior" (click)="trocarParcela()">‹</button>
              <span class="texto-suave">{{ parcela() }} de 2</span>
              <button type="button" class="botao-icone" aria-label="Próxima parcela" (click)="trocarParcela()">›</button>
            </div>
          </div>
          @if (parcela() === 1) {
            <div role="group" aria-roledescription="slide" aria-label="1 de 2">
              <p class="texto-suave">Se a 1ª parcela veio antes (com as férias) ou num valor diferente, informe: a 2ª é recalculada.</p>
              <form class="formulario" (ngSubmit)="salvarPrimeira()">
                <label>Recebida em <app-campo-data name="em" [(ngModel)]="primeiraEm" /></label>
                <label>Valor recebido <app-campo-valor name="valor" [(ngModel)]="primeiraValor" [minimo]="0" /></label>
                <div class="rodape-form">
                  @if (d.primeira.informada) {
                    <button type="button" class="botao" [disabled]="ocupado()" (click)="limparPrimeira()">Voltar ao padrão</button>
                  }
                  <span class="cresce"></span>
                  <button class="botao botao-primario" [disabled]="ocupado() || (!primeiraEm && primeiraValor === null)">Gravar</button>
                </div>
              </form>
            </div>
          } @else {
            <div role="group" aria-roledescription="slide" aria-label="2 de 2">
              <p class="texto-suave">Se a 2ª veio num valor diferente do calculado, informe: ela toma o lugar da calculada. O PDF do 13º
                lido em Trabalho › Holerites também preenche aqui.</p>
              <form class="formulario" (ngSubmit)="salvarSegunda()">
                <label>Recebida em <app-campo-data name="em2" [(ngModel)]="segundaEm" /></label>
                <label>Valor recebido <app-campo-valor name="valor2" [(ngModel)]="segundaValor" [minimo]="0" /></label>
                <div class="rodape-form">
                  @if (d.segunda.informada) {
                    <button type="button" class="botao" [disabled]="ocupado()" (click)="limparSegunda()">Voltar ao padrão</button>
                  }
                  <span class="cresce"></span>
                  <button class="botao botao-primario" [disabled]="ocupado() || (!segundaEm && segundaValor === null)">Gravar</button>
                </div>
              </form>
            </div>
          }
        </section>
      </div>
      @if (d.lidoDoPdf.length) {
        <section class="painel-bloco" aria-labelledby="titulo-lido">
          <h2 id="titulo-lido">Lido do PDF × calculado</h2>
          <div class="tabela-rolagem">
            <table class="tabela comparacao">
              <caption class="so-leitor">Lido do holerite do 13º em PDF × calculado pelo site</caption>
              <thead><tr><th scope="col"></th><th scope="col" class="direita">Lido do PDF</th><th scope="col" class="direita">Calculado</th>
                <th scope="col" class="direita">Diferença</th></tr></thead>
              <tbody>
                @for (c of d.lidoDoPdf; track c.descricao) {
                  <tr><th scope="row">{{ c.descricao }}</th><td class="direita">{{ c.lido | currency }}</td>
                    <td class="direita">{{ c.calculado | currency }}</td><td class="direita">{{ c.diferenca | currency }}</td></tr>
                }
              </tbody>
            </table>
          </div>
          <p class="texto-suave">O que vale é o lido. A parcela lida já vale como a informada acima; o FGTS do 13º, em Trabalho › FGTS,
            usa o FGTS lido no lugar da estimativa.</p>
        </section>
      }
    }
  `,
  styles: [`
    .seletor-ano { display: inline-flex; align-items: center; gap: 8px; }
    .bloco-titulo .seletor-ano { flex-shrink: 0; }
    .resumo { display: grid; grid-template-columns: 1fr auto; row-gap: 6px; margin: 0; }
    .resumo dt { padding-right: 16px; }
    .resumo dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .resumo .total { font-weight: 600; border-top: 1px solid var(--linha); padding-top: 6px; }
    .como-calculei { margin-top: 12px; }
    .como-calculei ul { margin: 6px 0 0; padding-left: 20px; }
    .aviso-estimativa { margin-top: 0; }
    .comparacao { max-width: 40em; }
  `]
})
export class TrabalhoDecimoTerceiroComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly avisos = inject(AvisosService);
  private readonly rota = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly aliquota = aliquota;
  readonly carregando = signal(true);
  readonly ocupado = signal(false);
  readonly emprego = signal<Emprego | null>(null);
  readonly ano = signal(anoDaUrl(this.rota.snapshot.queryParamMap.get('ano'), new Date().getFullYear()));
  readonly decimo = signal<DecimoTerceiro | null>(null);
  readonly erro = signal<string | null>(null);
  /** #949: a parcela que o carrossel mostra; abre na 2ª quando a 1ª já foi informada. */
  readonly parcela = signal<1 | 2>(1);
  primeiraEm: string | null = null;
  primeiraValor: number | null = null;
  segundaEm: string | null = null;
  segundaValor: number | null = null;

  ngOnInit(): void {
    this.api.empregos().subscribe({
      next: (lista) => { this.emprego.set(empregoAtual(lista)); this.carregando.set(false); this.carregar(); },
      error: (e) => { this.carregando.set(false); this.avisos.erro(mensagemDeErro(e)); }
    });
  }

  mudarAno(passo: number): void {
    this.ano.update((a) => a + passo);
    this.router.navigate([], { relativeTo: this.rota, queryParams: { ano: this.ano() }, replaceUrl: true });
    this.carregar();
  }

  /** Com duas parcelas, as duas setas trocam de uma para a outra (e nunca ficam desabilitadas, para o foco não se perder). */
  trocarParcela(): void {
    this.parcela.update((p) => (p === 1 ? 2 : 1));
  }

  private mostrar(d: DecimoTerceiro): void {
    this.decimo.set(d);
    this.erro.set(null);
    ({ em: this.primeiraEm, valor: this.primeiraValor } = camposDaParcela(d.primeira));
    ({ em: this.segundaEm, valor: this.segundaValor } = camposDaParcela(d.segunda));
  }

  private carregar(): void {
    const e = this.emprego();
    if (!e) return;
    this.decimo.set(null);
    this.api.decimoTerceiro(e.id, this.ano()).subscribe({
      next: (d) => { this.parcela.set(d.primeira.informada ? 2 : 1); this.mostrar(d); },
      error: (err) => { this.decimo.set(null); this.erro.set(mensagemDeErro(err)); }
    });
  }

  salvarPrimeira(): void {
    const recalculada = !this.decimo()?.segunda.valorInformado;
    this.gravar(1, this.primeiraEm, this.primeiraValor, recalculada ? '1ª parcela gravada: a 2ª foi recalculada.' : '1ª parcela gravada.');
  }

  limparPrimeira(): void {
    this.gravar(1, null, null, 'A 1ª parcela voltou ao padrão: metade do 13º, até 30/11.');
  }

  salvarSegunda(): void {
    this.gravar(2, this.segundaEm, this.segundaValor, '2ª parcela gravada.');
  }

  limparSegunda(): void {
    this.gravar(2, null, null, 'A 2ª parcela voltou ao padrão: a calculada, até 20/12.');
  }

  private gravar(parcela: 1 | 2, em: string | null, valor: number | null, mensagem: string): void {
    const e = this.emprego();
    if (!e) return;
    this.ocupado.set(true);
    const pedido = parcela === 1 ? this.api.definirPrimeiraParcela(e.id, this.ano(), em, valor)
      : this.api.definirSegundaParcela(e.id, this.ano(), em, valor);
    pedido.subscribe({
      next: (d) => { this.ocupado.set(false); this.mostrar(d); this.avisos.sucesso(mensagem); },
      error: (err) => { this.ocupado.set(false); this.avisos.erro(mensagemDeErro(err)); }
    });
  }
}
