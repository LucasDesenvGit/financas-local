package leitor

import (
	"regexp"
	"strconv"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/texto"
)

// O reconhecimento do holerite do 13º salário (#766, ADR 0065), pelo título e pelo nome das rubricas. As expressões já
// estão normalizadas (texto.ParaPalavras): "13º" fica "13º", "13o" fica "13O" e "13°" (grau) vira "13". O "13" sozinho
// não vale: é o dia 13 de uma data.
var (
	termosDoDecimo = []string{"13º", "13O", "13 SALARIO", "13 SAL", "DECIMO TERCEIRO", "GRATIFICACAO NATALINA", "ADIANTAMENTO 13",
		"ADTO 13", "ADIANT 13", "PARCELA 13", "PARC 13"}
	termosDaPrimeira = []string{"1ª PARCELA", "1A PARCELA", "1 PARCELA", "PRIMEIRA PARCELA", "1ª PARC", "1A PARC", "1 PARC", "PRIMEIRA PARC"}
	termosDaSegunda  = []string{"2ª PARCELA", "2A PARCELA", "2 PARCELA", "SEGUNDA PARCELA", "2ª PARC", "2A PARC", "2 PARC", "SEGUNDA PARC"}
	reAnoDoDecimo    = regexp.MustCompile(`(?:^|[^\d/])13/(\d{4})(?:$|[^\d/])`)
	reAno            = regexp.MustCompile(`\b(20\d{2})\b`)
)

// DoDecimo diz se o texto (o título ou o nome de uma rubrica) é do 13º salário e, se o texto diz, de qual parcela (1 ou
// 2; 0 quando não diz).
func DoDecimo(t string) (decimo bool, parcela int) {
	n := texto.ParaPalavras(t)
	switch {
	case texto.TemPalavra(n, termosDaPrimeira...):
		parcela = 1
	case texto.TemPalavra(n, termosDaSegunda...):
		parcela = 2
	}
	return texto.TemPalavra(n, termosDoDecimo...), parcela
}

// lerTituloDoDecimo olha as linhas de antes da tabela: se alguma diz que o holerite é do 13º, de qual parcela e de que
// ano ("Competência: 13/2026", ou o ano da própria linha do título).
func (l *Lido) lerTituloDoDecimo(linhas []Linha) {
	for _, linha := range linhas {
		t := linha.Texto()
		if m := reAnoDoDecimo.FindStringSubmatch(t); m != nil && l.AnoNoTitulo == 0 {
			l.DecimoNoTitulo = true
			l.AnoNoTitulo, _ = strconv.Atoi(m[1])
		}
		decimo, parcela := DoDecimo(t)
		if !decimo {
			continue
		}
		l.DecimoNoTitulo = true
		if parcela != 0 && l.ParcelaNoTitulo == 0 {
			l.ParcelaNoTitulo = parcela
		}
		if m := reAno.FindString(t); m != "" && l.AnoNoTitulo == 0 {
			l.AnoNoTitulo, _ = strconv.Atoi(m)
		}
	}
}
