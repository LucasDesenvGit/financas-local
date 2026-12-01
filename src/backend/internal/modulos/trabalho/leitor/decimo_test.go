package leitor

import (
	"testing"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/leitor/ficticios"
)

// O título e as rubricas do 13º (#766, ADR 0065): "13º" e "13o" valem, o dia 13 de uma data não.
func TestDoDecimo(t *testing.T) {
	t.Parallel()
	casos := []struct {
		texto   string
		decimo  bool
		parcela int
	}{
		{"13º SALARIO", true, 0},
		{"13o salário - 1ª parcela", true, 1},
		{"13° Salário 2ª Parcela", true, 2},
		{"Décimo Terceiro Salário", true, 0},
		{"DECIMO TERCEIRO SALARIO PRIMEIRA PARCELA", true, 1},
		{"GRATIFICACAO NATALINA SEGUNDA PARCELA", true, 2},
		{"INSS S/ 13º", true, 0},
		{"ADIANTAMENTO 13 SALARIO", true, 0},
		{"ADTO 13", true, 0},
		{"SALARIO", false, 0},
		{"Vencimento 13/10/2026", false, 0},
		{"HORAS EXTRAS 13%", false, 0},
		{"Recibo de Pagamento de Salário", false, 0},
		{"1ª PARCELA DO EMPRESTIMO", false, 1}, // a parcela sozinha não faz o 13º
		{"", false, 0},
	}
	for _, c := range casos {
		decimo, parcela := DoDecimo(c.texto)
		if decimo != c.decimo || parcela != c.parcela {
			t.Errorf("DoDecimo(%q) = %v, %d; quer %v, %d", c.texto, decimo, parcela, c.decimo, c.parcela)
		}
	}
}

func TestInterpretarLeOTituloDoDecimo(t *testing.T) {
	t.Parallel()
	casos := []struct {
		nome    string
		pagina  []ficticios.Texto
		decimo  bool
		parcela int
		ano     int
	}{
		{"1ª parcela", ficticios.Decimo1aParcela(), true, 1, 0},
		{"2ª parcela", ficticios.Decimo2aParcela(), true, 2, 0},
		{"holerite comum", ficticios.ViaClassica(), false, 0, 0},
		{"o 13º só nas linhas, o título é o do mês", ficticios.DecimoJunto(), false, 0, 0},
		{"competência 13/2026", ficticios.Pagina(
			ficticios.Linha(0, 30, "EMPRESA FICTÍCIA DE TESTES LTDA", 330, "Folha de pagamento"),
			ficticios.Linha(0, 30, "CNPJ: 12.345.678/0001-95", 330, "Competência: 13/2026"),
			ficticios.Linha(0, 30, "Cód.", 65, "Descrição", 330, "Vencimentos", 430, "Descontos"),
			ficticios.Linha(0, 30, "050", 65, "13º SALARIO", 340, "5.000,00"),
		), true, 0, 2026},
		{"vale a primeira parcela e o primeiro ano dito", ficticios.Pagina(
			ficticios.Linha(0, 30, "EMPRESA FICTÍCIA DE TESTES LTDA", 330, "Recibo do 13º Salário 1ª Parcela de 2026"),
			ficticios.Linha(0, 30, "CNPJ: 12.345.678/0001-95", 330, "13º salário 2ª parcela referente a 2025"),
			ficticios.Linha(0, 30, "Complemento do 13º salário"),
			ficticios.Linha(0, 30, "Cód.", 65, "Descrição", 330, "Vencimentos", 430, "Descontos"),
			ficticios.Linha(0, 30, "050", 65, "13º SALARIO", 340, "5.000,00"),
		), true, 1, 2026},
		{"ano na linha do título", ficticios.Pagina(
			ficticios.Linha(0, 30, "EMPRESA FICTÍCIA DE TESTES LTDA", 330, "Recibo do 13º Salário de 2025"),
			ficticios.Linha(0, 30, "CNPJ: 12.345.678/0001-95"),
			ficticios.Linha(0, 30, "Cód.", 65, "Descrição", 330, "Vencimentos", 430, "Descontos"),
			ficticios.Linha(0, 30, "050", 65, "13º SALARIO", 340, "5.000,00"),
		), true, 0, 2025},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			t.Parallel()
			l := ler(t, [][]ficticios.Texto{c.pagina})
			if l.DecimoNoTitulo != c.decimo || l.ParcelaNoTitulo != c.parcela || l.AnoNoTitulo != c.ano {
				t.Errorf("título: 13º=%v parcela=%d ano=%d; quer %v, %d, %d", l.DecimoNoTitulo, l.ParcelaNoTitulo, l.AnoNoTitulo,
					c.decimo, c.parcela, c.ano)
			}
		})
	}
}

// O holerite do 13º lê como qualquer outro: as linhas, a competência e a prova real.
func TestInterpretarOHoleriteDo2aParcela(t *testing.T) {
	t.Parallel()
	l := ler(t, [][]ficticios.Texto{ficticios.Decimo2aParcela()})
	const quer = "050|13º SALARIO|12,00|5000.00|P\n051|ADIANTAMENTO 13º SALARIO||2500.00|D\n998|INSS S/ 13º|14,00|988.07|D\n999|IRRF S/ 13º||400.00|D\n"
	if got := rubricas(l); got != quer {
		t.Errorf("rubricas:\n%s\nquer:\n%s", got, quer)
	}
	if l.Mes == nil || l.Mes.String() != "2026-12-01" || emTexto(l.FgtsDoMes) != "400.00" || emTexto(l.Liquido) != "1111.93" {
		t.Errorf("mês=%v fgts=%s líquido=%s", l.Mes, emTexto(l.FgtsDoMes), emTexto(l.Liquido))
	}
	for _, p := range l.Provas {
		if !p.Bateu {
			t.Errorf("a prova %q não bateu: %+v", p.Descricao, p)
		}
	}
}
