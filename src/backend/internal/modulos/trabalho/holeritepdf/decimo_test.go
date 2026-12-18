package holeritepdf

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/decimoterceiro"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/holerite"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/leitor"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/leitor/ficticios"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

func rubrica(descricao string, provento bool, tipo int64) RubricaLida {
	return RubricaLida{Rubrica: leitor.Rubrica{Descricao: descricao, Provento: provento}, Tipo: tipo}
}

// O reconhecimento do holerite do 13º (#766, ADR 0065): pelo título e pelas rubricas; o que traz salário do mês fica no
// holerite do mês, e a parcela vem do título, das rubricas ou do INSS e do IRRF.
func TestReconhecerDecimo(t *testing.T) {
	t.Parallel()
	salario := rubrica("SALARIO", true, holerite.TipoSalario)
	decimo := rubrica("13º SALARIO", true, holerite.OutroProvento)
	inss := rubrica("INSS S/ 13º", false, holerite.TipoInss)
	irrf := rubrica("IRRF", false, holerite.TipoIrrf)
	inssComum := rubrica("INSS", false, holerite.TipoInss)
	irrfComum := rubrica("IRRF", false, holerite.TipoIrrf)
	vale := rubrica("VALE TRANSPORTE", false, holerite.ValeTransporte)
	adiantado := rubrica("ADIANTAMENTO 13º SALARIO", false, holerite.OutroDesconto)
	media := rubrica("MEDIA HORAS EXTRAS", true, holerite.HoraExtra)
	titulo := func(parcela int) leitor.Lido { return leitor.Lido{DecimoNoTitulo: true, ParcelaNoTitulo: parcela} }
	casos := []struct {
		nome       string
		lido       leitor.Lido
		rubricas   []RubricaLida
		eDecimo    bool
		junto      bool
		parcela    int
		comentario string
	}{
		{"holerite comum", leitor.Lido{}, []RubricaLida{salario, inss, irrf}, false, false, 0, ""},
		{"nenhuma rubrica", leitor.Lido{}, nil, false, false, 0, ""},
		{"título e 1ª parcela", titulo(1), []RubricaLida{decimo}, true, false, 1, ""},
		{"título e 2ª parcela", titulo(2), []RubricaLida{decimo, adiantado, inss, irrf}, true, false, 2, ""},
		{"o título não diz a parcela, o provento diz", titulo(0), []RubricaLida{rubrica("13º SALARIO 1ª PARCELA", true, holerite.OutroProvento)},
			true, false, 1, ""},
		{"sem título nem parcela, com a 1ª parcela abatida: 2ª", leitor.Lido{}, []RubricaLida{decimo, adiantado}, true, false, 2, ""},
		{"sem título nem parcela, com INSS: 2ª", leitor.Lido{}, []RubricaLida{decimo, inss}, true, false, 2, ""},
		{"sem título nem parcela, só o INSS (sem o nome do 13º), antes do provento: 2ª", leitor.Lido{}, []RubricaLida{inssComum, decimo}, true, false, 2, ""},
		{"sem título nem parcela, só o IRRF (sem o nome do 13º): 2ª", leitor.Lido{}, []RubricaLida{decimo, irrfComum}, true, false, 2, ""},
		{"sem título nem parcela, só um desconto comum: 1ª", leitor.Lido{}, []RubricaLida{decimo, vale}, true, false, 1, ""},
		{"o provento diz a 2ª parcela", leitor.Lido{}, []RubricaLida{rubrica("13º SALARIO 2ª PARCELA", true, holerite.OutroProvento)}, true, false, 2, ""},
		{"vale a primeira parcela dita pelos proventos", leitor.Lido{}, []RubricaLida{rubrica("13º SALARIO 1ª PARCELA", true, holerite.OutroProvento),
			rubrica("13º SALARIO 2ª PARCELA", true, holerite.OutroProvento)}, true, false, 1, ""},
		{"sem título nem parcela, sem descontos: 1ª", leitor.Lido{}, []RubricaLida{decimo}, true, false, 1, ""},
		{"o título vale mais que as rubricas", titulo(1), []RubricaLida{rubrica("13º SALARIO 2ª PARCELA", true, holerite.OutroProvento)},
			true, false, 1, ""},
		{"só pelas rubricas, com a média das horas extras sem o nome do 13º: fica no mês", leitor.Lido{},
			[]RubricaLida{decimo, media}, true, true, 0, ""},
		{"com o título, a média sem o nome do 13º é do 13º", titulo(2), []RubricaLida{decimo, media, inss}, true, false, 2, ""},
		{"13º e salário no mesmo holerite: junto, fica no mês", leitor.Lido{}, []RubricaLida{salario, decimo, inss}, true, true, 0, ""},
		{"título do 13º com salário comum: junto", titulo(0), []RubricaLida{salario, decimo}, true, true, 0, ""},
		{"título do 13º, rubricas sem o nome do 13º e sem salário", titulo(1), []RubricaLida{rubrica("VALOR PAGO", true, holerite.OutroProvento)},
			true, false, 1, ""},
		{"só o desconto de 13º num holerite comum não faz dele um 13º", leitor.Lido{}, []RubricaLida{salario, adiantado}, false, false, 0, ""},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			t.Parallel()
			eDecimo, junto, parcela := reconhecerDecimo(c.lido, c.rubricas)
			if eDecimo != c.eDecimo || junto != c.junto || parcela != c.parcela {
				t.Fatalf("13º=%v junto=%v parcela=%d; quer %v, %v, %d", eDecimo, junto, parcela, c.eDecimo, c.junto, c.parcela)
			}
		})
	}
}

func TestAlgumaDoDecimo(t *testing.T) {
	t.Parallel()
	if algumaDoDecimo([]RubricaConfirmada{{Descricao: "SALARIO"}, {Descricao: "INSS"}}) || algumaDoDecimo(nil) {
		t.Error("holerite comum")
	}
	if !algumaDoDecimo([]RubricaConfirmada{{Descricao: "SALARIO"}, {Descricao: "13º SALARIO 2ª PARCELA"}}) {
		t.Error("13º junto")
	}
}

// confirmacaoDoDecimo é o corpo do "Confirmar" do PDF do 13º, com o ano, a parcela e a data que a prévia sugeriu.
func confirmacaoDoDecimo(t *testing.T, p Previa, mudar func(*DecimoConfirmado)) string {
	t.Helper()
	if p.Decimo == nil || p.Decimo.Junto {
		t.Fatalf("a prévia não é de um 13º à parte: %+v", p.Decimo)
	}
	d := DecimoConfirmado{Ano: p.Decimo.Ano, Parcela: p.Decimo.Parcela, Em: p.Decimo.Em}
	if mudar != nil {
		mudar(&d)
	}
	c := Confirmacao{SalarioBase: p.SalarioBase, BaseInss: p.BaseInss, BaseFgts: p.BaseFgts, FgtsDoMes: p.FgtsDoMes, Decimo: &d}
	for _, r := range p.Rubricas {
		c.Rubricas = append(c.Rubricas, RubricaConfirmada{Codigo: r.Codigo, Descricao: r.Descricao, Referencia: r.Referencia, Valor: r.Valor,
			Provento: r.Provento, Tipo: r.Tipo})
	}
	b, err := json.Marshal(c)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func (a ambiente) decimoDoAno(empregoId int64) decimoterceiro.Resposta {
	a.t.Helper()
	r := a.chamar("GET", fmt.Sprintf("/api/trabalho/empregos/%d/decimo-terceiro/2026", empregoId), "")
	r.ConferirStatus(a.t, http.StatusOK)
	return decodificar[decimoterceiro.Resposta](a.t, r)
}

func (a ambiente) holeritesDoEmprego(empregoId int64) []holerite.Resumo {
	a.t.Helper()
	return decodificar[[]holerite.Resumo](a.t, a.chamar("GET", fmt.Sprintf("/api/trabalho/empregos/%d/holerites", empregoId), ""))
}

func descricoesDasComparacoes(cs []Comparacao) string {
	var d []string
	for _, c := range cs {
		d = append(d, c.Descricao)
	}
	return strings.Join(d, ", ")
}

func TestPreviaDoHoleriteDoDecimo(t *testing.T) {
	t.Parallel()
	a := novo(t)
	id := a.emprego("5000", `,"cnpj":"12.345.678/0001-95"`)

	// A 2ª parcela: o título diz, o mês é dezembro e as linhas são do 13º.
	p := a.previa(id, ficticios.Decimo2aParcela())
	if p.Decimo == nil || p.Decimo.Junto || p.Decimo.Ano != 2026 || p.Decimo.Parcela != 2 || p.Existente != nil {
		t.Fatalf("2ª parcela: %+v", p.Decimo)
	}
	if !temAviso(p, "Este é o holerite do 13º salário (2ª parcela): ele vai para Trabalho › 13º, e o holerite de dezembro não muda.") ||
		temAviso(p, "está fechado") || temAviso(p, "vai ser trocado") || temAviso(p, "Não achei os totais") {
		t.Errorf("avisos: %v", p.Avisos)
	}
	// Lido × calculado do 13º (e não do mês): o INSS, o IRRF, o líquido da 2ª e o FGTS, contra o cálculo do 13º do ano.
	if got := descricoesDasComparacoes(p.Comparacoes); got != "INSS do 13º, IRRF do 13º, 2ª parcela (líquido), FGTS da 2ª parcela" {
		t.Fatalf("comparações: %s", got)
	}
	calculado := a.decimoDoAno(id)
	if p.Comparacoes[0].Lido.Decimal().StringFixed(2) != "988.07" || !p.Comparacoes[0].Calculado.Decimal().Equal(calculado.Inss.Valor.Decimal()) ||
		p.Comparacoes[1].Lido.Decimal().StringFixed(2) != "400.00" || !p.Comparacoes[1].Calculado.Decimal().Equal(calculado.Irrf.Valor.Decimal()) ||
		p.Comparacoes[2].Lido.Decimal().StringFixed(2) != "1111.93" || !p.Comparacoes[2].Calculado.Decimal().Equal(calculado.SegundaCalculada.Decimal()) ||
		p.Comparacoes[3].Lido.Decimal().StringFixed(2) != "400.00" {
		t.Errorf("comparações: %+v\n13º calculado: %+v", p.Comparacoes, calculado.Calculo)
	}

	// A 2ª já informada à mão (#941): a prévia avisa que o lido vai trocá-la.
	a.chamar("PUT", fmt.Sprintf("/api/trabalho/empregos/%d/decimo-terceiro/2026/segunda", id), `{"segundaParcelaValor":1000}`).ConferirStatus(t, http.StatusOK)
	if p := a.previa(id, ficticios.Decimo2aParcela()); !temAviso(p, "A 2ª parcela do 13º de 2026 que você informou (R$ 1.000,00) vai ser trocada pelo lido.") {
		t.Errorf("avisos com a 2ª informada: %v", p.Avisos)
	}

	// A 1ª parcela: novembro, a data sugerida é o fim do mês, e o lido é o valor e o FGTS.
	p = a.previa(id, ficticios.Decimo1aParcela())
	if p.Decimo == nil || p.Decimo.Junto || p.Decimo.Ano != 2026 || p.Decimo.Parcela != 1 || p.Decimo.Em == nil || p.Decimo.Em.String() != "2026-11-30" {
		t.Fatalf("1ª parcela: %+v", p.Decimo)
	}
	if got := descricoesDasComparacoes(p.Comparacoes); got != "1ª parcela, FGTS da 1ª parcela" || p.Comparacoes[0].Lido.Decimal().StringFixed(2) != "2500.00" ||
		p.Comparacoes[0].Calculado.Decimal().StringFixed(2) != "2500.00" {
		t.Errorf("comparações: %+v", p.Comparacoes)
	}

	// O holerite comum não tem nada do 13º; o que traz o 13º junto fica no mês, e a prévia diz.
	if comum := a.previa(id, ficticios.ViaClassica()); comum.Decimo != nil || temAviso(comum, "13º") {
		t.Errorf("holerite comum: %+v, avisos %v", comum.Decimo, comum.Avisos)
	}
	junto := a.previa(id, ficticios.DecimoJunto())
	if junto.Decimo == nil || !junto.Decimo.Junto || junto.Decimo.Parcela != 0 || !temAviso(junto, "Este holerite traz o 13º junto com o mês; ele fica no holerite do mês") {
		t.Errorf("13º junto: %+v, avisos %v", junto.Decimo, junto.Avisos)
	}
	// O que fica no mês segue o fluxo do mês: o lido × calculado é o do holerite.
	if junto.Mes == nil || junto.Mes.String() != "2026-12-01" || len(junto.Comparacoes) != 3 || junto.Comparacoes[0].Descricao != "INSS" {
		t.Errorf("13º junto no mês: %v, %+v", junto.Mes, junto.Comparacoes)
	}
}

// Sem o ano no PDF, vale o de agora, e a prévia avisa; sem a competência, a data da 1ª é 30/11.
func TestPreviaDoDecimoSemOAno(t *testing.T) {
	t.Parallel()
	a := novo(t)
	id := a.emprego("5000", "")
	p := a.previa(id, ficticios.Pagina(
		ficticios.Linha(0, 30, "EMPRESA FICTÍCIA DE TESTES LTDA", 330, "Recibo de 13º Salário"),
		ficticios.Linha(0, 30, "Cód.", 65, "Descrição", 330, "Vencimentos", 430, "Descontos"),
		ficticios.Linha(0, 30, "050", 65, "13º SALARIO 1ª PARCELA", 340, "2.500,00"),
	))
	if p.Decimo == nil || p.Decimo.Ano != 2026 || p.Decimo.Parcela != 1 || p.Decimo.Em.String() != "2026-11-30" ||
		!temAviso(p, "Não achei o ano do 13º no PDF: confira o ano (2026).") {
		t.Errorf("sem o ano: %+v, avisos %v", p.Decimo, p.Avisos)
	}
	// Emprego que não tem 13º no ano (estágio): a prévia diz e não compara.
	estagio := a.emprego("1500", `,"regime":2`)
	p = a.previa(estagio, ficticios.Decimo2aParcela())
	if !temAviso(p, "Este emprego não tem 13º calculado em 2026") || len(p.Comparacoes) != 0 {
		t.Errorf("estágio: avisos %v, comparações %+v", p.Avisos, p.Comparacoes)
	}
}

// O 13º lido vai para o 13º do ano e não toca no holerite do mês; o "Desfazer" devolve o que havia.
func TestConfirmarOHoleriteDoDecimo(t *testing.T) {
	t.Parallel()
	a := novo(t)
	id := a.emprego("5000", `,"cnpj":"12.345.678/0001-95"`)
	// O holerite de dezembro (a estimativa aberta) e o de novembro, lido do PDF comum, não mudam com o 13º.
	dezembro := decodificar[holerite.Holerite](t, a.chamar("POST", fmt.Sprintf("/api/trabalho/empregos/%d/holerites", id), `{"mes":"2026-12"}`))
	antes := a.holeritesDoEmprego(id)

	// 1ª parcela: a data e o valor lidos viram a 1ª informada.
	p := a.previa(id, ficticios.Decimo1aParcela())
	r := a.confirmar(id, confirmacaoDoDecimo(t, p, nil))
	r.ConferirStatus(t, http.StatusCreated)
	g1 := decodificar[Gravado](t, r)
	if g1.Holerite != nil || g1.Decimo == nil || g1.Desfazer == "" {
		t.Fatalf("gravado: %+v", g1)
	}
	d := a.decimoDoAno(id)
	if !d.Primeira.Informada || d.Primeira.Valor.Decimal().StringFixed(2) != "2500.00" || d.Primeira.Data.String() != "2026-11-30" || !d.Primeira.DataInformada {
		t.Fatalf("1ª parcela do 13º: %+v", d.Primeira)
	}
	if got := descricoesDasComparacoes(d.Comparacoes); got != "1ª parcela, FGTS da 1ª parcela" {
		t.Errorf("lido × calculado do 13º: %s", got)
	}

	// 2ª parcela: o INSS, o IRRF, o líquido e o FGTS lidos, sem mexer na 1ª.
	r = a.confirmar(id, confirmacaoDoDecimo(t, a.previa(id, ficticios.Decimo2aParcela()), nil))
	r.ConferirStatus(t, http.StatusCreated)
	g2 := decodificar[Gravado](t, r)
	d = a.decimoDoAno(id)
	if got := descricoesDasComparacoes(d.Comparacoes); got != "1ª parcela, FGTS da 1ª parcela, INSS do 13º, IRRF do 13º, 2ª parcela (líquido), FGTS da 2ª parcela" ||
		d.Primeira.Valor.Decimal().StringFixed(2) != "2500.00" {
		t.Errorf("lido × calculado do 13º: %s; 1ª %+v", got, d.Primeira)
	}
	if g2.Decimo == nil || len(g2.Decimo.Comparacoes) != 6 {
		t.Errorf("gravado da 2ª: %+v", g2.Decimo)
	}
	// #941: o líquido lido vale como a 2ª informada, sem data (o PDF não diz quando veio).
	if !d.Segunda.ValorInformado || d.Segunda.DataInformada || d.Segunda.Valor.Decimal().StringFixed(2) != "1111.93" {
		t.Errorf("2ª parcela do 13º: %+v", d.Segunda)
	}

	// Os holerites dos meses ficam como estavam: nada novo, e o de dezembro continua a estimativa aberta.
	depois := a.holeritesDoEmprego(id)
	if fmt.Sprint(depois) != fmt.Sprint(antes) || len(depois) != 1 {
		t.Errorf("holerites antes %+v e depois %+v do 13º", antes, depois)
	}
	h := decodificar[holerite.Holerite](t, a.chamar("GET", fmt.Sprintf("/api/trabalho/holerites/%d", dezembro.Id), ""))
	if h.Situacao != holerite.Aberto || h.Origem != holerite.Calculado {
		t.Errorf("holerite de dezembro: %+v", h)
	}
	// O mês do 13º não fica "fechado" para um holerite comum: a prévia do mês não acha nada lá.
	if p := a.previa(id, ficticios.DecimoJunto()); p.Existente == nil || p.Existente.Id != dezembro.Id || p.Existente.Situacao != holerite.Aberto {
		t.Errorf("o mês de dezembro: %+v", p.Existente)
	}

	// Desfazer a 2ª devolve só a 2ª; desfazer a 1ª devolve a 1ª (que não existia). A chave vale uma vez só.
	a.desfazer(id, g2.Desfazer).ConferirStatus(t, http.StatusNoContent)
	d = a.decimoDoAno(id)
	if got := descricoesDasComparacoes(d.Comparacoes); got != "1ª parcela, FGTS da 1ª parcela" || d.Segunda.Informada {
		t.Errorf("depois de desfazer a 2ª: %s; 2ª %+v", got, d.Segunda)
	}
	a.desfazer(id, g2.Desfazer).ConferirStatus(t, http.StatusNotFound)
	outro := a.emprego("5000", "")
	a.desfazer(outro, g1.Desfazer).ConferirStatus(t, http.StatusNotFound)
	a.desfazer(id, g1.Desfazer).ConferirStatus(t, http.StatusNoContent)
	if d = a.decimoDoAno(id); d.Primeira.Informada || len(d.Comparacoes) != 0 {
		t.Errorf("depois de desfazer a 1ª: %+v, %+v", d.Primeira, d.Comparacoes)
	}
}

// O FGTS só é gravado quando o PDF o imprimia; sem ele, o lido do 13º fica sem FGTS e o FGTS do 13º segue estimado.
func TestOFgtsDoDecimoSoSeOPdfImprimia(t *testing.T) {
	t.Parallel()
	a := novo(t)
	id := a.emprego("5000", "")
	sem := func(provento, desconto string) []ficticios.Texto {
		return ficticios.Pagina(
			ficticios.Linha(0, 30, "EMPRESA FICTÍCIA DE TESTES LTDA", 330, "Recibo de 13º Salário - 2ª Parcela"),
			ficticios.Linha(0, 30, "Competência: Dezembro/2026"),
			ficticios.Linha(0, 30, "Cód.", 65, "Descrição", 330, "Vencimentos", 430, "Descontos"),
			ficticios.Linha(0, 30, "050", 65, "13º SALARIO", 340, provento),
			ficticios.Linha(0, 30, "998", 65, "INSS S/ 13º", 445, desconto),
		)
	}
	semTotais := a.previa(id, sem("5.000,00", "988,07"))
	if !temAviso(semTotais, "Não achei os totais no PDF") {
		t.Errorf("sem os totais impressos, a prévia do 13º avisa: %v", semTotais.Avisos)
	}
	a.confirmar(id, confirmacaoDoDecimo(t, semTotais, nil)).ConferirStatus(t, http.StatusCreated)
	if got := descricoesDasComparacoes(a.decimoDoAno(id).Comparacoes); got != "INSS do 13º, IRRF do 13º, 2ª parcela (líquido)" {
		t.Errorf("sem FGTS impresso: %s", got)
	}
	// A base do FGTS impressa vale (8% dela).
	comBase := ficticios.Pagina(
		ficticios.Linha(0, 30, "EMPRESA FICTÍCIA DE TESTES LTDA", 330, "Recibo de 13º Salário - 2ª Parcela"),
		ficticios.Linha(0, 30, "Competência: Dezembro/2026"),
		ficticios.Linha(0, 30, "Cód.", 65, "Descrição", 330, "Vencimentos", 430, "Descontos"),
		ficticios.Linha(0, 30, "050", 65, "13º SALARIO", 340, "5.000,00"),
		ficticios.Linha(0, 30, "998", 65, "INSS S/ 13º", 445, "988,07"),
		ficticios.Linha(0, 30, "Base FGTS: 5.000,00"),
	)
	a.confirmar(id, confirmacaoDoDecimo(t, a.previa(id, comBase), nil)).ConferirStatus(t, http.StatusCreated)
	c := a.decimoDoAno(id).Comparacoes
	if got := descricoesDasComparacoes(c); got != "INSS do 13º, IRRF do 13º, 2ª parcela (líquido), FGTS da 2ª parcela" || c[3].Lido.Decimal().StringFixed(2) != "400.00" {
		t.Errorf("com a base do FGTS: %+v", c)
	}
}

func TestConfirmarODecimoRecusa(t *testing.T) {
	t.Parallel()
	a := novo(t)
	id := a.emprego("5000", "")
	pj := a.emprego("9000", `,"regime":3`)
	p := a.previa(id, ficticios.Decimo1aParcela())
	casos := []struct {
		nome     string
		emprego  int64
		corpo    string
		status   int
		mensagem string
	}{
		{"parcela 3", id, confirmacaoDoDecimo(t, p, func(d *DecimoConfirmado) { d.Parcela = 3 }), 400, "A parcela do 13º é a 1ª ou a 2ª."},
		{"1ª sem data", id, confirmacaoDoDecimo(t, p, func(d *DecimoConfirmado) { d.Em = nil }), 400, "A 1ª parcela do 13º de 2026 é paga em 2026: informe a data."},
		{"1ª com data de outro ano", id, confirmacaoDoDecimo(t, p, func(d *DecimoConfirmado) { d.Em = &tipos.Data{} }), 400,
			"A 1ª parcela do 13º de 2026 é paga em 2026: informe a data."},
		{"ano fora do limite", id, confirmacaoDoDecimo(t, p, func(d *DecimoConfirmado) { d.Ano = 1899 }), 400, "O ano do 13º vai de 1900 a 2200."},
		{"ano acima do limite", id, confirmacaoDoDecimo(t, p, func(d *DecimoConfirmado) { d.Ano = 2201 }), 400, "O ano do 13º vai de 1900 a 2200."},
		{"1900 passa do limite e cai na admissão", id, confirmacaoDoDecimo(t, p, func(d *DecimoConfirmado) { d.Ano, d.Parcela = 1900, 2 }), 400,
			decimoterceiro.MensagemForaDoAno},
		{"ano antes da admissão", id, confirmacaoDoDecimo(t, p, func(d *DecimoConfirmado) { d.Ano, d.Parcela = 2023, 2 }), 400,
			decimoterceiro.MensagemForaDoAno},
		{"PJ não tem 13º", pj, confirmacaoDoDecimo(t, p, nil), 400, decimoterceiro.MensagemSemDecimo},
		{"emprego que não existe", 999, confirmacaoDoDecimo(t, p, nil), 404, ""},
		{"sem linhas", id, `{"decimo":{"ano":2026,"parcela":1,"em":"2026-11-30"},"rubricas":[]}`, 400,
			"O holerite precisa de pelo menos uma linha (e vai até 100)."},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			r := a.confirmar(c.emprego, c.corpo)
			r.ConferirStatus(t, c.status)
			if c.mensagem != "" {
				conferirMensagem(t, r, c.mensagem)
			}
		})
	}
	// O que foi recusado não grava nada.
	if d := a.decimoDoAno(id); d.Primeira.Informada || len(d.Comparacoes) != 0 {
		t.Errorf("depois das recusas: %+v", d)
	}
}

// O ano 2200 ainda vale (o limite de cima é inclusivo).
func TestConfirmarODecimoNoUltimoAno(t *testing.T) {
	t.Parallel()
	a := novo(t)
	id := a.emprego("5000", "")
	p := a.previa(id, ficticios.Decimo2aParcela())
	a.confirmar(id, confirmacaoDoDecimo(t, p, func(d *DecimoConfirmado) { d.Ano = 2200 })).ConferirStatus(t, http.StatusCreated)
}

// O 13º junto com o mês é o holerite do mês: grava nele, e ele guarda que traz o 13º (para o FGTS não contar de novo).
func TestOHoleriteComODecimoJuntoFicaNoMes(t *testing.T) {
	t.Parallel()
	a := novo(t)
	id := a.emprego("5000", `,"cnpj":"12.345.678/0001-95"`)
	p := a.previa(id, ficticios.DecimoJunto())
	r := a.confirmar(id, confirmacao(p, "2026-12-01", nil))
	r.ConferirStatus(t, http.StatusCreated)
	g := decodificar[Gravado](t, r)
	if g.Holerite == nil || g.Decimo != nil || g.Holerite.Mes.String() != "2026-12-01" || g.Holerite.Calculo == nil || !g.Holerite.Calculo.TrazDecimo ||
		g.Holerite.Calculo.FgtsDoMes.Decimal().StringFixed(2) != "600.00" {
		t.Fatalf("gravado: %+v", g)
	}
	if d := a.decimoDoAno(id); len(d.Comparacoes) != 0 || d.Primeira.Informada {
		t.Errorf("o 13º do ano não muda: %+v", d)
	}
	// O holerite comum não leva a marca.
	comum := decodificar[Gravado](t, a.confirmar(id, confirmacao(a.previa(id, ficticios.ViaClassica()), "2026-10-01", nil)))
	if comum.Holerite.Calculo.TrazDecimo {
		t.Errorf("o holerite comum não traz 13º: %+v", comum.Holerite.Calculo)
	}
	corpo, err := json.Marshal(comum.Holerite.Calculo)
	if err != nil || strings.Contains(string(corpo), "trazDecimo") {
		t.Errorf("o JSON do holerite comum não ganha campo novo: %s (%v)", corpo, err)
	}
}

// O holerite do 13º não tem o adiantamento descontado: no emprego que paga em duas vezes, ele não é o recibo do dia 15
// (#866) e grava no 13º sem o "Gravar mesmo assim".
func TestDecimoNoEmpregoQuePagaEmDuasVezes(t *testing.T) {
	t.Parallel()
	a := novo(t)
	id := a.emprego("5000", `,"cnpj":"12.345.678/0001-95","adiantamentoQuinzenal":true`)
	r := a.confirmar(id, confirmacaoDoDecimo(t, a.previa(id, ficticios.Decimo1aParcela()), nil))
	r.ConferirStatus(t, http.StatusCreated)
	if g := decodificar[Gravado](t, r); g.Decimo == nil || g.Holerite != nil {
		t.Fatalf("gravado: %+v", g)
	}
}
