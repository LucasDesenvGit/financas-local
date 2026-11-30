package ferias

import (
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/emprego"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/feriados"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/testeapoio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// Dezembro de 2026: dia 1 é terça; 4 e 11 e 25 são sextas; 7, 14 e 21, segundas. 29/11 é domingo.
func dez(dia int) tipos.Data { return testeapoio.Dia(2026, time.December, dia) }

func feriadoNaSexta() []feriados.Feriado {
	return []feriados.Feriado{{Data: dez(4), Nome: "Feriado de teste", Origem: feriados.OrigemLocal}}
}

// periodoLivre é um período com 30 dias de saldo, e o concessivo longe: só o que o teste muda limita as datas.
func periodoLivre() PeriodoComFerias {
	return PeriodoComFerias{Periodo: Periodo{Inicio: testeapoio.Dia(2025, time.March, 11), Fim: testeapoio.Dia(2026, time.March, 10),
		FimConcessivo: testeapoio.Dia(2028, time.March, 10), Completo: true}, DiasDireito: 30, Saldo: 30}
}

func inicios(l []Janela) string {
	var s []string
	for _, j := range l {
		s = append(s, j.Inicio.String()[5:])
	}
	return fmt.Sprint(s)
}

func tamanhos(r Recomendacao) []int {
	var n []int
	for _, t := range r.Tamanhos {
		n = append(n, t.Dias)
	}
	return n
}

// Regra (critério da #850): com feriado na sexta, 10 dias de férias a partir da segunda seguinte emendam a sexta, o
// sábado e o domingo: a folga é de 13 e o ganho, 3 (art. 134, § 3º: a janela que começa na sexta anterior ao descanso,
// ou nos 2 dias antes do feriado, é recusada).
func TestJanelaComFeriadoNaSexta(t *testing.T) {
	t.Parallel()
	c := NovoCalendario(emprego.SemanaSegundaASexta, feriadoNaSexta(), nil)
	j, ok := c.janela(dez(7), 10)
	if !ok || j.Ganho != 3 || j.FolgaTotal != 13 || j.Dias != 10 || j.Fim.String() != "2026-12-16" ||
		j.FolgaInicio.String() != "2026-12-04" || j.FolgaFim.String() != "2026-12-16" ||
		len(j.Feriados) != 1 || j.Feriados[0].Nome != "Feriado de teste" {
		t.Fatalf("segunda 7/12 = %+v, %v", j, ok)
	}
	// Recusadas pela regra dos 2 dias antes: quarta (2 dias antes do feriado), quinta (1 dia antes), a própria sexta do
	// feriado, o sábado e o domingo (folga), e a sexta anterior ao fim de semana (11/12).
	for _, n := range []int{2, 3, 4, 5, 6, 11, 12, 13} {
		if _, ok := c.janela(dez(n), 10); ok {
			t.Errorf("a janela que começa em %d/12 devia ser recusada", n)
		}
	}
	// Terça 8/12: a regra deixa, mas não dá folga nenhuma (nem antes, nem depois): não é recomendação.
	if j, ok := c.janela(dez(8), 10); ok {
		t.Errorf("terça 8/12 sem ganho: %+v", j)
	}
	// A recomendação põe a segunda 7/12 no topo: o ganho 3 é o maior para 10 dias.
	r := Recomendar(c, periodoLivre(), dez(1), nil, 10)
	if len(r.Tamanhos) != 1 || r.Tamanhos[0].Dias != 10 || r.Tamanhos[0].Janelas[0].Inicio.String() != "2026-12-07" ||
		r.Tamanhos[0].Janelas[0].Ganho != 3 {
		t.Fatalf("recomendação = %+v", r.Tamanhos)
	}
}

// Regra: a semana de segunda a sábado muda a folga contada: o sábado é dia de trabalho, e só o domingo é folga.
func TestSemanaDeSegundaASabadoMudaAFolga(t *testing.T) {
	t.Parallel()
	semFeriado := func(semana int64) Calendario { return NovoCalendario(semana, nil, nil) }

	// Segunda 7/12 com 12 dias acaba na sexta 18/12. Segunda a sexta: sábado e domingo antes e depois (ganho 4). Segunda a
	// sábado: só o domingo antes; o sábado depois é dia de trabalho (ganho 1).
	j5, _ := semFeriado(emprego.SemanaSegundaASexta).janela(dez(7), 12)
	j6, _ := semFeriado(emprego.SemanaSegundaASabado).janela(dez(7), 12)
	if j5.Ganho != 4 || j5.FolgaTotal != 16 || j6.Ganho != 1 || j6.FolgaTotal != 13 || j6.FolgaInicio.String() != "2026-12-06" ||
		j6.FolgaFim.String() != "2026-12-18" {
		t.Errorf("5 dias: %+v; 6 dias: %+v", j5, j6)
	}
	// Com o feriado na sexta e a semana de 6 dias, o sábado interrompe a folga: de 3 dias a 1 (só o domingo).
	j, ok := NovoCalendario(emprego.SemanaSegundaASabado, feriadoNaSexta(), nil).janela(dez(7), 10)
	if !ok || j.Ganho != 1 || len(j.Feriados) != 0 {
		t.Errorf("feriado na sexta, semana de 6 dias: %+v, %v", j, ok)
	}
	// O começo: quinta 10/12 (o sábado dois dias depois) é recusada na semana de 5 dias e aceita na de 6; sexta é recusada nas duas.
	if _, ok := semFeriado(emprego.SemanaSegundaASexta).podeComecarEm(dez(10)); ok {
		t.Error("quinta, semana de 5 dias, devia ser recusada")
	}
	if _, ok := semFeriado(emprego.SemanaSegundaASabado).podeComecarEm(dez(10)); !ok {
		t.Error("quinta, semana de 6 dias, devia ser aceita")
	}
	if _, ok := semFeriado(emprego.SemanaSegundaASabado).podeComecarEm(dez(11)); ok {
		t.Error("sexta, semana de 6 dias, devia ser recusada (o domingo vem 2 dias depois)")
	}
	// Quarta 9/12: aceita nas duas (sexta e sábado não são folga na de 6; na de 5, o sábado é o 3º dia depois).
	if _, ok := semFeriado(emprego.SemanaSegundaASexta).podeComecarEm(dez(9)); !ok {
		t.Error("quarta, semana de 5 dias, devia ser aceita")
	}
	// Feriado no sábado, semana de 6 dias: é folga (e a sexta, 1 dia antes, não pode começar).
	sab := []feriados.Feriado{{Data: dez(12), Nome: "Sábado", Origem: feriados.OrigemLocal}}
	if _, ok := NovoCalendario(emprego.SemanaSegundaASabado, sab, nil).podeComecarEm(dez(11)); ok {
		t.Error("sexta antes de feriado no sábado devia ser recusada")
	}
	if !NovoCalendario(emprego.SemanaSegundaASabado, sab, nil).folga(dez(12)) {
		t.Error("feriado no sábado da semana de 6 dias é folga")
	}
	if NovoCalendario(emprego.SemanaSegundaASabado, nil, nil).folga(dez(12)) {
		t.Error("sábado da semana de 6 dias sem feriado não é folga")
	}
	if !NovoCalendario(emprego.SemanaSegundaASexta, nil, nil).folga(dez(12)) || !NovoCalendario(emprego.SemanaSegundaASexta, nil, nil).folga(dez(13)) ||
		NovoCalendario(emprego.SemanaSegundaASexta, nil, nil).folga(dez(14)) {
		t.Error("na semana de 5 dias, sábado e domingo são folga e segunda não")
	}
}

// podeComecarEm é só para o teste ler melhor: o podeComecar com o "ok" do segundo valor.
func (c Calendario) podeComecarEm(d tipos.Data) (tipos.Data, bool) { return d, c.podeComecar(d) }

// Regra: os tamanhos são os que cabem no saldo e na regra das frações com as já agendadas (ValidarFracoes).
func TestTamanhosRespeitamOSaldoEAsFracoes(t *testing.T) {
	t.Parallel()
	c := NovoCalendario(emprego.SemanaSegundaASexta, nil, nil)
	hoje := dez(1)
	casos := []struct {
		nome       string
		existentes []int
		saldo      int
		quer       []int
	}{
		{"nada agendado: de 5 ao saldo", nil, 30, seq(5, 30)},
		{"já tem 14 dias: o resto vai de 5 ao que sobra", []int{14}, 16, seq(5, 16)},
		{"já tem 10 dias: sobram 20; ou 5 e 6 (deixam 14 ou mais) ou 14 em diante", []int{10}, 20, append(seq(5, 6), seq(14, 20)...)},
		{"duas de 5 dias: a terceira é a de 14 ou mais", []int{5, 5}, 20, seq(14, 20)},
		{"três frações: nada cabe", []int{5, 5, 5}, 15, nil},
		{"saldo menor que 5", []int{14, 11}, 4, nil},
		{"sem saldo", []int{30}, 0, nil},
	}
	for _, k := range casos {
		p := periodoLivre()
		p.Saldo = k.saldo
		p.Agendamentos = nil
		for _, d := range k.existentes {
			p.Agendamentos = append(p.Agendamentos, Agendamento{Dias: d})
		}
		if got := tamanhos(Recomendar(c, p, hoje, nil, 0)); !slices.Equal(got, k.quer) {
			t.Errorf("%s: tamanhos %v; quer %v", k.nome, got, k.quer)
		}
	}
	// A venda já feita (10 dias) sai do que sobra: com 20 de saldo, 7 a 13 dias deixariam menos de 14 para a outra fração.
	p := periodoLivre()
	p.DiasVendidos, p.Saldo = 10, 20
	if got := tamanhos(Recomendar(c, p, hoje, nil, 0)); !slices.Equal(got, append(seq(5, 6), seq(14, 20)...)) {
		t.Errorf("com 10 vendidos: %v", got)
	}
	// Direito de 12 dias (24 a 32 faltas): só o bloco inteiro; 5 a 11 deixariam uma fração menor que 14.
	p = periodoLivre()
	p.DiasDireito, p.Saldo = 12, 12
	if got := tamanhos(Recomendar(c, p, hoje, nil, 0)); !slices.Equal(got, []int{12}) {
		t.Errorf("direito de 12: %v", got)
	}
	// O filtro de tamanho: só o pedido, e só se for um dos que cabem.
	p = periodoLivre()
	if got := tamanhos(Recomendar(c, p, hoje, nil, 14)); !slices.Equal(got, []int{14}) {
		t.Errorf("?dias=14: %v", got)
	}
	p.Saldo = 10
	if got := tamanhos(Recomendar(c, p, hoje, nil, 14)); got != nil {
		t.Errorf("14 dias com saldo de 10: %v", got)
	}
}

func seq(de, ate int) []int {
	var s []int
	for i := de; i <= ate; i++ {
		s = append(s, i)
	}
	return s
}

// Regra: as datas ficam de amanhã em diante, depois do fim do aquisitivo, dentro do concessivo e antes da saída; e as
// frações já agendadas não se cruzam.
func TestDatasDaRecomendacao(t *testing.T) {
	t.Parallel()
	c := NovoCalendario(emprego.SemanaSegundaASexta, feriadoNaSexta(), nil)
	// Os limites, com 10 dias a partir da segunda 7/12 (acaba em quarta 16/12, ganho 3).
	casos := []struct {
		nome          string
		hoje          tipos.Data
		fim           tipos.Data
		fimConcessivo tipos.Data
		saida         *tipos.Data
		tem           bool
	}{
		{"hoje é domingo: amanhã, a segunda, serve", dez(6), dez(1), dez(16), nil, true},
		{"hoje é a segunda: começar hoje não vale", dez(7), dez(1), dez(31), nil, false},
		{"o aquisitivo acaba no domingo: a segunda é o primeiro dia", dez(1), dez(6), dez(16), nil, true},
		{"o aquisitivo acaba na própria segunda: começa depois dele", dez(1), dez(7), dez(16), nil, false},
		{"acaba no último dia do concessivo", dez(1), dez(1), dez(16), nil, true},
		{"passa um dia do concessivo", dez(1), dez(1), dez(15), nil, false},
		{"saída no último dia das férias", dez(1), dez(1), dez(31), &[]tipos.Data{dez(16)}[0], true},
		{"saída um dia antes", dez(1), dez(1), dez(31), &[]tipos.Data{dez(15)}[0], false},
		{"concessivo antes da saída: vale o concessivo", dez(1), dez(1), dez(15), &[]tipos.Data{dez(20)}[0], false},
	}
	for _, k := range casos {
		p := periodoLivre()
		p.Fim, p.FimConcessivo = k.fim, k.fimConcessivo
		// Só o 7/12 interessa: o tamanho de 10 dias, e a janela dele começando ali.
		tem := false
		for _, tam := range Recomendar(c, p, k.hoje, k.saida, 10).Tamanhos {
			for _, j := range tam.Janelas {
				if j.Inicio.Igual(dez(7)) {
					tem = true
				}
				if !j.Inicio.Depois(k.hoje) || !j.Inicio.Depois(k.fim) || j.Fim.Depois(k.fimConcessivo) ||
					(k.saida != nil && j.Fim.Depois(*k.saida)) {
					t.Errorf("%s: janela fora dos limites: %+v", k.nome, j)
				}
			}
		}
		if tem != k.tem {
			t.Errorf("%s: janela de 7/12 = %v; quer %v", k.nome, tem, k.tem)
		}
	}

	// As agendadas: não cruzam (nem um dia), e a folga de antes e de depois para nelas (aqueles dias já são férias).
	agendadas := []Intervalo{{dez(14), dez(20)}} // segunda a domingo
	c = NovoCalendario(emprego.SemanaSegundaASexta, nil, agendadas)
	if _, ok := c.janela(dez(7), 7); !ok { // acaba na domingo 13/12: não cruza (sábado e domingo antes: ganho)
		t.Error("a janela que acaba um dia antes da agendada devia servir")
	}
	if _, ok := c.janela(dez(8), 7); ok { // 8 a 14/12 cruza no dia 14
		t.Error("a janela que cruza no último dia devia ser recusada")
	}
	if _, ok := c.janela(dez(21), 10); ok { // começa no dia seguinte à agendada: o domingo 20 já é férias, não folga
		t.Error("a janela depois da agendada não ganha o domingo que já é férias")
	}
	if j, ok := NovoCalendario(emprego.SemanaSegundaASexta, nil, nil).janela(dez(21), 10); !ok || j.Ganho != 2 {
		t.Errorf("sem a agendada, o sábado e o domingo contam: %+v", j)
	}
	if _, ok := c.janela(dez(9), 10); ok { // 9 a 18/12 cruza pelo começo da agendada
		t.Error("a janela que cobre o começo da agendada devia ser recusada")
	}
	if _, ok := c.janela(dez(15), 3); ok { // dentro da agendada
		t.Error("a janela dentro da agendada devia ser recusada")
	}
	// O mesmo no fim: a folga depois das férias para na agendada. Agendada de segunda 21 a domingo 27/12; janela de 12/12
	// a 20/12 não existe (começa no sábado), então a de segunda 7/12 com 12 dias (acaba sexta 18/12): sábado e domingo
	// depois são folga, e a segunda 21 já é a agendada.
	c = NovoCalendario(emprego.SemanaSegundaASexta, nil, []Intervalo{{dez(19), dez(20)}})
	if j, ok := c.janela(dez(7), 12); !ok || j.Ganho != 2 { // só o sábado e o domingo de antes; o de depois já é férias
		t.Errorf("a folga depois para na agendada: %+v, %v", j, ok)
	}
}

// Regra: as melhores janelas de cada tamanho vêm do maior ganho para o menor e, no empate, da data mais cedo, sem
// sobreposição e até o limite.
func TestOrdemELimiteDasJanelas(t *testing.T) {
	t.Parallel()
	c := NovoCalendario(emprego.SemanaSegundaASexta, nil, nil)
	// Hoje é domingo 29/11. 12 dias de segunda a sexta (da outra semana) ganham 4: o fim de semana antes e o depois.
	r := Recomendar(c, periodoLivre(), testeapoio.Dia(2026, time.November, 29), nil, 12)
	janelas := r.Tamanhos[0].Janelas
	if len(janelas) != limiteDeJanelas {
		t.Fatalf("%d janelas; quer %d", len(janelas), limiteDeJanelas)
	}
	// Todas de ganho 4, a primeira em segunda 30/11 (amanhã) e as outras de 14 em 14 dias: a de 7/12 cruza com a primeira.
	quer := "[11-30 12-14 12-28 01-11 01-25 02-08 02-22 03-08 03-22 04-05]"
	if got := inicios(janelas); got != quer {
		t.Errorf("inícios %s; quer %s", got, quer)
	}
	for i, j := range janelas {
		if j.Ganho != 4 || j.FolgaTotal != 16 || j.Dias != 12 {
			t.Errorf("janela %d: %+v", i, j)
		}
	}
	// Com 3 dias de férias a menos... o ganho muda e a ordem segue: de ganho 3 para 2, a data mais cedo no empate. Com
	// feriado na sexta 4/12 e 10 dias, a de 7/12 (ganho 3) vem antes das de ganho 2.
	c = NovoCalendario(emprego.SemanaSegundaASexta, feriadoNaSexta(), nil)
	janelas = Recomendar(c, periodoLivre(), testeapoio.Dia(2026, time.November, 29), nil, 10).Tamanhos[0].Janelas
	for i := 1; i < len(janelas); i++ {
		a, b := janelas[i-1], janelas[i]
		if a.Ganho < b.Ganho || (a.Ganho == b.Ganho && !a.Inicio.Antes(b.Inicio)) {
			t.Errorf("fora de ordem: %+v antes de %+v", a, b)
		}
	}
	if janelas[0].Inicio.String() != "2026-12-07" || janelas[0].Ganho != 3 || janelas[1].Ganho != 2 {
		t.Errorf("início da lista: %+v e %+v", janelas[0], janelas[1])
	}
	// Sem sobreposição: nenhuma começa antes de a anterior (por data) acabar... a ordem é por ganho, então confere par a par.
	for i := range janelas {
		for k := i + 1; k < len(janelas); k++ {
			if (Intervalo{janelas[i].Inicio, janelas[i].Fim}).cruza(Intervalo{janelas[k].Inicio, janelas[k].Fim}) {
				t.Errorf("janelas que se cruzam: %+v e %+v", janelas[i], janelas[k])
			}
		}
	}
	// Só entram janelas com ganho: um período de poucos dias sem fim de semana ou feriado dentro do limite fica vazio.
	p := periodoLivre()
	p.Fim, p.FimConcessivo = dez(7), dez(9) // terça 8/12 a quarta 9/12
	if got := Recomendar(c, p, dez(1), nil, 0); len(got.Tamanhos) != 0 || got.Tamanhos == nil {
		t.Errorf("sem data possível: %+v", got.Tamanhos)
	}
}

// Regra: o feriado entra na janela se cai na folga de antes ou de depois das férias, na ordem dos dias; o que cai dentro
// das férias não conta.
func TestFeriadosDaJanela(t *testing.T) {
	t.Parallel()
	lista := []feriados.Feriado{
		{Data: dez(3), Nome: "Quinta antes", Origem: feriados.OrigemNacional},
		{Data: dez(4), Nome: "Sexta antes", Origem: feriados.OrigemMovel},
		{Data: dez(4), Nome: "Outro na sexta", Origem: feriados.OrigemLocal},
		{Data: dez(10), Nome: "Dentro", Origem: feriados.OrigemNacional},
		{Data: dez(21), Nome: "Depois", Origem: feriados.OrigemNacional},
	}
	// Segunda 7/12 com 12 dias acaba na sexta 18/12. Antes: domingo, sábado, a sexta 4 e a quinta 3 (feriados). Depois: sábado,
	// domingo e a segunda 21 (feriado). Ganho 4 + 3.
	j, ok := NovoCalendario(emprego.SemanaSegundaASexta, lista, nil).janela(dez(7), 12)
	if !ok || j.FolgaInicio.String() != "2026-12-03" || j.FolgaFim.String() != "2026-12-21" || j.Ganho != 7 || j.FolgaTotal != 19 {
		t.Fatalf("janela = %+v", j)
	}
	var nomes []string
	for _, f := range j.Feriados {
		nomes = append(nomes, f.Nome)
	}
	if fmt.Sprint(nomes) != "[Quinta antes Sexta antes Outro na sexta Depois]" { // o "Dentro" (10/12) não entra
		t.Errorf("feriados da janela = %v", nomes)
	}
	// Só o feriado de depois, num calendário sem o fim de semana de antes (começa na terça): terça 15 a sexta 18/12 não tem
	// folga antes, e a de depois é sábado, domingo e a segunda 21.
	j, ok = NovoCalendario(emprego.SemanaSegundaASexta, lista[4:], nil).janela(dez(15), 4)
	if !ok || j.Ganho != 3 || len(j.Feriados) != 1 || j.Feriados[0].Nome != "Depois" || j.FolgaInicio.String() != "2026-12-15" {
		t.Errorf("só o feriado de depois: %+v, %v", j, ok)
	}
	// O feriado no último dia das férias (sexta 18/12) está dentro delas: a folga de depois começa no sábado, e ele não entra.
	ultimo := []feriados.Feriado{{Data: dez(18), Nome: "Último dia", Origem: feriados.OrigemLocal}}
	j, ok = NovoCalendario(emprego.SemanaSegundaASexta, ultimo, nil).janela(dez(7), 12)
	if !ok || j.Ganho != 4 || len(j.Feriados) != 0 {
		t.Errorf("feriado no último dia das férias: %+v, %v", j, ok)
	}
	// O feriado que cai num dia de descanso não dá folga a mais, e não entra na lista: no domingo 06/12 e no sábado 05/12 da
	// semana de 5 dias, o ganho segue 4; na semana de 6 dias, o sábado é dia de trabalho, e o feriado nele conta.
	fimDeSemana := []feriados.Feriado{{Data: dez(5), Nome: "Sábado", Origem: feriados.OrigemLocal}, {Data: dez(6), Nome: "Domingo", Origem: feriados.OrigemLocal}}
	j, ok = NovoCalendario(emprego.SemanaSegundaASexta, fimDeSemana, nil).janela(dez(7), 12)
	if !ok || j.Ganho != 4 || len(j.Feriados) != 0 {
		t.Errorf("feriados no fim de semana, semana de 5 dias: %+v, %v", j, ok)
	}
	j, ok = NovoCalendario(emprego.SemanaSegundaASabado, fimDeSemana, nil).janela(dez(7), 12)
	if !ok || j.Ganho != 2 || len(j.Feriados) != 1 || j.Feriados[0].Nome != "Sábado" {
		t.Errorf("feriados no fim de semana, semana de 6 dias: %+v, %v", j, ok)
	}
	// Sem feriado em volta, a lista é vazia (e não nula, para o JSON ser []).
	j, ok = NovoCalendario(emprego.SemanaSegundaASexta, nil, nil).janela(dez(14), 5)
	if !ok || j.Feriados == nil || len(j.Feriados) != 0 || j.Ganho != 4 {
		t.Errorf("sem feriado: %+v, %v", j, ok)
	}
}
