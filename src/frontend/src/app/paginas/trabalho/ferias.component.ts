import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AvisosService } from '../../core/avisos.service';
import { mensagemDeErro } from '../../core/erro.interceptor';
import { CalculoFerias, Emprego, FeriadoDoAno, FeriadoLocal, JanelaFerias, PeriodoFerias, RecomendacaoFerias } from '../../core/modelos';
import { MoedaPipe } from '../../compartilhado/moeda.pipe';
import { CampoDataComponent } from '../../compartilhado/ui/campo-data.component';
import { ConfirmacaoService } from '../../compartilhado/ui/confirmacao.service';
import { ListaSuspensaDirective } from '../../compartilhado/ui/lista-suspensa.directive';
import { FeriasCalendarioComponent } from './ferias-calendario.component';
import { MesAno, intervalosAgendados, mesDe, tamanhoPadrao } from './ferias-datas';
import { FeriasFeriadosLocaisComponent, RascunhoFeriadoLocal, corpoDoFeriado } from './ferias-feriados-locais.component';
import { FeriasMelhoresDatasComponent } from './ferias-melhores-datas.component';
import { empregoAtual } from './salario';
import { diferencaDaVenda, faltasDigitadas, opcoesDaVenda, periodoParaAgendar, primeiroDiaPossivel, situacaoDoPeriodo } from './ferias';

/**
 * #213 (ADR 0065): Trabalho › Férias. Os períodos aquisitivos com o direito, o que já foi agendado e o que sobra, com o
 * aviso de férias vencidas ou vencendo (Nielsen 1); o agendamento de uma fração com a venda de dias e o 13º junto; a
 * conta de cada fração (pagamento até 2 dias antes); e "Comparar" tirar tudo × vender 1/3, lado a lado. Estimativa.
 * #851: "Melhores datas" (lista, calendário de um mês por vez e "Agendar", que só preenche o formulário) e os feriados locais.
 */
@Component({
  selector: 'app-trabalho-ferias',
  imports: [FormsModule, DatePipe, RouterLink, MoedaPipe, CampoDataComponent, ListaSuspensaDirective, FeriasMelhoresDatasComponent,
    FeriasCalendarioComponent, FeriasFeriadosLocaisComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <header class="cabecalho-pagina"><h1>Férias</h1></header>

    @if (carregando()) {
      <p class="texto-suave" role="status">Carregando…</p>
    } @else if (!emprego()) {
      <section class="painel-bloco"><p>Cadastre o emprego antes, em <a routerLink="/trabalho/salario">Trabalho › Salário</a>.</p></section>
    } @else if (erro(); as msg) {
      <section class="painel-bloco"><p class="aviso-inline">{{ msg }}</p></section>
    } @else {
      <p class="texto-suave aviso-estimativa">Estimativa, não holerite: confira com o da empresa. Nada daqui entra nos relatórios.</p>
      <div class="grade-2">
        <section class="painel-bloco" aria-labelledby="titulo-periodos">
          <h2 id="titulo-periodos">Períodos</h2>
          <ul class="periodos">
            @for (p of periodos(); track p.inicio) {
              <li class="periodo">
                <div class="periodo-topo">
                  <strong>{{ p.inicio | date: 'dd/MM/yyyy' }} a {{ p.fim | date: 'dd/MM/yyyy' }}</strong>
                  <span [class]="'etiqueta tom-' + situacao(p).tom">{{ situacao(p).texto }}</span>
                </div>
                <p class="texto-suave">{{ p.diasDireito }} dias de direito · {{ p.diasAgendados }} agendados · {{ p.diasVendidos }} vendidos ·
                  <strong>{{ p.saldo }} para tirar</strong>@if (p.completo) {, até {{ p.fimConcessivo | date: 'dd/MM/yyyy' }}}.</p>
                @if (p.vencida) { <p class="aviso-inline">Venceu sem tirar: a empresa paga essas férias em dobro (CLT, art. 137).</p> }
                @if (p.vencendo) { <p class="aviso-inline">Tire até {{ p.fimConcessivo | date: 'dd/MM/yyyy' }}, ou elas vencem.</p> }
                <label class="faltas">Faltas sem justificativa no período
                  <input type="number" inputmode="numeric" min="0" max="366" [ngModel]="p.faltas" #f="ngModel"
                    [name]="'faltas-' + p.inicio" (change)="salvarFaltas(p, f.value)"></label>
                @for (a of p.agendamentos; track a.id) {
                  <div class="agendamento">
                    <div><strong>{{ a.inicio | date: 'dd/MM/yyyy' }}</strong>, {{ a.dias }} dias@if (a.diasVendidos) {, vende {{ a.diasVendidos }}}@if (a.adiantarDecimo) {, com o 13º}</div>
                    @if (a.calculo; as c) {
                      <div class="texto-suave">Recebe {{ c.liquido | currency }} até {{ c.pagamento | date: 'dd/MM' }}; volta em {{ c.retorno | date: 'dd/MM/yyyy' }}.</div>
                      @if (c.diasEmDobro) {
                        <div class="aviso-inline">{{ c.diasEmDobro }} {{ c.diasEmDobro === 1 ? 'dia cai' : 'dias caem' }} depois do prazo
                          ({{ p.fimConcessivo | date: 'dd/MM/yyyy' }}): a empresa paga em dobro (CLT, art. 137).</div>
                      }
                    }
                    <button type="button" class="botao botao-pequeno" (click)="desmarcar(a.id, a.inicio)">Desmarcar<span class="so-leitor"> as férias de {{ a.inicio | date: 'dd/MM/yyyy' }}</span></button>
                  </div>
                }
              </li>
            }
          </ul>
        </section>

        <section class="painel-bloco" aria-labelledby="titulo-agendar">
          <h2 id="titulo-agendar" #tituloAgendar tabindex="-1">Agendar</h2>
          @if (periodos().length) {
            <form class="formulario" (ngSubmit)="agendar()" #fa="ngForm">
              <label>Período
                <select name="periodo" [(ngModel)]="periodoInicio" (ngModelChange)="limparSimulacao()">
                  @for (p of periodos(); track p.inicio) {
                    <option [ngValue]="p.inicio" [disabled]="p.saldo === 0">{{ p.inicio | date: 'dd/MM/yyyy' }} a {{ p.fim | date: 'dd/MM/yyyy' }} ({{ p.saldo }} dias)</option>
                  }
                </select>
              </label>
              <label>Começa em <app-campo-data name="inicio" [(ngModel)]="inicio" obrigatorio (ngModelChange)="limparSimulacao()" /></label>
              <div class="dias">
                <label>Dias de férias <input name="dias" type="number" inputmode="numeric" min="5" max="30" [(ngModel)]="dias" required (ngModelChange)="limparSimulacao()"></label>
                <label>Dias vendidos <input name="vendidos" type="number" inputmode="numeric" min="0" max="10" [(ngModel)]="vendidos" (ngModelChange)="limparSimulacao()"></label>
              </div>
              <label class="caixa"><input type="checkbox" name="decimo" [(ngModel)]="adiantarDecimo" (ngModelChange)="limparSimulacao()"> Receber a 1ª parcela do 13º junto</label>
              <p class="texto-suave">Até 3 frações: uma de 14 dias ou mais, as outras de 5 ou mais. Vender até 1/3 (10 de 30 dias).</p>
              <div class="rodape-form acoes-agendar">
                <button type="button" class="botao" [disabled]="!inicio || ocupado()" (click)="simular()">Ver a conta</button>
                <button type="button" class="botao" [disabled]="!inicio || ocupado()" (click)="comparar()">Comparar {{ opcoes().tirar }} dias × vender {{ opcoes().vender }}</button>
                <span class="cresce"></span>
                <button class="botao botao-primario" [disabled]="fa.invalid || !inicio || ocupado()">Agendar</button>
              </div>
            </form>
            @if (simulacao(); as c) {
              <div class="conta" aria-live="polite">
                <h3>A conta</h3>
                <dl class="resumo">
                  <dt>Férias ({{ c.dias }} dias)</dt><dd>{{ c.ferias | currency }}</dd>
                  <dt>1/3 das férias</dt><dd>{{ c.tercoFerias | currency }}</dd>
                  @if (c.diasVendidos) {
                    <dt>Abono ({{ c.diasVendidos }} dias vendidos)</dt><dd>{{ c.abono | currency }}</dd>
                    <dt>1/3 do abono</dt><dd>{{ c.tercoAbono | currency }}</dd>
                  }
                  <dt>INSS</dt><dd>− {{ c.inss.valor | currency }}</dd>
                  <dt>IRRF</dt><dd>− {{ c.irrf.valor | currency }}</dd>
                  @if (c.adiantamentoDecimo) { <dt>1ª parcela do 13º</dt><dd>{{ c.adiantamentoDecimo | currency }}</dd> }
                  <dt class="total">Cai na conta até {{ c.pagamento | date: 'dd/MM' }}</dt><dd class="total">{{ c.liquido | currency }}</dd>
                </dl>
                <p class="texto-suave">Remuneração de {{ c.remuneracao | currency }} (o salário e a média das horas extras dos 12 meses
                  antes: {{ c.mediaVariaveis | currency }}). O INSS e o IRRF são só sobre as férias e o 1/3; o abono e o 1/3 dele não têm
                  desconto. Volta ao trabalho em {{ c.retorno | date: 'dd/MM/yyyy' }}; o salário do mês seguinte vem menor, porque os dias de
                  férias já foram pagos.</p>
              </div>
            }
            @if (comparacao(); as cmp) {
              <div class="comparacao" aria-live="polite">
                <h3>{{ cmp.opcoes.tirar }} dias × vender {{ cmp.opcoes.vender }}</h3>
                <table class="tabela">
                  <thead><tr><th scope="col"></th><th scope="col" class="direita">Tirar {{ cmp.opcoes.tirar }}</th><th scope="col" class="direita">Tirar {{ cmp.opcoes.vendendo }}, vender {{ cmp.opcoes.vender }}</th></tr></thead>
                  <tbody>
                    <tr><th scope="row">Dias de descanso</th><td class="direita">{{ cmp.opcoes.tirar }}</td><td class="direita">{{ cmp.opcoes.vendendo }}</td></tr>
                    <tr><th scope="row">Cai na conta</th><td class="direita">{{ cmp.trinta.liquido | currency }}</td><td class="direita">{{ cmp.vendendo.liquido | currency }}</td></tr>
                  </tbody>
                </table>
                <p class="texto-suave">Vendendo {{ cmp.opcoes.vender }} dias, entram {{ cmp.diferenca | currency }} a mais agora, em troca de {{ cmp.opcoes.vender }} dias de trabalho.</p>
              </div>
            }
          } @else {
            <p class="vazio">O emprego ainda não tem período aquisitivo.</p>
          }
        </section>
      </div>

      <section class="painel-bloco" aria-labelledby="titulo-datas">
        <h2 id="titulo-datas">Melhores datas</h2>
        @if (periodosComSaldo().length) {
          <div class="datas">
            <app-ferias-melhores-datas [periodos]="periodosComSaldo()" [periodoInicio]="periodoDatas()" [tamanho]="tamanhoDatas()"
              [semana]="emprego()!.semanaDeTrabalho" [recomendacao]="recomendacaoDoPeriodo()" [carregando]="carregandoDatas()"
              [escolhida]="janelaEscolhida()" (periodoMudou)="mudarPeriodoDatas($event)" (tamanhoMudou)="mudarTamanho($event)"
              (escolher)="escolherJanela($event)" (agendar)="agendarJanela($event)" />
            <app-ferias-calendario [mes]="mesCalendario()" [feriados]="feriadosCarregados()" [agendadas]="agendadas()"
              [janela]="janelaEscolhida()" [hoje]="hojeIso" (mudarMes)="mudarMes($event)" />
          </div>
        } @else {
          <p class="vazio">Sem dias para tirar: nenhum período tem saldo.</p>
        }
      </section>

      <section class="painel-bloco" aria-labelledby="titulo-locais">
        <h2 id="titulo-locais">Feriados locais</h2>
        <p class="texto-suave">Os feriados estaduais e municipais que você cadastra entram nas melhores datas e no calendário.</p>
        <app-ferias-feriados-locais [locais]="locais()" [erro]="erroLocal()" [ocupado]="ocupadoLocal()"
          (salvar)="salvarLocal($event)" (apagar)="apagarLocal($event)" />
      </section>
    }
  `,
  styles: [`
    .datas { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 24px; align-items: start; }
    .painel-bloco + .painel-bloco { margin-top: 16px; }
    .periodos { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
    .periodo { border: 1px solid var(--linha); border-radius: 10px; padding: 12px; display: grid; gap: 6px; }
    .periodo p { margin: 0; }
    .periodo-topo { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .tom-erro { background: var(--negativo-suave); color: var(--negativo); }
    .faltas input { width: 7em; }
    .agendamento { display: grid; gap: 4px; border-top: 1px solid var(--linha); padding-top: 6px; justify-items: start; }
    .dias { display: flex; gap: 12px; flex-wrap: wrap; }
    .dias input { width: 7em; }
    .caixa { display: inline-flex; flex-direction: row; align-items: center; gap: 6px; }
    .resumo { display: grid; grid-template-columns: 1fr auto; row-gap: 6px; margin: 0; }
    .resumo dt { padding-right: 16px; }
    .resumo dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .resumo .total { font-weight: 600; border-top: 1px solid var(--linha); padding-top: 6px; }
    .conta, .comparacao { margin-top: 16px; }
    .conta h3, .comparacao h3 { font-size: 1rem; margin: 0 0 8px; }
    .aviso-estimativa { margin-top: 0; }
    /* #857: o texto do botão não quebra (se faltar lugar, o botão desce para a linha de baixo); no celular, um por linha,
       na largura toda, com a ação principal por último. */
    .acoes-agendar { flex-wrap: wrap; }
    .acoes-agendar .botao { white-space: nowrap; }
    @media (max-width: 760px) {
      .acoes-agendar { flex-direction: column; align-items: stretch; gap: 12px; }
      .acoes-agendar .cresce { display: none; }
      .acoes-agendar .botao { min-height: 44px; }
      .acoes-agendar .botao:disabled { opacity: 0.6; border-color: var(--linha); }
    }
  `]
})
export class TrabalhoFeriasComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly avisos = inject(AvisosService);
  private readonly confirmacao = inject(ConfirmacaoService);

  readonly situacao = situacaoDoPeriodo;
  readonly carregando = signal(true);
  readonly ocupado = signal(false);
  readonly emprego = signal<Emprego | null>(null);
  readonly periodos = signal<PeriodoFerias[]>([]);
  readonly erro = signal<string | null>(null);
  readonly simulacao = signal<CalculoFerias | null>(null);
  readonly comparacao = signal<{ trinta: CalculoFerias; vendendo: CalculoFerias; opcoes: ReturnType<typeof opcoesDaVenda>;
    diferenca: number } | null>(null);
  periodoInicio: string | null = null;

  // #851: as melhores datas, o calendário e os feriados locais.
  private readonly tituloAgendar = viewChild<ElementRef<HTMLElement>>('tituloAgendar');
  readonly hojeIso = hoje();
  readonly periodosComSaldo = computed(() => this.periodos().filter((p) => p.saldo > 0));
  readonly periodoDatas = signal<string | null>(null);
  readonly tamanhoDatas = signal(30);
  readonly recomendacoes = signal<RecomendacaoFerias[]>([]);
  readonly carregandoDatas = signal(false);
  readonly janelaEscolhida = signal<JanelaFerias | null>(null);
  readonly mesCalendario = signal<MesAno>(mesDe(hoje()));
  readonly feriadosCarregados = signal<FeriadoDoAno[]>([]);
  readonly agendadas = computed(() => intervalosAgendados(this.periodos()));
  readonly recomendacaoDoPeriodo = computed(() => this.recomendacoes().find((r) => r.periodoInicio === this.periodoDatas()) ?? null);
  readonly locais = signal<FeriadoLocal[]>([]);
  readonly erroLocal = signal<string | null>(null);
  readonly ocupadoLocal = signal(false);
  private anosDeFeriados = new Set<number>();
  /** Enquanto a pessoa não escolhe o período das datas, a tela pula o que não tem data (o vencido) para o primeiro que tem. */
  private periodoDasDatasEscolhido = false;
  private pedidoDatas = 0;

  /** Tirar tudo × vender 1/3, pelo direito do período escolhido (revisão do #701: não mais 30 × 10 fixos). */
  opcoes(): ReturnType<typeof opcoesDaVenda> {
    return opcoesDaVenda(this.periodos().find((p) => p.inicio === this.periodoInicio)?.diasDireito ?? 30);
  }
  inicio: string | null = null;
  dias = 30;
  vendidos = 0;
  adiantarDecimo = false;

  ngOnInit(): void {
    this.api.empregos().subscribe({
      next: (lista) => { this.emprego.set(empregoAtual(lista)); this.carregando.set(false); this.carregar(); },
      error: (e) => { this.carregando.set(false); this.avisos.erro(mensagemDeErro(e)); }
    });
  }

  private mostrar(lista: PeriodoFerias[]): void {
    this.periodos.set(lista);
    this.erro.set(null);
    const p = periodoParaAgendar(lista);
    if (p && (!this.periodoInicio || !lista.some((x) => x.inicio === this.periodoInicio && x.saldo > 0))) {
      this.periodoInicio = p.inicio;
      this.inicio ??= primeiroDiaPossivel(p) > hoje() ? primeiroDiaPossivel(p) : null;
    }
    this.ajustarDatas(lista);
  }

  /** O período e o tamanho das melhores datas valem enquanto houver saldo; senão, voltam ao padrão (o período de agendar e o saldo inteiro). */
  private ajustarDatas(lista: PeriodoFerias[]): void {
    const atual = lista.find((x) => x.inicio === this.periodoDatas() && x.saldo > 0);
    const p = atual ?? periodoParaAgendar(lista);
    this.periodoDatas.set(p?.inicio ?? null);
    if (!p) { this.recomendacoes.set([]); this.janelaEscolhida.set(null); return; }
    if (!atual || this.tamanhoDatas() > p.saldo) this.tamanhoDatas.set(tamanhoPadrao(p.saldo));
    this.carregarDatas();
  }

  carregarDatas(): void {
    const e = this.emprego();
    if (!e) return;
    const pedido = ++this.pedidoDatas;
    this.carregandoDatas.set(true);
    this.api.recomendacoesFerias(e.id, this.tamanhoDatas()).subscribe({
      next: (r) => {
        if (pedido !== this.pedidoDatas) return; // uma escolha mais nova já saiu
        const dias = this.tamanhoDatas();
        const temData = (x?: RecomendacaoFerias) => !!x?.tamanhos.find((t) => t.dias === dias)?.janelas.length;
        if (!this.periodoDasDatasEscolhido && !temData(r.find((x) => x.periodoInicio === this.periodoDatas()))) {
          const outro = r.find(temData);
          if (outro) this.periodoDatas.set(outro.periodoInicio);
        }
        this.recomendacoes.set(r);
        this.carregandoDatas.set(false);
        const primeira = this.recomendacaoDoPeriodo()?.tamanhos.find((t) => t.dias === this.tamanhoDatas())?.janelas[0] ?? null;
        if (primeira) this.escolherJanela(primeira); else this.janelaEscolhida.set(null);
        this.carregarFeriados(this.mesCalendario().ano);
      },
      error: (err) => { if (pedido === this.pedidoDatas) { this.carregandoDatas.set(false); this.avisos.erro(mensagemDeErro(err)); } }
    });
  }

  mudarTamanho(dias: number): void {
    this.tamanhoDatas.set(dias);
    this.carregarDatas();
  }

  mudarPeriodoDatas(inicio: string): void {
    this.periodoDasDatasEscolhido = true;
    this.periodoDatas.set(inicio);
    this.tamanhoDatas.set(tamanhoPadrao(this.periodos().find((p) => p.inicio === inicio)?.saldo ?? 30));
    this.carregarDatas();
  }

  /** Escolher na lista mostra a opção no calendário: leva o mês dela e busca os feriados dos anos que ela toca. */
  escolherJanela(j: JanelaFerias): void {
    this.janelaEscolhida.set(j);
    this.mesCalendario.set(mesDe(j.inicio));
    for (const iso of [j.folgaInicio, j.inicio, j.folgaFim]) this.carregarFeriados(mesDe(iso).ano);
  }

  mudarMes(m: MesAno): void {
    this.mesCalendario.set(m);
    this.carregarFeriados(m.ano);
  }

  /** Cada ano de feriados é buscado uma vez (a mudança de um feriado local zera isso). */
  private carregarFeriados(ano: number): void {
    if (this.anosDeFeriados.has(ano)) return;
    this.anosDeFeriados.add(ano);
    this.api.feriados(ano).subscribe({
      next: (lista) => this.feriadosCarregados.update((atual) => [...atual.filter((f) => !f.data.startsWith(`${ano}-`)), ...lista]),
      error: (err) => { this.anosDeFeriados.delete(ano); this.avisos.erro(mensagemDeErro(err)); }
    });
  }

  /** "Agendar" da lista: preenche o formulário e leva a pessoa até ele, sem gravar (Nielsen 3 e 5). */
  agendarJanela(j: JanelaFerias): void {
    this.periodoInicio = this.periodoDatas();
    this.inicio = j.inicio;
    this.dias = j.dias;
    this.vendidos = 0;
    this.limparSimulacao();
    this.avisos.info(`Formulário preenchido: ${j.dias} dias a partir de ${j.inicio.split('-').reverse().join('/')}. Confira e clique em Agendar.`);
    this.tituloAgendar()?.nativeElement.focus();
  }

  private carregarLocais(): void {
    this.api.feriadosLocais().subscribe({ next: (l) => this.locais.set(l), error: (err) => this.avisos.erro(mensagemDeErro(err)) });
  }

  /** Um feriado local novo, mudado ou apagado muda os feriados do calendário e as melhores datas: tudo é buscado de novo. */
  private aposMudarLocais(): void {
    this.erroLocal.set(null);
    this.ocupadoLocal.set(false);
    this.carregarLocais();
    this.anosDeFeriados.clear();
    this.feriadosCarregados.set([]);
    this.carregarFeriados(this.mesCalendario().ano);
    this.carregarDatas();
  }

  salvarLocal(r: RascunhoFeriadoLocal): void {
    this.ocupadoLocal.set(true);
    this.erroLocal.set(null);
    const corpo = corpoDoFeriado(r);
    (r.id ? this.api.atualizarFeriadoLocal(r.id, corpo) : this.api.criarFeriadoLocal(corpo)).subscribe({
      next: () => { this.avisos.sucesso(r.id ? 'Feriado atualizado.' : 'Feriado cadastrado.'); this.aposMudarLocais(); },
      error: (err) => { this.ocupadoLocal.set(false); this.erroLocal.set(mensagemDeErro(err)); }
    });
  }

  async apagarLocal(l: FeriadoLocal): Promise<void> {
    const ok = await this.confirmacao.confirmar({ titulo: 'Apagar feriado',
      mensagem: `Apagar o feriado “${l.nome}” de ${l.data.split('-').reverse().join('/')}?`, confirmar: 'Apagar', perigo: true });
    if (!ok) return;
    this.api.excluirFeriadoLocal(l.id).subscribe({
      next: () => { this.avisos.sucesso('Feriado apagado.'); this.aposMudarLocais(); },
      error: (err) => this.avisos.erro(mensagemDeErro(err))
    });
  }

  private carregar(): void {
    const e = this.emprego();
    if (!e) return;
    this.carregarLocais();
    this.api.ferias(e.id).subscribe({ next: (l) => this.mostrar(l), error: (err) => this.erro.set(mensagemDeErro(err)) });
  }

  limparSimulacao(): void {
    this.simulacao.set(null);
    this.comparacao.set(null);
  }

  simular(): void {
    const e = this.emprego();
    if (!e || !this.inicio) return;
    this.api.simularFerias(e.id, this.periodoInicio, this.inicio, this.dias, this.vendidos ?? 0, this.adiantarDecimo).subscribe({
      next: (c) => { this.comparacao.set(null); this.simulacao.set(c); },
      error: (err) => this.avisos.erro(mensagemDeErro(err))
    });
  }

  comparar(): void {
    const e = this.emprego();
    const inicio = this.inicio;
    if (!e || !inicio) return;
    const opcoes = this.opcoes();
    this.api.simularFerias(e.id, this.periodoInicio, inicio, opcoes.tirar, 0, this.adiantarDecimo).subscribe({
      next: (trinta) => this.api.simularFerias(e.id, this.periodoInicio, inicio, opcoes.vendendo, opcoes.vender, this.adiantarDecimo).subscribe({
        next: (vendendo) => {
          this.simulacao.set(null);
          this.comparacao.set({ trinta, vendendo, opcoes, diferenca: diferencaDaVenda(trinta.liquido, vendendo.liquido) });
        },
        error: (err) => this.avisos.erro(mensagemDeErro(err))
      }),
      error: (err) => this.avisos.erro(mensagemDeErro(err))
    });
  }

  agendar(): void {
    const e = this.emprego();
    if (!e || !this.inicio || !this.periodoInicio) return;
    this.ocupado.set(true);
    this.api.agendarFerias(e.id, { periodoInicio: this.periodoInicio, inicio: this.inicio, dias: this.dias,
      diasVendidos: this.vendidos ?? 0, adiantarDecimo: this.adiantarDecimo }).subscribe({
      next: (l) => {
        this.ocupado.set(false);
        this.avisos.sucesso('Férias agendadas.');
        this.inicio = null;
        this.limparSimulacao();
        this.mostrar(l);
      },
      error: (err) => { this.ocupado.set(false); this.avisos.erro(mensagemDeErro(err)); }
    });
  }

  salvarFaltas(p: PeriodoFerias, valor: number | string | null): void {
    const e = this.emprego();
    const faltas = faltasDigitadas(valor);
    if (!e || faltas === p.faltas) return;
    if (faltas === null) {
      this.avisos.erro('As faltas vão de 0 a 366: o campo vazio não grava nada.');
      this.mostrar(this.periodos()); // volta o campo ao que está gravado
      return;
    }
    this.api.definirFaltas(e.id, p.inicio, faltas).subscribe({
      next: (l) => { this.mostrar(l); this.avisos.sucesso('Faltas gravadas: os dias de direito foram recalculados.'); },
      error: (err) => this.avisos.erro(mensagemDeErro(err))
    });
  }

  async desmarcar(id: number, inicio: string): Promise<void> {
    const e = this.emprego();
    if (!e) return;
    const ok = await this.confirmacao.confirmar({ titulo: 'Desmarcar férias',
      mensagem: `Desmarcar as férias que começam em ${inicio.split('-').reverse().join('/')}?`, confirmar: 'Desmarcar', perigo: true });
    if (!ok) return;
    this.api.desmarcarFerias(e.id, id).subscribe({
      next: (l) => { this.mostrar(l); this.avisos.sucesso('Férias desmarcadas.'); },
      error: (err) => this.avisos.erro(mensagemDeErro(err))
    });
  }
}

function hoje(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
