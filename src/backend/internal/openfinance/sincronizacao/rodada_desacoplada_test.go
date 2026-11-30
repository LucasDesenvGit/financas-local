package sincronizacao

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/openfinance/pluggy"
)

// travaAteCancelar segura o pedido de um caminho até o contexto dele acabar: a Pluggy que demora mais do que a rodada pode.
type travaAteCancelar struct {
	base    http.RoundTripper
	caminho string
}

func (t travaAteCancelar) RoundTrip(r *http.Request) (*http.Response, error) {
	if strings.HasSuffix(r.URL.Path, t.caminho) {
		<-r.Context().Done()
		return nil, r.Context().Err()
	}
	return t.base.RoundTrip(r)
}

// consultaDoLogFechadoComFalha lê a mensagem da linha do log que fechou sem sucesso.
const consultaDoLogFechadoComFalha = `SELECT "Mensagem" FROM "SincronizacaoLog" WHERE "ConexaoBancariaId" = ? AND NOT "Sucesso" AND "FinalizadoEm" IS NOT NULL`

// Regra (#854): a rodada da rota não depende da requisição. Recarregar a página no meio cancelava o contexto dela e a rodada
// parava, com a Pluggy levando minutos por conexão. Agora só parar o serviço ou o tempo máximo a cortam.
func TestRodadaDaRotaSobreviveAoCancelamentoDaRequisicao(t *testing.T) {
	c := novoCenario(t)
	conexao := c.pluggyCompleta(t)
	requisicao, cancelarRequisicao := context.WithCancel(t.Context())
	defer cancelarRequisicao()
	clienteQueInterrompe(t, c, "/accounts", cancelarRequisicao)
	resultado, err := c.s.SincronizarDesacoplada(requisicao, nil, OrigemManual)
	if err != nil || !resultado.Sucesso {
		t.Fatalf("SincronizarDesacoplada = %+v, %v; esperado a rodada concluída", resultado, err)
	}
	if requisicao.Err() == nil {
		t.Fatal("o teste não cancelou a requisição")
	}
	if n := c.linhasAbertas(t); n != "0" {
		t.Fatalf("%s linha(s) do log sem fim", n)
	}
	if s := c.valor(t, `SELECT "Sucesso" FROM "SincronizacaoLog" WHERE "ConexaoBancariaId" = ?`, conexao.Id); s != "1" {
		t.Errorf("Sucesso do log = %s, esperado 1", s)
	}
	if c.s.EmExecucao() {
		t.Error("a trava ficou presa")
	}
}

// Regra (#854): parar o serviço corta a rodada da rota, e a linha fecha como interrompida.
func TestPararOServicoCortaARodadaDaRota(t *testing.T) {
	c := novoCenario(t)
	conexao := c.pluggyCompleta(t)
	servico, pararServico := context.WithCancel(t.Context())
	defer pararServico()
	c.s.servico = servico
	clienteQueInterrompe(t, c, "/accounts", pararServico)
	if _, err := c.s.SincronizarDesacoplada(t.Context(), nil, OrigemManual); !errors.Is(err, context.Canceled) {
		t.Fatalf("SincronizarDesacoplada = %v, esperado o cancelamento", err)
	}
	if n := c.linhasAbertas(t); n != "0" {
		t.Fatalf("%s linha(s) do log sem fim", n)
	}
	if m := c.valor(t, consultaDoLogFechadoComFalha, conexao.Id); m != "Sincronização interrompida: o serviço parou." {
		t.Errorf("mensagem do log = %q", m)
	}
	if c.s.EmExecucao() {
		t.Error("a trava ficou presa")
	}
}

// Regra (#854): a rodada tem tempo máximo, na rota e na tarefa (as duas passam pelo Sincronizar), e a trava solta.
func TestTempoMaximoCortaARodada(t *testing.T) {
	if c := novoCenario(t); c.s.tempoMaximo != TempoMaximoDaRodada {
		t.Fatalf("tempo máximo padrão = %v, esperado %v", c.s.tempoMaximo, TempoMaximoDaRodada)
	}
	rodadas := map[string]func(c cenario) error{
		"Sincronizar": func(c cenario) error {
			_, err := c.s.Sincronizar(t.Context(), nil, OrigemAutomatica)
			return err
		},
		"SincronizarDesacoplada": func(c cenario) error {
			_, err := c.s.SincronizarDesacoplada(t.Context(), nil, OrigemManual)
			return err
		},
	}
	for nome, rodar := range rodadas {
		t.Run(nome, func(t *testing.T) {
			t.Parallel() // 1 s de espera cada; a rodada leva uns 0,1 s até o /accounts, com folga para a CI carregada
			c := novoCenario(t)
			conexao := c.pluggyCompleta(t)
			c.s.tempoMaximo = time.Second
			web := c.falsa.Cliente()
			web.Transport = travaAteCancelar{base: web.Transport, caminho: "/accounts"}
			cliente, err := pluggy.NovoCliente(c.falsa.URL()+"/", web, slog.New(slog.DiscardHandler))
			if err != nil {
				t.Fatal(err)
			}
			c.s.pluggy = cliente
			if err := rodar(c); !errors.Is(err, ErrTempoMaximo) {
				t.Fatalf("erro = %v, esperado ErrTempoMaximo", err)
			}
			if n := c.linhasAbertas(t); n != "0" {
				t.Fatalf("%s linha(s) do log sem fim", n)
			}
			if m := c.valor(t, consultaDoLogFechadoComFalha, conexao.Id); m != "Sincronização interrompida: passou do tempo máximo da rodada." {
				t.Errorf("mensagem do log = %q", m)
			}
			if c.s.EmExecucao() {
				t.Error("a trava ficou presa")
			}
		})
	}
}
