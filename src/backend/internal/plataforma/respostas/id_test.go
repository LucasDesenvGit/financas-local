package respostas

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// Regra: o {id} da rota é um número de 32 bits (ou de 64, no IdLongDaRota), com "+" na frente aceito; o que não é
// número, ou não cabe, é 404 sem corpo.
func TestIdDaRota(t *testing.T) {
	casos := []struct {
		nome, id string
		longo    bool
		quer     int64
		ok       bool
	}{
		{"número", "42", false, 42, true},
		{"com mais na frente", "+7", false, 7, true},
		{"maior que 32 bits", "2147483648", false, 0, false},
		{"o maior de 32 bits", "2147483647", false, 2147483647, true},
		{"64 bits no longo", "2147483648", true, 2147483648, true},
		{"maior que 64 bits", "9223372036854775808", true, 0, false},
		{"texto", "abc", false, 0, false},
		{"vazio", "", true, 0, false},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodGet, "/", nil)
			r.SetPathValue("id", c.id)
			w := httptest.NewRecorder()
			ler := IdDaRota
			if c.longo {
				ler = IdLongDaRota
			}
			id, ok := ler(w, r)
			if id != c.quer || ok != c.ok {
				t.Fatalf("id=%d ok=%v, quero %d %v", id, ok, c.quer, c.ok)
			}
			if !ok && (w.Code != http.StatusNotFound || w.Body.Len() != 0) {
				t.Fatalf("resposta %d com corpo %q, quero 404 sem corpo", w.Code, w.Body.String())
			}
		})
	}
}
