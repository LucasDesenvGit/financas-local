package decimoterceiro

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"testing"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/emprego"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/holerite"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/testeapoio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

func decimalPtr(s string) *tipos.Decimal { d := v(s); return &d }

// TestCompararOLido é o lido × calculado (#766): a 1ª contra a metade do 13º; a 2ª, o INSS, o IRRF e o líquido contra o
// cálculo; o FGTS de cada parcela contra os 8% dela, e só quando o PDF trazia o FGTS.
func TestCompararOLido(t *testing.T) {
	t.Parallel()
	ti, tr := tabelas(t)
	c := Calcular(Entrada{Ano: 2026, Avos: 12, SalarioBase: v("6000.00"), Inss: ti, Irrf: tr})
	// Calculado: 13º 6000; 1ª 3000; INSS 641,51; IRRF 385,10; 2ª 1973,39; FGTS da 1ª 240 e da 2ª 240.
	casos := []struct {
		nome  string
		lidos Lidos
		quer  string // descrição: lido / calculado / diferença
	}{
		{"nada lido", Lidos{}, ""},
		{"1ª parcela sem FGTS", Lidos{Primeira: &LidaPrimeira{Valor: v("2900.00")}},
			"1ª parcela: 2900.00 / 3000.00 / -100.00"},
		{"1ª parcela com FGTS", Lidos{Primeira: &LidaPrimeira{Valor: v("3000.00"), Fgts: decimalPtr("200.00")}},
			"1ª parcela: 3000.00 / 3000.00 / 0.00; FGTS da 1ª parcela: 200.00 / 240.00 / -40.00"},
		{"2ª parcela", Lidos{Segunda: &LidaSegunda{Liquido: v("1980.00"), Inss: v("641.51"),
			Irrf: v("378.49"), Fgts: decimalPtr("240.00")}},
			"INSS do 13º: 641.51 / 641.51 / 0.00; IRRF do 13º: 378.49 / 385.10 / -6.61; 2ª parcela (líquido): 1980.00 / 1973.39 / 6.61; " +
				"FGTS da 2ª parcela: 240.00 / 240.00 / 0.00"},
		{"as duas, a 2ª sem FGTS", Lidos{Primeira: &LidaPrimeira{Valor: v("3000.00")},
			Segunda: &LidaSegunda{Liquido: v("1973.39"), Inss: v("641.51"), Irrf: v("385.10")}},
			"1ª parcela: 3000.00 / 3000.00 / 0.00; INSS do 13º: 641.51 / 641.51 / 0.00; IRRF do 13º: 385.10 / 385.10 / 0.00; " +
				"2ª parcela (líquido): 1973.39 / 1973.39 / 0.00"},
	}
	for _, k := range casos {
		t.Run(k.nome, func(t *testing.T) {
			t.Parallel()
			var partes []string
			for _, x := range Comparar(c, k.lidos) {
				partes = append(partes, fmt.Sprintf("%s: %s / %s / %s", x.Descricao, x.Lido, x.Calculado, x.Diferenca))
			}
			if got := strings.Join(partes, "; "); got != k.quer {
				t.Fatalf("comparações:\n%s\nquer:\n%s", got, k.quer)
			}
		})
	}
}

// A 2ª parcela é calculada com a 1ª que veio: o FGTS dela compara com os 8% do que sobra do 13º.
func TestCompararOFgtsDa2aComAPrimeiraInformada(t *testing.T) {
	t.Parallel()
	ti, tr := tabelas(t)
	c := Calcular(Entrada{Ano: 2026, Avos: 12, SalarioBase: v("6000.00"), Inss: ti, Irrf: tr, PrimeiraValor: decimalPtr("2000.00")})
	got := Comparar(c, Lidos{Segunda: &LidaSegunda{Fgts: decimalPtr("320.00")}})
	if len(got) != 4 || got[3].Descricao != "FGTS da 2ª parcela" || got[3].Calculado.String() != "320.00" { // (6000 - 2000) x 8%
		t.Fatalf("comparações = %+v", got)
	}
}

type ambienteLido struct {
	t      *testing.T
	s      *Servico
	chamar func(metodo, caminho, corpo string) testeapoio.Resposta
	id     int64
}

func novoAmbienteLido(t *testing.T) ambienteLido {
	t.Helper()
	db := testeapoio.NovoBancoVazio(t)
	rel := testeapoio.HojeEmBrasilia(2026, 11, 13)
	log := slog.New(slog.DiscardHandler)
	empregos := emprego.NovoServico(db, rel, log)
	holerites := holerite.NovoServico(db, empregos, rel, log)
	s := NovoServico(db, empregos, holerites, rel, log)
	m := http.NewServeMux()
	emprego.Registrar(m, empregos)
	Registrar(m, s)
	a := ambienteLido{t: t, s: s, chamar: func(metodo, caminho, corpo string) testeapoio.Resposta {
		return testeapoio.Chamar(t, m, metodo, caminho, corpo)
	}}
	r := a.chamar("POST", "/api/trabalho/empregos", `{"empregador":"E","admissao":"2024-03-11","salarioBruto":5000}`)
	var e emprego.Emprego
	if err := json.Unmarshal(r.Corpo, &e); err != nil {
		t.Fatal(err)
	}
	a.id = e.Id
	return a
}

func (a ambienteLido) obter() Resposta {
	a.t.Helper()
	r, err := a.s.Obter(a.t.Context(), a.id, 2026)
	if err != nil {
		a.t.Fatal(err)
	}
	return r
}

func descricoes(r Resposta) string {
	var d []string
	for _, c := range r.Comparacoes {
		d = append(d, c.Descricao)
	}
	return strings.Join(d, ", ")
}

// A 1ª parcela lida vale como a informada (data e valor), guarda o lido e o FGTS, e o "Desfazer" devolve o que havia.
func TestGravarOLidoDa1aParcela(t *testing.T) {
	t.Parallel()
	a := novoAmbienteLido(t)
	ctx := t.Context()
	if r := a.obter(); r.Comparacoes == nil || len(r.Comparacoes) != 0 || r.Primeira.Informada {
		t.Fatalf("antes do PDF: comparações %v, 1ª %+v", r.Comparacoes, r.Primeira)
	}
	// A pessoa já tinha informado a 1ª; o lido troca.
	if _, err := a.s.DefinirPrimeira(ctx, a.id, 2026, data(2026, 7, 10), decimalPtr("2800.00")); err != nil {
		t.Fatal(err)
	}
	r, antes, err := a.s.GravarLido(ctx, a.id, 2026, Gravacao{Parcela: 1, Em: data(2026, 11, 28), Liquido: v("2500.00"), Fgts: decimalPtr("200.00")})
	if err != nil {
		t.Fatal(err)
	}
	if !r.Primeira.Informada || r.Primeira.Valor.String() != "2500.00" || r.Primeira.Data.String() != "2026-11-28" || !r.Primeira.ValorInformado ||
		!r.Primeira.DataInformada {
		t.Fatalf("1ª depois do lido = %+v", r.Primeira)
	}
	if r.Lidos.Primeira == nil || r.Lidos.Primeira.Fgts == nil || r.Lidos.Primeira.Fgts.Decimal().StringFixed(2) != "200.00" || r.Lidos.Segunda != nil {
		t.Fatalf("lidos = %+v", r.Lidos)
	}
	if descricoes(r) != "1ª parcela, FGTS da 1ª parcela" {
		t.Fatalf("comparações = %s", descricoes(r))
	}
	// A pessoa corrige a 1ª à mão: o lido continua o lido.
	if r, err = a.s.DefinirPrimeira(ctx, a.id, 2026, data(2026, 11, 28), decimalPtr("2400.00")); err != nil || r.Lidos.Primeira.Valor.Decimal().StringFixed(2) != "2500.00" {
		t.Fatalf("depois de corrigir a 1ª: %v, %+v", err, r.Lidos.Primeira)
	}

	if err := a.s.DesfazerLido(ctx, a.id, antes); err != nil {
		t.Fatal(err)
	}
	r = a.obter()
	if r.Primeira.Valor.String() != "2800.00" || r.Primeira.Data.String() != "2026-07-10" || r.Lidos.Primeira != nil || len(r.Comparacoes) != 0 {
		t.Fatalf("depois de desfazer: 1ª %+v, lidos %+v", r.Primeira, r.Lidos)
	}
}

// A 2ª parcela lida guarda o INSS, o IRRF, o líquido e o FGTS, vale como a 2ª informada (#941) e não mexe na 1ª;
// desfeita, a linha some se não havia.
func TestGravarOLidoDa2aParcela(t *testing.T) {
	t.Parallel()
	a := novoAmbienteLido(t)
	ctx := t.Context()
	r, antes, err := a.s.GravarLido(ctx, a.id, 2026, Gravacao{Parcela: 2, Liquido: v("1111.93"), Inss: v("988.07"),
		Irrf: v("400.00"), Fgts: decimalPtr("400.00")})
	if err != nil {
		t.Fatal(err)
	}
	if r.Primeira.Informada || r.Lidos.Primeira != nil || r.Lidos.Segunda == nil || r.Lidos.Segunda.Inss.Decimal().StringFixed(2) != "988.07" ||
		r.Lidos.Segunda.Fgts == nil {
		t.Fatalf("depois do lido: 1ª %+v, lidos %+v", r.Primeira, r.Lidos)
	}
	if !r.Segunda.ValorInformado || r.Segunda.DataInformada || r.Segunda.Valor.String() != "1111.93" {
		t.Fatalf("a 2ª lida vale como a informada: %+v", r.Segunda)
	}
	if descricoes(r) != "INSS do 13º, IRRF do 13º, 2ª parcela (líquido), FGTS da 2ª parcela" {
		t.Fatalf("comparações = %s", descricoes(r))
	}
	// O lido × calculado compara com a 2ª pela conta, e não com a que acabou de virar a informada.
	if l := r.Comparacoes[2]; l.Calculado.String() != r.SegundaCalculada.String() || l.Calculado.String() == "1111.93" {
		t.Fatalf("2ª lida × calculada = %+v; calculada %s", l, r.SegundaCalculada)
	}
	// A resposta da API leva o lido × calculado, e não o lido cru.
	corpo := a.chamar("GET", fmt.Sprintf("/api/trabalho/empregos/%d/decimo-terceiro/2026", a.id), "")
	corpo.ConferirStatus(t, http.StatusOK)
	var api map[string]json.RawMessage
	if err := json.Unmarshal(corpo.Corpo, &api); err != nil || api["lidoDoPdf"] == nil || api["Lidos"] != nil || api["lidos"] != nil {
		t.Fatalf("campos da resposta: %v, %v", err, string(corpo.Corpo))
	}

	if err := a.s.DesfazerLido(ctx, a.id, antes); err != nil {
		t.Fatal(err)
	}
	if r = a.obter(); r.Lidos.Segunda != nil || len(r.Comparacoes) != 0 {
		t.Fatalf("depois de desfazer: %+v", r.Lidos)
	}
	var linhas int
	if err := a.s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM "DecimoTerceiro"`).Scan(&linhas); err != nil || linhas != 0 {
		t.Fatalf("linhas do 13º depois de desfazer: %d, %v", linhas, err)
	}
}

// A 2ª informada à mão volta com o "Desfazer" do PDF da 2ª, com a data; a data do PDF, quando vem, também vale.
func TestDesfazerOLidoDa2aDevolveAInformada(t *testing.T) {
	t.Parallel()
	a := novoAmbienteLido(t)
	ctx := t.Context()
	if _, err := a.s.DefinirSegunda(ctx, a.id, 2026, data(2026, 12, 18), decimalPtr("2000.00")); err != nil {
		t.Fatal(err)
	}
	r, antes, err := a.s.GravarLido(ctx, a.id, 2026, Gravacao{Parcela: 2, Em: data(2026, 12, 19), Liquido: v("1900.00")})
	if err != nil {
		t.Fatal(err)
	}
	if r.Segunda.Valor.String() != "1900.00" || r.Segunda.Data.String() != "2026-12-19" {
		t.Fatalf("2ª depois do lido = %+v", r.Segunda)
	}
	if err := a.s.DesfazerLido(ctx, a.id, antes); err != nil {
		t.Fatal(err)
	}
	if r = a.obter(); r.Segunda.Valor.String() != "2000.00" || r.Segunda.Data.String() != "2026-12-18" || r.Lidos.Segunda != nil {
		t.Fatalf("2ª depois de desfazer = %+v, lidos %+v", r.Segunda, r.Lidos)
	}
	// Limpar a 2ª informada volta à calculada, mesmo com o lido guardado: o lido fica só na comparação.
	if _, _, err := a.s.GravarLido(ctx, a.id, 2026, Gravacao{Parcela: 2, Liquido: v("1900.00")}); err != nil {
		t.Fatal(err)
	}
	r, err = a.s.DefinirSegunda(ctx, a.id, 2026, nil, nil)
	if err != nil || r.Segunda.Informada || r.Lidos.Segunda == nil || len(r.Comparacoes) == 0 {
		t.Fatalf("depois de limpar: %v, 2ª %+v, lidos %+v", err, r.Segunda, r.Lidos)
	}
}

// Ler as duas parcelas não deixa uma desfazer a outra: cada uma devolve só as colunas dela.
func TestDesfazerAParcelaNaoMexeNaOutra(t *testing.T) {
	t.Parallel()
	a := novoAmbienteLido(t)
	ctx := t.Context()
	_, _, err := a.s.GravarLido(ctx, a.id, 2026, Gravacao{Parcela: 1, Em: data(2026, 11, 28), Liquido: v("2500.00")})
	if err != nil {
		t.Fatal(err)
	}
	_, antes2, err := a.s.GravarLido(ctx, a.id, 2026, Gravacao{Parcela: 2, Liquido: v("1100.00"), Inss: v("900.00"),
		Irrf: v("500.00")})
	if err != nil {
		t.Fatal(err)
	}
	if err := a.s.DesfazerLido(ctx, a.id, antes2); err != nil {
		t.Fatal(err)
	}
	if r := a.obter(); r.Lidos.Primeira == nil || r.Lidos.Segunda != nil || r.Primeira.Valor.String() != "2500.00" {
		t.Fatalf("depois de desfazer a 2ª: lidos %+v, 1ª %+v", r.Lidos, r.Primeira)
	}
}

func TestGravarOLidoRecusa(t *testing.T) {
	t.Parallel()
	a := novoAmbienteLido(t)
	pj := a.chamar("POST", "/api/trabalho/empregos", `{"empregador":"P","admissao":"2020-01-01","salarioBruto":9000,"regime":3}`)
	var e emprego.Emprego
	if err := json.Unmarshal(pj.Corpo, &e); err != nil {
		t.Fatal(err)
	}
	cem := v("100.00")
	casos := []struct {
		nome     string
		emprego  int64
		ano      int
		g        Gravacao
		mensagem string
	}{
		{"parcela 3", a.id, 2026, Gravacao{Parcela: 3, Liquido: cem}, "é a 1ª ou a 2ª"},
		{"1ª sem data", a.id, 2026, Gravacao{Parcela: 1, Liquido: cem}, "informe a data"},
		{"1ª com data de outro ano", a.id, 2026, Gravacao{Parcela: 1, Em: data(2025, 11, 30), Liquido: cem}, "é paga em 2026"},
		{"1ª sem valor", a.id, 2026, Gravacao{Parcela: 1, Em: data(2026, 11, 30)}, "maior que zero"},
		{"2ª com data de outro ano", a.id, 2026, Gravacao{Parcela: 2, Em: data(2027, 1, 5), Liquido: cem}, "A 2ª parcela do 13º de 2026 é paga em 2026."},
		{"valor negativo", a.id, 2026, Gravacao{Parcela: 2, Liquido: cem, Inss: v("-1")}, "em centavos"},
		{"valor com fração de centavo", a.id, 2026, Gravacao{Parcela: 2, Liquido: v("1.005")}, "em centavos"},
		{"FGTS absurdo", a.id, 2026, Gravacao{Parcela: 2, Liquido: cem, Fgts: decimalPtr("10000000.00")}, "em centavos"},
		{"PJ", e.Id, 2026, Gravacao{Parcela: 2, Liquido: cem}, MensagemSemDecimo},
		{"ano antes da admissão", a.id, 2023, Gravacao{Parcela: 2, Liquido: cem}, MensagemForaDoAno},
		{"ano sem tabela", a.id, 2024, Gravacao{Parcela: 2, Liquido: cem}, MensagemSemTabela},
	}
	t.Run("recusas", func(t *testing.T) {
		for _, c := range casos {
			t.Run(c.nome, func(t *testing.T) {
				t.Parallel()
				_, _, err := a.s.GravarLido(t.Context(), c.emprego, c.ano, c.g)
				if !errors.Is(err, ErrInvalido) || !strings.Contains(err.Error(), c.mensagem) {
					t.Fatalf("erro = %v; quer um ErrInvalido com %q", err, c.mensagem)
				}
			})
		}
	})
	var linhas int
	if err := a.s.db.QueryRowContext(a.t.Context(), `SELECT COUNT(*) FROM "DecimoTerceiro"`).Scan(&linhas); err != nil || linhas != 0 {
		t.Fatalf("o que foi recusado não grava: %d linhas, %v", linhas, err)
	}
}
