import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  OpcaoCategoria, SugestaoCategoria,
  AtualizarAtivo, Carteira, CotacaoMoeda, CotacoesAtuais, CotacoesCripto, MoedaCambio, ResultadoImportacaoCarteira, ImportarExtratoItem, OperacaoAtivo, PainelFiis, ResultadoCotacoes, SalvarOperacao,
  SugestaoExtrato, ConferenciaInvestimentos, CorrigirInvestimentos, ResultadoCorrecaoInvestimentos,
  PreviaRenomear, RenomearTransacao, ResultadoRenomear, RegraDescricao, SalvarRegraDescricao, TipoCorrespondencia,
  RenomearEmLote, ResultadoRenomearEmLote, PreviaRegraDescricao,
  AvisoContaAgendada, ConferenciaBanco, AjusteTransacao, Auditoria, Categoria, SituacaoCelular, CategoriaPluggy, Conexao, ConfiguracaoPluggy, Conta, ContaAgendada,
  Fatura, FaturaMes, FiltroTransacoes, Investimento, Mensagem, MesValores, Meta, MetaAporte, Orcamento, Avisos, PaginaTransacoes, Painel, Regra,
  PainelAnual, Projecao, ResultadoAplicacao, ResultadoSincronizacao, SalvarCategoria, SalvarConfiguracaoPluggy, SalvarConta,
  SaidaReserva, SalvarContaAgendada, SalvarMeta, SugestaoContaAgendada, SugestaoOrcamento, SalvarRegra, SalvarTransacao, SincronizacaoLog, Transacao, Transferencia,
  TipoTransacao, ValorCategoria, PainelEmprestimos, Parametro, InfoSistema, StatusSincronizacao, Reserva, PlanoMetas,
  ErroFrontEnd, ErroSistemaDetalhe, Modulo, ListaNoticias, Emprego, SalvarEmprego, EstimativaSalario, TabelasTrabalho, Holerite, ResumoHolerite, LancamentoHolerite, PreviaHoleritePdf, ConfirmarHoleritePdf, HoleritePdfGravado, DecimoTerceiro, PeriodoFerias, AgendarFerias, FeriadoDoAno, FeriadoLocal, SalvarFeriadoLocal, RecomendacaoFerias, CalculoFerias, Fgts, TipoLancamentoFgts, MotivoSaqueFgts, RecebimentosHolerite, CalculoRescisao, ComparacaoRescisao, TipoRescisao, AvisoRescisao, FiltroErros, PaginaErros, AlterarCategoriasEmLote, ResultadoCategoriasEmLote, Banco, HistoricoInvestimentos, RegrasOportunidade, Oportunidade } from './modelos';

/** Todas as chamadas usam URLs relativas: mesma origem do IIS (sem CORS) e o Angular anexa o token CSRF. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api';

  private params(obj: object): HttpParams {
    let p = new HttpParams();
    for (const [chave, valor] of Object.entries(obj)) {
      // Lista vira a chave repetida (?categoriaIds=1&categoriaIds=2), que é o que o ASP.NET entende como List<int>.
      if (Array.isArray(valor)) for (const v of valor) p = p.append(chave, String(v));
      else if (valor !== null && valor !== undefined && valor !== '') p = p.set(chave, String(valor));
    }
    return p;
  }

  // Painel e relatórios
  /** #327: as notificações da barra do topo (o mês atual). */
  avisos(): Observable<Avisos> { return this.http.get<Avisos>(`${this.base}/painel/avisos`); }
  painel(ano: number, mes: number): Observable<Painel> {
    return this.http.get<Painel>(`${this.base}/painel`, { params: this.params({ ano, mes }) });
  }
  relatorioCategorias(inicio: string, fim: string, tipo: TipoTransacao, agrupar = true): Observable<ValorCategoria[]> {
    return this.http.get<ValorCategoria[]>(`${this.base}/relatorios/categorias`, { params: this.params({ inicio, fim, tipo, agrupar }) });
  }
  relatorioFluxo(inicio: string, fim: string): Observable<MesValores[]> {
    return this.http.get<MesValores[]>(`${this.base}/relatorios/fluxo`, { params: this.params({ inicio, fim }) });
  }
  painelAnual(ano: number, comparar: number): Observable<PainelAnual> {
    return this.http.get<PainelAnual>(`${this.base}/relatorios/anual`, { params: this.params({ ano, comparar }) });
  }
  projecao(meses: number): Observable<Projecao> {
    return this.http.get<Projecao>(`${this.base}/relatorios/projecao`, { params: this.params({ meses }) });
  }
  maioresDespesas(inicio: string, fim: string): Observable<Transacao[]> {
    return this.http.get<Transacao[]>(`${this.base}/relatorios/maiores-despesas`, { params: this.params({ inicio, fim }) });
  }

  // Contas
  /** #323: a fatura de cada cartão que fecha no mês escolhido (Contas e cartões, outros meses). */
  faturasDoMes(ano: number, mes: number): Observable<FaturaMes[]> {
    return this.http.get<FaturaMes[]>(`${this.base}/contas/faturas-do-mes`, { params: { ano, mes } });
  }
  contas(incluirArquivadas = false): Observable<Conta[]> {
    return this.http.get<Conta[]>(`${this.base}/contas`, { params: this.params({ incluirArquivadas }) });
  }
  criarConta(dto: SalvarConta): Observable<Conta> { return this.http.post<Conta>(`${this.base}/contas`, dto); }
  atualizarConta(id: number, dto: SalvarConta): Observable<Conta> { return this.http.put<Conta>(`${this.base}/contas/${id}`, dto); }
  excluirConta(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/contas/${id}`); }
  /** #172: o valor de cada conta, fatura e investimento no site, com as pistas para comparar com o app do banco. */
  conferenciaBanco(): Observable<ConferenciaBanco> {
    return this.http.get<ConferenciaBanco>(`${this.base}/conferencia-banco`);
  }
  /** #171: true = reduzi o limite no app; false = não (a diferença é compromisso); null = desfazer a resposta. */
  responderLimiteAjustado(id: number, ajustado: boolean | null): Observable<void> {
    return this.http.put<void>(`${this.base}/contas/${id}/limite-ajustado`, { ajustado });
  }
  faturas(contaId: number): Observable<Fatura[]> { return this.http.get<Fatura[]>(`${this.base}/contas/${contaId}/faturas`); }
  /** ADR 0024: bancos que dá para escolher na conta. */
  bancos(): Observable<Banco[]> { return this.http.get<Banco[]>(`${this.base}/contas/bancos`); }

  // Transações
  transacoes(filtro: FiltroTransacoes): Observable<PaginaTransacoes> {
    return this.http.get<PaginaTransacoes>(`${this.base}/transacoes`, { params: this.params(filtro) });
  }
  criarTransacao(dto: SalvarTransacao): Observable<Transacao> { return this.http.post<Transacao>(`${this.base}/transacoes`, dto); }
  atualizarTransacao(id: number, dto: SalvarTransacao): Observable<Transacao> {
    return this.http.put<Transacao>(`${this.base}/transacoes/${id}`, dto);
  }
  ajustarTransacao(id: number, dto: AjusteTransacao): Observable<Transacao> {
    return this.http.patch<Transacao>(`${this.base}/transacoes/${id}`, dto);
  }
  excluirTransacao(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/transacoes/${id}`); }
  marcarEmergencia(ids: number[], emergencia: boolean): Observable<ResultadoAplicacao> {
    return this.http.put<ResultadoAplicacao>(`${this.base}/transacoes/emergencia-em-lote`, { ids, emergencia });
  }
  sugestoesCategoria(somenteSemCategoria: boolean, dias: number): Observable<SugestaoCategoria[]> {
    return this.http.get<SugestaoCategoria[]>(`${this.base}/transacoes/sugestoes-categoria`,
      { params: this.params({ somenteSemCategoria, dias }) });
  }
  sugestoesDaTransacao(id: number): Observable<OpcaoCategoria[]> {
    return this.http.get<OpcaoCategoria[]>(`${this.base}/transacoes/${id}/sugestoes-categoria`);
  }
  categorizarEmLote(ids: number[], categoriaId: number | null): Observable<ResultadoAplicacao> {
    return this.http.put<ResultadoAplicacao>(`${this.base}/transacoes/categoria-em-lote`, { ids, categoriaId });
  }
  /** #9: descrição pouco informativa revisada (sai do filtro) ou desfazer. */
  marcarRevisada(ids: number[], revisada: boolean): Observable<ResultadoAplicacao> {
    return this.http.put<ResultadoAplicacao>(`${this.base}/transacoes/revisada-em-lote`, { ids, revisada });
  }
  /** #87: modo edição — por transação ou todas do filtro; devolve a chave do "Desfazer". */
  alterarCategoriasEmLote(dto: AlterarCategoriasEmLote): Observable<ResultadoCategoriasEmLote> {
    return this.http.patch<ResultadoCategoriasEmLote>(`${this.base}/transacoes/em-lote`, dto);
  }
  desfazerCategoriasEmLote(chave: string): Observable<ResultadoAplicacao> {
    return this.http.post<ResultadoAplicacao>(`${this.base}/transacoes/em-lote/desfazer/${encodeURIComponent(chave)}`, {});
  }
  transferir(dto: Transferencia): Observable<void> { return this.http.post<void>(`${this.base}/transacoes/transferencia`, dto); }

  // Categorias e regras
  categorias(): Observable<Categoria[]> { return this.http.get<Categoria[]>(`${this.base}/categorias`); }
  criarCategoria(dto: SalvarCategoria): Observable<Categoria> { return this.http.post<Categoria>(`${this.base}/categorias`, dto); }
  atualizarCategoria(id: number, dto: SalvarCategoria): Observable<Categoria> {
    return this.http.put<Categoria>(`${this.base}/categorias/${id}`, dto);
  }
  excluirCategoria(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/categorias/${id}`); }
  regras(): Observable<Regra[]> { return this.http.get<Regra[]>(`${this.base}/regras`); }
  criarRegra(dto: SalvarRegra): Observable<Regra> { return this.http.post<Regra>(`${this.base}/regras`, dto); }
  atualizarRegra(id: number, dto: SalvarRegra): Observable<Regra> { return this.http.put<Regra>(`${this.base}/regras/${id}`, dto); }
  excluirRegra(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/regras/${id}`); }
  reaplicarRegras(): Observable<ResultadoAplicacao> { return this.http.post<ResultadoAplicacao>(`${this.base}/regras/reaplicar`, {}); }
  /* #123: renomear transações e regras de descrição */
  previaRenomear(id: number, texto: string | null, tipo: TipoCorrespondencia): Observable<PreviaRenomear> {
    return this.http.get<PreviaRenomear>(`${this.base}/transacoes/${id}/renomear/previa`, { params: this.params({ texto, tipo }) });
  }
  renomearTransacao(id: number, dto: RenomearTransacao): Observable<ResultadoRenomear> {
    return this.http.put<ResultadoRenomear>(`${this.base}/transacoes/${id}/descricao`, dto);
  }
  desfazerRenomear(chave: string): Observable<ResultadoAplicacao> {
    return this.http.post<ResultadoAplicacao>(`${this.base}/transacoes/descricao/desfazer/${encodeURIComponent(chave)}`, {});
  }
  renomearEmLote(dto: RenomearEmLote): Observable<ResultadoRenomearEmLote> {
    return this.http.patch<ResultadoRenomearEmLote>(`${this.base}/transacoes/descricao/em-lote`, dto);
  }
  regrasDescricao(): Observable<RegraDescricao[]> { return this.http.get<RegraDescricao[]>(`${this.base}/regras-descricao`); }
  previaRegraDescricao(texto: string, tipo: TipoCorrespondencia, valorMinimo: number | null = null,
    valorMaximo: number | null = null): Observable<PreviaRegraDescricao> {
    return this.http.get<PreviaRegraDescricao>(`${this.base}/regras-descricao/previa`,
      { params: this.params({ texto, tipo, valorMinimo, valorMaximo }) });
  }
  criarRegraDescricao(dto: SalvarRegraDescricao): Observable<RegraDescricao> {
    return this.http.post<RegraDescricao>(`${this.base}/regras-descricao`, dto);
  }
  salvarRegraDescricao(id: number, dto: SalvarRegraDescricao): Observable<RegraDescricao> {
    return this.http.put<RegraDescricao>(`${this.base}/regras-descricao/${id}`, dto);
  }
  excluirRegraDescricao(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/regras-descricao/${id}`); }

  // Orçamentos
  orcamentos(ano: number, mes: number): Observable<Orcamento[]> {
    return this.http.get<Orcamento[]>(`${this.base}/orcamentos`, { params: this.params({ ano, mes }) });
  }
  salvarOrcamento(categoriaId: number, ano: number, mes: number, valor: number): Observable<void> {
    return this.http.put<void>(`${this.base}/orcamentos`, { categoriaId, ano, mes, valor });
  }
  excluirOrcamento(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/orcamentos/${id}`); }
  copiarOrcamentos(ano: number, mes: number): Observable<ResultadoAplicacao> {
    return this.http.post<ResultadoAplicacao>(`${this.base}/orcamentos/copiar-mes-anterior`, { ano, mes });
  }
  sugestaoOrcamentos(ano: number, mes: number): Observable<SugestaoOrcamento> {
    return this.http.get<SugestaoOrcamento>(`${this.base}/orcamentos/sugestao`, { params: this.params({ ano, mes }) });
  }
  aplicarSugestaoOrcamentos(ano: number, mes: number, itens: { categoriaId: number; valor: number }[]): Observable<ResultadoAplicacao> {
    return this.http.post<ResultadoAplicacao>(`${this.base}/orcamentos/aplicar-sugestao`, { ano, mes, itens });
  }

  // Metas
  metas(): Observable<Meta[]> { return this.http.get<Meta[]>(`${this.base}/metas`); }
  reservas(): Observable<Reserva[]> { return this.http.get<Reserva[]>(`${this.base}/reservas`); }
  planoMetas(): Observable<PlanoMetas> { return this.http.get<PlanoMetas>(`${this.base}/metas/plano`); }
  ordenarMetas(ids: number[]): Observable<void> { return this.http.put<void>(`${this.base}/metas/prioridades`, { ids }); }
  criarMeta(dto: SalvarMeta): Observable<Meta> { return this.http.post<Meta>(`${this.base}/metas`, dto); }
  atualizarMeta(id: number, dto: SalvarMeta): Observable<Meta> { return this.http.put<Meta>(`${this.base}/metas/${id}`, dto); }
  aporteMeta(id: number, valor: number): Observable<Meta> { return this.http.post<Meta>(`${this.base}/metas/${id}/aporte`, { valor }); }
  aportesMeta(id: number): Observable<MetaAporte[]> { return this.http.get<MetaAporte[]>(`${this.base}/metas/${id}/aportes`); }
  excluirMeta(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/metas/${id}`); }

  // Contas a pagar
  contasAgendadas(): Observable<ContaAgendada[]> { return this.http.get<ContaAgendada[]>(`${this.base}/contas-agendadas`); }
  /** #158: avisos das recorrentes (não veio, mudou de cartão, aumentou, cartão arquivado). */
  avisosContasAgendadas(): Observable<AvisoContaAgendada[]> {
    return this.http.get<AvisoContaAgendada[]>(`${this.base}/contas-agendadas/avisos`);
  }
  sugestoesContasAgendadas(): Observable<SugestaoContaAgendada[]> {
    return this.http.get<SugestaoContaAgendada[]>(`${this.base}/contas-agendadas/sugestoes`);
  }
  criarContaAgendada(dto: SalvarContaAgendada): Observable<void> { return this.http.post<void>(`${this.base}/contas-agendadas`, dto); }
  atualizarContaAgendada(id: number, dto: SalvarContaAgendada): Observable<void> {
    return this.http.put<void>(`${this.base}/contas-agendadas/${id}`, dto);
  }
  /** #205: "é a mesma": a sugestão do extrato é esta conta a pagar (grava a ligação; a sugestão não volta). */
  ligarExtratoContaAgendada(id: number, chaveExtrato: string): Observable<void> {
    return this.http.post<void>(`${this.base}/contas-agendadas/${id}/ligar-extrato`, { chaveExtrato });
  }
  /** #205: o "Desfazer" do "é a mesma". */
  desligarExtratoContaAgendada(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/contas-agendadas/${id}/ligar-extrato`);
  }
  excluirContaAgendada(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/contas-agendadas/${id}`); }
  /** #691: `cofrinho` paga pelo cofrinho escolhido na hora; `guardar` faz dele o "Pago com" da conta. */
  pagarContaAgendada(id: number, lancarTransacao: boolean, data: string | null,
    cofrinho?: { reservaNome: string; guardarCofrinho: boolean }): Observable<void> {
    return this.http.post<void>(`${this.base}/contas-agendadas/${id}/pagar`, { lancarTransacao, data, ...cofrinho });
  }
  /** #691: "Ajustar valor" da última baixa pelo cofrinho. */
  ajustarPagamentoCofrinho(id: number, valor: number): Observable<void> {
    return this.http.put<void>(`${this.base}/contas-agendadas/${id}/pagamento-cofrinho`, { valor });
  }
  /** #691: "Desfazer" a última baixa pelo cofrinho (o lançamento sai e o vencimento volta). */
  desfazerPagamentoCofrinho(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/contas-agendadas/${id}/pagamento-cofrinho`);
  }

  // Investimentos
  investimentos(): Observable<Investimento[]> { return this.http.get<Investimento[]>(`${this.base}/investimentos`); }
  /** #173 e) (ADR 0045): rendimento de cada mês dos investimentos do Open Finance, pelo histórico de saldo. */
  historicoInvestimentos(): Observable<HistoricoInvestimentos> {
    return this.http.get<HistoricoInvestimentos>(`${this.base}/investimentos/historico`);
  }
  /** #170: nome escolhido para o investimento; null volta ao automático (a sincronização não mexe nele). */
  renomearInvestimento(id: number, nome: string | null): Observable<void> {
    return this.http.put<void>(`${this.base}/investimentos/${id}/nome`, { nome });
  }
  emprestimos(): Observable<PainelEmprestimos> { return this.http.get<PainelEmprestimos>(`${this.base}/emprestimos`); }

  // Carteira (renda variável + comparação com a Selic)
  moedasCambio(): Observable<MoedaCambio[]> { return this.http.get<MoedaCambio[]>(`${this.base}/cambio/moedas`); }
  /** #247: a última cotação guardada de cada moeda. */
  cotacoesCambio(): Observable<CotacoesAtuais> { return this.http.get<CotacoesAtuais>(`${this.base}/cambio/cotacoes`); }
  cotacoesCripto(): Observable<CotacoesCripto> { return this.http.get<CotacoesCripto>(`${this.base}/cripto/cotacoes`); }
  cotacaoCambio(moeda: string, data: string): Observable<CotacaoMoeda> {
    return this.http.get<CotacaoMoeda>(`${this.base}/cambio/cotacao`, { params: this.params({ moeda, data }) });
  }

  carteira(): Observable<Carteira> { return this.http.get<Carteira>(`${this.base}/carteira`); }
  atualizarCotacoes(ativoId?: number): Observable<ResultadoCotacoes> {
    return this.http.post<ResultadoCotacoes>(`${this.base}/carteira/atualizar-cotacoes`, {}, { params: this.params({ ativoId }) });
  }
  operacoesAtivo(ativoId: number): Observable<OperacaoAtivo[]> {
    return this.http.get<OperacaoAtivo[]>(`${this.base}/carteira/ativos/${ativoId}/operacoes`);
  }
  criarOperacao(dto: SalvarOperacao): Observable<{ id: number; ticker: string; ativoId: number }> {
    return this.http.post<{ id: number; ticker: string; ativoId: number }>(`${this.base}/carteira/operacoes`, dto);
  }
  atualizarOperacao(id: number, dto: SalvarOperacao): Observable<void> {
    return this.http.put<void>(`${this.base}/carteira/operacoes/${id}`, dto);
  }
  excluirOperacao(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/carteira/operacoes/${id}`); }
  atualizarAtivo(id: number, dto: AtualizarAtivo): Observable<void> {
    return this.http.put<void>(`${this.base}/carteira/ativos/${id}`, dto);
  }
  excluirAtivo(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/carteira/ativos/${id}`); }
  importarOpenFinance(): Observable<ResultadoImportacaoCarteira> {
    return this.http.post<ResultadoImportacaoCarteira>(`${this.base}/carteira/importar-open-finance`, {});
  }
  /** #169: `moeda` só no Méli Dólar: "BRL" quando o saldo foi informado em reais (a API converte pela PTAX). */
  /** #691: `registrarDiferenca` lança o que a estimativa passa do conferido como gasto do cofrinho (só com a data de hoje). */
  conferirReserva(contaId: number, nome: string, saldo: number, data: string, moeda?: string,
    registrarDiferenca = false): Observable<void> {
    return this.http.put<void>(`${this.base}/reservas/conferencia`, { contaId, nome, saldo, data, moeda, registrarDiferenca });
  }
  /** #691: gasto pago direto do cofrinho, que não chega pelo Open Finance. */
  registrarSaidaReserva(dto: SaidaReserva): Observable<void> {
    return this.http.post<void>(`${this.base}/reservas/saida`, dto);
  }
  removerConferenciaReserva(contaId: number, nome: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/reservas/conferencia`, { params: this.params({ contaId, nome }) });
  }
  fiis(): Observable<PainelFiis> { return this.http.get<PainelFiis>(`${this.base}/carteira/fiis`); }
  /** #7: as regras do aviso de oportunidade e os FIIs em carteira. */
  oportunidades(): Observable<RegrasOportunidade> { return this.http.get<RegrasOportunidade>(`${this.base}/oportunidades`); }
  historicoOportunidades(): Observable<Oportunidade[]> {
    return this.http.get<Oportunidade[]>(`${this.base}/oportunidades/historico`);
  }
  definirQueda(quedaLigada: boolean, quedaPercentual: number): Observable<void> {
    return this.http.put<void>(`${this.base}/oportunidades/queda`, { quedaLigada, quedaPercentual });
  }
  definirPrecoAlvo(ativoId: number, precoAlvo: number | null): Observable<void> {
    return this.http.put<void>(`${this.base}/oportunidades/fiis/${ativoId}`, { precoAlvo });
  }
  sugestoesExtrato(): Observable<SugestaoExtrato[]> {
    return this.http.get<SugestaoExtrato[]>(`${this.base}/carteira/extrato/sugestoes`);
  }
  importarExtrato(itens: ImportarExtratoItem[]): Observable<ResultadoAplicacao> {
    return this.http.post<ResultadoAplicacao>(`${this.base}/carteira/extrato/importar`, { itens });
  }
  conferenciaInvestimentos(): Observable<ConferenciaInvestimentos> {
    return this.http.get<ConferenciaInvestimentos>(`${this.base}/carteira/conferencia`);
  }
  corrigirInvestimentos(dto: CorrigirInvestimentos): Observable<ResultadoCorrecaoInvestimentos> {
    return this.http.post<ResultadoCorrecaoInvestimentos>(`${this.base}/carteira/conferencia/corrigir`, dto);
  }
  desfazerCorrecaoInvestimentos(chave: string): Observable<ResultadoAplicacao> {
    return this.http.post<ResultadoAplicacao>(`${this.base}/carteira/conferencia/desfazer/${encodeURIComponent(chave)}`, {});
  }
  /** #173 b) (ADR 0044): volta os trocos que a sincronização classificou sozinha. */
  desfazerTrocosAutomaticos(): Observable<ResultadoAplicacao> {
    return this.http.post<ResultadoAplicacao>(`${this.base}/carteira/conferencia/trocos-automaticos/desfazer`, {});
  }
  /** #173 b): "Ok" no aviso do Painel (os trocos ficam como estão). */
  dispensarTrocosAutomaticos(): Observable<void> {
    return this.http.post<void>(`${this.base}/carteira/conferencia/trocos-automaticos/dispensar`, {});
  }

  // Open Finance
  parametros(): Observable<Parametro[]> { return this.http.get<Parametro[]>(`${this.base}/parametros`); }
  /** #68: a senha atual vai só quando muda um parâmetro de segurança (`Parametro.pedeSenha`). */
  salvarParametros(valores: Record<string, number>, senhaAtual?: string): Observable<Parametro[]> {
    return this.http.put<Parametro[]>(`${this.base}/parametros`, senhaAtual ? { valores, senhaAtual } : { valores });
  }
  infoSistema(): Observable<InfoSistema> { return this.http.get<InfoSistema>(`${this.base}/parametros/sistema`); }

  configuracaoPluggy(): Observable<ConfiguracaoPluggy> {
    return this.http.get<ConfiguracaoPluggy>(`${this.base}/open-finance/configuracao`);
  }
  salvarConfiguracaoPluggy(dto: SalvarConfiguracaoPluggy): Observable<void> {
    return this.http.put<void>(`${this.base}/open-finance/configuracao`, dto);
  }
  /** #172: o seu nome como aparece nos Pix; null apaga. */
  salvarMeuNome(nome: string | null): Observable<void> {
    return this.http.put<void>(`${this.base}/open-finance/meu-nome`, { nome });
  }
  removerSecretPluggy(): Observable<void> { return this.http.delete<void>(`${this.base}/open-finance/configuracao/secret`); }
  testarPluggy(): Observable<Mensagem> { return this.http.post<Mensagem>(`${this.base}/open-finance/testar`, {}); }
  conexoes(): Observable<Conexao[]> { return this.http.get<Conexao[]>(`${this.base}/open-finance/conexoes`); }
  adicionarConexao(itemId: string): Observable<ResultadoSincronizacao> {
    return this.http.post<ResultadoSincronizacao>(`${this.base}/open-finance/conexoes`, { itemId });
  }
  alterarConexaoAtiva(id: number, ativa: boolean): Observable<void> {
    return this.http.put<void>(`${this.base}/open-finance/conexoes/${id}/ativa`, {}, { params: this.params({ ativa }) });
  }
  removerConexao(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/open-finance/conexoes/${id}`); }
  sincronizar(conexaoId?: number): Observable<ResultadoSincronizacao> {
    return this.http.post<ResultadoSincronizacao>(`${this.base}/open-finance/sincronizar`, {},
      { params: this.params({ conexaoId }) });
  }
  statusSincronizacao(): Observable<StatusSincronizacao> {
    return this.http.get<StatusSincronizacao>(`${this.base}/open-finance/status`);
  }
  logsSincronizacao(): Observable<SincronizacaoLog[]> {
    return this.http.get<SincronizacaoLog[]>(`${this.base}/open-finance/logs`);
  }
  categoriasPluggy(): Observable<CategoriaPluggy[]> {
    return this.http.get<CategoriaPluggy[]>(`${this.base}/open-finance/categorias`);
  }
  mapearCategoriaPluggy(pluggyCategoriaId: string, categoriaId: number | null, aplicarExistentes: boolean): Observable<ResultadoAplicacao> {
    return this.http.put<ResultadoAplicacao>(
      `${this.base}/open-finance/categorias/${encodeURIComponent(pluggyCategoriaId)}`, { categoriaId, aplicarExistentes });
  }

  // Segurança
  alterarSenha(senhaAtual: string, novaSenha: string): Observable<void> {
    return this.http.post<void>(`${this.base}/auth/alterar-senha`, { senhaAtual, novaSenha });
  }
  auditoria(): Observable<Auditoria[]> { return this.http.get<Auditoria[]>(`${this.base}/auth/auditoria`); }
  /** #191 (ADR 0064): os módulos que se ligam e desligam. */
  modulos(): Observable<Modulo[]> { return this.http.get<Modulo[]>(`${this.base}/modulos`); }
  definirModulo(id: string, ligado: boolean): Observable<Modulo> {
    return this.http.put<Modulo>(`${this.base}/modulos/${encodeURIComponent(id)}`, { ligado });
  }

  /** #210 (ADR 0065): o módulo Trabalho. Desligado, a API responde 409 (a tela nem chama: o portão do módulo). */
  empregos(): Observable<Emprego[]> { return this.http.get<Emprego[]>(`${this.base}/trabalho/empregos`); }
  criarEmprego(e: SalvarEmprego): Observable<Emprego> { return this.http.post<Emprego>(`${this.base}/trabalho/empregos`, e); }
  atualizarEmprego(id: number, e: SalvarEmprego): Observable<Emprego> {
    return this.http.put<Emprego>(`${this.base}/trabalho/empregos/${id}`, e);
  }
  excluirEmprego(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/trabalho/empregos/${id}`); }
  definirSalario(empregoId: number, inicio: string, salarioBruto: number): Observable<Emprego> {
    return this.http.post<Emprego>(`${this.base}/trabalho/empregos/${empregoId}/salarios`, { inicio, salarioBruto });
  }
  excluirSalario(empregoId: number, salarioId: number): Observable<Emprego> {
    return this.http.delete<Emprego>(`${this.base}/trabalho/empregos/${empregoId}/salarios/${salarioId}`);
  }
  /** mes: "AAAA-MM". */
  estimativaSalario(empregoId: number, mes: string): Observable<EstimativaSalario> {
    return this.http.get<EstimativaSalario>(`${this.base}/trabalho/empregos/${empregoId}/estimativa`, { params: this.params({ mes }) });
  }
  /** #211: os holerites do mês. */
  holerites(empregoId: number): Observable<ResumoHolerite[]> {
    return this.http.get<ResumoHolerite[]>(`${this.base}/trabalho/empregos/${empregoId}/holerites`);
  }
  /** mes: "AAAA-MM". */
  criarHolerite(empregoId: number, mes: string): Observable<Holerite> {
    return this.http.post<Holerite>(`${this.base}/trabalho/empregos/${empregoId}/holerites`, { mes });
  }
  holerite(id: number): Observable<Holerite> { return this.http.get<Holerite>(`${this.base}/trabalho/holerites/${id}`); }
  salvarHolerite(id: number, diasUteis: number, diasDescanso: number, lancamentos: LancamentoHolerite[]): Observable<Holerite> {
    return this.http.put<Holerite>(`${this.base}/trabalho/holerites/${id}`, { diasUteis, diasDescanso, lancamentos });
  }
  fecharHolerite(id: number): Observable<Holerite> { return this.http.post<Holerite>(`${this.base}/trabalho/holerites/${id}/fechar`, {}); }
  reabrirHolerite(id: number): Observable<Holerite> { return this.http.post<Holerite>(`${this.base}/trabalho/holerites/${id}/reabrir`, {}); }
  excluirHolerite(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/trabalho/holerites/${id}`); }
  /** #228: lê o PDF (em base64) e devolve a prévia; nada é gravado. A senha só abre o arquivo. */
  lerHoleritePdf(empregoId: number, arquivo: string, senha: string): Observable<PreviaHoleritePdf> {
    return this.http.post<PreviaHoleritePdf>(`${this.base}/trabalho/empregos/${empregoId}/holerites/pdf`, { arquivo, senha });
  }
  confirmarHoleritePdf(empregoId: number, dto: ConfirmarHoleritePdf): Observable<HoleritePdfGravado> {
    return this.http.post<HoleritePdfGravado>(`${this.base}/trabalho/empregos/${empregoId}/holerites/pdf/confirmar`, dto);
  }
  desfazerHoleritePdf(empregoId: number, chave: string): Observable<void> {
    return this.http.post<void>(`${this.base}/trabalho/empregos/${empregoId}/holerites/pdf/desfazer/${encodeURIComponent(chave)}`, {});
  }
  /** #214: o 13º salário do ano. */
  decimoTerceiro(empregoId: number, ano: number): Observable<DecimoTerceiro> {
    return this.http.get<DecimoTerceiro>(`${this.base}/trabalho/empregos/${empregoId}/decimo-terceiro/${ano}`);
  }
  /** A 1ª parcela recebida (quando e quanto); os dois nulos voltam ao padrão. */
  definirPrimeiraParcela(empregoId: number, ano: number, em: string | null, valor: number | null): Observable<DecimoTerceiro> {
    return this.http.put<DecimoTerceiro>(`${this.base}/trabalho/empregos/${empregoId}/decimo-terceiro/${ano}`,
      { primeiraParcelaEm: em, primeiraParcelaValor: valor });
  }
  /** #941: a 2ª parcela recebida (quando e quanto); os dois nulos voltam à calculada. */
  definirSegundaParcela(empregoId: number, ano: number, em: string | null, valor: number | null): Observable<DecimoTerceiro> {
    return this.http.put<DecimoTerceiro>(`${this.base}/trabalho/empregos/${empregoId}/decimo-terceiro/${ano}/segunda`,
      { segundaParcelaEm: em, segundaParcelaValor: valor });
  }
  /** #213: as férias. */
  ferias(empregoId: number): Observable<PeriodoFerias[]> {
    return this.http.get<PeriodoFerias[]>(`${this.base}/trabalho/empregos/${empregoId}/ferias`);
  }
  agendarFerias(empregoId: number, a: AgendarFerias): Observable<PeriodoFerias[]> {
    return this.http.post<PeriodoFerias[]>(`${this.base}/trabalho/empregos/${empregoId}/ferias`, a);
  }
  desmarcarFerias(empregoId: number, id: number): Observable<PeriodoFerias[]> {
    return this.http.delete<PeriodoFerias[]>(`${this.base}/trabalho/empregos/${empregoId}/ferias/${id}`);
  }
  definirFaltas(empregoId: number, periodoInicio: string, faltas: number): Observable<PeriodoFerias[]> {
    return this.http.put<PeriodoFerias[]>(`${this.base}/trabalho/empregos/${empregoId}/ferias/faltas`, { periodoInicio, faltas });
  }
  /** As melhores datas, por período com saldo; `dias` (5 a 30) pede só um tamanho: sem ele a resposta é grande (#851). */
  recomendacoesFerias(empregoId: number, dias: number): Observable<RecomendacaoFerias[]> {
    return this.http.get<RecomendacaoFerias[]>(`${this.base}/trabalho/empregos/${empregoId}/ferias/recomendacoes`, { params: { dias } });
  }
  feriados(ano: number): Observable<FeriadoDoAno[]> {
    return this.http.get<FeriadoDoAno[]>(`${this.base}/trabalho/feriados`, { params: { ano } });
  }
  feriadosLocais(): Observable<FeriadoLocal[]> { return this.http.get<FeriadoLocal[]>(`${this.base}/trabalho/feriados/locais`); }
  criarFeriadoLocal(f: SalvarFeriadoLocal): Observable<FeriadoLocal> {
    return this.http.post<FeriadoLocal>(`${this.base}/trabalho/feriados/locais`, f);
  }
  atualizarFeriadoLocal(id: number, f: SalvarFeriadoLocal): Observable<FeriadoLocal> {
    return this.http.put<FeriadoLocal>(`${this.base}/trabalho/feriados/locais/${id}`, f);
  }
  excluirFeriadoLocal(id: number): Observable<void> { return this.http.delete<void>(`${this.base}/trabalho/feriados/locais/${id}`); }
  /** Com o período, os dias depois do concessivo dele saem em dobro, como no agendado. */
  simularFerias(empregoId: number, periodo: string | null, inicio: string, dias: number, vendidos: number, adiantar: boolean): Observable<CalculoFerias> {
    return this.http.get<CalculoFerias>(`${this.base}/trabalho/empregos/${empregoId}/ferias/simular`,
      { params: this.params({ periodo, inicio, dias, vendidos, adiantar }) });
  }
  /** #216: o FGTS. */
  fgts(empregoId: number): Observable<Fgts> { return this.http.get<Fgts>(`${this.base}/trabalho/empregos/${empregoId}/fgts`); }
  lancarFgts(empregoId: number, l: { data: string; tipo: TipoLancamentoFgts; valor: number; motivo: MotivoSaqueFgts | null }): Observable<Fgts> {
    return this.http.post<Fgts>(`${this.base}/trabalho/empregos/${empregoId}/fgts/lancamentos`, l);
  }
  excluirLancamentoFgts(empregoId: number, id: number): Observable<Fgts> {
    return this.http.delete<Fgts>(`${this.base}/trabalho/empregos/${empregoId}/fgts/lancamentos/${id}`);
  }
  /** #212: o crédito do salário ligado ao holerite. */
  recebimentosHolerite(holeriteId: number): Observable<RecebimentosHolerite> {
    return this.http.get<RecebimentosHolerite>(`${this.base}/trabalho/holerites/${holeriteId}/recebimentos`);
  }
  ligarRecebimento(holeriteId: number, transacaoId: number, valor: number | null): Observable<RecebimentosHolerite> {
    return this.http.post<RecebimentosHolerite>(`${this.base}/trabalho/holerites/${holeriteId}/recebimentos`, { transacaoId, valor });
  }
  desligarRecebimento(holeriteId: number, id: number): Observable<RecebimentosHolerite> {
    return this.http.delete<RecebimentosHolerite>(`${this.base}/trabalho/holerites/${holeriteId}/recebimentos/${id}`);
  }
  /**
   * #215: a rescisão (saida: "AAAA-MM-DD"). saqueAniversario: a resposta da pessoa; null, o site deduz dos saques do
   * FGTS (#751).
   */
  simularRescisao(empregoId: number, tipo: TipoRescisao, aviso: AvisoRescisao, saida: string,
    saqueAniversario: boolean | null = null): Observable<CalculoRescisao> {
    return this.http.get<CalculoRescisao>(`${this.base}/trabalho/empregos/${empregoId}/rescisao/simular`,
      { params: this.params({ tipo, aviso, saida, saqueAniversario }) });
  }
  compararRescisao(empregoId: number, saida: string, saqueAniversario: boolean | null = null): Observable<ComparacaoRescisao[]> {
    return this.http.get<ComparacaoRescisao[]>(`${this.base}/trabalho/empregos/${empregoId}/rescisao/comparar`,
      { params: this.params({ saida, saqueAniversario }) });
  }
  rescisaoRegistrada(empregoId: number): Observable<{ registrada: CalculoRescisao | null }> {
    return this.http.get<{ registrada: CalculoRescisao | null }>(`${this.base}/trabalho/empregos/${empregoId}/rescisao`);
  }
  registrarRescisao(empregoId: number, tipo: TipoRescisao, aviso: AvisoRescisao, saida: string,
    saqueAniversario: boolean): Observable<CalculoRescisao> {
    return this.http.post<CalculoRescisao>(`${this.base}/trabalho/empregos/${empregoId}/rescisao`, { tipo, aviso, saida, saqueAniversario });
  }
  desfazerRescisao(empregoId: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/trabalho/empregos/${empregoId}/rescisao`);
  }
  tabelasTrabalho(): Observable<TabelasTrabalho> { return this.http.get<TabelasTrabalho>(`${this.base}/trabalho/tabelas`); }
  /** #10 (ADR 0067): as notícias guardadas e o "Atualizar agora" (no máximo a cada 5 minutos). */
  noticias(): Observable<ListaNoticias> { return this.http.get<ListaNoticias>(`${this.base}/noticias`); }
  atualizarNoticias(): Observable<ListaNoticias> { return this.http.post<ListaNoticias>(`${this.base}/noticias/atualizar`, {}); }

  /** #328: o acesso pelo celular na rede de casa. */
  situacaoCelular(): Observable<SituacaoCelular> { return this.http.get<SituacaoCelular>(`${this.base}/celular`); }
  ligarCelular(ip: string): Observable<SituacaoCelular> { return this.http.post<SituacaoCelular>(`${this.base}/celular/ligar`, { ip }); }
  desligarCelular(): Observable<SituacaoCelular> { return this.http.post<SituacaoCelular>(`${this.base}/celular/desligar`, {}); }

  /* ----- Erros do sistema (#11) ----- */
  erros(filtro: FiltroErros): Observable<PaginaErros> {
    return this.http.get<PaginaErros>(`${this.base}/erros`, { params: this.params(filtro) });
  }
  erroDetalhe(id: number): Observable<ErroSistemaDetalhe> { return this.http.get<ErroSistemaDetalhe>(`${this.base}/erros/${id}`); }
  situacaoErro(id: number, resolvido: boolean): Observable<void> {
    return this.http.put<void>(`${this.base}/erros/${id}/situacao`, { resolvido });
  }
  /** Marca como resolvidos todos os em aberto do filtro (todas as páginas). */
  resolverErros(filtro: FiltroErros): Observable<{ quantidade: number }> {
    const { pagina: _p, tamanhoPagina: _t, ...resto } = filtro;
    return this.http.post<{ quantidade: number }>(`${this.base}/erros/resolver`, {}, { params: this.params(resto) });
  }
  registrarErroFrontEnd(dto: ErroFrontEnd): Observable<void> { return this.http.post<void>(`${this.base}/erros/front-end`, dto); }
}
