package feriados

import (
	"fmt"
	"testing"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// Regra: a Páscoa sai do algoritmo gregoriano. As datas são as do calendário oficial (2026: 05/04; 2027: 28/03), os
// extremos (a mais cedo, 22/03, e a mais tarde, 25/04) e os séculos em que o algoritmo troca de correção.
func TestPascoa(t *testing.T) {
	t.Parallel()
	for ano, quer := range map[int]string{
		1818: "1818-03-22", 1943: "1943-04-25", 1961: "1961-04-02", 2000: "2000-04-23", 2019: "2019-04-21", 2020: "2020-04-12",
		2021: "2021-04-04", 2022: "2022-04-17", 2023: "2023-04-09", 2024: "2024-03-31", 2025: "2025-04-20", 2026: "2026-04-05",
		2027: "2027-03-28", 2028: "2028-04-16", 2029: "2029-04-01", 2030: "2030-04-21", 2038: "2038-04-25", 2100: "2100-03-28",
		// Os anos em que a correção do algoritmo (o "m") vale 1: 18/04 e 19/04, e não 25/04 e 26/04 como na conta de Gauss.
		1954: "1954-04-18", 1981: "1981-04-19", 2049: "2049-04-18", 2076: "2076-04-19",
		// Os de resto 0 na divisão por 19, onde um sinal trocado na conta daria dia errado.
		1995: "1995-04-16", 2014: "2014-04-20", 2033: "2033-04-17", 2052: "2052-04-21",
	} {
		if got := Pascoa(ano).String(); got != quer {
			t.Errorf("Páscoa de %d = %s; quer %s", ano, got, quer)
		}
	}
}

// Regra: os móveis saem da Páscoa (Carnaval 48 e 47 dias antes, Sexta-feira Santa 2 antes, Corpus Christi 60 depois) e
// vêm com os fixos, na ordem das datas.
func TestNacionaisDeVariosAnos(t *testing.T) {
	t.Parallel()
	casos := []struct {
		ano   int
		quer  []string // data e origem, na ordem
		movel []string // o nome dos móveis, na ordem
	}{
		{2026, []string{"2026-01-01 nacional", "2026-02-16 movel", "2026-02-17 movel", "2026-04-03 movel", "2026-04-21 nacional",
			"2026-05-01 nacional", "2026-06-04 movel", "2026-09-07 nacional", "2026-10-12 nacional", "2026-11-02 nacional",
			"2026-11-15 nacional", "2026-11-20 nacional", "2026-12-25 nacional"},
			[]string{"Segunda-feira de Carnaval", "Terça-feira de Carnaval", "Sexta-feira Santa", "Corpus Christi"}},
		{2027, []string{"2027-01-01 nacional", "2027-02-08 movel", "2027-02-09 movel", "2027-03-26 movel", "2027-04-21 nacional",
			"2027-05-01 nacional", "2027-05-27 movel", "2027-09-07 nacional", "2027-10-12 nacional", "2027-11-02 nacional",
			"2027-11-15 nacional", "2027-11-20 nacional", "2027-12-25 nacional"}, nil},
		// 2024 é bissexto e a Páscoa cai em março: o Carnaval vem em fevereiro, antes do dia 29.
		{2024, []string{"2024-01-01 nacional", "2024-02-12 movel", "2024-02-13 movel", "2024-03-29 movel", "2024-04-21 nacional",
			"2024-05-01 nacional", "2024-05-30 movel", "2024-09-07 nacional", "2024-10-12 nacional", "2024-11-02 nacional",
			"2024-11-15 nacional", "2024-11-20 nacional", "2024-12-25 nacional"}, nil},
	}
	for _, c := range casos {
		var got, nomes []string
		for _, f := range Nacionais(c.ano) {
			got = append(got, f.Data.String()+" "+f.Origem)
			if f.Origem == OrigemMovel {
				nomes = append(nomes, f.Nome)
			}
			if f.Nome == "" || f.Id != nil {
				t.Errorf("%d: feriado sem nome ou com id: %+v", c.ano, f)
			}
		}
		if fmt.Sprint(got) != fmt.Sprint(c.quer) {
			t.Errorf("%d:\n%v\nquer\n%v", c.ano, got, c.quer)
		}
		if c.movel != nil && fmt.Sprint(nomes) != fmt.Sprint(c.movel) {
			t.Errorf("%d: móveis %v; quer %v", c.ano, nomes, c.movel)
		}
	}
}

// Regra: o DSR do holerite conta só os nove fixos; os móveis e qualquer outro dia ficam de fora.
func TestNacionalFixo(t *testing.T) {
	t.Parallel()
	dia := func(texto string) tipos.Data {
		d, err := tipos.LerData(texto)
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	for _, d := range []string{"2026-01-01", "2026-04-21", "2026-05-01", "2026-09-07", "2026-10-12", "2026-11-02", "2026-11-15",
		"2026-11-20", "2026-12-25", "2030-12-25"} {
		if !NacionalFixo(dia(d)) {
			t.Errorf("%s devia ser feriado fixo", d)
		}
	}
	// Sexta-feira Santa, Carnaval, Corpus Christi e a Páscoa (que não é feriado) não são fixos.
	for _, d := range []string{"2026-04-03", "2026-02-16", "2026-06-04", "2026-04-05", "2026-01-02", "2026-12-24", "2026-11-14", "2026-04-20"} {
		if NacionalFixo(dia(d)) {
			t.Errorf("%s não é feriado fixo", d)
		}
	}
}
