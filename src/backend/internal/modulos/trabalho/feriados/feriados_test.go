package feriados

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"testing"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/testeapoio"
)

func novo(t *testing.T) (*Servico, *http.ServeMux) {
	t.Helper()
	db := testeapoio.NovoBancoVazio(t)
	s := NovoServico(db, testeapoio.HojeEmBrasilia(2026, 11, 29), slog.New(slog.DiscardHandler))
	m := http.NewServeMux()
	Registrar(m, s)
	return s, m
}

func lista(t *testing.T, r testeapoio.Resposta) []Feriado {
	t.Helper()
	r.ConferirStatus(t, http.StatusOK)
	var l []Feriado
	if err := json.Unmarshal(r.Corpo, &l); err != nil {
		t.Fatalf("%s: %v", r.Corpo, err)
	}
	return l
}

// Regra: o cadastro dos feriados locais (criar, listar, trocar, apagar) e as mensagens de cada recusa.
func TestFeriadosLocaisPelaApi(t *testing.T) {
	t.Parallel()
	_, m := novo(t)
	chamar := func(metodo, caminho, corpo string) testeapoio.Resposta {
		return testeapoio.Chamar(t, m, metodo, caminho, corpo)
	}

	r := chamar("POST", "/api/trabalho/feriados/locais", `{"data":"2026-03-25","nome":"  Aniversário da cidade  ","repeteTodoAno":true}`)
	r.ConferirStatus(t, http.StatusCreated)
	r.ConferirJSON(t, `{"id":1,"data":"2026-03-25","nome":"Aniversário da cidade","repeteTodoAno":true}`)
	chamar("POST", "/api/trabalho/feriados/locais", `{"data":"2026-07-09","nome":"Revolução de 1932"}`).
		ConferirJSON(t, `{"id":2,"data":"2026-07-09","nome":"Revolução de 1932","repeteTodoAno":false}`)
	r = chamar("GET", "/api/trabalho/feriados/locais", "")
	r.ConferirStatus(t, http.StatusOK)
	r.ConferirJSON(t, `[{"id":1,"data":"2026-03-25","nome":"Aniversário da cidade","repeteTodoAno":true},
		{"id":2,"data":"2026-07-09","nome":"Revolução de 1932","repeteTodoAno":false}]`)

	chamar("PUT", "/api/trabalho/feriados/locais/2", `{"data":"2026-07-10","nome":"Outro","repeteTodoAno":true}`).
		ConferirJSON(t, `{"id":2,"data":"2026-07-10","nome":"Outro","repeteTodoAno":true}`)
	// Gravar o mesmo feriado de novo (a si mesmo) não é duplicata.
	chamar("PUT", "/api/trabalho/feriados/locais/2", `{"data":"2026-07-10","nome":"Outro","repeteTodoAno":false}`).ConferirStatus(t, http.StatusOK)

	casos := []struct {
		nome, metodo, caminho, corpo string
		status                       int
		mensagem                     string
	}{
		{"nome repetido na mesma data", "POST", "/api/trabalho/feriados/locais", `{"data":"2026-03-25","nome":"Aniversário da cidade"}`, 400, MensagemDuplicado},
		{"trocar para o de outro", "PUT", "/api/trabalho/feriados/locais/2", `{"data":"2026-03-25","nome":"Aniversário da cidade"}`, 400, MensagemDuplicado},
		{"nome só de espaços (o serviço recusa depois do corte)", "POST", "/api/trabalho/feriados/locais", `{"data":"2026-03-26","nome":"   "}`, 400, ""},
		{"ano fora da faixa", "POST", "/api/trabalho/feriados/locais", `{"data":"1899-12-31","nome":"Antigo"}`, 400, MensagemData},
		{"ano fora da faixa, no alto", "POST", "/api/trabalho/feriados/locais", `{"data":"2201-01-01","nome":"Futuro"}`, 400, MensagemData},
		{"sem a data", "POST", "/api/trabalho/feriados/locais", `{"nome":"Sem data"}`, 400, ""},
		{"nome grande", "POST", "/api/trabalho/feriados/locais", fmt.Sprintf(`{"data":"2026-03-27","nome":"%s"}`, strings.Repeat("a", 101)), 400, ""},
		{"JSON quebrado", "POST", "/api/trabalho/feriados/locais", `{"data":`, 400, ""},
		{"trocar o que não existe", "PUT", "/api/trabalho/feriados/locais/99", `{"data":"2026-03-27","nome":"Nada"}`, 404, ""},
		{"apagar o que não existe", "DELETE", "/api/trabalho/feriados/locais/99", "", 404, ""},
		{"apagar com id que não é número", "DELETE", "/api/trabalho/feriados/locais/x", "", 404, ""},
	}
	for _, c := range casos {
		r := chamar(c.metodo, c.caminho, c.corpo)
		r.ConferirStatus(t, c.status)
		if c.mensagem != "" {
			r.ConferirJSON(t, fmt.Sprintf(`{"mensagem":%q}`, c.mensagem))
		}
	}
	chamar("DELETE", "/api/trabalho/feriados/locais/1", "").ConferirStatus(t, http.StatusNoContent)
	chamar("GET", "/api/trabalho/feriados/locais", "").ConferirJSON(t, `[{"id":2,"data":"2026-07-10","nome":"Outro","repeteTodoAno":false}]`)
}

// Regra: o feriado do ano junta os nacionais, os móveis e os locais, com a origem e o id (só do local); o local que
// repete vale em todo ano, o de data única só no ano dele, e 29/02 só no bissexto.
func TestFeriadosDoAno(t *testing.T) {
	t.Parallel()
	_, m := novo(t)
	chamar := func(metodo, caminho, corpo string) testeapoio.Resposta {
		return testeapoio.Chamar(t, m, metodo, caminho, corpo)
	}
	for _, corpo := range []string{
		`{"data":"2020-06-01","nome":"Antigo, só em 2020"}`, // vem primeiro na lista e não vale em 2026
		`{"data":"2024-03-25","nome":"Aniversário da cidade","repeteTodoAno":true}`,
		`{"data":"2026-07-09","nome":"Data única"}`,
		`{"data":"2024-02-29","nome":"Bissexto","repeteTodoAno":true}`,
		`{"data":"2026-12-25","nome":"Natal da cidade","repeteTodoAno":false}`,
	} {
		chamar("POST", "/api/trabalho/feriados/locais", corpo).ConferirStatus(t, http.StatusCreated)
	}
	resumo := func(l []Feriado) string {
		var partes []string
		for _, f := range l {
			parte := f.Data.String()[5:] + ":" + f.Origem[:1]
			if f.Id != nil {
				parte += fmt.Sprint(*f.Id)
			}
			partes = append(partes, parte)
		}
		return strings.Join(partes, " ")
	}

	// 2026 (sem ?ano, o ano de hoje): 13 calculados e 3 locais (o do dia 25/12 vem depois do nacional); o bissexto fica de fora.
	quer := "01-01:n 02-16:m 02-17:m 03-25:l2 04-03:m 04-21:n 05-01:n 06-04:m 07-09:l3 09-07:n 10-12:n 11-02:n 11-15:n 11-20:n 12-25:n 12-25:l5"
	if got := resumo(lista(t, chamar("GET", "/api/trabalho/feriados", ""))); got != quer {
		t.Errorf("2026:\n%s\nquer\n%s", got, quer)
	}
	if got := resumo(lista(t, chamar("GET", "/api/trabalho/feriados?ano=2026", ""))); got != quer {
		t.Errorf("?ano=2026:\n%s", got)
	}
	// 2028 é bissexto: o 29/02 entra (no dia do Carnaval, depois do móvel), o de data única de 2026 e o Natal da cidade não.
	quer = "01-01:n 02-28:m 02-29:m 02-29:l4 03-25:l2 04-14:m 04-21:n 05-01:n 06-15:m 09-07:n 10-12:n 11-02:n 11-15:n 11-20:n 12-25:n"
	if got := resumo(lista(t, chamar("GET", "/api/trabalho/feriados?ano=2028", ""))); got != quer {
		t.Errorf("2028:\n%s\nquer\n%s", got, quer)
	}
	// 2027 não é bissexto: sem o 29/02, mas com o 25/03; o JSON leva o id só do local.
	r := chamar("GET", "/api/trabalho/feriados?ano=2027", "")
	if got := resumo(lista(t, r)); strings.Contains(got, "02-29") || strings.Contains(got, "03-01:l") || !strings.Contains(got, "03-25:l2") {
		t.Errorf("2027: %s", got)
	}
	if !strings.Contains(string(r.Corpo), `{"data":"2027-01-01","nome":"Confraternização Universal","origem":"nacional","id":null}`) ||
		!strings.Contains(string(r.Corpo), `{"data":"2027-03-25","nome":"Aniversário da cidade","origem":"local","id":2}`) {
		t.Errorf("JSON: %s", r.Corpo)
	}

	for _, ano := range []string{"1899", "2201", "x", "", "99999999999"} {
		r := chamar("GET", "/api/trabalho/feriados?ano="+ano, "")
		r.ConferirStatus(t, http.StatusBadRequest)
		r.ConferirJSON(t, fmt.Sprintf(`{"mensagem":%q}`, MensagemAno))
	}
}

// Regra: Entre devolve só os feriados de um dia ao outro, inclusive, entre anos.
func TestFeriadosEntre(t *testing.T) {
	t.Parallel()
	s, _ := novo(t)
	if _, err := s.Criar(t.Context(), Dados{Data: testeapoio.Dia(2026, 12, 28), Nome: "Local", RepeteTodoAno: true}); err != nil {
		t.Fatal(err)
	}
	l, err := s.Entre(t.Context(), testeapoio.Dia(2026, 12, 25), testeapoio.Dia(2027, 1, 1))
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, f := range l {
		got = append(got, f.Data.String()+" "+f.Nome)
	}
	quer := "[2026-12-25 Natal 2026-12-28 Local 2027-01-01 Confraternização Universal]"
	if fmt.Sprint(got) != quer {
		t.Errorf("entre = %v; quer %s", got, quer)
	}
}

// Regra: o nome vai de 1 a 100 caracteres (contados como caracteres, não bytes) e o ano, de 1900 a 2200, no cadastro
// (pelo serviço) e na consulta do ano.
func TestFeriadosLimites(t *testing.T) {
	t.Parallel()
	s, m := novo(t)
	dia := testeapoio.Dia(2026, 3, 25)
	for nome, quer := range map[string]bool{"": false, "   ": false, "A": true, strings.Repeat("ã", 100): true, strings.Repeat("ã", 101): false,
		" " + strings.Repeat("a", 100) + " ": true} {
		_, err := s.Criar(t.Context(), Dados{Data: dia, Nome: nome})
		var v erroDeValidacao
		if (err == nil) != quer || (err != nil && (!errors.As(err, &v) || string(v) != MensagemNome)) {
			t.Errorf("nome de %d caracteres: %v; aceito deveria ser %v", len([]rune(nome)), err, quer)
		}
	}
	for ano, quer := range map[int]bool{1899: false, 1900: true, 2200: true, 2201: false} {
		_, err := s.Criar(t.Context(), Dados{Data: testeapoio.Dia(ano, 3, 25), Nome: fmt.Sprint("Feriado ", ano)})
		if (err == nil) != quer {
			t.Errorf("data em %d: %v; aceita deveria ser %v", ano, err, quer)
		}
		r := testeapoio.Chamar(t, m, "GET", fmt.Sprint("/api/trabalho/feriados?ano=", ano), "")
		if quer {
			r.ConferirStatus(t, http.StatusOK)
		} else {
			r.ConferirStatus(t, http.StatusBadRequest)
		}
	}
	// O mesmo nome em outra data não é duplicata; o mesmo nome na mesma data, sim.
	if _, err := s.Criar(t.Context(), Dados{Data: testeapoio.Dia(2026, 3, 26), Nome: "A"}); err != nil {
		t.Errorf("mesmo nome em outra data: %v", err)
	}
	if _, err := s.Criar(t.Context(), Dados{Data: dia, Nome: " A "}); err == nil {
		t.Error("o mesmo nome na mesma data (depois do corte) devia ser recusado")
	}
}
