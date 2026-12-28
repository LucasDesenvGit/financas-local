package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/LucasDesenvGit/financas-local/src/gerenciador-go/internal/instalacao"
)

// Só no Linux: aqui as preferências vão para o XDG_CONFIG_HOME do teste; no Windows, iriam para o registro de verdade.

func comQuadro(t *testing.T, g *gerenciador) bool {
	t.Helper()
	w := httptest.NewRecorder()
	g.rotas().ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/", nil))
	return strings.Contains(w.Body.String(), `aria-labelledby="titulo-passos">`)
}

func acao(t *testing.T, g *gerenciador, nome string) {
	t.Helper()
	w := httptest.NewRecorder()
	g.rotas().ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/acao/"+nome, nil))
	if w.Code != http.StatusNoContent {
		t.Fatalf("%s: %d", nome, w.Code)
	}
}

// Regra (#196): o quadro aparece na primeira vez, não na segunda, e o "Rever" abre de novo.
func TestPrimeirosPassos(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	if !comQuadro(t, novoGerenciador(instalacao.Instalacao{})) {
		t.Fatal("primeira vez sem o quadro")
	}
	g := novoGerenciador(instalacao.Instalacao{})
	if comQuadro(t, g) {
		t.Fatal("segunda vez com o quadro")
	}
	acao(t, g, "rever-passos")
	if !comQuadro(t, g) {
		t.Error("o Rever não abriu")
	}
	acao(t, g, "fechar-passos")
	if comQuadro(t, g) {
		t.Error("o Fechar não fechou")
	}
}

// Regra: com -mostrar (situação de exemplo), nada é gravado.
func TestPrimeirosPassosNoExemplo(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	g := novoGerenciador(instalacao.Instalacao{})
	g.exemplo = true
	comQuadro(t, g)
	if !comQuadro(t, novoGerenciador(instalacao.Instalacao{})) {
		t.Error("o exemplo gravou o já visto")
	}
}
