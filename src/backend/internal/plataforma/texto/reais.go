package texto

import (
	"strings"

	"github.com/shopspring/decimal"
)

// Reais é o valor como "R$ 1.234,56" (negativo, "-R$ 1.234,56"), para as mensagens que o back-end escreve.
func Reais(v decimal.Decimal) string {
	s := v.Abs().StringFixed(2)
	inteiro, centavos := s[:len(s)-3], s[len(s)-2:]
	var partes []string
	for len(inteiro) > 3 {
		partes = append([]string{inteiro[len(inteiro)-3:]}, partes...)
		inteiro = inteiro[:len(inteiro)-3]
	}
	partes = append([]string{inteiro}, partes...)
	sinal := ""
	if v.IsNegative() {
		sinal = "-"
	}
	return sinal + "R$ " + strings.Join(partes, ".") + "," + centavos
}
