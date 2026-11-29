package tipos

// MesmoId diz se dois ids opcionais (coluna que aceita NULL) são iguais: os dois ausentes ou os dois com o mesmo valor.
func MesmoId(a, b *int64) bool {
	return (a == nil && b == nil) || (a != nil && b != nil && *a == *b)
}
