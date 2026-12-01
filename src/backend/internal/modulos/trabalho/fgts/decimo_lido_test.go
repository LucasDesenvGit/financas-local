package fgts

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"testing"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/decimoterceiro"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/emprego"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/ferias"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/holerite"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/testeapoio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

func fgtsOpt(valor string) *tipos.Decimal { d := v(valor); return &d }

// O FGTS do 13º vem do holerite do 13º lido do PDF (#766, ADR 0065), no lugar dos 8% estimados e nunca somado a eles; o
// mês cujo holerite lido traz o 13º junto já tem o FGTS dele e não ganha o do 13º de novo.
func TestFgtsDoDecimoLidoNaoContaDuasVezes(t *testing.T) {
	t.Parallel()
	casos := []struct {
		nome     string
		preparar func(t *testing.T, a ambienteDecimo)
		novembro string
		dezembro string
	}{
		// 5000 em 12 avos: 13º de 5000, a 1ª de 2500 (30/11). Cada mês: 8% de 5000 (400), mais 8% da parcela (200).
		{"sem PDF: a estimativa de sempre", func(*testing.T, ambienteDecimo) {}, "600.00", "600.00"},
		{"1ª parcela lida com o FGTS do PDF: troca os 200", func(t *testing.T, a ambienteDecimo) {
			a.gravarLido(decimoterceiro.Gravacao{Parcela: 1, Em: a.dia(2026, 11, 30), Liquido: v("2500.00"), Fgts: fgtsOpt("250.00")})
		}, "650.00", "600.00"},
		{"2ª parcela lida com o FGTS do PDF: troca os 200", func(t *testing.T, a ambienteDecimo) {
			a.gravarLido(decimoterceiro.Gravacao{Parcela: 2, Liquido: v("1100.00"), Inss: v("900.00"), Irrf: v("500.00"), Fgts: fgtsOpt("330.00")})
		}, "600.00", "730.00"},
		{"as duas lidas", func(t *testing.T, a ambienteDecimo) {
			a.gravarLido(decimoterceiro.Gravacao{Parcela: 1, Em: a.dia(2026, 11, 30), Liquido: v("2500.00"), Fgts: fgtsOpt("250.00")})
			a.gravarLido(decimoterceiro.Gravacao{Parcela: 2, Liquido: v("1100.00"), Inss: v("900.00"), Irrf: v("500.00"), Fgts: fgtsOpt("330.00")})
		}, "650.00", "730.00"},
		{"lidas sem o FGTS do PDF: segue a estimativa, sobre a 1ª que veio", func(t *testing.T, a ambienteDecimo) {
			a.gravarLido(decimoterceiro.Gravacao{Parcela: 1, Em: a.dia(2026, 11, 30), Liquido: v("2400.00")})
			a.gravarLido(decimoterceiro.Gravacao{Parcela: 2, Liquido: v("1100.00"), Inss: v("900.00"), Irrf: v("500.00")})
		}, "592.00", "608.00"}, // 8% de 2400 (192) em novembro; 8% do resto, 2600 (208), em dezembro
		{"dezembro com o 13º junto no holerite lido: o 13º não entra de novo", func(t *testing.T, a ambienteDecimo) {
			a.gravarLido(decimoterceiro.Gravacao{Parcela: 2, Liquido: v("1100.00"), Inss: v("900.00"), Irrf: v("500.00"), Fgts: fgtsOpt("330.00")})
			a.gravarHolerite(testeapoio.Dia(2026, 12, 1), "600.00", true)
		}, "600.00", "600.00"},
		{"dezembro lido sem o 13º dentro: o 13º entra", func(t *testing.T, a ambienteDecimo) {
			a.gravarHolerite(testeapoio.Dia(2026, 12, 1), "400.00", false)
		}, "600.00", "600.00"},
		{"novembro com o 13º junto: só a 1ª não entra", func(t *testing.T, a ambienteDecimo) {
			a.gravarHolerite(testeapoio.Dia(2026, 11, 1), "600.00", true)
		}, "600.00", "600.00"},
		{"novembro lido com o 13º junto e dezembro por estimativa", func(t *testing.T, a ambienteDecimo) {
			a.gravarHolerite(testeapoio.Dia(2026, 11, 1), "450.00", true)
		}, "450.00", "600.00"},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			t.Parallel()
			a := novoAmbienteDecimo(t)
			c.preparar(t, a)
			r, err := a.s.Obter(t.Context(), a.id, testeapoio.Dia(2026, 12, 1))
			if err != nil {
				t.Fatal(err)
			}
			depositos := map[string]string{}
			for _, m := range r.Meses {
				depositos[m.Mes.String()] = m.Deposito.Decimal().StringFixed(2)
			}
			if depositos["2026-11-01"] != c.novembro || depositos["2026-12-01"] != c.dezembro {
				t.Fatalf("novembro %s, dezembro %s; quer %s e %s", depositos["2026-11-01"], depositos["2026-12-01"], c.novembro, c.dezembro)
			}
		})
	}
}

type ambienteDecimo struct {
	t         *testing.T
	s         *Servico
	decimo    *decimoterceiro.Servico
	holerites *holerite.Servico
	id        int64
}

func novoAmbienteDecimo(t *testing.T) ambienteDecimo {
	t.Helper()
	db := testeapoio.NovoBancoVazio(t)
	rel := testeapoio.HojeEmBrasilia(2026, 12, 13)
	log := slog.New(slog.DiscardHandler)
	empregos := emprego.NovoServico(db, rel, log)
	holerites := holerite.NovoServico(db, empregos, rel, log)
	decimo := decimoterceiro.NovoServico(db, empregos, holerites, rel, log)
	s := NovoServico(db, empregos, holerites, decimo, ferias.NovoServico(db, empregos, holerites, rel, log), rel, log)
	m := http.NewServeMux()
	emprego.Registrar(m, empregos)
	var e emprego.Emprego
	r := testeapoio.Chamar(t, m, "POST", "/api/trabalho/empregos", `{"empregador":"E","admissao":"2026-01-01","salarioBruto":5000}`)
	r.ConferirStatus(t, http.StatusCreated)
	if err := json.Unmarshal(r.Corpo, &e); err != nil {
		t.Fatal(err)
	}
	return ambienteDecimo{t: t, s: s, decimo: decimo, holerites: holerites, id: e.Id}
}

func (a ambienteDecimo) dia(ano int, mes int, dia int) *tipos.Data {
	d := testeapoio.Dia(ano, time.Month(mes), dia)
	return &d
}

func (a ambienteDecimo) gravarLido(g decimoterceiro.Gravacao) {
	a.t.Helper()
	if _, _, err := a.decimo.GravarLido(a.t.Context(), a.id, 2026, g); err != nil {
		a.t.Fatal(err)
	}
}

// gravarHolerite grava o holerite lido do mês, com o FGTS dele, como o PDF faria (trazDecimo: ele traz o 13º junto).
func (a ambienteDecimo) gravarHolerite(mes tipos.Data, fgts string, trazDecimo bool) {
	a.t.Helper()
	c := holerite.Calculo{Mes: mes, Proventos: []holerite.Linha{}, Descontos: []holerite.Linha{}, FgtsDoMes: v(fgts), TrazDecimo: trazDecimo}
	if _, _, err := a.holerites.GravarLido(a.t.Context(), a.id, c); err != nil {
		a.t.Fatal(err)
	}
}
