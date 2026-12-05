package primeiroacesso

import (
	"os"
	"testing"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/gerenciador-go/internal/elevacao"
)

// #882: outro processo conecta no pipe antes do elevado e fica parado sem escrever. pedirPeloElevado não pode ficar
// preso na leitura: volta o resultado do elevado (ou Falhou, se o token não chega) dentro do limite.
func TestPedirPeloElevadoNaoTravaComClienteParado(t *testing.T) {
	antes := esperaDoToken
	esperaDoToken = 300 * time.Millisecond
	t.Cleanup(func() { esperaDoToken = antes })
	token := Token(segredo, time.Unix(1760000000, 0))

	casos := []struct {
		nome      string
		elevado   elevacao.Resultado
		escreve   bool
		quer      Resultado
		querToken string
	}{
		{"UAC cancelado, cliente parado", elevacao.Cancelado, false, Cancelado, ""},
		{"elevado falhou, cliente parado", elevacao.Falhou, false, Falhou, ""},
		{"elevado terminou, token não chega", elevacao.Feito, false, Falhou, ""},
		{"elevado escreveu o token", elevacao.Feito, true, Feito, token},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			executar := func(argumentos ...string) elevacao.Resultado {
				cliente, err := os.OpenFile(argumentos[1], os.O_WRONLY, 0)
				if err != nil {
					t.Errorf("abrir o pipe: %v", err)
					return elevacao.Falhou
				}
				// Fecha só no fim do teste: o cliente que fecha antes do ConnectNamedPipe é outro caso (ERROR_NO_DATA).
				t.Cleanup(func() { cliente.Close() })
				if c.escreve {
					EscreverToken(cliente, token)
				}
				return c.elevado
			}
			inicio := time.Now()
			got, r := pedirPeloElevado(executar)
			if r != c.quer || got != c.querToken {
				t.Errorf("pedirPeloElevado = %q, %v; quer %q, %v", got, r, c.querToken, c.quer)
			}
			if d := time.Since(inicio); d > 2*time.Second {
				t.Errorf("demorou %v", d)
			}
		})
	}
}
