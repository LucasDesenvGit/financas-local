package ferias

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/emprego"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/feriados"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/holerite"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/testeapoio"
)

func servicoDeRecomendacoes(t *testing.T) func(metodo, caminho, corpo string) testeapoio.Resposta {
	t.Helper()
	db := testeapoio.NovoBancoVazio(t)
	rel := testeapoio.HojeEmBrasilia(2026, 11, 13) // sexta
	log := slog.New(slog.DiscardHandler)
	empregos := emprego.NovoServico(db, rel, log)
	holerites := holerite.NovoServico(db, empregos, rel, log)
	m := http.NewServeMux()
	emprego.Registrar(m, empregos)
	feriados.Registrar(m, feriados.NovoServico(db, rel, log))
	Registrar(m, NovoServico(db, empregos, holerites, rel, log))
	return func(metodo, caminho, corpo string) testeapoio.Resposta {
		return testeapoio.Chamar(t, m, metodo, caminho, corpo)
	}
}

func recomendacoes(t *testing.T, r testeapoio.Resposta) []Recomendacao {
	t.Helper()
	r.ConferirStatus(t, http.StatusOK)
	var l []Recomendacao
	if err := json.Unmarshal(r.Corpo, &l); err != nil {
		t.Fatalf("%s: %v", r.Corpo, err)
	}
	return l
}

// Regra: a rota devolve, por período com saldo, os tamanhos e as janelas (o formato que a tela usa).
func TestRecomendacoesPeloFormatoDaApi(t *testing.T) {
	t.Parallel()
	chamar := servicoDeRecomendacoes(t)
	// Admitido em 17/11/2025 e saindo em 31/12/2026: o aquisitivo acaba em 16/11/2026, e as férias de 30 dias cabem de 17/11
	// a 31/12. A melhor começa na segunda 23/11, depois do feriado de sexta 20/11 (Consciência Negra): sexta, sábado e
	// domingo de folga, ganho 3. As outras janelas de 30 dias cruzam com essa.
	chamar("POST", "/api/trabalho/empregos", `{"empregador":"E","admissao":"2025-11-17","saida":"2026-12-31","salarioBruto":6000}`).
		ConferirStatus(t, http.StatusCreated)
	r := chamar("GET", "/api/trabalho/empregos/1/ferias/recomendacoes?dias=30", "")
	r.ConferirStatus(t, http.StatusOK)
	r.ConferirJSON(t, `[{"periodoInicio":"2025-11-17","fim":"2026-11-16","fimConcessivo":"2027-11-16","saldo":30,"tamanhos":[
		{"dias":30,"janelas":[{"inicio":"2026-11-23","fim":"2026-12-22","dias":30,"folgaInicio":"2026-11-20","folgaFim":"2026-12-22",
		"folgaTotal":33,"ganho":3,"feriados":[{"data":"2026-11-20","nome":"Dia da Consciência Negra","origem":"nacional","id":null}]}]}]}]`)
}

// Regra: a recomendação junta os feriados móveis e os locais, respeita o saldo e as férias já agendadas, e a semana de
// trabalho do emprego muda a folga (critérios da #850).
func TestRecomendacoesPeloEmprego(t *testing.T) {
	t.Parallel()
	chamar := servicoDeRecomendacoes(t)
	chamar("POST", "/api/trabalho/empregos", `{"empregador":"E","admissao":"2024-03-11","salarioBruto":6000}`).ConferirStatus(t, http.StatusCreated)
	rec := "/api/trabalho/empregos/1/ferias/recomendacoes"
	resumo := func(j Janela) string { return fmt.Sprintf("%s a %s ganho %d", j.Inicio, j.Fim, j.Ganho) }

	// Hoje é 13/11/2026. O 1º período venceu em 10/03/2026 (nada a recomendar); o 2º tem concessivo até 10/03/2027; o 3º ainda
	// está em aquisição (acaba em 10/03/2027) e as férias dele vão de 11/03/2027 a 10/03/2028.
	l := recomendacoes(t, chamar("GET", rec+"?dias=14", ""))
	if len(l) != 3 || len(l[0].Tamanhos) != 0 || l[0].Tamanhos == nil || len(l[1].Tamanhos) != 1 || len(l[2].Tamanhos) != 1 {
		t.Fatalf("períodos = %+v", l)
	}
	p1, p2 := l[1].Tamanhos[0].Janelas, l[2].Tamanhos[0].Janelas
	// Carnaval de 2027 (8 e 9/02, pela Páscoa de 28/03): 25/01 a 07/02 (segunda a domingo) pega o fim de semana de antes e o
	// Carnaval de depois, ganho 4; 10/02 a 23/02 (quarta) pega o Carnaval e o fim de semana de antes, também 4. A de
	// 23/11/2026 pega a Consciência Negra na sexta (ganho 3).
	if len(p1) != 6 || resumo(p1[0]) != "2027-01-25 a 2027-02-07 ganho 4" || resumo(p1[1]) != "2027-02-10 a 2027-02-23 ganho 4" ||
		resumo(p1[2]) != "2026-11-23 a 2026-12-06 ganho 3" || resumo(p1[3]) != "2026-12-28 a 2027-01-10 ganho 3" {
		t.Errorf("período 2: %d janelas, as primeiras %v", len(p1), p1)
	}
	if len(p2) != 10 || resumo(p2[0]) != "2028-02-14 a 2028-02-27 ganho 4" || resumo(p2[1]) != "2027-03-29 a 2027-04-11 ganho 3" {
		t.Errorf("período 3: %d janelas, as primeiras %v", len(p2), p2)
	}
	// Nenhuma janela passa do concessivo (10/03/2027) nem começa antes de amanhã (14/11/2026).
	for _, j := range p1 {
		if j.Fim.Depois(l[1].FimConcessivo) || !j.Inicio.Depois(testeapoio.Dia(2026, time.November, 13)) {
			t.Errorf("janela fora do concessivo: %+v", j)
		}
	}

	// Feriado local: o aniversário da cidade na sexta 04/12/2026 faz a janela de 14 dias da segunda 07/12 ganhar 3 (sexta,
	// sábado e domingo), e não mais 2.
	chamar("POST", "/api/trabalho/feriados/locais", `{"data":"2026-12-04","nome":"Aniversário da cidade","repeteTodoAno":true}`).
		ConferirStatus(t, http.StatusCreated)
	p1 = recomendacoes(t, chamar("GET", rec+"?dias=14", ""))[1].Tamanhos[0].Janelas
	i := slices.IndexFunc(p1, func(j Janela) bool { return j.Inicio.String() == "2026-12-07" })
	if i < 0 || p1[i].Ganho != 3 || len(p1[i].Feriados) != 1 || p1[i].Feriados[0].Nome != "Aniversário da cidade" ||
		p1[i].Feriados[0].Origem != feriados.OrigemLocal || p1[i].Feriados[0].Id == nil {
		t.Errorf("com o feriado local: %+v", p1)
	}

	// A semana de segunda a sábado (pelo PUT do emprego): o sábado vira dia de trabalho e o ganho cai.
	chamar("PUT", "/api/trabalho/empregos/1", `{"empregador":"E","admissao":"2024-03-11","semanaDeTrabalho":6}`).ConferirStatus(t, http.StatusOK)
	p1 = recomendacoes(t, chamar("GET", rec+"?dias=14", ""))[1].Tamanhos[0].Janelas
	if resumo(p1[0]) != "2027-01-25 a 2027-02-07 ganho 3" || resumo(p1[1]) != "2027-02-10 a 2027-02-23 ganho 3" {
		t.Errorf("semana de 6 dias: %v", p1)
	}
	// O PUT sem o campo não desfaz a escolha; com 5, volta ao padrão.
	chamar("PUT", "/api/trabalho/empregos/1", `{"empregador":"E","admissao":"2024-03-11"}`).ConferirStatus(t, http.StatusOK)
	if p1 = recomendacoes(t, chamar("GET", rec+"?dias=14", ""))[1].Tamanhos[0].Janelas; resumo(p1[0]) != "2027-01-25 a 2027-02-07 ganho 3" {
		t.Errorf("a semana voltou ao padrão: %v", p1)
	}
	chamar("PUT", "/api/trabalho/empregos/1", `{"empregador":"E","admissao":"2024-03-11","semanaDeTrabalho":5}`).ConferirStatus(t, http.StatusOK)

	// As férias agendadas: 25/01 a 07/02 de 2027 (14 dias) ficam marcadas, o saldo cai para 16, e a recomendação não cruza
	// com elas nem oferece mais que o saldo.
	chamar("POST", "/api/trabalho/empregos/1/ferias", `{"periodoInicio":"2025-03-11","inicio":"2027-01-25","dias":14}`).ConferirStatus(t, http.StatusOK)
	l = recomendacoes(t, chamar("GET", rec+"?dias=14", ""))
	// A de 10/02 a 23/02 já não ganha o fim de semana de 06 e 07/02: o domingo 07/02 é o último dia das férias agendadas, e
	// aqueles dias são férias, não folga a mais. Sobra o Carnaval (ganho 2), e a de 23/11 passa a ser a primeira.
	if l[1].Saldo != 16 || l[1].Tamanhos[0].Janelas[0].Inicio.String() != "2026-11-23" {
		t.Errorf("depois de agendar: %+v", l[1])
	}
	if i := slices.IndexFunc(l[1].Tamanhos[0].Janelas, func(j Janela) bool { return j.Inicio.String() == "2027-02-10" }); i < 0 ||
		l[1].Tamanhos[0].Janelas[i].Ganho != 2 {
		t.Errorf("a janela depois da agendada: %+v", l[1].Tamanhos[0].Janelas)
	}
	for _, j := range l[1].Tamanhos[0].Janelas {
		if (Intervalo{j.Inicio, j.Fim}).cruza(Intervalo{testeapoio.Dia(2027, time.January, 25), testeapoio.Dia(2027, time.February, 7)}) {
			t.Errorf("cruza com as férias agendadas: %+v", j)
		}
	}
	l = recomendacoes(t, chamar("GET", rec+"?dias=17", "")) // o saldo do 2º período é 16
	if len(l[1].Tamanhos) != 0 || len(l[2].Tamanhos) != 1 {
		t.Errorf("17 dias: %+v", l)
	}
	// Sem saldo, o período sai da lista: mais 16 dias agendados fecham os 30 do 2º período.
	chamar("POST", "/api/trabalho/empregos/1/ferias", `{"periodoInicio":"2025-03-11","inicio":"2027-02-15","dias":16}`).ConferirStatus(t, http.StatusOK)
	if l = recomendacoes(t, chamar("GET", rec, "")); len(l) != 2 || l[0].PeriodoInicio.String() != "2024-03-11" || l[1].PeriodoInicio.String() != "2026-03-11" {
		t.Errorf("períodos sem saldo ficaram na lista: %+v", l)
	}
	chamar("DELETE", "/api/trabalho/empregos/1/ferias/2", "").ConferirStatus(t, http.StatusOK)
	// Sem filtro, os tamanhos vão de 5 ao saldo, em ordem.
	l = recomendacoes(t, chamar("GET", rec, ""))
	var dias []int
	for _, tam := range l[1].Tamanhos {
		dias = append(dias, tam.Dias)
	}
	if !slices.Equal(dias, seq(5, 16)) {
		t.Errorf("tamanhos sem filtro: %v", dias)
	}
}

// Regra: o pedido inválido e o emprego que não tem férias são recusados com a mensagem.
func TestRecomendacoesRecusadas(t *testing.T) {
	t.Parallel()
	chamar := servicoDeRecomendacoes(t)
	chamar("POST", "/api/trabalho/empregos", `{"empregador":"E","admissao":"2024-03-11","salarioBruto":6000}`).ConferirStatus(t, http.StatusCreated)
	chamar("POST", "/api/trabalho/empregos", `{"empregador":"Estágio","admissao":"2024-03-11","regime":2,"salarioBruto":1500}`).ConferirStatus(t, http.StatusCreated)
	for _, dias := range []string{"4", "31", "x", "", "0", "-5", "99999999999"} {
		r := chamar("GET", "/api/trabalho/empregos/1/ferias/recomendacoes?dias="+dias, "")
		r.ConferirStatus(t, http.StatusBadRequest)
		r.ConferirJSON(t, fmt.Sprintf(`{"mensagem":%q}`, MensagemRecomendar))
	}
	for _, dias := range []string{"5", "30"} { // os limites valem
		chamar("GET", "/api/trabalho/empregos/1/ferias/recomendacoes?dias="+dias, "").ConferirStatus(t, http.StatusOK)
	}
	chamar("GET", "/api/trabalho/empregos/99/ferias/recomendacoes", "").ConferirStatus(t, http.StatusNotFound)
	r := chamar("GET", "/api/trabalho/empregos/2/ferias/recomendacoes", "")
	r.ConferirStatus(t, http.StatusBadRequest)
	r.ConferirJSON(t, fmt.Sprintf(`{"mensagem":%q}`, MensagemSemFerias))
}
