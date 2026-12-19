// Package contasagendadas são as contas a pagar (#79, as 9 rotas de
// /api/contas-agendadas), os avisos das recorrentes (#158, ADR 0043) e as sugestões do extrato (#62, #205, #241). A
// conciliação com o extrato fica no internal/movimentacao/cobrancas, que a partida (#444) e a sincronização (#83) também chamam.
package contasagendadas

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"unicode"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/analises/relatorios"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/movimentacao/cobrancas"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/patrimonio/emprestimos"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/banco"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/relogio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/respostas"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/servidor"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/texto"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// Servico são as contas a pagar.
type Servico struct {
	db         *sql.DB
	relogio    relogio.Relogio
	log        *slog.Logger
	relatorios *relatorios.Servico
}

// NovoServico monta o serviço.
func NovoServico(db *sql.DB, r relogio.Relogio, log *slog.Logger) *Servico {
	return &Servico{db: db, relogio: r, log: log, relatorios: relatorios.NovoServico(db, r)}
}

// Registrar põe as rotas de /api/contas-agendadas no mux.
func Registrar(mux *http.ServeMux, s *Servico) {
	mux.HandleFunc("GET /api/contas-agendadas", s.listar)
	mux.HandleFunc("GET /api/contas-agendadas/avisos", s.avisos)
	mux.HandleFunc("GET /api/contas-agendadas/sugestoes", s.sugestoes)
	mux.HandleFunc("POST /api/contas-agendadas", s.criar)
	mux.HandleFunc("PUT /api/contas-agendadas/{id}", s.atualizar)
	mux.HandleFunc("POST /api/contas-agendadas/{id}/ligar-extrato", s.ligarExtrato)
	mux.HandleFunc("DELETE /api/contas-agendadas/{id}/ligar-extrato", s.desligarExtrato)
	mux.HandleFunc("DELETE /api/contas-agendadas/{id}", s.excluir)
	mux.HandleFunc("POST /api/contas-agendadas/{id}/pagar", s.pagar)
	mux.HandleFunc("PUT /api/contas-agendadas/{id}/pagamento-cofrinho", s.ajustarPagamento)
	mux.HandleFunc("DELETE /api/contas-agendadas/{id}/pagamento-cofrinho", s.desfazerPagamento)
}

func (s *Servico) hoje() tipos.Data { return relogio.Hoje(s.relogio) }

func (s *Servico) agora() tipos.DataHora { return tipos.NovaDataHora(s.relogio.Agora()) }

// erroInterno responde 500, com o erro no log; requisição cancelada não responde nem registra.
func (s *Servico) erroInterno(w http.ResponseWriter, r *http.Request, etapa string, err error) {
	if errors.Is(err, context.Canceled) || r.Context().Err() != nil {
		return
	}
	s.log.ErrorContext(r.Context(), "erro nas contas a pagar", "origem", "API", "etapa", etapa, "erro", err)
	servidor.ResponderErroInterno(w)
}

func naoEncontrado(w http.ResponseWriter) {
	respostas.Mensagem(w, http.StatusNotFound, "Registro não encontrado.")
}

// contaAgendadaDto é a conta a pagar da lista, com o cofrinho de onde sai o dinheiro e a última baixa por ele (#691).
type contaAgendadaDto struct {
	relatorios.ContaAgendadaDto
	ReservaNome        *string                       `json:"reservaNome"`
	UltimoPeloCofrinho *cobrancas.UltimoPeloCofrinho `json:"ultimoPeloCofrinho"`
	// UltimoSemDespesa (#691): o último pagamento, recente, de uma conta paga pelo cofrinho que ficou sem a despesa
	// (dado antes do "Pago com", como os de 05/11): a tela oferece lançá-la pelo cofrinho.
	UltimoSemDespesa *tipos.Data `json:"ultimoSemDespesa"`
}

func (s *Servico) listar(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	lista, err := s.relatorios.ContasAgendadas(ctx, nil)
	if err != nil {
		s.erroInterno(w, r, "listar", err)
		return
	}
	reservas, err := s.reservasDasContas(ctx)
	if err != nil {
		s.erroInterno(w, r, "listar os cofrinhos", err)
		return
	}
	ultimos, err := cobrancas.UltimosPeloCofrinho(ctx, s.db)
	if err != nil {
		s.erroInterno(w, r, "listar os pagamentos pelo cofrinho", err)
		return
	}
	semDespesa, err := s.ultimosSemDespesa(ctx, s.hoje())
	if err != nil {
		s.erroInterno(w, r, "listar os pagamentos sem despesa", err)
		return
	}
	resposta := make([]contaAgendadaDto, len(lista))
	for i, c := range lista {
		resposta[i] = contaAgendadaDto{ContaAgendadaDto: c, ReservaNome: reservas[c.Id]}
		if u, ok := ultimos[c.Id]; ok {
			resposta[i].UltimoPeloCofrinho = &u
		}
		if d, ok := semDespesa[c.Id]; ok {
			resposta[i].UltimoSemDespesa = &d
		}
	}
	respostas.JSON(w, http.StatusOK, respostas.ConteudoJSON, resposta)
}

// diasSemDespesa: o último pagamento de até tantos dias atrás, sem a despesa, ainda é oferecido para lançar.
const diasSemDespesa = 45

// ultimosSemDespesa são as contas a pagar com "Pago com" um cofrinho cujo último pagamento (de até 45 dias) não tem
// lançamento: nem do app pelo cofrinho (o despesaDoCofrinho), nem cobrança do banco com o texto da cobrança na data. É
// o pagamento dado antes de marcar o cofrinho (#691). Conta arquivada ou fora do saldo fica de fora, como na aba
// Reservas: a despesa lançada ali não baixaria cofrinho nenhum.
func (s *Servico) ultimosSemDespesa(ctx context.Context, hoje tipos.Data) (map[int64]tipos.Data, error) {
	linhas, err := s.db.QueryContext(ctx, `SELECT a."Id", a."UltimoPagamentoEm", a."TextoCobranca",
		EXISTS (SELECT 1 FROM "PagamentoCofrinho" AS p INNER JOIN "Transacao" AS t ON t."Id" = p."TransacaoId"
			WHERE p."ContaAgendadaId" = a."Id" AND (t."Data" = a."UltimoPagamentoEm" OR p."ProximoVencimento" = a."ProximoVencimento"))
		FROM "ContaAgendada" AS a INNER JOIN "Conta" AS c ON c."Id" = a."ContaId"
		WHERE a."ReservaNome" IS NOT NULL AND c."Origem" = ? AND NOT c."Arquivada" AND c."IncluirNoSaldo"
		AND a."UltimoPagamentoEm" IS NOT NULL
		AND a."UltimoPagamentoEm" >= ? AND a."UltimoPagamentoEm" <= ?`, tipos.OrigemOpenFinance, hoje.SomarDias(-diasSemDespesa), hoje)
	if err != nil {
		return nil, fmt.Errorf("ler os pagamentos pelo cofrinho sem despesa: %w", err)
	}
	type candidata struct {
		id      int64
		data    tipos.Data
		texto   *string
		lancada bool
	}
	var lista []candidata
	for linhas.Next() {
		var c candidata
		if err := linhas.Scan(&c.id, &c.data, &c.texto, &c.lancada); err != nil {
			linhas.Close()
			return nil, fmt.Errorf("ler pagamento pelo cofrinho sem despesa: %w", err)
		}
		if !c.lancada {
			lista = append(lista, c)
		}
	}
	linhas.Close()
	if err := linhas.Err(); err != nil {
		return nil, fmt.Errorf("ler os pagamentos pelo cofrinho sem despesa: %w", err)
	}
	resultado := map[int64]tipos.Data{}
	for _, c := range lista {
		lancada, err := s.despesaDoCofrinho(ctx, c.id, c.data)
		if err != nil {
			return nil, err
		}
		cobrada := false
		if !lancada && c.texto != nil {
			if cobrada, err = s.cobradaNoDia(ctx, c.id, c.data, *c.texto); err != nil {
				return nil, err
			}
		}
		if !lancada && !cobrada {
			resultado[c.id] = c.data
		}
	}
	return resultado, nil
}

// despesaDoCofrinho diz se a conta da conta a pagar já tem, no dia, um lançamento do app pelo cofrinho que é este
// pagamento: com a descrição da conta a pagar ou com o valor dela (o "lançar pelo cofrinho" grava os dois; um deles
// pode mudar depois, em Transações ou renomeando a conta a pagar). A baixa do app (PagamentoCofrinho) já foi vista na
// consulta. Outro lançamento do cofrinho no dia, de outra descrição e outro valor, não conta: é outra conta a pagar.
func (s *Servico) despesaDoCofrinho(ctx context.Context, id int64, dia tipos.Data) (bool, error) {
	var descricao string
	var valor tipos.Decimal
	if err := s.db.QueryRowContext(ctx, `SELECT "Descricao", "Valor" FROM "ContaAgendada" WHERE "Id" = ?`, id).
		Scan(&descricao, &valor); err != nil {
		return false, fmt.Errorf("ler a conta a pagar %d: %w", id, err)
	}
	linhas, err := s.db.QueryContext(ctx, `SELECT t."Descricao", t."Valor" FROM "Transacao" AS t
		INNER JOIN "ContaAgendada" AS a ON a."ContaId" = t."ContaId"
		WHERE a."Id" = ? AND t."Data" = ? AND t."ReservaNome" IS NOT NULL`, id, dia)
	if err != nil {
		return false, fmt.Errorf("ler os lançamentos do cofrinho do dia: %w", err)
	}
	defer linhas.Close()
	for linhas.Next() {
		var d string
		var v tipos.Decimal
		if err := linhas.Scan(&d, &v); err != nil {
			return false, fmt.Errorf("ler lançamento do cofrinho do dia: %w", err)
		}
		if d == descricao || v.Decimal().Abs().Cmp(valor.Decimal().Abs()) == 0 {
			return true, nil
		}
	}
	return false, linhas.Err()
}

// cobradaNoDia diz se o extrato da conta da conta a pagar tem, no dia, uma saída do banco com o texto da cobrança.
func (s *Servico) cobradaNoDia(ctx context.Context, id int64, dia tipos.Data, textoCobranca string) (bool, error) {
	procurado := texto.ParaRegras(textoCobranca)
	linhas, err := s.db.QueryContext(ctx, `SELECT t."Descricao", t."DescricaoOriginal" FROM "Transacao" AS t
		INNER JOIN "ContaAgendada" AS a ON a."ContaId" = t."ContaId"
		WHERE a."Id" = ? AND t."Data" = ? AND t."ReservaNome" IS NULL`, id, dia)
	if err != nil {
		return false, fmt.Errorf("ler as cobranças do dia: %w", err)
	}
	defer linhas.Close()
	for linhas.Next() {
		var descricao string
		var original *string
		if err := linhas.Scan(&descricao, &original); err != nil {
			return false, fmt.Errorf("ler cobrança do dia: %w", err)
		}
		if procurado != "" && (strings.Contains(texto.ParaRegras(descricao), procurado) ||
			original != nil && strings.Contains(texto.ParaRegras(*original), procurado)) {
			return true, nil
		}
	}
	return false, linhas.Err()
}

// reservasDasContas é o "Pago com" (ContaAgendada.ReservaNome) das contas a pagar que têm um cofrinho.
func (s *Servico) reservasDasContas(ctx context.Context) (map[int64]*string, error) {
	linhas, err := s.db.QueryContext(ctx, `SELECT "Id", "ReservaNome" FROM "ContaAgendada" WHERE "ReservaNome" IS NOT NULL`)
	if err != nil {
		return nil, fmt.Errorf("ler os cofrinhos das contas a pagar: %w", err)
	}
	defer linhas.Close()
	reservas := map[int64]*string{}
	for linhas.Next() {
		var id int64
		var nome string
		if err := linhas.Scan(&id, &nome); err != nil {
			return nil, fmt.Errorf("ler o cofrinho de uma conta a pagar: %w", err)
		}
		reservas[id] = &nome
	}
	return reservas, linhas.Err()
}

func (s *Servico) avisos(w http.ResponseWriter, r *http.Request) {
	lista, err := s.Avisos(r.Context(), s.hoje())
	if err != nil {
		s.erroInterno(w, r, "avisos", err)
		return
	}
	respostas.JSON(w, http.StatusOK, respostas.ConteudoJSON, lista)
}

func (s *Servico) sugestoes(w http.ResponseWriter, r *http.Request) {
	lista, err := s.Sugerir(r.Context(), s.hoje())
	if err != nil {
		s.erroInterno(w, r, "sugestões", err)
		return
	}
	respostas.JSON(w, http.StatusOK, respostas.ConteudoJSON, lista)
}

// salvarDto é o SalvarContaAgendadaDto.
type salvarDto struct {
	Descricao         string
	Valor             tipos.Decimal
	ProximoVencimento tipos.Data
	Recorrencia       int64
	CategoriaId       *int64
	ContaId           *int64
	Ativa             bool
	DataLimite        *tipos.Data
	FormaCobranca     int64
	TextoCobranca     *string
	Observacao        *string
	ChaveExtrato      *string
	ReservaNome       *string
	EmprestimoId      *int64 // #935
}

// lerSalvar lê o corpo como o model binding do record: Ativa ausente vale true e a forma de cobrança, "à mão" (os
// padrões do construtor), e o texto da cobrança e a observação têm a mensagem própria do tamanho.
func lerSalvar(w http.ResponseWriter, r *http.Request) (salvarDto, bool) {
	descricao := respostas.CampoTexto{Propriedade: "Descricao", Maximo: 150}
	valor := respostas.CampoDecimal{Propriedade: "Valor", Faixa: &respostas.Faixa{Minimo: 0.01, Maximo: 999999999}}
	vencimento := respostas.CampoData{Propriedade: "ProximoVencimento", Obrigatoria: true} // #503
	recorrencia := respostas.CampoEnum{Propriedade: "Recorrencia"}
	categoria := respostas.CampoInteiroOpcional{Propriedade: "CategoriaId"}
	conta := respostas.CampoInteiroOpcional{Propriedade: "ContaId"}
	ativa := respostas.CampoBool{Propriedade: "Ativa", Valor: true}
	limite := respostas.CampoDataOpcional{Propriedade: "DataLimite"}
	forma := respostas.CampoEnum{Propriedade: "FormaCobranca"}
	textoCobranca := respostas.CampoTexto{Propriedade: "TextoCobranca", Maximo: 100, Opcional: true,
		MensagemDoTamanho: "O texto da cobrança pode ter até 100 caracteres."}
	observacao := respostas.CampoTexto{Propriedade: "Observacao", Maximo: 300, Opcional: true,
		MensagemDoTamanho: "A observação pode ter até 300 caracteres."}
	chave := respostas.CampoTexto{Propriedade: "ChaveExtrato", Maximo: 150, Opcional: true}
	reserva := respostas.CampoTexto{Propriedade: "ReservaNome", Maximo: tamanhoMaximoReserva, Opcional: true,
		MensagemDoTamanho: "O nome do cofrinho pode ter até 100 caracteres."}
	emprestimo := respostas.CampoInteiroOpcional{Propriedade: "EmprestimoId"}
	if !respostas.LerObjeto(w, r, &descricao, &valor, &vencimento,
		&recorrencia, &categoria, &conta, &ativa, &limite, &forma, &textoCobranca, &observacao, &chave, &reserva, &emprestimo) {
		return salvarDto{}, false
	}
	return salvarDto{Descricao: *descricao.Valor, Valor: valor.Valor, ProximoVencimento: vencimento.Valor,
		Recorrencia: recorrencia.Ou(0), CategoriaId: categoria.Valor, ContaId: conta.Valor, Ativa: ativa.Valor,
		DataLimite: limite.Valor, FormaCobranca: forma.Ou(cobrancas.FormaAMao), TextoCobranca: textoCobranca.Valor,
		Observacao: observacao.Valor, ChaveExtrato: chave.Valor, ReservaNome: reserva.Valor, EmprestimoId: emprestimo.Valor}, true
}

// tamanhoMaximoReserva é o tamanho do nome do cofrinho, o mesmo da meta (Meta.ReservaNome).
const tamanhoMaximoReserva = 100

// validar é o ValidarAsync: a categoria e a conta existem, e a conta ativa e recorrente tem a data limite depois do
// próximo vencimento (a encerrada pode ser editada sem mexer nas datas). Devolve a mensagem do 400, ou "".
func (s *Servico) validar(ctx context.Context, d salvarDto) (string, error) {
	if d.CategoriaId != nil {
		if ok, err := s.existe(ctx, `SELECT 1 FROM "Categoria" WHERE "Id" = ?`, *d.CategoriaId); err != nil || !ok {
			return "Categoria inválida.", err
		}
	}
	if d.ContaId != nil {
		if ok, err := s.existe(ctx, `SELECT 1 FROM "Conta" WHERE "Id" = ?`, *d.ContaId); err != nil || !ok {
			return "Conta inválida.", err
		}
	}
	if d.EmprestimoId != nil {
		if ok, err := s.existe(ctx, `SELECT 1 FROM "Emprestimo" WHERE "Id" = ?`, *d.EmprestimoId); err != nil || !ok {
			return "Empréstimo ou financiamento inválido.", err
		}
	}
	if aparado(d.ReservaNome) != nil {
		switch {
		case d.FormaCobranca == relatorios.FormaCartaoCredito:
			return "A conta cobrada no cartão não sai de um cofrinho.", nil
		case d.ContaId == nil:
			return "Escolha a conta do cofrinho.", nil
		}
		if ok, err := s.existe(ctx, `SELECT 1 FROM "Conta" WHERE "Id" = ? AND "Origem" = 2`, *d.ContaId); err != nil || !ok {
			return "O cofrinho tem de ser de uma conta do Open Finance. Em conta manual, lance a despesa pelo Pagar.", err
		}
	}
	if d.Ativa && d.Recorrencia != relatorios.RecorrenciaUnica && d.DataLimite != nil && d.DataLimite.Antes(d.ProximoVencimento) {
		return fmt.Sprintf("A data limite (até %s) não pode ser antes do próximo vencimento (%s).",
			diaMesAno(*d.DataLimite), diaMesAno(d.ProximoVencimento)), nil
	}
	return "", nil
}

func (s *Servico) existe(ctx context.Context, consulta string, id int64) (bool, error) {
	var um int
	err := s.db.QueryRowContext(ctx, consulta, id).Scan(&um)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func diaMesAno(d tipos.Data) string { return fmt.Sprintf("%02d/%02d/%04d", d.Dia(), d.Mes(), d.Ano()) }

func diaMes(d tipos.Data) string { return fmt.Sprintf("%02d/%02d", d.Dia(), d.Mes()) }

// conta é a linha de ContaAgendada que as rotas gravam.
type conta struct {
	Descricao         string
	Valor             tipos.Decimal
	ProximoVencimento tipos.Data
	Recorrencia       int64
	CategoriaId       *int64
	ContaId           *int64
	Ativa             bool
	DataLimite        *tipos.Data
	FormaCobranca     int64
	TextoCobranca     *string
	Observacao        *string
	ChaveExtrato      *string
	ReservaNome       *string
	ReservaDesde      *tipos.Data // #691: de quando a baixa automática pelo cofrinho vale (o reservaDesde)
	EmprestimoId      *int64      // #935: o contrato de que a conta é a parcela
	UltimoPagamentoEm *tipos.Data // só para ler (o pagamento pelo cofrinho guarda o de antes)
}

// aplicar é o Aplicar: descrição e observação aparadas (vazia vira null), sem data limite na conta única, forma de
// cobrança fora do enum vira "à mão" (#158), o texto da cobrança sem acento e em maiúsculas (vazio vira null) e a
// chave do extrato só quando vem (#205: na edição ela vem vazia, e a ligação que já existe fica).
func aplicar(c *conta, d salvarDto) {
	c.Descricao = strings.TrimFunc(d.Descricao, unicode.IsSpace)
	c.Valor = d.Valor
	c.ProximoVencimento = d.ProximoVencimento
	c.Recorrencia = d.Recorrencia
	c.CategoriaId = d.CategoriaId
	c.ContaId = d.ContaId
	c.Ativa = d.Ativa
	c.DataLimite = d.DataLimite
	if d.Recorrencia == relatorios.RecorrenciaUnica {
		c.DataLimite = nil
	}
	c.FormaCobranca = cobrancas.FormaAMao
	if d.FormaCobranca >= 1 && d.FormaCobranca <= 3 {
		c.FormaCobranca = d.FormaCobranca
	}
	c.TextoCobranca = nil
	if d.TextoCobranca != nil {
		if t := texto.ParaRegras(*d.TextoCobranca); t != "" {
			c.TextoCobranca = &t
		}
	}
	c.Observacao = aparado(d.Observacao)
	// #691: "Pago com" um cofrinho (o nome aparado; vazio é o saldo da conta).
	c.ReservaNome = aparado(d.ReservaNome)
	c.EmprestimoId = d.EmprestimoId
	if chave := aparado(d.ChaveExtrato); chave != nil {
		c.ChaveExtrato = chave
	}
}

// reservaDesde é o dia a partir do qual a baixa automática pelo cofrinho vale (#691, ContaAgendada.ReservaDesde): hoje
// quando a conta a pagar passa a ser paga com um cofrinho, ou muda o que decide a baixa (a forma de cobrança, a conta,
// reativada); senão, o de antes. Sem cofrinho, nil. Assim, cadastrar ou editar uma conta com o vencimento meses atrás
// não lança despesas nos meses já fechados: esses vencimentos ficam com o "Pagar".
func reservaDesde(antes, depois conta, hoje tipos.Data) *tipos.Data {
	if depois.ReservaNome == nil {
		return nil
	}
	mudou := antes.ReservaNome == nil || antes.ReservaDesde == nil || antes.FormaCobranca != depois.FormaCobranca ||
		!tipos.MesmoId(antes.ContaId, depois.ContaId) || (!antes.Ativa && depois.Ativa)
	if mudou {
		return &hoje
	}
	return antes.ReservaDesde
}

// aparado é o string.IsNullOrWhiteSpace(x) ? null : x.Trim().
func aparado(x *string) *string {
	if x == nil {
		return nil
	}
	t := strings.TrimFunc(*x, unicode.IsSpace)
	if t == "" {
		return nil
	}
	return &t
}

// criar é o POST: grava e concilia logo (a cobrança pode já estar no extrato), numa transação do banco só.
func (s *Servico) criar(w http.ResponseWriter, r *http.Request) {
	d, ok := lerSalvar(w, r)
	if !ok {
		return
	}
	s.salvar(w, r, 0, d)
}

// atualizar é o PUT: a conta a pagar que não existe é 404, antes da validação.
func (s *Servico) atualizar(w http.ResponseWriter, r *http.Request) {
	id, ok := respostas.IdDaRota(w, r)
	if !ok {
		return
	}
	d, ok := lerSalvar(w, r)
	if !ok {
		return
	}
	s.salvar(w, r, id, d)
}

func (s *Servico) salvar(w http.ResponseWriter, r *http.Request, id int64, d salvarDto) {
	ctx := r.Context()
	var c conta
	if id != 0 {
		achou, err := s.ler(ctx, id, &c)
		if err != nil {
			s.erroInterno(w, r, "ler a conta a pagar", err)
			return
		}
		if !achou {
			naoEncontrado(w)
			return
		}
	}
	mensagem, err := s.validar(ctx, d)
	if err != nil {
		s.erroInterno(w, r, "validar a conta a pagar", err)
		return
	}
	if mensagem != "" {
		respostas.Mensagem(w, http.StatusBadRequest, mensagem)
		return
	}
	antes := c
	aplicar(&c, d)
	c.ReservaDesde = reservaDesde(antes, c, s.hoje())
	err = banco.EmTransacao(ctx, s.db, func(tx *sql.Tx) error {
		if id == 0 {
			_, err := tx.ExecContext(ctx, `INSERT INTO "ContaAgendada" ("Descricao", "Valor", "ProximoVencimento",
				"Recorrencia", "CategoriaId", "ContaId", "Ativa", "UltimoPagamentoEm", "DataLimite", "FormaCobranca",
				"TextoCobranca", "Observacao", "ChaveExtrato", "ReservaNome", "ReservaDesde", "EmprestimoId", "CriadoEm")
				VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				c.Descricao, c.Valor, c.ProximoVencimento, c.Recorrencia, c.CategoriaId, c.ContaId, c.Ativa, c.DataLimite,
				c.FormaCobranca, c.TextoCobranca, c.Observacao, c.ChaveExtrato, c.ReservaNome, c.ReservaDesde, c.EmprestimoId,
				s.agora())
			if err != nil {
				return fmt.Errorf("criar a conta a pagar: %w", err)
			}
		} else {
			_, err := tx.ExecContext(ctx, `UPDATE "ContaAgendada" SET "Descricao" = ?, "Valor" = ?, "ProximoVencimento" = ?,
				"Recorrencia" = ?, "CategoriaId" = ?, "ContaId" = ?, "Ativa" = ?, "DataLimite" = ?, "FormaCobranca" = ?,
				"TextoCobranca" = ?, "Observacao" = ?, "ChaveExtrato" = ?, "ReservaNome" = ?, "ReservaDesde" = ?,
				"EmprestimoId" = ? WHERE "Id" = ?`,
				c.Descricao, c.Valor, c.ProximoVencimento, c.Recorrencia, c.CategoriaId, c.ContaId, c.Ativa, c.DataLimite,
				c.FormaCobranca, c.TextoCobranca, c.Observacao, c.ChaveExtrato, c.ReservaNome, c.ReservaDesde, c.EmprestimoId, id)
			if err != nil {
				return fmt.Errorf("atualizar a conta a pagar %d: %w", id, err)
			}
		}
		// #935: ligada a um contrato, o valor é a parcela atual dele.
		if _, err := emprestimos.NovoServico(tx).AtualizarContasAPagar(ctx); err != nil {
			return err
		}
		_, err := cobrancas.Conciliar(ctx, tx, s.hoje(), s.agora())
		return err
	})
	if err != nil {
		s.erroInterno(w, r, "salvar a conta a pagar", err)
		return
	}
	respostas.SemCorpo(w, http.StatusNoContent)
}

// ler lê a conta a pagar id em c; false se ela não existe.
func (s *Servico) ler(ctx context.Context, id int64, c *conta) (bool, error) {
	err := s.db.QueryRowContext(ctx, `SELECT "Descricao", "Valor", "ProximoVencimento", "Recorrencia", "CategoriaId",
		"ContaId", "Ativa", "DataLimite", "FormaCobranca", "TextoCobranca", "Observacao", "ChaveExtrato", "UltimoPagamentoEm",
		"ReservaNome", "ReservaDesde" FROM "ContaAgendada" WHERE "Id" = ?`, id).Scan(&c.Descricao, &c.Valor,
		&c.ProximoVencimento, &c.Recorrencia, &c.CategoriaId, &c.ContaId, &c.Ativa, &c.DataLimite, &c.FormaCobranca,
		&c.TextoCobranca, &c.Observacao, &c.ChaveExtrato, &c.UltimoPagamentoEm, &c.ReservaNome, &c.ReservaDesde)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("ler a conta a pagar %d: %w", id, err)
	}
	return true, nil
}

// ligarExtrato é o "é a mesma" (#205): a sugestão do extrato é esta conta a pagar. Grava a chave aparada.
func (s *Servico) ligarExtrato(w http.ResponseWriter, r *http.Request) {
	id, ok := respostas.IdDaRota(w, r)
	if !ok {
		return
	}
	chave := respostas.CampoTexto{Propriedade: "ChaveExtrato", Maximo: 150}
	if !respostas.LerObjeto(w, r, &chave) {
		return
	}
	// O "Informe a sugestão do extrato." não chega a valer: o [Required] já recusa a chave só com espaços.
	s.mudarChave(w, r, id, aparado(chave.Valor))
}

// desligarExtrato é o "Desfazer" do "é a mesma": a sugestão pode voltar.
func (s *Servico) desligarExtrato(w http.ResponseWriter, r *http.Request) {
	id, ok := respostas.IdDaRota(w, r)
	if !ok {
		return
	}
	s.mudarChave(w, r, id, nil)
}

func (s *Servico) mudarChave(w http.ResponseWriter, r *http.Request, id int64, chave *string) {
	res, err := s.db.ExecContext(r.Context(), `UPDATE "ContaAgendada" SET "ChaveExtrato" = ? WHERE "Id" = ?`, chave, id)
	if err != nil {
		s.erroInterno(w, r, "ligar ao extrato", err)
		return
	}
	s.responderAlteradas(w, r, res)
}

func (s *Servico) excluir(w http.ResponseWriter, r *http.Request) {
	id, ok := respostas.IdDaRota(w, r)
	if !ok {
		return
	}
	res, err := s.db.ExecContext(r.Context(), `DELETE FROM "ContaAgendada" WHERE "Id" = ?`, id)
	if err != nil {
		s.erroInterno(w, r, "excluir", err)
		return
	}
	s.responderAlteradas(w, r, res)
}

// responderAlteradas: nenhuma linha alterada é 404.
func (s *Servico) responderAlteradas(w http.ResponseWriter, r *http.Request, res sql.Result) {
	n, err := res.RowsAffected()
	switch {
	case err != nil:
		s.erroInterno(w, r, "contar as linhas", err)
	case n == 0:
		naoEncontrado(w)
	default:
		respostas.SemCorpo(w, http.StatusNoContent)
	}
}

// pagar marca o vencimento atual como pago e avança para o próximo (ou desativa a única; #69: passou da data limite,
// a conta é encerrada). Lança a despesa, se pedido: na conta manual, saindo do saldo; com o "Pago com" um cofrinho
// (#691, ADR 0063), saindo dele, na conta do Open Finance, com o "Desfazer". Em conta do Open Finance sem cofrinho, o
// pagamento chega pela sincronização.
func (s *Servico) pagar(w http.ResponseWriter, r *http.Request) {
	id, ok := respostas.IdDaRota(w, r)
	if !ok {
		return
	}
	lancar := respostas.CampoBool{Propriedade: "LancarTransacao"}
	data := respostas.CampoDataOpcional{Propriedade: "Data"}
	// #691: o cofrinho escolhido na hora (o "foi paga com um cofrinho?" do aviso) e se ele fica para as próximas.
	reserva := respostas.CampoTexto{Propriedade: "ReservaNome", Maximo: tamanhoMaximoReserva, Opcional: true,
		MensagemDoTamanho: "O nome do cofrinho pode ter até 100 caracteres."}
	guardar := respostas.CampoBool{Propriedade: "GuardarCofrinho"}
	if !respostas.LerObjeto(w, r, &lancar, &data, &reserva, &guardar) {
		return
	}
	ctx := r.Context()
	var c conta
	achou, err := s.ler(ctx, id, &c)
	if err != nil {
		s.erroInterno(w, r, "ler a conta a pagar", err)
		return
	}
	if !achou {
		naoEncontrado(w)
		return
	}
	dataPagamento := s.hoje()
	if data.Valor != nil {
		dataPagamento = *data.Valor
	}
	var origem int64
	if c.ContaId != nil {
		if err := s.db.QueryRowContext(ctx, `SELECT "Origem" FROM "Conta" WHERE "Id" = ?`, *c.ContaId).Scan(&origem); err != nil &&
			!errors.Is(err, sql.ErrNoRows) {
			s.erroInterno(w, r, "ler a conta", err)
			return
		}
	}
	escolhido := aparado(reserva.Valor)
	// O "Pagar" lança a despesa na conta manual, e na do Open Finance só pelo cofrinho (#691; sem ele, a despesa chega
	// pela sincronização).
	if escolhido != nil && (!lancar.Valor || origem != tipos.OrigemOpenFinance || c.FormaCobranca == relatorios.FormaCartaoCredito) {
		respostas.Mensagem(w, http.StatusBadRequest, "O pagamento pelo cofrinho lança a despesa numa conta do Open Finance, "+
			"fora do cartão.")
		return
	}
	desde := c.ReservaDesde
	if escolhido != nil {
		antes := c
		c.ReservaNome = escolhido
		desde = reservaDesde(antes, c, s.hoje())
	}
	peloCofrinho := lancar.Valor && c.ReservaNome != nil && origem == tipos.OrigemOpenFinance
	if lancar.Valor && !peloCofrinho && origem != tipos.OrigemManual {
		respostas.Mensagem(w, http.StatusBadRequest, "Para lançar a despesa, vincule uma conta manual. Em contas do Open "+
			"Finance o pagamento chega pela sincronização.")
		return
	}
	err = banco.EmTransacao(ctx, s.db, func(tx *sql.Tx) error {
		if escolhido != nil && guardar.Valor {
			if _, err := tx.ExecContext(ctx, `UPDATE "ContaAgendada" SET "ReservaNome" = ?, "ReservaDesde" = ? WHERE "Id" = ?`,
				*escolhido, desde, id); err != nil {
				return fmt.Errorf("guardar o cofrinho da conta a pagar %d: %w", id, err)
			}
		}
		if peloCofrinho {
			return cobrancas.PagarPeloCofrinho(ctx, tx, &cobrancas.ContaDoCofrinho{Id: id, Descricao: c.Descricao,
				Valor: c.Valor, ProximoVencimento: c.ProximoVencimento, Recorrencia: c.Recorrencia, CategoriaId: c.CategoriaId,
				ContaId: *c.ContaId, Ativa: c.Ativa, DataLimite: c.DataLimite, UltimoPagamentoEm: c.UltimoPagamentoEm,
				ReservaNome: *c.ReservaNome}, dataPagamento, false, s.agora())
		}
		if lancar.Valor {
			if _, err := cobrancas.LancarDespesa(ctx, tx, cobrancas.Despesa{ContaId: *c.ContaId, Data: dataPagamento,
				Descricao: c.Descricao, Valor: c.Valor, CategoriaId: c.CategoriaId}, s.agora()); err != nil {
				return err
			}
		}
		proximo, ativa := cobrancas.ProximoDoPagamento(c.ProximoVencimento, c.Recorrencia, c.DataLimite, c.Ativa)
		_, err := tx.ExecContext(ctx, `UPDATE "ContaAgendada" SET "UltimoPagamentoEm" = ?, "ProximoVencimento" = ?, "Ativa" = ?
			WHERE "Id" = ?`, dataPagamento, proximo, ativa, id)
		return err
	})
	if errors.Is(err, cobrancas.ErrContaEncerrada) {
		respostas.Mensagem(w, http.StatusBadRequest, err.Error())
		return
	}
	if err != nil {
		s.erroInterno(w, r, "pagar", err)
		return
	}
	respostas.SemCorpo(w, http.StatusNoContent)
}

// desfazerPagamento é o "Desfazer" da última baixa pelo cofrinho (#691): o lançamento sai e a conta a pagar volta.
func (s *Servico) desfazerPagamento(w http.ResponseWriter, r *http.Request) {
	id, ok := respostas.IdDaRota(w, r)
	if !ok {
		return
	}
	err := banco.EmTransacao(r.Context(), s.db, func(tx *sql.Tx) error {
		return cobrancas.DesfazerPagamento(r.Context(), tx, id)
	})
	s.responderPagamento(w, r, "desfazer o pagamento pelo cofrinho", err)
}

// ajustarPagamento é o "Ajustar valor" da última baixa pelo cofrinho (#691): a conta de consumo que veio diferente.
func (s *Servico) ajustarPagamento(w http.ResponseWriter, r *http.Request) {
	id, ok := respostas.IdDaRota(w, r)
	if !ok {
		return
	}
	valor := respostas.CampoDecimal{Propriedade: "Valor", Faixa: &respostas.Faixa{Minimo: 0.01, Maximo: 999999999}}
	if !respostas.LerObjeto(w, r, &valor) {
		return
	}
	err := cobrancas.AjustarPagamento(r.Context(), s.db, id, valor.Valor, s.agora())
	s.responderPagamento(w, r, "ajustar o pagamento pelo cofrinho", err)
}

func (s *Servico) responderPagamento(w http.ResponseWriter, r *http.Request, etapa string, err error) {
	switch {
	case errors.Is(err, cobrancas.ErrSemPagamento), errors.Is(err, cobrancas.ErrPagamentoMudou):
		respostas.Mensagem(w, http.StatusBadRequest, err.Error())
	case err != nil:
		s.erroInterno(w, r, etapa, err)
	default:
		respostas.SemCorpo(w, http.StatusNoContent)
	}
}
