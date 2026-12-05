package sincronizacao

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"testing"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/openfinance/pluggy"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/testeapoio"
)

// aoPedir roda uma função no pedido de um caminho antes de repassá-lo: dá para cancelar o contexto ou quebrar no meio da rodada.
type aoPedir struct {
	base    http.RoundTripper
	caminho string
	fazer   func()
}

func (a aoPedir) RoundTrip(r *http.Request) (*http.Response, error) {
	if strings.HasSuffix(r.URL.Path, a.caminho) {
		a.fazer()
	}
	return a.base.RoundTrip(r)
}

// clienteQueInterrompe troca o cliente da Pluggy por um que roda "fazer" no pedido de "caminho".
func clienteQueInterrompe(t *testing.T, c cenario, caminho string, fazer func()) {
	t.Helper()
	web := c.falsa.Cliente()
	web.Transport = aoPedir{base: web.Transport, caminho: caminho, fazer: fazer}
	cliente, err := pluggy.NovoCliente(c.falsa.URL()+"/", web, slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	c.s.pluggy = cliente
}

// linhasAbertas conta o log sem FinalizadoEm: a rodada que não fechou (#849).
func (c cenario) linhasAbertas(t *testing.T) string {
	t.Helper()
	return c.valor(t, `SELECT COUNT(*) FROM "SincronizacaoLog" WHERE "FinalizadoEm" IS NULL`)
}

// Regra (#849): toda rodada fecha a linha do log, com o sucesso ou com o motivo. O cancelamento do contexto (o navegador recarregou
// a página no meio da rodada, o serviço parou) e o pânico saíam sem fechar, e o histórico mostrava uma sincronização sem fim.
func TestRodadaInterrompidaFechaOLog(t *testing.T) {
	t.Parallel()
	casos := []struct {
		nome     string
		mensagem string
		rodar    func(t *testing.T, c cenario)
	}{
		{"contexto cancelado no meio", "Sincronização interrompida: o serviço parou.", func(t *testing.T, c cenario) {
			ctx, cancelar := context.WithCancel(t.Context())
			defer cancelar()
			clienteQueInterrompe(t, c, "/accounts", cancelar)
			if _, err := c.s.Sincronizar(ctx, nil, OrigemManual); !errors.Is(err, context.Canceled) {
				t.Fatalf("Sincronizar = %v, esperado o cancelamento", err)
			}
		}},
		{"pânico no meio", "Sincronização interrompida por um erro inesperado.", func(t *testing.T, c cenario) {
			clienteQueInterrompe(t, c, "/accounts", func() { panic("quebrou") })
			defer func() {
				if recover() == nil {
					t.Error("o pânico não passou adiante")
				}
			}()
			_, _ = c.s.Sincronizar(t.Context(), nil, OrigemManual)
		}},
	}
	for _, caso := range casos {
		t.Run(caso.nome, func(t *testing.T) {
			c := novoCenario(t)
			conexao := c.pluggyCompleta(t)
			caso.rodar(t, c)
			if n := c.linhasAbertas(t); n != "0" {
				t.Fatalf("%s linha(s) do log sem fim", n)
			}
			consulta := `SELECT "Mensagem" FROM "SincronizacaoLog" WHERE "ConexaoBancariaId" = ? AND NOT "Sucesso" AND "FinalizadoEm" IS NOT NULL`
			if m := c.valor(t, consulta, conexao.Id); m != caso.mensagem {
				t.Errorf("mensagem do log = %q", m)
			}
			if c.s.EmExecucao() {
				t.Error("a trava ficou presa")
			}
		})
	}
}

// A rodada que já fechou com sucesso e é cancelada depois (nas rotinas do fim) continua com o sucesso.
func TestCancelarDepoisDeConcluirMantemOSucesso(t *testing.T) {
	t.Parallel()
	c := novoCenario(t)
	conexao := c.pluggyCompleta(t)
	ctx, cancelar := context.WithCancel(t.Context())
	defer cancelar()
	c.trocos.aoClassificar, c.trocos.erro = cancelar, context.Canceled
	if _, err := c.s.Sincronizar(ctx, nil, OrigemManual); !errors.Is(err, context.Canceled) {
		t.Fatalf("Sincronizar = %v", err)
	}
	if m := c.valor(t, `SELECT "Sucesso" FROM "SincronizacaoLog" WHERE "ConexaoBancariaId" = ? AND "FinalizadoEm" IS NOT NULL`, conexao.Id); m != "1" {
		t.Errorf("Sucesso = %s, esperado 1", m)
	}
}

// Regra (#849): o erro ao gravar o UltimoErro da conexão não deixa o log aberto.
func TestFalhaAoGravarOErroDaConexaoFechaOLog(t *testing.T) {
	t.Parallel()
	c := novoCenario(t)
	c.credenciais(t)
	conexao := c.fab.ConexaoBancaria(func(k *testeapoio.ConexaoBancaria) { k.PluggyItemId = "item-que-falha" })
	c.falsa.Em("GET", "/categories", arquivo(t, "categorias"))
	c.falsa.Em("GET", "/items/item-que-falha", testeapoio.RespostaDeFora{Status: 404})
	if _, err := c.db.Exec(`CREATE TRIGGER barra_ultimo_erro BEFORE UPDATE OF "UltimoErro" ON "ConexaoBancaria"
		BEGIN SELECT RAISE(ABORT, 'sem espaço'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err := c.s.Sincronizar(t.Context(), nil, OrigemManual); err == nil {
		t.Fatal("esperava o erro ao gravar a conexão")
	}
	if n := c.linhasAbertas(t); n != "0" {
		t.Fatalf("%s linha(s) do log sem fim", n)
	}
	esperada := "Recurso não encontrado na Pluggy (items/item-que-falha). Confira o Item ID."
	if m := c.valor(t, `SELECT "Mensagem" FROM "SincronizacaoLog" WHERE "ConexaoBancariaId" = ?`, conexao.Id); m != esperada {
		t.Errorf("mensagem do log = %q", m)
	}
}
