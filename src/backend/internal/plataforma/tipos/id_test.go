package tipos

import "testing"

// Regra: dois ids opcionais são iguais quando os dois faltam ou têm o mesmo valor.
func TestMesmoId(t *testing.T) {
	um, outroUm, dois := int64(1), int64(1), int64(2)
	casos := []struct {
		nome string
		a, b *int64
		quer bool
	}{
		{"os dois ausentes", nil, nil, true},
		{"mesmo valor", &um, &outroUm, true},
		{"valores diferentes", &um, &dois, false},
		{"só o primeiro", &um, nil, false},
		{"só o segundo", nil, &um, false},
	}
	for _, c := range casos {
		if got := MesmoId(c.a, c.b); got != c.quer {
			t.Errorf("%s: %v, quero %v", c.nome, got, c.quer)
		}
	}
}
