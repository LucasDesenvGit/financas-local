/* Tipos espelhando os DTOs da API (Financas.Api/Dtos/Dtos.cs). Datas "yyyy-MM-dd" chegam como string. */

export enum TipoCategoria { Despesa = 1, Receita = 2, Transferencia = 3 }
export enum TipoConta { ContaCorrente = 1, Poupanca = 2, CartaoCredito = 3, Investimento = 4, Dinheiro = 5, Outro = 6 }
export enum OrigemConta { Manual = 1, OpenFinance = 2 }
export enum TipoTransacao { Despesa = 1, Receita = 2, Transferencia = 3 }
export enum StatusTransacao { Efetivada = 1, Pendente = 2 }
export enum TipoCorrespondencia { Contem = 1, ComecaCom = 2, Igual = 3 }
export enum Recorrencia { Unica = 0, Mensal = 1, Anual = 2 }
/** #158 (ADR 0043): como a conta a pagar é cobrada; só a paga à mão precisa do "Pagar". */
export enum FormaCobranca { AMao = 1, DebitoAutomatico = 2, CartaoCredito = 3 }
export enum NaturezaGasto { Essencial = 1, EstiloDeVida = 2 }
export enum NaturezaCredito { Emprestimo = 1, Financiamento = 2 }

export const NOMES_TIPO_CONTA: Record<TipoConta, string> = {
  [TipoConta.ContaCorrente]: 'Conta corrente',
  [TipoConta.Poupanca]: 'Poupança',
  [TipoConta.CartaoCredito]: 'Cartão de crédito',
  [TipoConta.Investimento]: 'Investimento',
  [TipoConta.Dinheiro]: 'Dinheiro / carteira',
  [TipoConta.Outro]: 'Outro'
};

export const NOMES_TIPO_CATEGORIA: Record<TipoCategoria, string> = {
  [TipoCategoria.Despesa]: 'Despesa',
  [TipoCategoria.Receita]: 'Receita',
  [TipoCategoria.Transferencia]: 'Transferência'
};

export const NOMES_FORMA_COBRANCA: Record<FormaCobranca, string> = {
  [FormaCobranca.AMao]: 'paga à mão (boleto, Pix)',
  [FormaCobranca.DebitoAutomatico]: 'débito automático',
  [FormaCobranca.CartaoCredito]: 'no cartão de crédito'
};

export const NOMES_RECORRENCIA: Record<Recorrencia, string> = {
  [Recorrencia.Unica]: 'Única',
  [Recorrencia.Mensal]: 'Mensal',
  [Recorrencia.Anual]: 'Anual'
};

export const NOMES_CORRESPONDENCIA: Record<TipoCorrespondencia, string> = {
  [TipoCorrespondencia.Contem]: 'Contém',
  [TipoCorrespondencia.ComecaCom]: 'Começa com',
  [TipoCorrespondencia.Igual]: 'É igual a'
};

export interface EstadoAutenticacao { configurado: boolean; autenticado: boolean; login: string | null; versao?: string; }
export interface Mensagem { mensagem: string; }

export interface Conta {
  id: number; nome: string; tipo: TipoConta; origem: OrigemConta; numero: string | null; moeda: string;
  saldo: number; saldoInicial: number; limiteCredito: number | null; limiteDisponivel: number | null;
  diaFechamento: number | null; diaVencimento: number | null; cor: string; incluirNoSaldo: boolean; arquivada: boolean;
  conexaoBancariaId: number | null; nomeInstituicao: string | null; atualizadoEm: string;
  /** ADR 0024: banco que vale (escolhido, do cartão herdado da conta ou detectado pelo nome); null = não identificado. */
  banco: string | null;
  /** O banco foi escolhido pelo usuário (e não detectado). */
  bancoDefinido: boolean;
  /** Cartão: a conta a que ele pertence (de onde paga a fatura). */
  contaVinculadaId: number | null;
  /** Cartão: o que foi lançado no mês atual e a fatura que vence nele (mesma conta do Painel). */
  faturaMes: FaturaMes | null;
  /** #171: "você reduziu o limite no app?" (null = sem resposta) e a diferença (limite usado − dívida) na resposta. */
  limiteAjustadoNoApp?: boolean | null; limiteDiferencaAvaliada?: number | null;
}

export interface SalvarConta {
  nome: string; tipo: TipoConta; numero: string | null; saldoInicial: number; limiteCredito: number | null;
  diaFechamento: number | null; diaVencimento: number | null; cor: string; incluirNoSaldo: boolean; arquivada: boolean;
  /** Código do banco (null = detectar pelo nome; 'outro' = sem banco). */
  banco: string | null;
  contaVinculadaId: number | null;
}

export type SituacaoFatura = 'paga' | 'fechada' | 'aberta';

export interface Fatura {
  id: number; dataVencimento: string; dataFechamento: string | null; valorTotal: number;
  valorMinimo: number | null; valorPago: number | null; quantidadeTransacoes: number; situacao: SituacaoFatura;
}

/** Banco que a tela de Contas sabe identificar (ADR 0024). */
export interface Banco { codigo: string; nome: string; }

export interface Transacao {
  id: number; contaId: number; contaNome: string; openFinance: boolean; data: string; descricao: string;
  descricaoOriginal: string | null; estabelecimento: string | null; valor: number; tipo: TipoTransacao;
  status: StatusTransacao; categoriaId: number | null; categoriaNome: string | null; categoriaCor: string | null;
  parcelaNumero: number | null; parcelaTotal: number | null; ignorarRelatorios: boolean; observacao: string | null;
  emergencia: boolean;
  /** #111: como o dinheiro entrou ou saiu (calculado pela API). */
  tipoLancamento: TipoLancamento;
  /** #123: o nome mostrado veio de uma regra de descrição (null = do banco ou escolhido à mão). */
  regraDescricaoId?: number | null;
  /** #691/#758 (ADR 0063): gasto pago direto deste cofrinho da conta do Open Finance (null = não saiu de cofrinho). */
  reservaNome?: string | null;
}

/** #123: prévia de "usar também nas outras" (quantas transações de nome automático batem com o texto). */
export interface PreviaRenomear {
  descricaoOriginal: string | null; textoSugerido: string; quantidade: number; exemplos: string[];
}

/** #123: novo nome de uma transação: só nesta, de volta ao do banco, ou como regra para as outras e as próximas. */
export interface RenomearTransacao {
  descricao: string | null; voltarOriginal: boolean; aplicarNasOutras: boolean;
  tipoCorrespondencia: TipoCorrespondencia; texto: string | null;
}

export interface ResultadoRenomear { alteradas: number; regraId: number | null; desfazer: string | null; }

/** #123: o mesmo nome em várias transações; criarRegras = uma regra "é igual a" por descrição do banco. */
export interface RenomearEmLote { ids: number[]; descricao: string; criarRegras: boolean; }

export interface ResultadoRenomearEmLote {
  alteradas: number; regrasCriadas: number; regrasAlteradas: number; desfazer: string | null;
}

export interface PreviaRegraDescricao { quantidade: number; exemplos: string[]; }

/**
 * #123 (ADR 0030): "quando a descrição do banco for/contiver texto, mostrar novaDescricao". #241: com `valorMinimo` e
 * `valorMaximo` (cada um opcional), só quando o valor da transação, sem o sinal, está na faixa.
 */
export interface RegraDescricao {
  id: number; texto: string; tipoCorrespondencia: TipoCorrespondencia; novaDescricao: string; ativa: boolean;
  transacoes: number; valorMinimo: number | null; valorMaximo: number | null;
}

export interface SalvarRegraDescricao {
  texto: string; tipoCorrespondencia: TipoCorrespondencia; novaDescricao: string; ativa: boolean;
  valorMinimo: number | null; valorMaximo: number | null;
}

/** #111 (ADR 0025): os mesmos números do enum da API. */
export enum TipoLancamento {
  Outro = 0, CompraCartao = 1, EstornoCartao = 2, PagamentoFatura = 3, PixEnviado = 4, PixRecebido = 5,
  TransferenciaEnviada = 6, TransferenciaRecebida = 7, EntreContas = 8, Boleto = 9, CompraDebito = 10, Saque = 11,
  Deposito = 12, TarifaJuros = 13, Rendimento = 14, AplicacaoResgate = 15, Salario = 16, Credito = 17, Dinheiro = 18
}

/** #244: colunas pelas quais a lista de Transações pode ser ordenada (a mesma lista fixa da API). */
export type OrdemTransacoes = 'data' | 'categoria' | 'conta' | 'valor';

export interface FiltroTransacoes {
  inicio?: string | null; fim?: string | null; contaId?: number | null; categoriaId?: number | null;
  /** Várias categorias (cada uma inclui as subcategorias); com semCategoria, soma também as sem categoria. */
  categoriaIds?: number[] | null;
  semCategoria?: boolean; somenteEmergencias?: boolean; tipo?: TipoTransacao | null; busca?: string | null; pagina?: number; tamanhoPagina?: number;
  /** #9: só as de descrição pouco informativa ainda não revisadas. */
  poucoInformativa?: boolean;
  /** #881: também as com data depois de hoje (parcelas que o banco já mandou); sem ela, a lista vai até hoje. */
  futuras?: boolean;
  /** #111: grupo do filtro "Lançamento" (pix, cartao, fatura, entre-contas…). */
  lancamento?: string | null;
  /** Natureza do gasto (50/30/20), da categoria ou da categoria pai; com semNatureza, soma as sem classificação. */
  naturezas?: NaturezaGasto[] | null;
  semNatureza?: boolean;
  /** #173 d): só estes lançamentos (o detalhe de um número de outra tela). */
  ids?: number[] | null;
  /** #244: ordenação (sem ela, data mais recente primeiro). "valor" é sem o sinal: o maior lançamento primeiro. */
  ordem?: OrdemTransacoes | null;
  direcao?: 'asc' | 'desc' | null;
}

export interface PaginaTransacoes {
  itens: Transacao[]; total: number; pagina: number; tamanhoPagina: number; totalReceitas: number; totalDespesas: number;
  /** #881: quantas do filtro têm data depois de hoje e ficaram de fora. */
  futurasEscondidas: number;
}

export interface SalvarTransacao {
  contaId: number; data: string; descricao: string; valor: number; tipo: TipoTransacao; categoriaId: number | null;
  observacao: string | null; ignorarRelatorios: boolean; status: StatusTransacao; emergencia: boolean;
  /** #758: o cofrinho de onde saiu o gasto; só em conta do Open Finance (null = conta manual). */
  reservaNome: string | null;
}

export interface AjusteTransacao {
  descricao: string; categoriaId: number | null; observacao: string | null; ignorarRelatorios: boolean;
  emergencia: boolean;
}

export interface Transferencia {
  contaOrigemId: number; contaDestinoId: number; valor: number; data: string; descricao: string | null;
}

export interface Categoria {
  id: number; nome: string; tipo: TipoCategoria; cor: string; icone: string | null; categoriaPaiId: number | null; ativa: boolean;
  natureza: NaturezaGasto | null;
}

export interface SalvarCategoria {
  nome: string; tipo: TipoCategoria; cor: string; icone: string | null; categoriaPaiId: number | null; ativa: boolean;
  natureza: NaturezaGasto | null;
}

export interface Regra {
  id: number; texto: string; tipoCorrespondencia: TipoCorrespondencia; categoriaId: number; categoriaNome: string;
  prioridade: number; ativa: boolean;
}

export interface SalvarRegra {
  texto: string; tipoCorrespondencia: TipoCorrespondencia; categoriaId: number; prioridade: number; ativa: boolean;
}

export interface ResultadoAplicacao { transacoesAtualizadas: number; }

/** #87 — categoria de uma transação no modo edição (automatica = voltar para as regras). */
export interface AlteracaoCategoria { id: number; categoriaId: number | null; automatica: boolean; }

/** Por itens (cada um com a sua categoria) ou todas as transações do filtro (com categoriaId/automatica). */
export interface AlterarCategoriasEmLote {
  itens?: AlteracaoCategoria[]; filtro?: FiltroTransacoes; categoriaId?: number | null; automatica?: boolean;
}

/** desfazer: chave para restaurar (vale por alguns minutos; null quando nada mudou). */
export interface ResultadoCategoriasEmLote { alteradas: number; desfazer: string | null; }

/** #39 — uso do limite de um cartão (média das últimas faturas fechadas ÷ limite). */
export interface CartaoUsoLimite { contaId: number; nome: string; limite: number; faturaMedia: number; percentual: number }

/** Sugestão para uma categoria principal; sugerido = null quando não há dados suficientes. */
export interface ItemSugestaoOrcamento {
  categoriaId: number; nome: string; cor: string; natureza: NaturezaGasto | null; mediana: number; media: number;
  ultimoMes: number; tendencia: 'alta' | 'queda' | 'estavel' | null; mesesComGasto: number; pagoNoCartaoPercentual: number;
  sugerido: number | null; atual: number | null; selecionado: boolean; motivos: string[];
}

export interface SugestaoOrcamento {
  ano: number; mes: number; mesesBase: number; mesesRenda: number; rendaMedia: number;
  parcelasCartao: number; parcelasFinanciamentos: number; parcelasEmprestimos: number; percentualPoupanca: number;
  metaPoupanca: number; disponivel: number; totalSugerido: number; faltaParaCaber: number | null;
  usoLimiteCartoes: number | null; nivelCartao: 'ok' | 'atencao' | 'alerta' | null; limiteAtencao: number; limiteAlerta: number;
  cartoes: CartaoUsoLimite[]; avisos: string[]; itens: ItemSugestaoOrcamento[];
}

export interface Orcamento {
  id: number; categoriaId: number; categoriaNome: string; categoriaCor: string; ano: number; mes: number;
  valor: number; gasto: number; percentual: number; gastoEmergencia: number;
  /** ok | alerta | estourado | emergencia (passou do limite só por causa de emergências) */
  situacao: 'ok' | 'alerta' | 'estourado' | 'emergencia';
}

export interface Meta {
  id: number; nome: string; valorAlvo: number; valorAtual: number; dataAlvo: string | null; contaId: number | null;
  contaNome: string | null; cor: string; concluida: boolean; percentual: number; aporteMensalSugerido: number | null;
  valorInicial: number; saldoConta: number;
  /** #89: cofrinho (reserva) que guarda o dinheiro da meta; com ele, o progresso usa o saldo do cofrinho. */
  reservaNome: string | null; saldoReserva: number | null; reservaConferir: boolean; reservaNaoEncontrada: boolean;
  /** #90: ordem de prioridade (1 = primeira); 0 = ainda sem ordem. */
  prioridade: number;
  /** #316: chave do ícone (IconesMeta); null = o padrão (cofrinho). */
  icone?: string | null;
  /** #359: quanto a pessoa disse que vai guardar por mês (o plano usa esse valor); null = o plano decide. */
  guardarPorMes?: number | null;
}

/** #318: um aporte da meta (data AAAA-MM-DD; valor negativo é retirada), para o gráfico "Como está indo". */
export interface MetaAporte {
  data: string; valor: number;
  /** #359: "HH:mm" (Brasília) em que o aporte foi registrado, para o gráfico de um dia só. */
  hora?: string | null;
}

/**
 * #149 — um mês do caixa: receitas e despesas das contas de dinheiro, faturas de cartão que vencem no mês (com a parte
 * que é parcela) e a sobra = receitas − despesas − faturas.
 */
export interface MesCaixa { ano: number; mes: number; receitas: number; despesas: number; faturas: number; parcelas: number; sobra: number }

/**
 * #90/#149 — o que o plano das metas precisa (a divisão entre as metas é feita na tela, em `metas-plano.ts`).
 * `meses` começa no mês atual. `saldoFimDoMes`: saldo previsto nas contas no fim do mês, já pagas as faturas que vencem
 * nele. `melhorMesRecente`: a maior sobra de verdade entre os meses completos considerados.
 */
export interface PlanoMetas {
  disponivel: boolean; mesesConsiderados: number; ano: number; mes: number; margemPercentual: number;
  saldoContas: number; faturaAPagar: number; saldoFimDoMes: number; melhorMesRecente: number; meses: MesCaixa[];
}

export interface SalvarMeta {
  nome: string; valorAlvo: number; valorAtual: number; dataAlvo: string | null; contaId: number | null;
  cor: string; concluida: boolean; reservaNome: string | null;
  /** #316: chave do ícone (IconesMeta); null = o padrão. */
  icone?: string | null;
  /** #359: quanto vai guardar por mês; null = o plano decide. */
  guardarPorMes?: number | null;
}

export interface ContaAgendada {
  id: number; descricao: string; valor: number; proximoVencimento: string; recorrencia: Recorrencia;
  categoriaId: number | null; categoriaNome: string | null; contaId: number | null; contaNome: string | null;
  ativa: boolean; ultimoPagamentoEm: string | null; diasParaVencer: number;
  /** #69: até quando se repete (null = sem fim); pagamentos que faltam até lá, contando o próximo. */
  dataLimite: string | null; pagamentosRestantes: number | null;
  /** #158: como é cobrada, o texto que a liga às cobranças ("a descrição do banco contém…") e a observação. */
  formaCobranca: FormaCobranca; textoCobranca: string | null; observacao: string | null;
  /** Inativa por ter passado da data limite ao pagar. */
  encerrada: boolean;
  /** #691: "Pago com" este cofrinho (reserva) da conta de pagamento; null = o saldo da conta. */
  reservaNome: string | null;
  /** #691: a última baixa que o app deu pelo cofrinho, com "Ajustar valor" e "Desfazer". */
  ultimoPeloCofrinho: PagamentoCofrinho | null;
  /** #691: o último pagamento (recente) que ficou sem despesa, para lançar pelo cofrinho. */
  ultimoSemDespesa?: string | null;
  /** #935: o empréstimo ou financiamento de que a conta é a parcela; o valor acompanha a parcela atual dele. */
  emprestimoId: number | null; emprestimoNome: string | null;
}

/** #691: gasto pago direto de um cofrinho (POST /reservas/saida). */
export interface SaidaReserva {
  contaId: number; nome: string; data: string; valor: number; descricao: string; categoriaId: number | null;
}

/** #691: baixa de uma conta a pagar com a despesa saindo de um cofrinho (automática no vencimento ou pelo "Pagar"). */
export interface PagamentoCofrinho {
  transacaoId: number; data: string; valor: number; reservaNome: string; automatico: boolean; podeDesfazer: boolean;
}

export interface SalvarContaAgendada {
  descricao: string; valor: number; proximoVencimento: string; recorrencia: Recorrencia;
  categoriaId: number | null; contaId: number | null; ativa: boolean;
  /** #69: último vencimento que ainda se repete (null = sem fim). */
  dataLimite: string | null;
  /** #158 */
  formaCobranca: FormaCobranca; textoCobranca: string | null; observacao: string | null;
  /** #205: a chave da sugestão do extrato que originou o cadastro (vazia na edição: a ligação que já existe fica). */
  chaveExtrato?: string | null;
  /** #691: "Pago com" este cofrinho da conta (null = o saldo da conta). */
  reservaNome: string | null;
  /** #935: o empréstimo ou financiamento de que a conta é a parcela (null = valor à mão). */
  emprestimoId: number | null;
}

/** Pagamento mensal achado no extrato que ainda não está em Contas a pagar. */
/** #158: aviso de uma recorrente; `valorNovo` e `contaNova*` vão com a ação "Atualizar". */
export interface AvisoContaAgendada {
  contaAgendadaId: number; descricao: string; tipo: 'nao-veio' | 'mudou-de-cartao' | 'aumentou' | 'cartao-arquivado';
  texto: string; valorAnterior: number | null; valorNovo: number | null; contaNovaId: number | null;
  contaNovaNome: string | null; data: string | null;
  /** #691: no "não veio" de conta do Open Finance sem "Pago com", depois de sincronizar: "foi paga com um cofrinho?". */
  podeSerCofrinho?: boolean;
}

export interface SugestaoContaAgendada {
  chave: string; descricao: string; valor: number; valorVariavel: boolean; valorMinimo: number; valorMaximo: number;
  proximoVencimento: string; diaHabitual: number; meses: number; pagamentos: number;
  ultimoPagamento: string; primeiroPagamento: string;
  categoriaId: number | null; categoriaNome: string | null; contaId: number; contaNome: string; termoBusca: string;
  /** Vencimento esperado que já passou sem o pagamento aparecer no extrato (null quando não há). */
  vencimentoSemPagamento: string | null;
  /** #158: como parece ser cobrada, o texto que a ligaria às cobranças e se é mensal ou anual. */
  formaCobranca: FormaCobranca; textoCobranca: string | null; recorrencia: Recorrencia;
  /**
   * #205: a chave da descrição do banco (gravada na conta a pagar ao cadastrar ou no "é a mesma") e, quando há uma conta
   * a pagar ativa parecida (valor, dia e conta) sem dar para ter certeza, qual é ela.
   */
  chaveExtrato: string | null; pareceSerId: number | null; pareceSerNome: string | null;
}

/** #173 e) (ADR 0045): rendimento de cada mês dos investimentos do Open Finance; desde: o primeiro registro do histórico. */
export interface HistoricoInvestimentos { desde: string | null; meses: MesInvestimentosOf[]; }
/** Um mês: rendimento (null se nenhum investimento informa o valor aplicado) e saldo no fim; desde: o mês começou depois do dia 1. */
export interface MesInvestimentosOf {
  ano: number; mes: number; desde: string | null; rendimento: number | null; saldo: number;
  porInvestimento: { nome: string; rendimento: number | null; saldo: number }[];
}

export interface Investimento {
  id: number; nome: string; tipo: string; subtipo: string | null; codigo: string | null; emissor: string | null;
  moeda: string; saldo: number; saldoEmReais: number | null; valorAplicado: number | null; rendimento: number | null;
  taxaAnual: number | null;
  dataVencimento: string | null; status: string | null; nomeInstituicao: string | null; atualizadoEm: string;
  /** #170: o nome escolhido, ou "produto · banco" no lugar da razão social do emissor. */
  nomeExibicao: string; nomePersonalizado: string | null;
}

export interface ValorCategoria { categoriaId: number | null; nome: string; cor: string; valor: number; }
export interface MesValores { ano: number; mes: number; receitas: number; despesas: number; despesasEmergencia: number; }

export interface OpcaoCategoria { categoriaId: number; nome: string; cor: string; motivo: string; }

export interface SugestaoCategoria {
  chave: string; exemplo: string; quantidade: number; total: number; transacaoIds: number[];
  categoriaId: number | null; categoriaNome: string | null; categoriaCor: string | null;
  confianca: 'alta' | 'media' | 'baixa' | 'nenhuma'; motivo: string | null; textoRegra: string;
  alternativas: OpcaoCategoria[];
  /** #254: por que não criar a regra sem olhar (já existe, ou o texto pega transações de outras categorias). */
  avisoRegra?: string | null;
}

export interface ResumoAno { receitas: number; despesas: number; resultado: number; taxaPoupanca: number; }
export interface MesComparativo {
  mes: number; receitas: number; despesas: number; receitasAnterior: number; despesasAnterior: number;
  patrimonioEstimado: number | null; futuro: boolean;
}
export interface CategoriaComparativa {
  categoriaId: number | null; nome: string; cor: string; natureza: NaturezaGasto | null; valor: number; valorAnterior: number; meses: number[];
}
export interface DistribuicaoRenda { receitas: number; essenciais: number; estiloDeVida: number; naoClassificado: number; poupanca: number; }
export interface SaudeFinanceira {
  patrimonioAtual: number; reservaLiquida: number; gastoMensalMedio: number; gastoEssencialMensalMedio: number;
  mesesDeReserva: number | null; mesesDeReservaEssencial: number | null; rendaMensalMedia: number; parcelasMensais: number;
  comprometimentoParcelas: number | null; mesesAnalisados: number;
  parcelasFinanciamentos: number; parcelasEmprestimos: number; dividaFinanciamentos: number; dividaEmprestimos: number;
}
export interface PainelAnual {
  ano: number; anoComparacao: number; mesLimite: number; anosDisponiveis: number[];
  resumo: ResumoAno; resumoAnteriorMesmoPeriodo: ResumoAno; resumoAnteriorCompleto: ResumoAno;
  meses: MesComparativo[]; categorias: CategoriaComparativa[]; distribuicao: DistribuicaoRenda; saude: SaudeFinanceira;
}

export interface ProjecaoMes {
  ano: number; mes: number; situacao: 'realizado' | 'em andamento' | 'projetado'; receitas: number; despesas: number;
  parcelas: number; resultado: number; saldoProjetado: number | null;
}
export interface ProjecaoCategoria { categoriaId: number | null; nome: string; cor: string; mediaMensal: number; ultimoMes: number; }
export interface Projecao {
  mesesConsiderados: number; mediaReceitas: number; mediaDespesas: number; saldoDisponivelAtual: number;
  meses: ProjecaoMes[]; categorias: ProjecaoCategoria[];
}

/** #7: um FII em carteira e o preço-alvo dele. */
export interface FiiOportunidade {
  ativoId: number; ticker: string; nome: string | null; precoMedio: number; precoAtual: number | null; precoAlvo: number | null;
}
export interface RegrasOportunidade { quedaLigada: boolean; quedaPercentual: number; fiis: FiiOportunidade[]; }
/** Como em OportunidadeFii.Regra: queda sobre o preço médio ou preço-alvo. */
export enum RegraOportunidade { Queda = 1, PrecoAlvo = 2 }
export interface Oportunidade {
  id: number; ativoId: number; ticker: string; regra: RegraOportunidade; data: string; cotacao: number;
  /** O preço médio (queda) ou o alvo (preço-alvo) do dia em que apareceu. */
  precoReferencia: number; ativa: boolean; encerradaEm: string | null;
}

/** #327: avisos e orçamentos estourados do mês atual (as notificações da barra do topo). */
export interface Avisos {
  ano: number; mes: number; alertas: string[]; orcamentosEstourados: Orcamento[];
  /** #9/#327: transações recentes com descrição pouco informativa (aviso discreto, fora do contador). */
  poucoInformativas?: number; poucoInformativasDesde?: string | null; exemploPoucoInformativa?: string | null;
}

export interface Painel {
  saldoContas: number; dividaCartoes: number; totalInvestido: number; patrimonioFinanceiro: number; patrimonioLiquido: number;
  rendaVariavel: number; patrimonioSemRendaVariavel: number;
  receitasMes: number; despesasMes: number; gastosPorCategoria: ValorCategoria[]; evolucao: MesValores[];
  orcamentos: Orcamento[]; proximasContas: ContaAgendada[]; ultimasTransacoes: Transacao[]; alertas: string[];
  ultimaSincronizacao: string | null;
  despesasEmergenciaMes: number;
  dividaFinanciamentos: number; dividaEmprestimos: number;
  diasProximosVencimentos: number;
  /** UX-12/#144: a fatura de cada cartão que fecha no mês escolhido. */
  faturasDoMes: FaturaMes[] | null; totalFaturasDoMes: number;
  /** #9: transações recentes com descrição pouco informativa ainda não revisadas (aviso discreto). */
  poucoInformativas: number; poucoInformativasDesde: string | null; exemploPoucoInformativa: string | null;
  /** #170: trocos e vendas de renda variável contando como receita (aviso com link para Conferir investimentos). */
  creditosCorretoraComoReceita: number; totalCreditosCorretoraComoReceita: number;
  /** #173 b) (ADR 0044): trocos que a sincronização classificou sozinha. */
  trocosAutomaticos?: TrocosAutomaticos | null;
  /** #206: todos os orçamentos do mês acima de 100%, os piores primeiro (card agrupado; não vêm mais em `alertas`). */
  orcamentosEstourados?: Orcamento[] | null;
  /** #334: transações com data depois de hoje (parcelas já lançadas), as mais próximas primeiro, e quantas são. */
  transacoesFuturas?: Transacao[] | null; quantidadeFuturas?: number;
}

/** #173 b): os trocos classificados na sincronização que continuam como ficaram (desde/ate: as datas deles). */
export interface TrocosAutomaticos { quantidade: number; total: number; ids: number[]; desde: string; ate: string; }

export interface FaturaMes {
  /** #144: <c>valorMes</c> é o total do banco na fatura fechada; na aberta, a soma das transações do ciclo. */
  contaId: number; cartao: string; valorMes: number; parcelasMes: number;
  /** Fatura que fecha no mês (<c>faturaId</c> só depois de importada; vencimento estimado enquanto não). */
  faturaId: number | null; vencimento: string | null; situacao: SituacaoFatura | null;
  /** #144: dia em que a fatura fecha; null = cartão sem fechamento conhecido (valor é o do mês do calendário). */
  fechamento?: string | null;
  /** ADR 0024: banco do cartão, para o selo. */
  banco?: string | null;
  /** #251: a fatura seguinte, ainda aberta; só vem quando a do mês já fechou. */
  proxima?: FaturaMes | null;
}

export interface Emprestimo {
  id: number; natureza: NaturezaCredito; produto: string; modalidade: string | null; modalidadeDescricao: string;
  numeroContrato: string | null; nomeInstituicao: string | null; moeda: string; valorContratado: number; saldoDevedor: number;
  valorParcela: number | null; parcelaMensal: number; parcelasTotal: number | null; parcelasPagas: number | null;
  parcelasAVencer: number | null; parcelasEmAtraso: number; periodicidade: string | null; sistemaAmortizacao: string | null;
  taxaJuros: number | null; periodicidadeTaxa: string | null; indexador: string | null; cet: number | null;
  dataContratacao: string | null; dataVencimentoFinal: string | null; proximoVencimento: string | null;
  totalPago: number; ultimoPagamento: string | null; quitado: boolean; atualizadoEm: string;
}
export interface ResumoCredito {
  natureza: NaturezaCredito; contratosAbertos: number; contratosQuitados: number; saldoDevedor: number;
  valorContratado: number; parcelaMensal: number; totalPago: number; parcelasEmAtraso: number;
}
export interface PainelEmprestimos {
  financiamentos: ResumoCredito; emprestimos: ResumoCredito; contratos: Emprestimo[];
  pagamentosPorMes: { ano: number; mes: number; financiamentos: number; emprestimos: number }[];
}

export interface ConfiguracaoPluggy {
  clientId: string | null; secretConfigurado: boolean; intervaloHoras: number; diasRetroativos: number; habilitada: boolean;
  /** #172: o seu nome como aparece nos Pix (para os bancos que não informam o titular). */
  meuNome?: string | null;
}

export interface SalvarConfiguracaoPluggy {
  clientId: string; clientSecret: string | null;
  /** Opcionais: a aba Parametrização cuida deles. */
  intervaloHoras?: number; diasRetroativos?: number; habilitada?: boolean;
}

export enum TipoParametro { Inteiro = 1, Booleano = 2 }
/** Booleanos usam 0/1 em valor e padrao. */
export interface Parametro {
  chave: string; grupo: string; nome: string; descricao: string; tipo: TipoParametro;
  valor: number; padrao: number; minimo: number | null; maximo: number | null; unidade: string | null;
  /** #68: mudar o valor pede a senha atual (os parâmetros de segurança do login). */
  pedeSenha: boolean;
}
export interface InfoSistema {
  versao: string; dotNet: string; sistemaOperacional: string; iniciadoEm: string; caminhoBanco: string;
  tamanhoBancoBytes: number | null; pastaChaves: string; contas: number; transacoes: number; conexoesAtivas: number;
  ultimaSincronizacao: string | null;
}

export interface Conexao {
  id: number; pluggyItemId: string; nomeInstituicao: string | null; corPrimaria: string | null; status: string | null;
  statusExecucao: string | null; ultimaAtualizacaoInstituicao: string | null; consentimentoExpiraEm: string | null;
  ultimaSincronizacaoEm: string | null; ultimoErro: string | null; ativa: boolean; quantidadeContas: number;
  /** #170: o banco, deduzido das contas da conexão (`nomeInstituicao` é o conector, ex.: "MeuPluggy"). */
  nomeExibicao: string | null;
}

export interface SincronizacaoLog {
  id: number; conexaoBancariaId: number | null; nomeInstituicao: string | null; origem: string; iniciadoEm: string;
  finalizadoEm: string | null; sucesso: boolean; transacoesNovas: number; transacoesAtualizadas: number; mensagem: string | null;
}

export interface ResultadoSincronizacao {
  sucesso: boolean; transacoesNovas: number; transacoesAtualizadas: number; mensagem: string | null;
  /** #688: quais foram as novas e as atualizadas; null quando não houve nenhuma. */
  lancamentos: LancamentosSincronizados | null;
}

/** #688: as transações que uma sincronização trouxe ou mudou. */
export interface LancamentosSincronizados {
  /** Em ordem de id, até 200 (MAXIMO_IDS_URL); vazio quando passam disso. */
  ids: number[];
  /** Data mais antiga e mais recente entre elas (yyyy-MM-dd). */
  inicio: string; fim: string;
}

/** Status leve da sincronização para a barra superior (UX-8). */
export interface StatusSincronizacao {
  ultimaSincronizacao: string | null; emExecucao: boolean; conexoesAtivas: number;
  conexoesComErro: number; consentimentosVencendo: number;
}

export interface CategoriaPluggy {
  pluggyCategoriaId: string; descricao: string; paiDescricao: string | null; categoriaId: number | null;
  categoriaNome: string | null; quantidadeTransacoes: number;
}

export interface Auditoria {
  id: number; dataHora: string; evento: string; login: string | null; ip: string | null; userAgent: string | null;
}

/** #328 (ADR 0061): um IP deste computador na rede de casa, para o acesso pelo celular. */
export interface EnderecoCelular { ip: string; interface: string; rede: string; }

/** #328: o acesso pelo celular (Configurações › Segurança). Desligado: só ip pode vir (o escolhido antes). */
export interface SituacaoCelular {
  ligado: boolean;
  ip: string | null;
  endereco: string | null;
  ipIndisponivel: boolean;
  enderecos: EnderecoCelular[];
  impressaoDigital: string | null;
  avisos: string[];
}

/* ----------------------------- Carteira de investimentos ----------------------------- */
export enum TipoAtivo { Fii = 1, Acao = 2, Etf = 3, Bdr = 4, Outro = 5 }
export enum TipoOperacao { Compra = 1, Venda = 2 }
export enum OrigemOperacao { Manual = 1, OpenFinance = 2, Extrato = 3 }

export const NOMES_ORIGEM_OPERACAO: Record<OrigemOperacao, string> = {
  [OrigemOperacao.Manual]: 'manual',
  [OrigemOperacao.OpenFinance]: 'Open Finance',
  [OrigemOperacao.Extrato]: 'extrato'
};

export const NOMES_TIPO_ATIVO: Record<TipoAtivo, string> = {
  [TipoAtivo.Fii]: 'FII',
  [TipoAtivo.Acao]: 'Ação',
  [TipoAtivo.Etf]: 'ETF',
  [TipoAtivo.Bdr]: 'BDR',
  [TipoAtivo.Outro]: 'Outro'
};

export interface SelicResumo {
  metaAnual: number | null; acumulado12Meses: number | null; acumuladoAno: number | null; atualizadaAte: string | null;
}

/** Preço médio, preço atual/anterior e último provento na moeda do ativo; custo, valores e resultados em reais. */
export interface PosicaoAtivo {
  id: number; ticker: string; nome: string | null; tipo: TipoAtivo; moeda: string;
  quantidade: number; precoMedio: number; custo: number;
  precoAtual: number | null; precoAtualEmReais: number | null; precoAnterior: number | null; variacaoDia: number | null;
  valorMercado: number; valorizacao: number; valorizacaoPercentual: number | null;
  lucroRealizado: number; proventosRecebidos: number; proventos12Meses: number; dividendYield12Meses: number | null;
  resultadoTotal: number; resultadoTotalPercentual: number | null;
  valorSeFosseSelic: number; diferencaSelic: number; resultadoSelicPercentual: number | null;
  primeiraCompra: string | null; ultimoProvento: { dataCom: string; valorPorCota: number } | null;
  precoManual: boolean; precoAtualizadoEm: string | null; fonteCotacao: string | null; semCotacao: boolean;
  segmento: string | null;
}

export interface TotaisRendaVariavel {
  valorMercado: number; custo: number; valorizacao: number; valorizacaoPercentual: number | null;
  lucroRealizado: number; proventosRecebidos: number; proventos12Meses: number; resultadoTotal: number;
  valorSeFosseSelic: number; diferencaSelic: number; resultadoTotalPercentual: number | null;
  resultadoSelicPercentual: number | null;
}

export interface EvolucaoCarteira { ano: number; mes: number; aplicado: number; aplicadoNaSelic: number; valorMercado: number | null }

export interface InvestimentoComparado {
  id: number; nome: string; tipo: string; subtipo: string | null; codigo: string | null; emissor: string | null;
  nomeInstituicao: string | null; moeda: string; saldo: number; saldoEmReais: number | null;
  valorAplicado: number | null; dataAplicacao: string | null;
  dataVencimento: string | null; taxaAnual: number | null; rentabilidade: number | null; selicNoPeriodo: number | null;
  percentualDaSelic: number | null; rendaVariavel: boolean; jaNaCarteira: boolean; atualizadoEm: string;
  /** #170: o nome escolhido, ou "produto · banco" no lugar da razão social do emissor (`nome` é o do banco). */
  nomeExibicao: string; nomePersonalizado: string | null;
}

export interface Carteira {
  selic: SelicResumo; rendaVariavel: TotaisRendaVariavel; posicoes: PosicaoAtivo[]; evolucao: EvolucaoCarteira[];
  openFinance: InvestimentoComparado[]; totalOpenFinance: number; totalInvestimentosManuais: number; totalGeral: number;
  distribuicao: { nome: string; valor: number }[]; cotacoesAtualizadasEm: string | null; cotacoesDesatualizadas: boolean;
  openFinanceNaoRegistrados: number; moedasSemCotacao: string[]; reservas: Reserva[]; totalReservas: number;
  /** Ativos com cotas diferentes da posição da corretora ("Conferir investimentos" mostra o que fazer). */
  cotasDiferentes: string[];
}

/**
 * Reserva ("cofrinho") que a instituição não informa pelo Open Finance, estimada pelos lançamentos
 * "Dinheiro reservado/retirado {nome}" da conta. Com conferência: saldo conferido + movimentos depois da data.
 */
export interface Reserva {
  contaId: number; nomeConta: string; nome: string; saldo: number; guardado: number; retirado: number;
  movimentos: number; primeiroMovimento: string | null; ultimoMovimento: string | null;
  saldoConferido: number | null; dataConferencia: string | null;
  /** Sem conferência e o 1º lançamento está no início da janela importada: provavelmente já havia saldo antes. */
  podeTerSaldoAnterior: boolean;
  /** Conferida há mais de 30 dias. */
  conferenciaAntiga: boolean;
  /**
   * #168/#237: o valor veio da instituição, pelo nome, na lista detalhada do Open Finance (não é estimado nem precisa de
   * conferência). Só o total da conta não marca nenhuma reserva.
   */
  informadoPeloBanco?: boolean;
  /** #237: a conta tem a lista detalhada do banco e esta reserva do extrato não está nela (continua estimada e conferível). */
  foraDaListaDoBanco?: boolean;
  /**
   * #237: linha "Reservado" com a parte do total que o banco informa (`totalDoBanco`) que não está nas reservas do
   * extrato. Não se confere: conferir as outras reservas da conta ajusta este valor.
   */
  restanteDoBanco?: boolean; totalDoBanco?: number | null;
  /** #169: "USD" no Méli Dólar: `quantidade` e `saldoConferido` em dólar; `saldo` em reais pela `cotacao` (PTAX). */
  moeda?: string; quantidade?: number | null; cotacao?: number | null;
}

export interface ResultadoImportacaoCarteira {
  ativosCriados: number; operacoesImportadas: number; semHistorico: string[]; comLancamentoManual: string[];
  erros: string[]; mensagem: string | null;
}

/** Preço, taxas e preço atual na moeda do ativo; valorTotal, valorAtual e Selic em reais. */
export interface OperacaoAtivo {
  id: number; ativoId: number; ticker: string; tipo: TipoOperacao; data: string; quantidade: number;
  precoUnitario: number; taxas: number; moeda: string; cambio: number; valorTotal: number; observacao: string | null;
  precoAtual: number | null; variacaoPreco: number | null; valorAtual: number | null; valorSeFosseSelic: number;
  origem: OrigemOperacao;
}

/** Preço e taxas na moeda do ativo; cambio = R$ por 1 unidade da moeda (ignorado em BRL). */
export interface SalvarOperacao {
  ticker: string; tipoAtivo: TipoAtivo | null; tipo: TipoOperacao; data: string; quantidade: number | null;
  precoUnitario: number | null; taxas: number; observacao: string | null; moeda: string; cambio: number | null;
}

/* ----------------------------- Câmbio ----------------------------- */
export interface MoedaCambio { codigo: string; nome: string; }
export interface CotacaoMoeda {
  moeda: string; dataSolicitada: string; data: string; compra: number; venda: number; fonte: string;
}

/** #247: a última cotação guardada de cada moeda (GET /api/cambio/cotacoes; não consulta a internet). */
export interface CotacoesAtuais { atualizadoEm: string | null; cotacoes: CotacaoMoeda[]; }

/** ADR 0073: última cotação guardada de uma criptomoeda em reais (Binance); variacao24h null sem dado de 24 h antes. */
export interface CotacaoCripto { moeda: string; preco: number; dataHora: string; variacao24h: number | null; fonte: string; }
export interface CotacoesCripto { atualizadoEm: string | null; cotacoes: CotacaoCripto[]; }

export interface AtualizarAtivo {
  nome: string | null; tipo: TipoAtivo; segmento: string | null; precoManual: boolean; precoAtual: number | null;
}

export interface ResultadoCotacoes { atualizados: number; proventosNovos: number; falhas: string[] }

/* ----------------------------- FIIs ----------------------------- */
export interface Fii {
  id: number; ticker: string; nome: string | null; segmento: string | null; segmentoSugerido: boolean;
  quantidade: number; precoMedio: number; custo: number; precoAtual: number | null; variacaoDia: number | null;
  valorMercado: number; valorizacao: number; valorizacaoPercentual: number | null;
  ultimoRendimento: number | null; dataComUltimo: string | null; rendimentosPorCota12Meses: number;
  dyMensal: number | null; dy12Meses: number | null; yieldOnCost12Meses: number | null; yieldOnCostMensal: number | null;
  rendaMensalEstimada: number; proventos12Meses: number; proventosTotal: number; recebidoExtrato12Meses: number;
  pesoCarteira: number; fonteCotacao: string | null; precoManual: boolean;
}

export interface LoteFii {
  operacaoId: number; ativoId: number; ticker: string; data: string; quantidade: number; precoPago: number;
  valorPago: number; precoAtual: number | null; valorAtual: number | null; variacaoPercentual: number | null;
  dyNaCompra: number | null; yieldOnCost12Meses: number | null; dyAtual12Meses: number | null;
  rendaMensalLote: number; proventosRecebidosLote: number; origem: OrigemOperacao;
}

export interface ProventoMes { ano: number; mes: number; total: number; recebidoExtrato: number; porAtivo: { ticker: string; valor: number }[] }

export interface ResumoFiis {
  valorMercado: number; custo: number; valorizacao: number; valorizacaoPercentual: number | null;
  renda12Meses: number; rendaMediaMensal: number; rendaMensalEstimada: number; dy12Meses: number | null;
  yieldOnCost12Meses: number | null; recebidoExtrato12Meses: number; rentabilidadeTotal: number | null;
  rentabilidadeSelic: number | null; rentabilidadeIfix: number | null; quantidadeFiis: number;
}

export interface PainelFiis {
  resumo: ResumoFiis; fiis: Fii[]; lotes: LoteFii[]; proventos: ProventoMes[];
  evolucao: { ano: number; mes: number; aplicado: number; valorMercado: number | null }[];
  rentabilidade: { ano: number; mes: number; carteira: number; selic: number; ifix: number | null }[];
  segmentos: { nome: string; valor: number }[];
  historicos: { ticker: string; pontos: { ano: number; mes: number; fechamento: number }[] }[];
  segmentosDisponiveis: string[];
  mesAMes: MesAMesFii[];
}

/** #173: o mês da carteira de FIIs como no app da corretora. */
export interface MesAMesFii {
  ano: number; mes: number; aportes: number; subscricoes: number; resgates: number;
  rendimentosRecebidos: number; rendimentosEstimados: number; valorizacao: number; saldo: number;
  /** #173 c): os rendimentos recebidos por fundo (ticker null = crédito que não deu para ligar a nenhum fundo). */
  porFii?: { ticker: string | null; valor: number }[] | null;
  /** #173 d): os lançamentos que formam os aportes (compras, subscrições e vendas) e os rendimentos do mês. */
  idsAportes?: number[] | null;
  idsRendimentos?: number[] | null;
}

export interface SugestaoExtrato {
  transacaoId: number; data: string; descricao: string; valor: number; contaNome: string; ticker: string;
  tipo: TipoOperacao; quantidade: number | null; precoUnitario: number | null; fechamentoNoDia: number | null;
  origem: string | null; jaImportada: boolean; possivelDuplicata: boolean;
}

export interface ImportarExtratoItem {
  transacaoId: number; ticker: string; tipo: TipoOperacao; quantidade: number; precoUnitario: number; taxas: number;
}

/* ----------------------------- Conferir investimentos (ADR 0044) ----------------------------- */
export interface ConferenciaInvestimentos {
  tipos: TipoParaCorrigir[]; cotas: CotasDiferentes[]; comprasSemOperacao: CompraSemOperacao[];
  trocos: CreditoDaCorretora[]; rendimentos: RendimentoComoInvestimento[]; categoriaDoTroco: { id: number; nome: string } | null;
  /** #173 a): taxa da B3 que falta nas compras, por dia. */
  taxas?: TaxaB3[] | null;
}
/** #173 a): débito − troco − cotas × preço de um dia de compras = a taxa da B3, dividida entre as compras pelo valor. */
export interface TaxaB3 {
  data: string; conta: string; debitado: number; trocos: number; valorDasCotas: number; taxa: number;
  operacoes: { operacaoId: number; ticker: string; quantidade: number; taxa: number }[];
}
/** Ativo cadastrado como ação ou "outro" que é FII (motivo: o nome do fundo ou o emissor da corretora). */
export interface TipoParaCorrigir { ativoId: number; ticker: string; nome: string | null; tipoAtual: TipoAtivo; motivo: string; }
/** Cotas na corretora × na carteira; quando faltam, o débito de compra sugerido e o preço (débito − troco ÷ cotas). */
export interface CotasDiferentes {
  ativoId: number; ticker: string; naCorretora: number; naCarteira: number; posicaoEm: string;
  debitoSugeridoId: number | null; precoSugerido: number | null; fechamentoNoDia: number | null;
}
/** Débito de compra de renda variável que nenhuma operação explica (troco: o que voltou dele). */
export interface CompraSemOperacao { transacaoId: number; data: string; valor: number; troco: number; conta: string; descricao: string; }
/** Troco de compra (compra*) ou valor de venda (venda*) contando como receita. */
export interface CreditoDaCorretora {
  transacaoId: number; data: string; valor: number; descricao: string; conta: string; categoria: string | null;
  compraData: string | null; compraValor: number | null; vendaTicker: string | null; vendaQuantidade: number | null;
  vendaData: string | null;
}
/** Provento numa categoria de transferência; volta para a categoria automática. */
export interface RendimentoComoInvestimento {
  transacaoId: number; data: string; valor: number; descricao: string; conta: string; categoria: string | null;
  categoriaAutomatica: string;
}
export interface CorrigirInvestimentos {
  ativosParaFii: number[]; compras: ImportarExtratoItem[]; trocos: number[]; rendimentos: number[];
  /** #173 a): operações que recebem a taxa da B3 (a API recalcula o valor). */
  taxas?: number[];
}
export interface ResultadoCorrecaoInvestimentos {
  tipos: number; compras: number; trocos: number; rendimentos: number; taxas?: number; desfazer: string | null;
}

/* ----------------------------- Erros do sistema (#11) ----------------------------- */
/** Os mesmos números do LogLevel do .NET. */
export enum NivelErro { Aviso = 3, Erro = 4, Critico = 5 }

export const NOMES_NIVEL_ERRO: Record<NivelErro, string> = {
  [NivelErro.Aviso]: 'Aviso',
  [NivelErro.Erro]: 'Erro',
  [NivelErro.Critico]: 'Crítico'
};

export type SituacaoErros = 'abertos' | 'resolvidos' | 'todos';

export interface FiltroErros {
  situacao: SituacaoErros; origem: string | null; nivel: NivelErro | null; inicio: string | null; fim: string | null;
  pagina: number; tamanhoPagina: number;
}

/** Datas em UTC (com "Z"). */
export interface ErroSistema {
  id: number; primeiraEm: string; ultimaEm: string; ocorrencias: number; nivel: NivelErro; origem: string;
  mensagem: string; rota: string | null; usuario: string | null; resolvido: boolean; resolvidoEm: string | null;
}

export interface ErroSistemaDetalhe { id: number; categoria: string; detalhe: string | null; }

export interface PaginaErros {
  itens: ErroSistema[]; total: number; pagina: number; tamanhoPagina: number;
  /** Total em aberto, sem filtro. */
  abertos: number;
  origens: string[];
}

export interface ErroFrontEnd { mensagem: string; detalhe: string | null; rota: string | null; }

/** #172: "Conferir com o banco". `valor` (quando há) é comparado com a diferença; `rota` leva ao detalhe. */
export interface PistaConferencia {
  texto: string; valor: number | null; rota?: string | null; parametros?: Record<string, string> | null;
}
export interface ContaConferencia {
  id: number; nome: string; banco: string | null; openFinance: boolean; saldo: number; pistas: PistaConferencia[];
}
export interface CartaoConferencia {
  id: number; nome: string; banco: string | null; faturaMes: number; situacao: string | null; fechamento: string | null;
  vencimento: string | null; dividaTotal: number; pistas: PistaConferencia[];
}
export interface InvestimentoConferencia { chave: string; nome: string; origem: string; saldo: number; pistas: PistaConferencia[]; }
export interface ConferenciaBanco {
  contas: ContaConferencia[]; cartoes: CartaoConferencia[]; investimentos: InvestimentoConferencia[];
}

/** #191 (ADR 0064): um módulo do catálogo, que se liga e desliga em Configurações › Módulos. */
export interface Modulo {
  id: string;
  nome: string;
  descricao: string;
  /** Liga, o módulo acessa a internet: os destinos dizem para onde. */
  acessaInternet: boolean;
  destinos: string[];
  ligado: boolean;
}

/** #210 (ADR 0065): módulo Trabalho. Regime: 1 CLT, 2 estágio, 3 PJ (estágio e PJ sem cálculo de encargos). */
export enum RegimeEmprego { Clt = 1, Estagio = 2, Pj = 3 }

/** Uma vigência do salário: o bruto a partir de um mês (sempre o dia 1). */
export interface SalarioVigencia { id: number; inicio: string; salarioBruto: number; }

export type SemanaDeTrabalho = 5 | 6;

export interface Emprego {
  id: number;
  empregador: string;
  cnpj: string | null;
  admissao: string;
  saida: string | null;
  regime: RegimeEmprego;
  jornadaMensalHoras: number;
  dependentes: number;
  contaId: number | null;
  contaNome: string | null;
  /** O salário vem em duas vezes: o adiantamento perto do dia 15 e o saldo no fim do mês. */
  adiantamentoQuinzenal: boolean;
  /** Dias de trabalho por semana: 5 (segunda a sexta, o padrão) ou 6 (segunda a sábado). As férias recomendadas contam a folga por ela (#851). */
  semanaDeTrabalho: SemanaDeTrabalho;
  /** Do mais novo para o mais antigo. */
  salarios: SalarioVigencia[];
}

export interface SalvarEmprego {
  empregador: string;
  cnpj: string | null;
  admissao: string;
  saida: string | null;
  regime: RegimeEmprego;
  jornadaMensalHoras: number;
  dependentes: number;
  contaId: number | null;
  adiantamentoQuinzenal: boolean;
  semanaDeTrabalho: SemanaDeTrabalho;
  /** Só ao criar: o primeiro salário, no mês da admissão. */
  salarioBruto?: number;
}

export interface ParcelaInss { de: number; ate: number; aliquota: number; valor: number; }
export interface CalculoInss { base: number; valor: number; noTeto: boolean; parcelas: ParcelaInss[]; fonte: string; }
export interface CalculoIrrf {
  rendimento: number; deducoesLegais: number; simplificado: number; deducaoUsada: 'legal' | 'simplificada';
  base: number; aliquota: number; parcelaADeduzir: number; impostoDaTabela: number; reducaoLei15270: number;
  valor: number; fonte: string;
}

/** A estimativa do mês: estimativa, não holerite. */
export interface EstimativaSalario {
  mes: string; salarioBruto: number; vigenciaDe: string; semEncargos: boolean;
  inss: CalculoInss | null; irrf: CalculoIrrf | null; liquido: number;
}

export interface FaixaInss { ate: number; aliquota: number; }
export interface TabelaInss { inicio: string; fonte: string; faixas: FaixaInss[]; }
export interface FaixaIrrf { ate: number | null; aliquota: number; deducao: number; }
export interface ReducaoIrrf { isencaoAte: number; maxima: number; ate: number; constante: number; fator: number; }
export interface TabelaIrrf {
  inicio: string; fonte: string; deducaoDependente: number; descontoSimplificado: number; reducao: ReducaoIrrf | null;
  faixas: FaixaIrrf[];
}
export interface TabelasTrabalho { inss: TabelaInss[]; irrf: TabelaIrrf[]; }

/** #211: o holerite do mês. Tipos: até 9 proventos (1 hora extra, 2 adicional noturno, 3 outro); de 10, descontos. */
export enum TipoLancamentoHolerite {
  HoraExtra = 1, AdicionalNoturno = 2, OutroProvento = 3,
  ValeTransporte = 10, ValeAlimentacao = 11, PlanoDeSaude = 12, PensaoAlimenticia = 13, OutroDesconto = 14
}
export enum SituacaoHolerite { Aberto = 1, Fechado = 2 }
/** #228: o holerite calculado pelo site (#211) ou lido do PDF (fechado, com o que o PDF imprime). */
export enum OrigemHolerite { Calculado = 1, LidoDoPdf = 2 }
/** Tipo de uma linha do holerite: os lançamentos (1 a 14), o salário (0), o DSR (4), o INSS (20), o IRRF (21) e o
 * adiantamento (22, só do PDF). Até 9, proventos. */
export enum TipoLinhaHolerite {
  Salario = 0, HoraExtra = 1, AdicionalNoturno = 2, OutroProvento = 3, Dsr = 4,
  ValeTransporte = 10, ValeAlimentacao = 11, PlanoDeSaude = 12, PensaoAlimenticia = 13, OutroDesconto = 14,
  Inss = 20, Irrf = 21, Adiantamento = 22
}

export interface LancamentoHolerite {
  id?: number;
  tipo: TipoLancamentoHolerite;
  descricao: string;
  quantidade: number | null;
  percentual: number | null;
  valor: number | null;
  incideInss: boolean;
  incideIrrf: boolean;
  deduzIrrf: boolean;
  recorrente: boolean;
}

export interface LinhaHolerite { tipo: number; descricao: string; referencia: string; valor: number; }

export interface CalculoHolerite {
  mes: string; salarioContratual: number; diasTrabalhados: number; valorHora: number;
  proventos: LinhaHolerite[]; descontos: LinhaHolerite[];
  totalProventos: number; totalDescontos: number; liquido: number; baseInss: number;
  inss: CalculoInss | null; irrf: CalculoIrrf | null; fgtsDoMes: number; semEncargos: boolean;
  /** #766: o holerite lido traz o 13º junto (o FGTS dele já está no do mês). */
  trazDecimo?: boolean;
  /** Só do PDF: o adiantamento que o holerite desconta. Já caiu na conta no mês, então está no líquido. */
  adiantamento?: number;
}

export interface Holerite {
  id: number; empregoId: number; mes: string; situacao: SituacaoHolerite; origem: OrigemHolerite; diasUteis: number; diasDescanso: number;
  fechadoEm: string | null; lancamentos: LancamentoHolerite[]; calculo: CalculoHolerite | null; aviso: string | null;
}

export interface ResumoHolerite {
  id: number; mes: string; situacao: SituacaoHolerite; origem: OrigemHolerite; totalProventos: number | null; totalDescontos: number | null;
  liquido: number | null;
}

/** #228 (ADR 0068): o holerite em PDF. Como o tipo da rubrica foi achado. */
export type ComoRubrica = 'dicionario' | 'escolha' | 'desconhecida';
export interface RubricaLida {
  codigo: string; descricao: string; referencia: string; valor: number; provento: boolean; trecho: string;
  tipo: TipoLinhaHolerite; como: ComoRubrica;
}
export interface ProvaHolerite { descricao: string; impresso: number; encontrado: number; diferenca: number; bateu: boolean; }
export interface ComparacaoHolerite { descricao: string; lido: number; calculado: number; diferenca: number; }
export interface PreviaHoleritePdf {
  empregador: string; cnpj: string | null; mes: string | null; rubricas: RubricaLida[];
  totalVencimentos: number | null; totalDescontos: number | null; liquido: number | null; salarioBase: number | null;
  baseInss: number | null; baseFgts: number | null; fgtsDoMes: number | null; baseIrrf: number | null;
  provas: ProvaHolerite[]; comparacoes: ComparacaoHolerite[]; avisos: string[]; existente: Holerite | null;
  /** #766: o PDF é do 13º (nulo, é um holerite comum). */
  decimo: DecimoDoPdf | null;
}
/** #766: junto, o 13º vem no holerite do mês e fica nele; senão vai para o 13º do ano. parcela é 1 ou 2 (0 no junto). */
export interface DecimoDoPdf { junto: boolean; ano: number; parcela: number; em: string | null; }
export interface DecimoConfirmado { ano: number; parcela: number; em: string | null; }
export interface RubricaConfirmada { codigo: string; descricao: string; referencia: string; valor: number; provento: boolean; tipo: TipoLinhaHolerite; }
export interface ConfirmarHoleritePdf {
  mes: string; rubricas: RubricaConfirmada[]; salarioBase: number | null; baseInss: number | null; baseFgts: number | null; fgtsDoMes: number | null;
  decimo?: DecimoConfirmado | null;
  /** #866: a pessoa confirmou que não é o recibo do adiantamento ("Gravar mesmo assim"). */
  gravarSemAdiantamento: boolean;
}
/** Do PDF do 13º, `holerite` é nulo e `decimo` é o 13º do ano; do comum, o contrário. */
export interface HoleritePdfGravado { holerite: Holerite | null; decimo: DecimoTerceiro | null; desfazer: string; }

/** #214: o 13º salário do ano (estimativa). */
/**
 * valorInformado: o valor veio da pessoa (sem ele, é a metade calculada, mesmo com a data informada). dataInformada: a
 * data veio da pessoa (sem ela, é o 30/11 padrão ou a das férias; #750).
 */
export interface ParcelaDecimo {
  valor: number; data: string; informada: boolean; valorInformado: boolean; dataInformada: boolean; comFerias?: boolean;
}
export interface DecimoTerceiro {
  ano: number; avos: number; salarioBase: number; mediaVariaveis: number; total: number;
  primeira: ParcelaDecimo; inss: CalculoInss; irrf: CalculoIrrf; segunda: ParcelaDecimo; liquido: number;
  /** #941: a 2ª pela conta (líquido − 1ª), mesmo com a 2ª informada, para comparar. */
  segundaCalculada: number;
  /** 1ª + 2ª (com a 2ª informada, o que veio de fato). */
  recebido: number;
  /** A 1ª informada passou do 13º líquido: a 2ª fica zero e a empresa desconta isto (zero com a 2ª informada). */
  excedente: number;
  /** Os meses do ano com holerite calculado: os outros entram como zero na média das horas extras. */
  mesesComHolerite: number;
  /** Saiu no ano: o 13º proporcional entra na rescisão. */
  saida: string | null;
  /** #766: o lido do holerite do 13º em PDF ao lado do calculado; vazio, nenhum PDF foi lido. */
  lidoDoPdf: ComparacaoHolerite[];
}

/** #213: as férias. */
export interface CalculoFerias {
  inicio: string; retorno: string; pagamento: string; dias: number; diasVendidos: number; remuneracao: number;
  /** Os dias depois do fim do concessivo: pagos em dobro (CLT, art. 137). */
  diasEmDobro: number;
  mediaVariaveis: number; ferias: number; tercoFerias: number; abono: number; tercoAbono: number;
  inss: CalculoInss; irrf: CalculoIrrf; adiantamentoDecimo: number; liquido: number;
}
export interface AgendamentoFerias {
  id: number; inicio: string; dias: number; diasVendidos: number; adiantarDecimo: boolean; calculo: CalculoFerias | null;
}
export interface PeriodoFerias {
  inicio: string; fim: string; fimConcessivo: string; completo: boolean; faltas: number; diasDireito: number;
  diasAgendados: number; diasVendidos: number; saldo: number; vencida: boolean; vencendo: boolean;
  agendamentos: AgendamentoFerias[];
}
export interface AgendarFerias { periodoInicio: string; inicio: string; dias: number; diasVendidos: number; adiantarDecimo: boolean; }

/** #851 (ADR 0065): as melhores datas para pedir férias e os feriados que elas emendam. */
export type OrigemFeriado = 'nacional' | 'movel' | 'local';
export interface FeriadoDoAno { data: string; nome: string; origem: OrigemFeriado; id: number | null; }
/** Feriado estadual ou municipal cadastrado: repeteTodoAno vale o mesmo dia e mês em qualquer ano. */
export interface FeriadoLocal { id: number; data: string; nome: string; repeteTodoAno: boolean; }
export interface SalvarFeriadoLocal { data: string; nome: string; repeteTodoAno: boolean; }
/** folgaInicio a folgaFim: a folga seguida (as férias mais os dias de descanso e feriado colados nelas); ganho: a folga menos os dias de férias. */
export interface JanelaFerias {
  inicio: string; fim: string; dias: number; folgaInicio: string; folgaFim: string; folgaTotal: number; ganho: number;
  feriados: FeriadoDoAno[];
}
export interface TamanhoFerias { dias: number; janelas: JanelaFerias[]; }
export interface RecomendacaoFerias {
  periodoInicio: string; fim: string; fimConcessivo: string; saldo: number; tamanhos: TamanhoFerias[];
}

/** #216 (ADR 0066): o FGTS, estimado e conferido; fora do patrimônio. Tipo: 1 saldo do app, 2 saque, 3 distribuição. */
export enum TipoLancamentoFgts { Conferencia = 1, Saque = 2, Distribuicao = 3 }
export enum MotivoSaqueFgts { Rescisao = 1, SaqueAniversario = 2, Imovel = 3, Outro = 4 }
export interface LancamentoFgts { id: number; data: string; tipo: TipoLancamentoFgts; valor: number; motivo: MotivoSaqueFgts | null; }
export interface MesFgts { mes: string; correcao: number; deposito: number; distribuicao: number; saques: number; saldo: number; conferido: boolean; }
/** pendente: os depósitos que o app ainda não mostrava naquele dia, somados ao informado no saldo (#751). */
export interface ConferenciaFgts { data: string; informado: number; estimado: number; diferenca: number; pendente: number; }
export interface Fgts { saldo: number; ate: string; meses: MesFgts[]; conferencias: ConferenciaFgts[]; lancamentos: LancamentoFgts[]; }

/** #212: o crédito do salário ligado ao holerite (não conta duas vezes: a receita é a transação). */
export interface CreditoSalario { id: number; data: string; descricao: string; contaId: number; conta: string; valor: number; livre: number; }
/** sumiu: a sincronização trocou a transação e o site ainda não achou a nova (conta como recebida); debito: virou
 * débito (não conta); valorMudou: a transação passou a valer menos que a parte ligada (conta só o valor dela, #751). */
export interface RecebimentoHolerite extends CreditoSalario { valorLigado: number; sumiu: boolean; debito: boolean; valorMudou: boolean; }
export interface SugestaoRecebimento extends CreditoSalario { motivos: string[]; }
export interface RecebimentosHolerite {
  liquido: number | null; recebido: number; diferenca: number | null;
  /** #768: o adiantamento descontado no holerite (só o lido do PDF; null se não tem) e o esperado (líquido + adiantamento). */
  adiantamento: number | null; esperado: number | null;
  recebimentos: RecebimentoHolerite[]; sugestoes: SugestaoRecebimento[]; outros: CreditoSalario[];
}

/** #215: a rescisão. Tipo: 1 sem justa causa, 2 pedido de demissão, 3 acordo, 4 justa causa, 5 fim da experiência. */
export enum TipoRescisao { SemJustaCausa = 1, PedidoDemissao = 2, Acordo = 3, JustaCausa = 4, FimExperiencia = 5 }
/** Aviso: 0 sem, 1 trabalhado, 2 indenizado (no pedido de demissão: não cumprido). */
export enum AvisoRescisao { Sem = 0, Trabalhado = 1, Indenizado = 2 }
export interface LinhaRescisao { descricao: string; referencia: string; valor: number; }
export interface CalculoRescisao {
  tipo: TipoRescisao; nomeDoTipo: string; aviso: AvisoRescisao; saida: string; dataProjetada: string; diasDeAviso: number;
  remuneracao: number; verbas: LinhaRescisao[]; descontos: LinhaRescisao[]; totalVerbas: number; totalDescontos: number;
  liquido: number; seguroDesemprego: boolean;
  /** saqueAniversario: o que vale na conta, a resposta da pessoa ou o que o site deduziu dos saques (#751). */
  fgts: { saldo: number; depositoRescisao: number; percentualMulta: number; multa: number; percentualSaque: number; sacavel: number;
    saqueAniversario: boolean; };
}
export interface ComparacaoRescisao {
  tipo: TipoRescisao; nome: string; aviso: AvisoRescisao; liquido: number; multa: number; sacavel: number; seguroDesemprego: boolean;
}

/** #10 (ADR 0067): o módulo Notícias. Datas em UTC ("2026-11-14T12:30:00"). */
export interface FonteNoticias { id: string; nome: string; atualizadoEm: string | null; erro: string | null; }
/** #958: resumo em texto (sem HTML); imagem é o caminho dela neste site (/api/noticias/imagens/…), ou null. */
export interface Noticia {
  fonte: string; fonteNome: string; titulo: string; link: string; publicadaEm: string | null;
  resumo: string | null; imagem: string | null;
}
export interface ListaNoticias { fontes: FonteNoticias[]; noticias: Noticia[]; }
