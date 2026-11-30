// Pacote feriados são os feriados do módulo Trabalho (#850, ADR 0065): os nacionais de data fixa, os móveis pela Páscoa
// (Carnaval, Sexta-feira Santa e Corpus Christi) e os locais (estaduais e municipais) que a pessoa cadastra.
//
// Tudo é calculado no app, sem saída de rede. O DSR do holerite usa só os fixos (NacionalFixo); a recomendação das
// férias (pacote ferias), todos.
package feriados

import (
	"slices"
	"strings"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// Origem de um feriado: de onde ele veio.
const (
	OrigemNacional = "nacional" // data fixa, em lei
	OrigemMovel    = "movel"    // calculado pela Páscoa
	OrigemLocal    = "local"    // cadastrado pela pessoa
)

// Feriado é um dia de feriado do ano. Id só vem nos locais (é o do cadastro).
type Feriado struct {
	Data   tipos.Data `json:"data"`
	Nome   string     `json:"nome"`
	Origem string     `json:"origem"`
	Id     *int64     `json:"id"`
}

type fixo struct {
	mes  time.Month
	dia  int
	nome string
}

// fixos são os feriados nacionais de data fixa (Leis 662/1949, 6.802/1980, 10.607/2002 e 14.759/2023).
var fixos = []fixo{
	{time.January, 1, "Confraternização Universal"}, {time.April, 21, "Tiradentes"}, {time.May, 1, "Dia do Trabalho"},
	{time.September, 7, "Independência do Brasil"}, {time.October, 12, "Nossa Senhora Aparecida"}, {time.November, 2, "Finados"},
	{time.November, 15, "Proclamação da República"}, {time.November, 20, "Dia da Consciência Negra"}, {time.December, 25, "Natal"},
}

// NacionalFixo diz se o dia é um feriado nacional de data fixa: a base do DSR do holerite, que não conta os móveis.
func NacionalFixo(d tipos.Data) bool {
	return slices.ContainsFunc(fixos, func(f fixo) bool { return f.mes == d.Mes() && f.dia == d.Dia() })
}

// Pascoa é o domingo de Páscoa do ano, pelo calendário gregoriano (algoritmo de Meeus, Jones e Butcher).
func Pascoa(ano int) tipos.Data {
	a, b, c := ano%19, ano/100, ano%100
	d, e := b/4, b%4
	f := (b + 8) / 25
	g := (b - f + 1) / 3
	h := (19*a + b - d - g + 15) % 30
	i, k := c/4, c%4
	l := (32 + 2*e + 2*i - h - k) % 7
	m := (a + 11*h + 22*l) / 451
	mes := (h + l - 7*m + 114) / 31
	dia := (h+l-7*m+114)%31 + 1
	return tipos.NovaData(ano, time.Month(mes), dia)
}

// Nacionais são os feriados do ano que valem para todo o país, na ordem das datas: os fixos e os que a Páscoa move
// (Carnaval, na segunda e na terça; Sexta-feira Santa; Corpus Christi).
func Nacionais(ano int) []Feriado {
	var lista []Feriado
	for _, f := range fixos {
		lista = append(lista, Feriado{Data: tipos.NovaData(ano, f.mes, f.dia), Nome: f.nome, Origem: OrigemNacional})
	}
	pascoa := Pascoa(ano)
	for _, m := range []struct {
		dias int
		nome string
	}{{-48, "Segunda-feira de Carnaval"}, {-47, "Terça-feira de Carnaval"}, {-2, "Sexta-feira Santa"}, {60, "Corpus Christi"}} {
		lista = append(lista, Feriado{Data: pascoa.SomarDias(m.dias), Nome: m.nome, Origem: OrigemMovel})
	}
	ordenar(lista)
	return lista
}

// ordenar põe os feriados na ordem das datas; no mesmo dia, os nacionais, os móveis e os locais, e depois pelo nome.
func ordenar(lista []Feriado) {
	peso := map[string]int{OrigemNacional: 0, OrigemMovel: 1, OrigemLocal: 2}
	slices.SortFunc(lista, func(a, b Feriado) int {
		switch {
		case a.Data.Antes(b.Data):
			return -1
		case a.Data.Depois(b.Data):
			return 1
		case peso[a.Origem] != peso[b.Origem]:
			return peso[a.Origem] - peso[b.Origem]
		}
		return strings.Compare(a.Nome, b.Nome)
	})
}
