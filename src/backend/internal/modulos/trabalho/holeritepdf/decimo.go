package holeritepdf

import (
	"context"
	"fmt"

	"github.com/shopspring/decimal"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/decimoterceiro"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/emprego"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/encargos"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/holerite"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/leitor"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// O holerite do 13º em PDF (#766, ADR 0065): vai para o 13º do ano, e não para o holerite do mês. O PDF que junta o mês
// e o 13º no mesmo holerite (a 2ª parcela paga com dezembro) continua sendo o holerite do mês: não se separa.

// Decimo é o que a prévia diz do 13º; nulo, o PDF é um holerite comum.
type Decimo struct {
	// Junto: o holerite traz o 13º junto com o mês e fica no holerite do mês, como sempre.
	Junto bool `json:"junto"`
	// Ano e Parcela (1 ou 2) são o que o site reconheceu, e a pessoa corrige. Ano é o do PDF ou, se ele não diz, o de agora.
	Ano     int `json:"ano"`
	Parcela int `json:"parcela"`
	// Em é a sugestão da data da 1ª parcela: o último dia do mês do holerite, ou 30/11.
	Em *tipos.Data `json:"em"`
}

// DecimoConfirmado é o que a tela confirma do 13º: com ele, o holerite vai para o 13º do ano, e o mês não é lido.
type DecimoConfirmado struct {
	Ano     int         `json:"ano"`
	Parcela int         `json:"parcela"`
	Em      *tipos.Data `json:"em"` // só na 1ª parcela: quando veio
}

// reconhecerDecimo diz se o PDF é um holerite do 13º, pelo título e pelas rubricas, e se ele traz o 13º junto com o mês
// (decimo e junto) e de qual parcela (parcela, 1 ou 2, só no que não é junto). A regra:
//   - é do 13º se o título diz ou se alguma linha de provento é só de 13º ("13º salário", "décimo terceiro"...);
//   - fica no holerite do mês (junto) se tem provento comum do mês: o salário, ou, sem o título do 13º, qualquer outro;
//   - a parcela vem do título, depois do nome dos proventos de 13º, depois do desconto de 13º (a 1ª parcela abatida) ou
//     do INSS e do IRRF (só a 2ª tem), e, sem nada disso, é a 1ª.
func reconhecerDecimo(l leitor.Lido, rubricas []RubricaLida) (decimo, junto bool, parcela int) {
	temDecimo, salarioComum, outros := false, 0, 0
	parcelaDoProvento, descontoDoDecimo, inssOuIrrf := 0, false, false
	for _, r := range rubricas {
		eh, p := leitor.DoDecimo(r.Descricao)
		if !r.Provento {
			descontoDoDecimo = descontoDoDecimo || eh
			inssOuIrrf = inssOuIrrf || r.Tipo == holerite.TipoInss || r.Tipo == holerite.TipoIrrf
			continue
		}
		switch {
		case eh:
			temDecimo = true
			if parcelaDoProvento == 0 {
				parcelaDoProvento = p
			}
		case r.Tipo == holerite.TipoSalario:
			salarioComum++
		default:
			outros++
		}
	}
	if !l.DecimoNoTitulo && !temDecimo {
		return false, false, 0
	}
	if salarioComum > 0 || (!l.DecimoNoTitulo && outros > 0) {
		return true, true, 0
	}
	switch {
	case l.ParcelaNoTitulo != 0:
		parcela = l.ParcelaNoTitulo
	case parcelaDoProvento != 0:
		parcela = parcelaDoProvento
	case descontoDoDecimo || inssOuIrrf:
		parcela = 2
	default:
		parcela = 1
	}
	return true, false, parcela
}

// algumaDoDecimo: alguma das linhas confirmadas é de 13º (o holerite do mês traz o 13º junto).
func algumaDoDecimo(rubricas []RubricaConfirmada) bool {
	for _, r := range rubricas {
		if eh, _ := leitor.DoDecimo(r.Descricao); eh {
			return true
		}
	}
	return false
}

// anoEDataDoDecimo: o ano do 13º (o do mês lido, o do título ou o de agora) e a sugestão da data da 1ª parcela.
func (s *Servico) anoEDataDoDecimo(l leitor.Lido) (int, tipos.Data, bool) {
	ano, achou := s.relogio.Agora().Year(), false
	switch {
	case l.Mes != nil:
		ano, achou = l.Mes.Ano(), true
	case l.AnoNoTitulo != 0:
		ano, achou = l.AnoNoTitulo, true
	}
	em := tipos.NovaData(ano, 11, 30)
	if l.Mes != nil {
		em = l.Mes.SomarMeses(1).SomarDias(-1)
	}
	return ano, em, achou
}

// avisarDecimo monta os avisos e o lido × calculado do PDF do 13º: não confere o mês (o PDF não é do mês) e não toca no
// holerite do mês.
func (s *Servico) avisarDecimo(ctx context.Context, e emprego.Emprego, p *Previa, achouOAno bool) error {
	d := p.Decimo
	if len(p.Provas) == 0 {
		p.Avisos = append(p.Avisos, "Não achei os totais no PDF, então não deu para conferir a soma: confira as linhas com o holerite.")
	}
	if err := s.avisarCnpj(ctx, e, p); err != nil {
		return err
	}
	p.Avisos = append(p.Avisos, fmt.Sprintf("Este é o holerite do 13º salário (%dª parcela): ele vai para Trabalho › 13º, e o holerite "+
		"de dezembro não muda.", d.Parcela))
	if !achouOAno {
		p.Avisos = append(p.Avisos, fmt.Sprintf("Não achei o ano do 13º no PDF: confira o ano (%d).", d.Ano))
	}
	atual, err := s.decimo.Obter(ctx, e.Id, d.Ano)
	if decimoterceiro.SemDecimo(err) {
		p.Avisos = append(p.Avisos, fmt.Sprintf("Este emprego não tem 13º calculado em %d (é estágio ou PJ, o ano é de antes da admissão "+
			"ou depois da saída, ou falta a tabela do INSS e do IRRF): não dá para gravar o lido.", d.Ano))
		return nil
	}
	if err != nil {
		return err
	}
	switch {
	case d.Parcela == 1 && atual.Lidos.Primeira != nil:
		p.Avisos = append(p.Avisos, fmt.Sprintf("O 13º de %d já tem a 1ª parcela lida de um PDF: o lido de agora vai trocá-la.", d.Ano))
	case d.Parcela == 1 && atual.Primeira.Informada:
		p.Avisos = append(p.Avisos, fmt.Sprintf("A 1ª parcela do 13º de %d que você informou (%s) vai ser trocada pelo lido.", d.Ano,
			emReais(atual.Primeira.Valor.Decimal())))
	case d.Parcela == 2 && atual.Lidos.Segunda != nil:
		p.Avisos = append(p.Avisos, fmt.Sprintf("O 13º de %d já tem a 2ª parcela lida de um PDF: o lido de agora vai trocá-la.", d.Ano))
	case d.Parcela == 2 && atual.Segunda.ValorInformado:
		p.Avisos = append(p.Avisos, fmt.Sprintf("A 2ª parcela do 13º de %d que você informou (%s) vai ser trocada pelo lido.", d.Ano,
			emReais(atual.Segunda.Valor.Decimal())))
	}
	c := confirmacaoDaPrevia(*p, tipos.NovaData(d.Ano, 12, 1))
	calculo, err := montar(e, c)
	if err != nil {
		return nil // o valor fora do limite aparece ao confirmar; a prévia segue sem o lido × calculado
	}
	p.Comparacoes = decimoterceiro.Comparar(atual.Calculo, gravacaoDoDecimo(c, calculo, d.Parcela, d.Em).Lidos())
	return nil
}

// confirmacaoDaPrevia é a Confirmacao com as linhas como a prévia trouxe (sem a correção da pessoa), para o lido × calculado.
func confirmacaoDaPrevia(p Previa, mes tipos.Data) Confirmacao {
	c := Confirmacao{Mes: mes, SalarioBase: p.SalarioBase, BaseInss: p.BaseInss, BaseFgts: p.BaseFgts, FgtsDoMes: p.FgtsDoMes}
	for _, r := range p.Rubricas {
		c.Rubricas = append(c.Rubricas, RubricaConfirmada{Codigo: r.Codigo, Descricao: r.Descricao, Referencia: r.Referencia,
			Valor: r.Valor, Provento: r.Provento, Tipo: r.Tipo})
	}
	return c
}

// gravacaoDoDecimo é o lido do holerite do 13º, com as somas que o montar fez: o líquido, o INSS e o IRRF. O FGTS é só o
// que o PDF imprime (ou 8% da base do FGTS impressa): sem ele, fica nulo, e o FGTS do 13º segue estimado. Os 8% dos
// proventos do holerite comum não valem aqui: o da 2ª parcela daria 8% do 13º inteiro, e a 1ª já teria o dela.
func gravacaoDoDecimo(c Confirmacao, calculo holerite.Calculo, parcela int, em *tipos.Data) decimoterceiro.Gravacao {
	g := decimoterceiro.Gravacao{Parcela: parcela, Liquido: calculo.Liquido}
	if parcela == 1 { // a data sugerida é a da 1ª (o fim do mês lido, ou 30/11); a 2ª lida fica sem data, como a tela manda
		g.Em = em
	}
	inss, irrf := decimal.Zero, decimal.Zero
	for _, l := range calculo.Descontos {
		switch l.Tipo {
		case holerite.TipoInss:
			inss = inss.Add(l.Valor.Decimal())
		case holerite.TipoIrrf:
			irrf = irrf.Add(l.Valor.Decimal())
		}
	}
	g.Inss, g.Irrf = tipos.Centavos(inss), tipos.Centavos(irrf)
	switch {
	case c.FgtsDoMes != nil:
		g.Fgts = c.FgtsDoMes
	case c.BaseFgts != nil:
		v := tipos.Centavos(c.BaseFgts.Decimal().Mul(encargos.AliquotaFgts))
		g.Fgts = &v
	}
	return g
}

// confirmarDecimo grava o holerite do 13º no 13º do ano. As linhas passam pela mesma conferência do holerite do mês.
func (s *Servico) confirmarDecimo(ctx context.Context, e emprego.Emprego, c Confirmacao) (Gravado, error) {
	d := *c.Decimo
	if d.Ano < 1900 || d.Ano > 2200 {
		return Gravado{}, invalido("O ano do 13º vai de 1900 a 2200.")
	}
	c.Mes = tipos.NovaData(d.Ano, 12, 1)
	calculo, err := montar(e, c)
	if err != nil {
		return Gravado{}, err
	}
	resposta, anterior, err := s.decimo.GravarLido(ctx, e.Id, d.Ano, gravacaoDoDecimo(c, calculo, d.Parcela, d.Em))
	if err != nil {
		return Gravado{}, err
	}
	if err := s.lembrar(ctx, e.Id, c.Rubricas); err != nil {
		return Gravado{}, err
	}
	chave := s.memoria.Guardar(antes{empregoId: e.Id, decimo: &anterior})
	return Gravado{Decimo: &resposta, Desfazer: chave}, nil
}
