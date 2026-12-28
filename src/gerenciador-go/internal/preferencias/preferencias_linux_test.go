package preferencias

import "testing"

// Regra (#196): sem nada gravado, os primeiros passos não foram vistos e não há cópia; o gravado se lê de volta.
func TestPrimeirosPassosEUltimaCopia(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	if PrimeirosPassosVistos() || UltimaCopia() != "" {
		t.Fatalf("sem nada gravado: %v, %q", PrimeirosPassosVistos(), UltimaCopia())
	}
	for _, dia := range []string{"2026-01-02", "2026-12-27"} {
		if err := DefinirPrimeirosPassosVistos(); err != nil {
			t.Fatal(err)
		}
		if err := DefinirUltimaCopia(dia); err != nil {
			t.Fatal(err)
		}
		if !PrimeirosPassosVistos() || UltimaCopia() != dia {
			t.Errorf("gravado %s: %v, %q", dia, PrimeirosPassosVistos(), UltimaCopia())
		}
	}
}
