package categorias

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/movimentacao/transacoes"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/testeapoio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

func rotasDeTeste(t *testing.T) (*http.ServeMux, *sql.DB, *testeapoio.Fabrica) {
	t.Helper()
	db := testeapoio.NovoBancoVazio(t)
	r := testeapoio.HojeEmBrasilia(2026, 10, 15)
	mux := http.NewServeMux()
	Registrar(mux, NovoServico(db, r, slog.New(slog.DiscardHandler)))
	return mux, db, testeapoio.NovaFabrica(t, db, r)
}

// Regra: o que passa pelo JSON e o banco recusa (enum fora da lista no CHECK, Tipo ausente = 0) é o 500 genérico,
// como o DbUpdateException do C#; nada fica gravado. (Fora do contrato: o 500 grava em ErroSistema.)
func TestValorQueOBancoRecusaEhO500(t *testing.T) {
	t.Parallel()
	casos := []struct{ nome, corpo string }{
		{"tipo fora da lista", `{"nome":"X","tipo":9,"cor":"#64748b"}`},
		{"tipo ausente vale 0", `{"nome":"X","cor":"#64748b"}`},
		{"natureza fora da lista", `{"nome":"X","tipo":1,"cor":"#64748b","natureza":3}`},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			mux, db, _ := rotasDeTeste(t)
			resp := testeapoio.Chamar(t, mux, "POST", "/api/categorias", c.corpo)
			resp.ConferirStatus(t, http.StatusInternalServerError)
			var n int
			if err := db.QueryRow(`SELECT COUNT(*) FROM Categoria`).Scan(&n); err != nil || n != 0 {
				t.Errorf("ficaram %d categorias (%v)", n, err)
			}
		})
	}
}

// Regra: o enum lido de texto é recusado (sem JsonStringEnumConverter), o int lido de texto passa (AllowReadingFromString),
// byte fora de 0 a 255 é recusado, e null num int não anulável também.
func TestModelBindingDosNumeros(t *testing.T) {
	t.Parallel()
	casos := []struct {
		nome, corpo string
		status      int
		trecho      string
	}{
		{"enum em texto", `{"nome":"X","tipo":"1","cor":"#64748b"}`, 400, `"$.tipo"`},
		{"enum acima de 255", `{"nome":"X","tipo":256,"cor":"#64748b"}`, 400, `"$.tipo"`},
		{"enum negativo", `{"nome":"X","tipo":-1,"cor":"#64748b"}`, 400, `"$.tipo"`},
		{"enum com casa decimal", `{"nome":"X","tipo":1.0,"cor":"#64748b"}`, 400, `"$.tipo"`},
		{"int anulável em texto passa", `{"nome":"X","tipo":1,"cor":"#64748b","categoriaPaiId":"999"}`, 400, `Categoria pai inválida.`},
		{"int anulável com casa decimal", `{"nome":"X","tipo":1,"cor":"#64748b","categoriaPaiId":7.5}`, 400, `"$.categoriaPaiId"`},
		{"bool em texto é recusado", `{"nome":"X","tipo":1,"cor":"#64748b","ativa":"true"}`, 400, `"$.ativa"`},
		{"cor só de espaços: obrigatória e fora do padrão", `{"nome":"X","tipo":1,"cor":"   "}`, 400, `"O campo Cor é obrigatório.","O campo Cor não está no formato esperado."`},
		{"cor com o padrão no meio não vale", `{"nome":"X","tipo":1,"cor":"x#123456"}`, 400, `"O campo Cor não está no formato esperado."`},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			mux, _, _ := rotasDeTeste(t)
			resp := testeapoio.Chamar(t, mux, "POST", "/api/categorias", c.corpo)
			resp.ConferirStatus(t, c.status)
			if !strings.Contains(string(resp.Corpo), c.trecho) {
				t.Errorf("a resposta não tem %s:\n%s", c.trecho, resp.Corpo)
			}
		})
	}
}

// Regra: o {id:int} do ASP.NET: o que não é int de 32 bits é o 404 sem corpo do fallback.
func TestIdDaRota(t *testing.T) {
	t.Parallel()
	mux, _, _ := rotasDeTeste(t)
	for _, caminho := range []string{"/api/categorias/abc", "/api/categorias/2147483648", "/api/regras/1.5", "/api/regras-descricao/-"} {
		for _, metodo := range []string{"PUT", "DELETE"} {
			resp := testeapoio.Chamar(t, mux, metodo, caminho, `{}`)
			if resp.Status != http.StatusNotFound || len(resp.Corpo) != 0 {
				t.Errorf("%s %s: %d %q; esperado 404 sem corpo", metodo, caminho, resp.Status, resp.Corpo)
			}
		}
	}
	resp := testeapoio.Chamar(t, mux, "DELETE", "/api/categorias/2147483647", "")
	resp.ConferirJSON(t, `{"mensagem":"Registro não encontrado."}`)
}

// Regra: a troca de tipo refaz as transações em lotes (mais de 500 ids), pelo sinal e pelo cartão (ADR 0036), sem
// mexer em AtualizadoEm, e só nas que não são transferência lançada pelo site.
func TestTrocarOTipoRefazAsTransacoesEmLotes(t *testing.T) {
	t.Parallel()
	mux, db, fab := rotasDeTeste(t)
	cat := fab.Categoria(func(c *testeapoio.Categoria) { c.Nome, c.Tipo = "Entre contas", 3 })
	corrente, cartao := fab.Conta(), fab.Conta(func(c *testeapoio.Conta) { c.Tipo = 3 })
	grupo := tipos.NovoGuid()
	for i := 0; i < 600; i++ {
		conta, valor := corrente, "-1.00"
		switch {
		case i%3 == 1:
			valor = "1.00" // entrada na conta: receita
		case i%3 == 2:
			conta, valor = cartao, "1.00" // entrada no cartão: estorno, despesa
		}
		fab.Transacao(conta, func(tr *testeapoio.Transacao) {
			tr.CategoriaId, tr.Tipo, tr.IgnorarRelatorios, tr.Valor = &cat.Id, transacoes.Transferencia, true, tipos.Decimal{}
			tr.Valor, _ = tipos.NovoDecimal(valor)
		})
	}
	site := fab.Transacao(corrente, func(tr *testeapoio.Transacao) {
		tr.CategoriaId, tr.Tipo, tr.IgnorarRelatorios, tr.TransferenciaGrupo = &cat.Id, transacoes.Transferencia, true, &grupo
	})
	resp := testeapoio.Chamar(t, mux, "PUT", fmt.Sprintf("/api/categorias/%d", cat.Id), `{"nome":"Entre contas","tipo":2,"cor":"#64748b"}`)
	resp.ConferirStatus(t, http.StatusOK)
	contar := func(onde string) int {
		var n int
		if err := db.QueryRow(`SELECT COUNT(*) FROM Transacao WHERE `+onde, cat.Id).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if n := contar(`CategoriaId = ? AND Tipo = 1 AND IgnorarRelatorios = 0 AND TransferenciaGrupo IS NULL`); n != 400 {
		t.Errorf("%d despesas (saídas e entradas no cartão); esperado 400", n)
	}
	if n := contar(`CategoriaId = ? AND Tipo = 2 AND IgnorarRelatorios = 0`); n != 200 {
		t.Errorf("%d receitas; esperado 200", n)
	}
	var tipo int64
	var ignorar bool
	if err := db.QueryRow(`SELECT Tipo, IgnorarRelatorios FROM Transacao WHERE Id = ?`, site.Id).Scan(&tipo, &ignorar); err != nil || tipo != transacoes.Transferencia || !ignorar {
		t.Errorf("a lançada pelo site mudou: %d %v %v", tipo, ignorar, err)
	}
	if n := contar(`CategoriaId = ? AND AtualizadoEm <> CriadoEm`); n != 0 {
		t.Errorf("%d transações com AtualizadoEm mudado: o ExecuteUpdate do C# não mexe nele", n)
	}
}

// Regra: a query da prévia como o model binding do ASP.NET: tipo pelo nome (sem diferença de maiúsculas), pelo
// número ou pela combinação com vírgula; decimal na cultura invariante, com vírgula de milhar.
func TestLerDaQuery(t *testing.T) {
	t.Parallel()
	decimais := []struct {
		valor, esperado string
		ok              bool
	}{
		{"100", "100", true}, {" 200.50 ", "200.50", true}, {"1,000.5", "1000.5", true}, {"-3", "-3", true},
		{"abc", "", false}, {"1e3", "", false}, {"1.2.3", "", false},
	}
	for _, d := range decimais {
		got, ok := lerDecimalDaQuery(d.valor)
		if ok != d.ok || (ok && got.String() != d.esperado) {
			t.Errorf("lerDecimalDaQuery(%q) = %s, %v; esperado %s, %v", d.valor, got, ok, d.esperado, d.ok)
		}
	}
}

// Regra: a prévia responde o 400 automático com o nome do parâmetro (o tipo fora do enum também) e, sem texto, zero e
// lista vazia.
func TestPreviaPelaRota(t *testing.T) {
	t.Parallel()
	mux, _, _ := rotasDeTeste(t)
	resp := testeapoio.Chamar(t, mux, "GET", "/api/regras-descricao/previa?texto=x&TIPO=xyz&valorMaximo=1,0,0.x", "")
	resp.ConferirStatus(t, http.StatusBadRequest)
	if !strings.Contains(string(resp.Corpo), `"tipo":["O valor 'xyz' não é válido."]`) ||
		!strings.Contains(string(resp.Corpo), `"valorMaximo":["O valor '1,0,0.x' não é válido."]`) {
		t.Errorf("400 da prévia: %s", resp.Corpo)
	}
	testeapoio.Chamar(t, mux, "GET", "/api/regras-descricao/previa", "").ConferirJSON(t, `{"quantidade":0,"exemplos":[]}`)
	// O número que não existe no enum é o 400 do EnumTypeModelBinder (ele confere o Enum.IsDefined), e não passa.
	fora := testeapoio.Chamar(t, mux, "GET", "/api/regras-descricao/previa?texto=x&tipo=9", "")
	fora.ConferirStatus(t, http.StatusBadRequest)
	if !strings.Contains(string(fora.Corpo), `"tipo":["O valor '9' não é válido."]`) {
		t.Errorf("400 do tipo fora do enum: %s", fora.Corpo)
	}
	testeapoio.Chamar(t, mux, "GET", "/api/regras-descricao/previa?texto=x&tipo=Igual", "").ConferirStatus(t, http.StatusOK)
}

// Regra: erro do banco nas listas é o 500 genérico.
func TestListasComErroDoBanco(t *testing.T) {
	t.Parallel()
	mux, db, _ := rotasDeTeste(t)
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	for _, caminho := range []string{"/api/categorias", "/api/regras", "/api/regras-descricao", "/api/regras-descricao/previa?texto=x"} {
		testeapoio.Chamar(t, mux, "GET", caminho, "").ConferirStatus(t, http.StatusInternalServerError)
	}
	// E nas que gravam: o 500, sem o erro do banco na resposta.
	categoria := `{"nome":"X","tipo":1,"cor":"#64748b"}`
	regra := `{"texto":"XX","tipoCorrespondencia":1,"categoriaId":1,"prioridade":1}`
	descricao := `{"texto":"XX","tipoCorrespondencia":1,"novaDescricao":"Y"}`
	for _, c := range []struct{ metodo, caminho, corpo string }{
		{"POST", "/api/categorias", categoria}, {"PUT", "/api/categorias/1", categoria}, {"DELETE", "/api/categorias/1", ""},
		{"POST", "/api/regras", regra}, {"PUT", "/api/regras/1", regra}, {"DELETE", "/api/regras/1", ""},
		{"POST", "/api/regras/reaplicar", ""},
		{"POST", "/api/regras-descricao", descricao}, {"PUT", "/api/regras-descricao/1", descricao},
		{"DELETE", "/api/regras-descricao/1", ""},
	} {
		testeapoio.Chamar(t, mux, c.metodo, c.caminho, c.corpo).ConferirStatus(t, http.StatusInternalServerError)
	}
}

// Regra: requisição cancelada (o navegador desistiu) não responde o 500 nem registra erro.
func TestRequisicaoCanceladaNaoResponde(t *testing.T) {
	t.Parallel()
	mux, db, _ := rotasDeTeste(t)
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	ctx, cancelar := context.WithCancel(t.Context())
	cancelar()
	for _, caminho := range []string{"/api/categorias", "/api/regras", "/api/regras-descricao"} {
		gravador := httptest.NewRecorder()
		mux.ServeHTTP(gravador, httptest.NewRequestWithContext(ctx, "GET", caminho, nil))
		if gravador.Code != http.StatusOK || gravador.Body.Len() != 0 {
			t.Errorf("%s cancelado: %d %q", caminho, gravador.Code, gravador.Body.String())
		}
	}
}

// Regra: categoria que tem subcategorias não pode virar subcategoria de outra (só um nível).
func TestCategoriaComFilhasNaoViraSubcategoria(t *testing.T) {
	t.Parallel()
	mux, _, fab := rotasDeTeste(t)
	lazer := fab.Categoria(func(c *testeapoio.Categoria) { c.Nome = "Lazer" })
	fab.Subcategoria(lazer, func(c *testeapoio.Categoria) { c.Nome = "Shows" })
	outra := fab.Categoria(func(c *testeapoio.Categoria) { c.Nome = "Diversão" })
	resp := testeapoio.Chamar(t, mux, "PUT", fmt.Sprintf("/api/categorias/%d", lazer.Id),
		fmt.Sprintf(`{"nome":"Lazer","tipo":1,"cor":"#64748b","categoriaPaiId":%d}`, outra.Id))
	resp.ConferirStatus(t, http.StatusBadRequest)
	resp.ConferirJSON(t, `{"mensagem":"Esta categoria possui subcategorias e não pode virar subcategoria."}`)
}
