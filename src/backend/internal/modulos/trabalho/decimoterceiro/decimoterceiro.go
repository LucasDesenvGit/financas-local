package decimoterceiro

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/shopspring/decimal"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/emprego"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/encargos"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/holerite"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/modulos"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/relogio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/respostas"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// Mensagens que a pessoa vê.
const (
	MensagemSemDecimo = "Estágio e PJ não têm 13º salário pela CLT."
	MensagemSemTabela = "Ainda não há tabela do INSS ou do IRRF para esse ano."
	MensagemForaDoAno = "O emprego não estava ativo nesse ano."
)

// Resposta é o 13º do ano com o que a tela precisa dizer.
type Resposta struct {
	Calculo
	// Saida: a pessoa saiu no ano; o 13º proporcional entra na rescisão.
	Saida *tipos.Data `json:"saida"`
	// Comparacoes é o lido do holerite do 13º em PDF ao lado do calculado (#766); vazio, nenhum PDF foi lido.
	Comparacoes []holerite.Comparacao `json:"lidoDoPdf"`
	// Lidos é o lido de cada parcela, para o FGTS (fgts.depositos); não vai para a API.
	Lidos Lidos `json:"-"`
}

// Servico calcula o 13º e guarda as parcelas informadas.
type Servico struct {
	db        *sql.DB
	empregos  *emprego.Servico
	holerites *holerite.Servico
	ferias    Ferias
	relogio   relogio.Relogio
	log       *slog.Logger
}

// Ferias é de onde vem a 1ª parcela que veio com as férias (o ferias.Servico, ligado no trabalho.go; revisão do #701:
// o 13º pede às férias, e não lê a tabela delas).
type Ferias interface {
	AdiantamentoDoAno(ctx context.Context, empregoId int64, ano int) (pagamento *tipos.Data, valor *tipos.Decimal, err error)
}

func NovoServico(db *sql.DB, empregos *emprego.Servico, holerites *holerite.Servico, r relogio.Relogio, log *slog.Logger) *Servico {
	return &Servico{db: db, empregos: empregos, holerites: holerites, relogio: r, log: log}
}

// ComFerias liga as férias: sem elas, a 1ª parcela é a informada ou a metade até 30/11.
func (s *Servico) ComFerias(f Ferias) *Servico {
	s.ferias = f
	return s
}

// Registrar põe as rotas do 13º, em /api/trabalho/.
func Registrar(r modulos.Registrador, s *Servico) {
	r.HandleFunc("GET /api/trabalho/empregos/{id}/decimo-terceiro/{ano}", s.obterHTTP)
	r.HandleFunc("PUT /api/trabalho/empregos/{id}/decimo-terceiro/{ano}", s.definirHTTP)
	r.HandleFunc("PUT /api/trabalho/empregos/{id}/decimo-terceiro/{ano}/segunda", s.definirSegundaHTTP)
}

var (
	errSemDecimo = errors.New("sem 13º")
	errForaDoAno = errors.New("fora do ano")
)

// SemDecimo diz se o erro do Obter é só a falta do 13º no ano (não é CLT, o ano está fora do emprego, falta a tabela),
// e não uma falha: quem soma o 13º (o FGTS) segue sem ele e devolve as outras.
func SemDecimo(err error) bool {
	return errors.Is(err, errSemDecimo) || errors.Is(err, encargos.ErrSemTabela) || errors.Is(err, errForaDoAno)
}

// Obter calcula o 13º do emprego no ano.
func (s *Servico) Obter(ctx context.Context, empregoId int64, ano int) (Resposta, error) {
	e, err := s.empregos.Obter(ctx, empregoId)
	if err != nil {
		return Resposta{}, err
	}
	if e.Regime != emprego.RegimeClt {
		return Resposta{}, errSemDecimo
	}
	avos := Avos(ano, e.Admissao, e.Saida)
	if avos == 0 {
		return Resposta{}, errForaDoAno
	}
	// O salário base: o de dezembro, ou o do mês da saída, se saiu no ano.
	mesBase := tipos.NovaData(ano, 12, 1)
	var saida *tipos.Data
	if e.Saida != nil && e.Saida.Ano() == ano {
		mesBase, saida = emprego.InicioDoMes(*e.Saida), e.Saida
	}
	salario, ok := emprego.SalarioDoMes(e.Salarios, mesBase)
	if !ok {
		return Resposta{}, errForaDoAno
	}
	inicio, fim := MesesComAvo(ano, e.Admissao, e.Saida) // o mês sem avo não pesa na média (#750)
	soma, meses, err := s.holerites.VariaveisEntre(ctx, empregoId, inicio, fim, salario.SalarioBruto)
	if err != nil {
		return Resposta{}, err
	}
	tInss, tIrrf, err := encargos.TabelasDoMes(ctx, s.db, mesBase)
	if err != nil {
		return Resposta{}, err
	}
	entrada := Entrada{Ano: ano, Avos: avos, SalarioBase: salario.SalarioBruto, SomaVariaveis: soma, MesesComHolerite: meses,
		Dependentes: e.Dependentes, Inss: tInss, Irrf: tIrrf}
	var lidaValor, lidaFgts, liquido, fgtsDaSegunda *tipos.Decimal
	var inss, irrf tipos.Decimal // o INSS e o IRRF lidos vêm com o líquido; sem a 2ª lida, ficam zero e não são usados
	err = s.db.QueryRowContext(ctx, `SELECT "PrimeiraParcelaEm", "PrimeiraParcelaValor", "PrimeiraLidaValor", "PrimeiraLidaFgts",
		COALESCE("SegundaLidaInss", '0'), COALESCE("SegundaLidaIrrf", '0'), "SegundaLidaLiquido", "SegundaLidaFgts", "SegundaParcelaEm",
		"SegundaParcelaValor" FROM "DecimoTerceiro" WHERE "EmpregoId" = ? AND "Ano" = ?`, empregoId, ano).Scan(&entrada.PrimeiraEm,
		&entrada.PrimeiraValor, &lidaValor, &lidaFgts, &inss, &irrf, &liquido, &fgtsDaSegunda, &entrada.SegundaEm, &entrada.SegundaValor)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return Resposta{}, fmt.Errorf("ler as parcelas: %w", err)
	}
	var lidos Lidos
	if lidaValor != nil {
		lidos.Primeira = &LidaPrimeira{Valor: *lidaValor, Fgts: lidaFgts}
	}
	if liquido != nil {
		lidos.Segunda = &LidaSegunda{Liquido: *liquido, Inss: inss, Irrf: irrf, Fgts: fgtsDaSegunda}
	}
	// Sem a 1ª informada, a que veio com as férias do ano (#213, revisão do #701): paga até 2 dias antes do início, no
	// valor que as férias pagaram (a metade da remuneração do mês delas, e não a do 13º).
	if s.ferias != nil && entrada.PrimeiraEm == nil && entrada.PrimeiraValor == nil {
		pagamento, valor, err := s.ferias.AdiantamentoDoAno(ctx, empregoId, ano)
		if err != nil {
			return Resposta{}, err
		}
		if pagamento != nil {
			entrada.PrimeiraEm, entrada.ValorDasFerias, entrada.PrimeiraComFerias = pagamento, valor, true
		}
	}
	c := Calcular(entrada)
	return Resposta{Calculo: c, Saida: saida, Comparacoes: Comparar(c, lidos), Lidos: lidos}, nil
}

// DefinirPrimeira guarda quando e quanto veio a 1ª parcela (os dois nulos: volta ao padrão, metade até 30/11, porque o
// cálculo só usa o que veio preenchido).
func (s *Servico) DefinirPrimeira(ctx context.Context, empregoId int64, ano int, em *tipos.Data, valor *tipos.Decimal) (Resposta, error) {
	atual, err := s.Obter(ctx, empregoId, ano)
	if err != nil {
		return Resposta{}, err
	}
	if err := validarParcela("1ª", ano, em, valor); err != nil {
		return Resposta{}, err
	}
	// A 1ª não passa do total, mas só quando o valor muda (#750): quem informou 3000 e viu o total cair para 2800 (um
	// holerite apagado) recebia 400 ao trocar só a data, e tinha de corrigir o valor antes.
	mudouOValor := valor != nil && (!atual.Calculo.Primeira.ValorInformado || !valor.Decimal().Equal(atual.Calculo.Primeira.Valor.Decimal()))
	if mudouOValor && valor.Decimal().GreaterThan(atual.Calculo.Total.Decimal()) {
		return Resposta{}, erroDeValidacao("A 1ª parcela não passa do 13º do ano inteiro (" + reais(atual.Calculo.Total.Decimal()) + ").")
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO "DecimoTerceiro" ("EmpregoId", "Ano", "PrimeiraParcelaEm", "PrimeiraParcelaValor", "AtualizadoEm")
		VALUES (?, ?, ?, ?, ?) ON CONFLICT ("EmpregoId", "Ano") DO UPDATE SET "PrimeiraParcelaEm" = excluded."PrimeiraParcelaEm",
		"PrimeiraParcelaValor" = excluded."PrimeiraParcelaValor", "AtualizadoEm" = excluded."AtualizadoEm"`,
		empregoId, ano, em, valor, tipos.NovaDataHora(s.relogio.Agora()))
	if err != nil {
		return Resposta{}, fmt.Errorf("gravar a 1ª parcela: %w", err)
	}
	return s.Obter(ctx, empregoId, ano)
}

// DefinirSegunda guarda quando e quanto veio a 2ª parcela (#941), que toma o lugar da calculada; os dois nulos voltam
// à calculada, até 20/12. Não há teto além do limite: o que veio é o que veio, e a calculada fica ao lado para comparar.
func (s *Servico) DefinirSegunda(ctx context.Context, empregoId int64, ano int, em *tipos.Data, valor *tipos.Decimal) (Resposta, error) {
	if _, err := s.Obter(ctx, empregoId, ano); err != nil {
		return Resposta{}, err
	}
	if err := validarParcela("2ª", ano, em, valor); err != nil {
		return Resposta{}, err
	}
	_, err := s.db.ExecContext(ctx, `INSERT INTO "DecimoTerceiro" ("EmpregoId", "Ano", "SegundaParcelaEm", "SegundaParcelaValor", "AtualizadoEm")
		VALUES (?, ?, ?, ?, ?) ON CONFLICT ("EmpregoId", "Ano") DO UPDATE SET "SegundaParcelaEm" = excluded."SegundaParcelaEm",
		"SegundaParcelaValor" = excluded."SegundaParcelaValor", "AtualizadoEm" = excluded."AtualizadoEm"`,
		empregoId, ano, em, valor, tipos.NovaDataHora(s.relogio.Agora()))
	if err != nil {
		return Resposta{}, fmt.Errorf("gravar a 2ª parcela: %w", err)
	}
	return s.Obter(ctx, empregoId, ano)
}

// validarParcela: o valor vai de 0 a 10 milhões, e a parcela do 13º de um ano é paga nesse ano.
func validarParcela(qual string, ano int, em *tipos.Data, valor *tipos.Decimal) error {
	if valor != nil && (valor.Decimal().IsNegative() || valor.Decimal().GreaterThan(decimal.NewFromInt(10_000_000))) {
		return erroDeValidacao("O valor da " + qual + " parcela vai de R$ 0,00 a R$ 10.000.000,00.")
	}
	if em != nil && em.Ano() != ano {
		return erroDeValidacao(fmt.Sprintf("A %s parcela do 13º de %d é paga em %d.", qual, ano, ano))
	}
	return nil
}

// ErrInvalido é a família dos erros de validação, para quem chama de fora do pacote (a mensagem é o Error()).
var ErrInvalido = errors.New("dados inválidos")

type erroDeValidacao string

func (e erroDeValidacao) Error() string { return string(e) }
func (e erroDeValidacao) Unwrap() error { return ErrInvalido }

func caminho(w http.ResponseWriter, r *http.Request) (int64, int, bool) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64) // id que não é número vira 0: o emprego não existe (404)
	ano, err := strconv.Atoi(r.PathValue("ano"))
	if err != nil {
		ano = 0
	}
	if ano < 1900 || ano > 2200 {
		respostas.SemCorpo(w, http.StatusNotFound)
		return 0, 0, false
	}
	return id, ano, true
}

func (s *Servico) responder(w http.ResponseWriter, r *http.Request, corpo Resposta, err error) {
	var v erroDeValidacao
	switch {
	case err == nil:
		respostas.JSON(w, http.StatusOK, respostas.ConteudoJSON, corpo)
	case errors.Is(err, emprego.ErrNaoEncontrado):
		respostas.SemCorpo(w, http.StatusNotFound)
	case errors.As(err, &v):
		respostas.Mensagem(w, http.StatusBadRequest, string(v))
	case errors.Is(err, errSemDecimo):
		respostas.Mensagem(w, http.StatusBadRequest, MensagemSemDecimo)
	case errors.Is(err, errForaDoAno):
		respostas.Mensagem(w, http.StatusBadRequest, MensagemForaDoAno)
	case errors.Is(err, encargos.ErrSemTabela):
		respostas.Mensagem(w, http.StatusConflict, MensagemSemTabela)
	default:
		s.log.ErrorContext(r.Context(), "trabalho: 13º salário", "erro", err)
		respostas.SemCorpo(w, http.StatusInternalServerError)
	}
}

func (s *Servico) obterHTTP(w http.ResponseWriter, r *http.Request) {
	id, ano, ok := caminho(w, r)
	if !ok {
		return
	}
	c, err := s.Obter(r.Context(), id, ano)
	s.responder(w, r, c, err)
}

func (s *Servico) definirHTTP(w http.ResponseWriter, r *http.Request) {
	id, ano, ok := caminho(w, r)
	if !ok {
		return
	}
	var dto struct {
		PrimeiraParcelaEm    *tipos.Data    `json:"primeiraParcelaEm"`
		PrimeiraParcelaValor *tipos.Decimal `json:"primeiraParcelaValor"`
	}
	if !respostas.LerJSON(w, r, &dto) {
		return
	}
	c, err := s.DefinirPrimeira(r.Context(), id, ano, dto.PrimeiraParcelaEm, dto.PrimeiraParcelaValor)
	s.responder(w, r, c, err)
}

func (s *Servico) definirSegundaHTTP(w http.ResponseWriter, r *http.Request) {
	id, ano, ok := caminho(w, r)
	if !ok {
		return
	}
	var dto struct {
		SegundaParcelaEm    *tipos.Data    `json:"segundaParcelaEm"`
		SegundaParcelaValor *tipos.Decimal `json:"segundaParcelaValor"`
	}
	if !respostas.LerJSON(w, r, &dto) {
		return
	}
	c, err := s.DefinirSegunda(r.Context(), id, ano, dto.SegundaParcelaEm, dto.SegundaParcelaValor)
	s.responder(w, r, c, err)
}

// reais é "R$ 6.039,14".
func reais(v decimal.Decimal) string {
	inteiro, centavos, _ := strings.Cut(v.StringFixed(2), ".")
	var b strings.Builder
	for i, c := range inteiro {
		if i > 0 && (len(inteiro)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(c)
	}
	return "R$ " + b.String() + "," + centavos
}
