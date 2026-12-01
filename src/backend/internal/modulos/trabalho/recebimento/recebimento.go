// Pacote recebimento liga o crédito do salário na conta (a transação) ao holerite do mês (#212, ADR 0065): "esta
// receita é o salário de outubro: bruto X, descontos Y". A receita dos relatórios continua sendo só a transação; a
// ligação só explica, e nunca soma nada (não conta duas vezes).
package recebimento

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"sort"
	"strings"

	"github.com/shopspring/decimal"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/emprego"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/holerite"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/movimentacao/tipolancamento"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/banco"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/modulos"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/relogio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/respostas"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/texto"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// Folga é o quanto o crédito pode ficar longe do líquido para "valor perto do líquido" (5%).
var Folga = decimal.RequireFromString("0.05")

// Motivos da sugestão, em texto (Nielsen 1: por que o site sugere).
const (
	MotivoValor = "Valor perto do líquido do holerite"
	MotivoParte = "Menor que o líquido: pode ser o adiantamento ou o saldo"
	// Com o adiantamento descontado no holerite (#768): o crédito perto de um dos dois.
	MotivoAdiantamento = "Parece o adiantamento descontado no holerite"
	MotivoSaldo        = "Parece o saldo (o líquido do holerite)"
	MotivoSalario      = "O banco marcou como salário"
	MotivoEmpregador   = "Cita o empregador"
	MotivoContaSalario = "Na conta do salário"
)

// Transacao é um crédito que pode pagar o holerite.
type Transacao struct {
	Id        int64         `json:"id"`
	Data      tipos.Data    `json:"data"`
	Descricao string        `json:"descricao"`
	ContaId   int64         `json:"contaId"`
	Conta     string        `json:"conta"`
	Valor     tipos.Decimal `json:"valor"`
	Livre     tipos.Decimal `json:"livre"` // o que ainda não está ligado a outro holerite
	Salario   bool          `json:"-"`     // o tipo de lançamento é salário (ADR 0025)
	// Transferencia: a transferência entre contas suas (ADR 0031) não é salário e nunca vira sugestão.
	Transferencia bool `json:"-"`
}

// Sugestao é um crédito com os motivos e a pontuação.
type Sugestao struct {
	Transacao
	Motivos []string `json:"motivos"`
	Pontos  int      `json:"-"`
}

// ParteMinima: o crédito menor que o líquido só é "a parte" (o adiantamento ou o saldo) a partir de 20% dele; um PIX
// de R$ 50 não é (revisão do #703).
var ParteMinima = decimal.RequireFromString("0.20")

// Pontuar diz o quanto o crédito parece o salário do holerite e por quê. Vira sugestão com 2 pontos ou mais e pelo
// menos um motivo forte (o valor, o banco marcou como salário, cita o empregador): a parte e a conta do salário, sozinhas,
// não bastam (revisão do #703). A transferência entre contas suas nunca vira sugestão. Com o adiantamento descontado
// no holerite (#768), o líquido é o saldo e o crédito é comparado com os dois: o mais perto dá o motivo, e no empate
// vale o adiantamento, que vem primeiro no mês. "Parte" (menor que o líquido) só existe sem adiantamento: com ele a
// sugestão já nomeia os dois.
func Pontuar(t Transacao, liquido *tipos.Decimal, adiantamento decimal.Decimal, empregador string, contaDoSalario *int64) (int, []string) {
	pontos, motivos := 0, []string{}
	if t.Transferencia {
		return 0, motivos
	}
	livre := t.Livre.Decimal()
	if liquido != nil && liquido.Decimal().IsPositive() {
		l := liquido.Decimal()
		perto := func(alvo decimal.Decimal) bool { return livre.Sub(alvo).Abs().LessThanOrEqual(alvo.Mul(Folga)) }
		if adiantamento.IsPositive() && perto(adiantamento) &&
			(!perto(l) || livre.Sub(adiantamento).Abs().LessThanOrEqual(livre.Sub(l).Abs())) {
			pontos, motivos = pontos+3, append(motivos, MotivoAdiantamento)
		} else if perto(l) {
			motivo := MotivoValor
			if adiantamento.IsPositive() {
				motivo = MotivoSaldo
			}
			pontos, motivos = pontos+3, append(motivos, motivo)
		} else if !adiantamento.IsPositive() && livre.LessThan(l) && !livre.LessThan(l.Mul(ParteMinima)) {
			pontos, motivos = pontos+1, append(motivos, MotivoParte)
		}
	}
	if t.Salario {
		pontos, motivos = pontos+2, append(motivos, MotivoSalario)
	}
	if citaEmpregador(t.Descricao, empregador) {
		pontos, motivos = pontos+2, append(motivos, MotivoEmpregador)
	}
	if contaDoSalario != nil && *contaDoSalario == t.ContaId {
		pontos, motivos = pontos+1, append(motivos, MotivoContaSalario)
	}
	return pontos, motivos
}

// Sugerir diz se a pontuação vira sugestão: 2 pontos ou mais com um motivo forte.
func Sugerir(pontos int, motivos []string) bool {
	if pontos < 2 {
		return false
	}
	for _, m := range motivos {
		if m == MotivoValor || m == MotivoAdiantamento || m == MotivoSaldo || m == MotivoSalario || m == MotivoEmpregador {
			return true
		}
	}
	return false
}

// citaEmpregador: alguma palavra do empregador com 4 letras ou mais (sem "Ltda" e "Eireli") aparece inteira na
// descrição, sem diferença de maiúsculas nem de acentos (como o tipo de lançamento, ADR 0025).
func citaEmpregador(descricao, empregador string) bool {
	d := texto.ParaPalavras(descricao)
	for _, p := range strings.Fields(texto.ParaPalavras(empregador)) {
		if len([]rune(p)) >= 4 && p != "LTDA" && p != "EIRELI" && texto.TemPalavra(d, p) {
			return true
		}
	}
	return false
}

// Recebimento é uma ligação: a transação e a parte dela que é deste holerite.
type Recebimento struct {
	Id int64 `json:"id"`
	Transacao
	ValorLigado tipos.Decimal `json:"valorLigado"`
	// Sumiu: a sincronização trocou a transação e o site ainda não achou a nova (a conta, o valor e a data são os de
	// quando ligou). Conta como recebido; se não voltar, desligue.
	Sumiu bool `json:"sumiu"`
	// Debito: a transação virou débito; não conta como recebido, e dá para desligar.
	Debito bool `json:"debito"`
	// ValorMudou: a transação passou a valer menos que a parte ligada (o banco mudou o valor dela, no mesmo id). Conta
	// só o valor dela no recebido; desligue e ligue de novo (#751).
	ValorMudou bool `json:"valorMudou"`
}

// Resposta é o recebimento do holerite: o líquido, o que já foi ligado, a diferença e as sugestões.
type Resposta struct {
	Liquido *tipos.Decimal `json:"liquido"` // o saldo: o líquido do holerite sem o adiantamento; nil: holerite sem cálculo
	// Adiantamento é o adiantamento descontado no holerite (#768, só o lido do PDF tem); nil: não tem (a estimativa do
	// site nunca tem), e o esperado é o líquido.
	Adiantamento *tipos.Decimal `json:"adiantamento"`
	Esperado     *tipos.Decimal `json:"esperado"` // líquido + adiantamento; nil: holerite sem cálculo
	Recebido     tipos.Decimal  `json:"recebido"`
	Diferenca    *tipos.Decimal `json:"diferenca"` // recebido - esperado
	Recebimentos []Recebimento  `json:"recebimentos"`
	Sugestoes    []Sugestao     `json:"sugestoes"`
	Outros       []Transacao    `json:"outros"` // os outros créditos livres da janela, para ligar à mão
}

// saldoEAdiantamento separa o líquido do holerite no saldo do fim do mês e no adiantamento já recebido. O lido do PDF
// guarda o adiantamento à parte, com o líquido do mês inteiro (#872); o gravado antes disso tem as linhas do
// adiantamento entre os descontos, e o líquido é o saldo. O holerite calculado não estima o adiantamento: seria um
// número inventado (#768, *inferido*).
func saldoEAdiantamento(c holerite.Calculo) (saldo, adiantamento decimal.Decimal) {
	if c.Adiantamento != nil {
		return c.Liquido.Decimal().Sub(c.Adiantamento.Decimal()), c.Adiantamento.Decimal()
	}
	for _, l := range c.Descontos {
		if l.Tipo == holerite.TipoAdiantamento {
			adiantamento = adiantamento.Add(l.Valor.Decimal())
		}
	}
	return c.Liquido.Decimal(), adiantamento
}

// Servico liga as transações aos holerites.
type Servico struct {
	db        *sql.DB
	empregos  *emprego.Servico
	holerites *holerite.Servico
	relogio   relogio.Relogio
	log       *slog.Logger
}

func NovoServico(db *sql.DB, empregos *emprego.Servico, holerites *holerite.Servico, r relogio.Relogio, log *slog.Logger) *Servico {
	return &Servico{db: db, empregos: empregos, holerites: holerites, relogio: r, log: log}
}

type erroDeValidacao string

func (e erroDeValidacao) Error() string { return string(e) }

const selecaoTransacao = `SELECT t."Id", t."Data", t."Descricao", t."DescricaoOriginal", t."Valor", t."MeioPagamento",
	t."MesmaTitularidade", t."TransferenciaGrupo" IS NOT NULL, c."Tipo", c."Id", c."Nome",
	COALESCE((SELECT GROUP_CONCAT(r."Valor", ';') FROM "HoleriteRecebimento" r WHERE r."TransacaoId" = t."Id" AND r."HoleriteId" <> ?), '')
	FROM "Transacao" t JOIN "Conta" c ON c."Id" = t."ContaId"`

// lerTransacoes lê os créditos (valor positivo, filtrado em Go) da consulta, com o que está livre (fora do holerite dado).
func (s *Servico) lerTransacoes(ctx context.Context, holeriteId int64, filtro string, args ...any) ([]Transacao, error) {
	return s.lerTransacoesComDebitos(ctx, holeriteId, false, filtro, args...)
}

// lerTransacoesComDebitos: com debitos, os débitos vêm também (a transação ligada que virou débito).
func (s *Servico) lerTransacoesComDebitos(ctx context.Context, holeriteId int64, debitos bool, filtro string, args ...any) ([]Transacao, error) {
	linhas, err := s.db.QueryContext(ctx, selecaoTransacao+` WHERE `+filtro+` ORDER BY t."Data", t."Id"`,
		append([]any{holeriteId}, args...)...)
	if err != nil {
		return nil, fmt.Errorf("ler as transações: %w", err)
	}
	defer linhas.Close()
	var lista []Transacao
	for linhas.Next() {
		var t Transacao
		var original, meio *string
		var mesma *bool
		var doSistema bool
		var tipoConta int64
		var ligados string
		if err := linhas.Scan(&t.Id, &t.Data, &t.Descricao, &original, &t.Valor, &meio, &mesma, &doSistema, &tipoConta, &t.ContaId,
			&t.Conta, &ligados); err != nil {
			return nil, err
		}
		if !debitos && !t.Valor.Decimal().IsPositive() {
			continue // só crédito paga o salário (dinheiro se compara em Go, nunca no SQL)
		}
		t.Transferencia = doSistema
		t.Valor = tipos.DeDecimal(t.Valor.Decimal().Round(2))
		livre := t.Valor.Decimal()
		for _, parte := range strings.Split(ligados, ";") {
			if v, err := decimal.NewFromString(parte); err == nil {
				livre = livre.Sub(v)
			}
		}
		t.Livre = tipos.DeDecimal(decimal.Max(livre, decimal.Zero).Round(2))
		t.Salario = tipolancamento.Classificar(t.Valor, t.Descricao, original, meio, mesma, doSistema, tipoConta) == tipolancamento.Salario
		lista = append(lista, t)
	}
	return lista, linhas.Err()
}

// diasDeAntecedencia é quanto a janela do holerite começa antes do dia 15 (#845): o pagamento antecipado por fim de
// semana ou feriado costuma ser de 1 a 3 dias (o dia 15 num domingo, com a sexta feriado, paga na quinta, 12).
const diasDeAntecedencia = 3

// Obter devolve o recebimento do holerite com as sugestões: os créditos do dia 12 do mês ao dia 11 do mês seguinte
// (as duas pontas dentro, sem sobrepor o mês seguinte; #845), com o que está livre, que parecem o salário (2 pontos
// ou mais), do mais provável para o menos; os outros créditos livres da janela vêm em Outros, para ligar à mão.
func (s *Servico) Obter(ctx context.Context, holeriteId int64) (Resposta, error) {
	h, err := s.holerites.Obter(ctx, holeriteId)
	if err != nil {
		return Resposta{}, err
	}
	e, err := s.empregos.Obter(ctx, h.EmpregoId)
	if err != nil {
		return Resposta{}, err
	}
	r := Resposta{Recebimentos: []Recebimento{}, Sugestoes: []Sugestao{}, Outros: []Transacao{}}
	adiantamento := decimal.Zero
	if h.Calculo != nil {
		var saldo decimal.Decimal
		saldo, adiantamento = saldoEAdiantamento(*h.Calculo)
		liquido, esperado := tipos.Centavos(saldo), tipos.Centavos(saldo.Add(adiantamento))
		r.Liquido, r.Esperado = &liquido, &esperado
		if adiantamento.IsPositive() {
			a := tipos.Centavos(adiantamento)
			r.Adiantamento = &a
		}
	}
	// Religar é conserto: se falhar, a ligação continua "sumida" e a tela abre do mesmo jeito (revisão do #703).
	if err := s.religar(ctx, holeriteId); err != nil {
		s.log.ErrorContext(ctx, "trabalho: religar o recebimento", "erro", err)
	}
	ligacoes, err := s.ligacoes(ctx, holeriteId)
	if err != nil {
		return Resposta{}, err
	}
	recebido := decimal.Zero
	ligadas := map[int64]bool{}
	for _, l := range ligacoes {
		var lida []Transacao
		if l.transacao != nil {
			if lida, err = s.lerTransacoesComDebitos(ctx, holeriteId, true, `t."Id" = ?`, *l.transacao); err != nil {
				return Resposta{}, err
			}
			ligadas[*l.transacao] = true
		}
		rec, conta := recebimentoDe(l, lida)
		recebido = recebido.Add(conta)
		r.Recebimentos = append(r.Recebimentos, rec)
	}
	r.Recebido = tipos.DeDecimal(recebido.Round(2))
	if r.Esperado != nil {
		d := tipos.Centavos(recebido.Sub(r.Esperado.Decimal()))
		r.Diferenca = &d
	}

	de := h.Mes.SomarDias(14 - diasDeAntecedencia)
	ate := h.Mes.SomarMeses(1).SomarDias(14 - diasDeAntecedencia - 1)
	candidatas, err := s.lerTransacoes(ctx, holeriteId, `t."Data" >= ? AND t."Data" <= ?`, de, ate)
	if err != nil {
		return Resposta{}, err
	}
	for _, t := range candidatas {
		if ligadas[t.Id] || !t.Livre.Decimal().IsPositive() {
			continue
		}
		pontos, motivos := Pontuar(t, r.Liquido, adiantamento, e.Empregador, e.ContaId)
		if Sugerir(pontos, motivos) {
			r.Sugestoes = append(r.Sugestoes, Sugestao{Transacao: t, Motivos: motivos, Pontos: pontos})
		} else {
			r.Outros = append(r.Outros, t)
		}
	}
	sort.SliceStable(r.Sugestoes, func(i, j int) bool { return r.Sugestoes[i].Pontos > r.Sugestoes[j].Pontos })
	return r, nil
}

// Ligar liga a transação ao holerite. valor nil: a parte livre da transação, até o que falta do esperado (o líquido mais o adiantamento descontado, #768). A transação
// sem categoria passa para "Salário", como escolha manual (as regras não mexem mais).
func (s *Servico) Ligar(ctx context.Context, holeriteId, transacaoId int64, valor *tipos.Decimal) (Resposta, error) {
	atual, err := s.Obter(ctx, holeriteId)
	if err != nil {
		return Resposta{}, err
	}
	ts, err := s.lerTransacoes(ctx, holeriteId, `t."Id" = ?`, transacaoId)
	if err != nil {
		return Resposta{}, err
	}
	if len(ts) == 0 {
		return Resposta{}, erroDeValidacao("Escolha um crédito (uma entrada de dinheiro).")
	}
	for _, r := range atual.Recebimentos {
		if r.Id != 0 && r.Transacao.Id == transacaoId {
			return Resposta{}, erroDeValidacao("Este crédito já está ligado ao holerite.")
		}
	}
	t := ts[0]
	falta := decimal.Zero
	if atual.Esperado != nil {
		falta = atual.Esperado.Decimal().Sub(atual.Recebido.Decimal())
	}
	// A conferência do que sobra do crédito e a gravação vão na mesma transação: dois pedidos juntos não ligam o crédito
	// acima do valor dele (revisão do #703). A parte é arredondada antes de conferir.
	err = banco.EmTransacao(ctx, s.db, func(tx *sql.Tx) error {
		var ligados string
		if err := tx.QueryRowContext(ctx, `SELECT COALESCE(GROUP_CONCAT("Valor", ';'), '') FROM "HoleriteRecebimento" WHERE "TransacaoId" = ?`,
			transacaoId).Scan(&ligados); err != nil {
			return fmt.Errorf("ler o que já está ligado: %w", err)
		}
		livre := t.Valor.Decimal()
		for _, p := range strings.Split(ligados, ";") {
			if v, err := decimal.NewFromString(p); err == nil {
				livre = livre.Sub(v)
			}
		}
		parte := livre
		if valor != nil {
			parte = valor.Decimal()
		} else if falta.IsPositive() && falta.LessThan(parte) {
			parte = falta
		}
		parte = parte.Round(2)
		if !parte.IsPositive() || parte.GreaterThan(livre) {
			return erroDeValidacao(fmt.Sprintf("A parte ligada vai de R$ 0,01 até o que sobra do crédito (%s).",
				strings.ReplaceAll(decimal.Max(livre, decimal.Zero).StringFixed(2), ".", ",")))
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO "HoleriteRecebimento" ("HoleriteId", "TransacaoId", "Valor", "ContaId", "TransacaoData",
			"TransacaoValor", "TransacaoDescricao", "CriadoEm") VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, holeriteId, transacaoId, tipos.DeDecimal(parte),
			t.ContaId, t.Data, t.Valor, t.Descricao, tipos.NovaDataHora(s.relogio.Agora())); err != nil {
			return fmt.Errorf("ligar o crédito: %w", err)
		}
		return categoriaSalario(ctx, tx, transacaoId)
	})
	if err != nil {
		return Resposta{}, err
	}
	return s.Obter(ctx, holeriteId)
}

// categoriaSalario põe a transação sem categoria em "Salário", como escolha manual (as regras não mexem mais).
func categoriaSalario(ctx context.Context, tx *sql.Tx, transacaoId int64) error {
	_, err := tx.ExecContext(ctx, `UPDATE "Transacao" SET "CategoriaId" = (SELECT "Id" FROM "Categoria" WHERE "Nome" = 'Salário'
		AND "Tipo" = 2 ORDER BY "Id" LIMIT 1), "CategoriaManual" = 1 WHERE "Id" = ? AND "CategoriaId" IS NULL
		AND EXISTS (SELECT 1 FROM "Categoria" WHERE "Nome" = 'Salário' AND "Tipo" = 2)`, transacaoId)
	if err != nil {
		return fmt.Errorf("pôr a categoria: %w", err)
	}
	return nil
}

// ligacao é uma linha da HoleriteRecebimento, com a transação como estava ao ligar.
type ligacao struct {
	id             int64
	transacao      *int64 // nil: a sincronização trocou a transação
	valor          tipos.Decimal
	contaId        int64
	data           tipos.Data
	valorTransacao tipos.Decimal
	descricao      string
}

func (s *Servico) ligacoes(ctx context.Context, holeriteId int64) ([]ligacao, error) {
	linhas, err := s.db.QueryContext(ctx, `SELECT "Id", "TransacaoId", "Valor", "ContaId", "TransacaoData", "TransacaoValor", "TransacaoDescricao"
		FROM "HoleriteRecebimento" WHERE "HoleriteId" = ? ORDER BY "Id"`, holeriteId)
	if err != nil {
		return nil, fmt.Errorf("ler os recebimentos: %w", err)
	}
	defer linhas.Close()
	var lista []ligacao
	for linhas.Next() {
		var l ligacao
		if err := linhas.Scan(&l.id, &l.transacao, &l.valor, &l.contaId, &l.data, &l.valorTransacao, &l.descricao); err != nil {
			return nil, err
		}
		lista = append(lista, l)
	}
	return lista, linhas.Err()
}

// recebimentoDe monta o recebimento de uma ligação com a transação lida agora e diz quanto ele conta no recebido. lida
// vazia com a ligação apontando para uma transação: ela foi apagada entre as duas leituras (a sincronização no meio);
// conta como sumiu, em vez de o ts[0] entrar em pânico (#751). O débito não conta; a transação que passou a valer menos
// que a parte ligada conta só o valor dela (#751).
func recebimentoDe(l ligacao, lida []Transacao) (Recebimento, decimal.Decimal) {
	rec := Recebimento{Id: l.id, ValorLigado: tipos.DeDecimal(l.valor.Decimal().Round(2)), Sumiu: l.transacao == nil || len(lida) == 0,
		Transacao: Transacao{Data: l.data, Descricao: l.descricao, ContaId: l.contaId, Valor: l.valorTransacao}}
	if !rec.Sumiu {
		rec.Transacao, rec.Debito = lida[0], !lida[0].Valor.Decimal().IsPositive()
	}
	if rec.Debito {
		return rec, decimal.Zero
	}
	conta := l.valor.Decimal()
	if !rec.Sumiu && conta.GreaterThan(rec.Valor.Decimal()) {
		rec.ValorMudou, conta = true, rec.Valor.Decimal()
	}
	return rec, conta
}

// DiasParaReligar: a transação nova (a pendente que o banco efetivou com outro código) pode ter outra data, até 5 dias.
const DiasParaReligar = 5

// religar acha a transação nova das ligações que perderam a delas na sincronização: na mesma conta, com o mesmo valor,
// até 5 dias de diferença na data, com o que sobra dela cobrindo a parte ligada; a mais perto na data (revisão do #703).
// A transação que este holerite já liga não serve (2ª revisão: o índice único derrubava o GET), nem a religada agora.
func (s *Servico) religar(ctx context.Context, holeriteId int64) error {
	ligacoes, err := s.ligacoes(ctx, holeriteId)
	if err != nil {
		return err
	}
	jaLigadas := map[int64]bool{}
	for _, l := range ligacoes {
		if l.transacao != nil {
			jaLigadas[*l.transacao] = true
		}
	}
	for _, l := range ligacoes {
		if l.transacao != nil {
			continue
		}
		ts, err := s.lerTransacoes(ctx, holeriteId, `t."ContaId" = ? AND t."Data" >= ? AND t."Data" <= ?`, l.contaId,
			l.data.SomarDias(-DiasParaReligar), l.data.SomarDias(DiasParaReligar))
		if err != nil {
			return err
		}
		var achada *Transacao
		for i, t := range ts {
			if !jaLigadas[t.Id] && t.Valor.Decimal().Equal(l.valorTransacao.Decimal()) && !t.Livre.Decimal().LessThan(l.valor.Decimal()) &&
				(achada == nil || distancia(t.Data, l.data) < distancia(achada.Data, l.data)) {
				achada = &ts[i]
			}
		}
		if achada == nil {
			continue
		}
		err = banco.EmTransacao(ctx, s.db, func(tx *sql.Tx) error {
			if _, err := tx.ExecContext(ctx, `UPDATE "HoleriteRecebimento" SET "TransacaoId" = ?, "TransacaoData" = ?, "TransacaoDescricao" = ?
				WHERE "Id" = ? AND "TransacaoId" IS NULL`, achada.Id, achada.Data, achada.Descricao, l.id); err != nil {
				return fmt.Errorf("religar o crédito: %w", err)
			}
			return categoriaSalario(ctx, tx, achada.Id)
		})
		if err != nil {
			return err
		}
		jaLigadas[achada.Id] = true
	}
	return nil
}

// distancia é quantos dias separam as datas.
func distancia(a, b tipos.Data) int {
	n := 0
	for a.Antes(b) {
		a, n = a.SomarDias(1), n+1
	}
	for b.Antes(a) {
		b, n = b.SomarDias(1), n+1
	}
	return n
}

// Desligar apaga a ligação (a transação e a categoria dela ficam como estão).
func (s *Servico) Desligar(ctx context.Context, holeriteId, recebimentoId int64) (Resposta, error) {
	r, err := s.db.ExecContext(ctx, `DELETE FROM "HoleriteRecebimento" WHERE "Id" = ? AND "HoleriteId" = ?`, recebimentoId, holeriteId)
	if err != nil {
		return Resposta{}, fmt.Errorf("desligar: %w", err)
	}
	if n, _ := r.RowsAffected(); n == 0 {
		return Resposta{}, holerite.ErrNaoEncontrado
	}
	return s.Obter(ctx, holeriteId)
}

/* ------------------------------------------------------------ HTTP */

// Registrar põe as rotas do recebimento, em /api/trabalho/.
func Registrar(r modulos.Registrador, s *Servico) {
	r.HandleFunc("GET /api/trabalho/holerites/{id}/recebimentos", s.obterHTTP)
	r.HandleFunc("POST /api/trabalho/holerites/{id}/recebimentos", s.ligarHTTP)
	r.HandleFunc("DELETE /api/trabalho/holerites/{id}/recebimentos/{recebimento}", s.desligarHTTP)
}

func (s *Servico) responder(w http.ResponseWriter, r *http.Request, corpo Resposta, err error) {
	var v erroDeValidacao
	switch {
	case err == nil:
		respostas.JSON(w, http.StatusOK, respostas.ConteudoJSON, corpo)
	case errors.Is(err, holerite.ErrNaoEncontrado), errors.Is(err, emprego.ErrNaoEncontrado):
		respostas.SemCorpo(w, http.StatusNotFound)
	case errors.As(err, &v):
		respostas.Mensagem(w, http.StatusBadRequest, string(v))
	default:
		s.log.ErrorContext(r.Context(), "trabalho: recebimento", "erro", err)
		respostas.SemCorpo(w, http.StatusInternalServerError)
	}
}

func (s *Servico) obterHTTP(w http.ResponseWriter, r *http.Request) {
	c, err := s.Obter(r.Context(), respostas.IdDe(r, "id"))
	s.responder(w, r, c, err)
}

func (s *Servico) ligarHTTP(w http.ResponseWriter, r *http.Request) {
	var dto struct {
		TransacaoId int64          `json:"transacaoId"`
		Valor       *tipos.Decimal `json:"valor"`
	}
	if !respostas.LerJSON(w, r, &dto) {
		return
	}
	c, err := s.Ligar(r.Context(), respostas.IdDe(r, "id"), dto.TransacaoId, dto.Valor)
	s.responder(w, r, c, err)
}

func (s *Servico) desligarHTTP(w http.ResponseWriter, r *http.Request) {
	c, err := s.Desligar(r.Context(), respostas.IdDe(r, "id"), respostas.IdDe(r, "recebimento"))
	s.responder(w, r, c, err)
}
