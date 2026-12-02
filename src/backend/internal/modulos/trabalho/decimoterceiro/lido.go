package decimoterceiro

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/shopspring/decimal"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/encargos"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/holerite"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// O que o holerite do 13º em PDF trouxe (#766, ADR 0065): guardado em colunas da própria linha do 13º do ano, ao lado
// do que o site calcula. O PDF do 13º não vira holerite do mês.

// LidaPrimeira é a 1ª parcela lida: quanto veio e o FGTS que o PDF imprimia (nil: o PDF não trazia).
type LidaPrimeira struct {
	Valor tipos.Decimal
	Fgts  *tipos.Decimal
}

// LidaSegunda é a 2ª parcela lida: o líquido, o INSS e o IRRF do 13º e o FGTS que o PDF imprimia (nil: não trazia).
type LidaSegunda struct {
	Liquido, Inss, Irrf tipos.Decimal
	Fgts                *tipos.Decimal
}

// Lidos é o lido de cada parcela; nil, a parcela não foi lida de um PDF.
type Lidos struct {
	Primeira *LidaPrimeira
	Segunda  *LidaSegunda
}

// Gravacao é o que o holerite do 13º lido manda gravar. Na 1ª parcela, Em é a data em que veio (vale como a 1ª
// informada) e só Liquido e Fgts contam; na 2ª, Liquido, Inss, Irrf e Fgts.
type Gravacao struct {
	Parcela             int // 1 ou 2
	Em                  *tipos.Data
	Liquido, Inss, Irrf tipos.Decimal
	Fgts                *tipos.Decimal
}

// Lidos é o lido que a gravação deixa na parcela dela.
func (g Gravacao) Lidos() Lidos {
	if g.Parcela == 1 {
		return Lidos{Primeira: &LidaPrimeira{Valor: g.Liquido, Fgts: g.Fgts}}
	}
	return Lidos{Segunda: &LidaSegunda{Liquido: g.Liquido, Inss: g.Inss, Irrf: g.Irrf, Fgts: g.Fgts}}
}

// Anterior é o que as colunas da parcela tinham antes do lido, para o "Desfazer" devolver.
type Anterior struct {
	Ano     int
	Parcela int
	existia bool
	em      *tipos.Data
	valor   *tipos.Decimal
	campos  [4]*tipos.Decimal // 1ª: valor lido, FGTS; 2ª: INSS, IRRF, líquido, FGTS
}

var limiteDoLido = decimal.NewFromInt(10_000_000)

func validarGravacao(ano int, g Gravacao) error {
	valores := []tipos.Decimal{g.Liquido, g.Inss, g.Irrf}
	if g.Fgts != nil {
		valores = append(valores, *g.Fgts)
	}
	for _, v := range valores {
		if d := v.Decimal(); d.IsNegative() || !d.LessThan(limiteDoLido) || !d.Equal(d.Round(2)) {
			return erroDeValidacao("Os valores lidos vão de R$ 0,00 a R$ 9.999.999,99, em centavos.")
		}
	}
	switch {
	case g.Parcela != 1 && g.Parcela != 2:
		return erroDeValidacao("A parcela do 13º é a 1ª ou a 2ª.")
	case g.Parcela == 1 && !g.Liquido.Decimal().IsPositive():
		return erroDeValidacao("O valor da 1ª parcela precisa ser maior que zero.")
	case g.Parcela == 1 && (g.Em == nil || g.Em.Ano() != ano):
		return erroDeValidacao(fmt.Sprintf("A 1ª parcela do 13º de %d é paga em %d: informe a data.", ano, ano))
	}
	return nil
}

// GravarLido grava o holerite do 13º lido do PDF no 13º do ano (a 1ª parcela vale como a informada, com a data e o
// valor). O 13º do emprego e do ano precisa existir (CLT, no ano, com a tabela). Devolve o 13º como ficou e o que havia.
func (s *Servico) GravarLido(ctx context.Context, empregoId int64, ano int, g Gravacao) (Resposta, Anterior, error) {
	if err := validarGravacao(ano, g); err != nil {
		return Resposta{}, Anterior{}, err
	}
	if _, err := s.Obter(ctx, empregoId, ano); err != nil {
		switch {
		case errors.Is(err, errSemDecimo):
			return Resposta{}, Anterior{}, erroDeValidacao(MensagemSemDecimo)
		case errors.Is(err, errForaDoAno):
			return Resposta{}, Anterior{}, erroDeValidacao(MensagemForaDoAno)
		case errors.Is(err, encargos.ErrSemTabela):
			return Resposta{}, Anterior{}, erroDeValidacao(MensagemSemTabela)
		}
		return Resposta{}, Anterior{}, err
	}
	antes := Anterior{Ano: ano, Parcela: g.Parcela}
	var err error
	if g.Parcela == 1 {
		err = s.db.QueryRowContext(ctx, `SELECT "PrimeiraParcelaEm", "PrimeiraParcelaValor", "PrimeiraLidaValor", "PrimeiraLidaFgts"
			FROM "DecimoTerceiro" WHERE "EmpregoId" = ? AND "Ano" = ?`, empregoId, ano).Scan(&antes.em, &antes.valor, &antes.campos[0], &antes.campos[1])
	} else {
		err = s.db.QueryRowContext(ctx, `SELECT "SegundaLidaInss", "SegundaLidaIrrf", "SegundaLidaLiquido", "SegundaLidaFgts"
			FROM "DecimoTerceiro" WHERE "EmpregoId" = ? AND "Ano" = ?`, empregoId, ano).Scan(&antes.campos[0], &antes.campos[1], &antes.campos[2],
			&antes.campos[3])
	}
	antes.existia = err == nil
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return Resposta{}, Anterior{}, fmt.Errorf("ler o 13º antes do lido: %w", err)
	}
	agora := tipos.NovaDataHora(s.relogio.Agora())
	if g.Parcela == 1 {
		valor := tipos.Centavos(g.Liquido.Decimal())
		_, err = s.db.ExecContext(ctx, `INSERT INTO "DecimoTerceiro" ("EmpregoId", "Ano", "PrimeiraParcelaEm", "PrimeiraParcelaValor",
			"PrimeiraLidaValor", "PrimeiraLidaFgts", "AtualizadoEm") VALUES (?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT ("EmpregoId", "Ano") DO UPDATE SET "PrimeiraParcelaEm" = excluded."PrimeiraParcelaEm",
			"PrimeiraParcelaValor" = excluded."PrimeiraParcelaValor", "PrimeiraLidaValor" = excluded."PrimeiraLidaValor",
			"PrimeiraLidaFgts" = excluded."PrimeiraLidaFgts", "AtualizadoEm" = excluded."AtualizadoEm"`,
			empregoId, ano, g.Em, valor, valor, g.Fgts, agora)
	} else {
		_, err = s.db.ExecContext(ctx, `INSERT INTO "DecimoTerceiro" ("EmpregoId", "Ano", "SegundaLidaInss", "SegundaLidaIrrf",
			"SegundaLidaLiquido", "SegundaLidaFgts", "AtualizadoEm") VALUES (?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT ("EmpregoId", "Ano") DO UPDATE SET "SegundaLidaInss" = excluded."SegundaLidaInss",
			"SegundaLidaIrrf" = excluded."SegundaLidaIrrf", "SegundaLidaLiquido" = excluded."SegundaLidaLiquido",
			"SegundaLidaFgts" = excluded."SegundaLidaFgts", "AtualizadoEm" = excluded."AtualizadoEm"`,
			empregoId, ano, tipos.Centavos(g.Inss.Decimal()), tipos.Centavos(g.Irrf.Decimal()), tipos.Centavos(g.Liquido.Decimal()), g.Fgts, agora)
	}
	if err != nil {
		return Resposta{}, Anterior{}, fmt.Errorf("gravar o 13º lido: %w", err)
	}
	r, err := s.Obter(ctx, empregoId, ano)
	return r, antes, err
}

// DesfazerLido devolve as colunas da parcela ao que eram antes do lido (ou apaga a linha, se o 13º do ano não tinha
// nenhuma).
func (s *Servico) DesfazerLido(ctx context.Context, empregoId int64, a Anterior) error {
	var err error
	switch {
	case !a.existia:
		_, err = s.db.ExecContext(ctx, `DELETE FROM "DecimoTerceiro" WHERE "EmpregoId" = ? AND "Ano" = ?`, empregoId, a.Ano)
	case a.Parcela == 1:
		_, err = s.db.ExecContext(ctx, `UPDATE "DecimoTerceiro" SET "PrimeiraParcelaEm" = ?, "PrimeiraParcelaValor" = ?, "PrimeiraLidaValor" = ?,
			"PrimeiraLidaFgts" = ?, "AtualizadoEm" = ? WHERE "EmpregoId" = ? AND "Ano" = ?`, a.em, a.valor, a.campos[0], a.campos[1],
			tipos.NovaDataHora(s.relogio.Agora()), empregoId, a.Ano)
	default:
		_, err = s.db.ExecContext(ctx, `UPDATE "DecimoTerceiro" SET "SegundaLidaInss" = ?, "SegundaLidaIrrf" = ?, "SegundaLidaLiquido" = ?,
			"SegundaLidaFgts" = ?, "AtualizadoEm" = ? WHERE "EmpregoId" = ? AND "Ano" = ?`, a.campos[0], a.campos[1], a.campos[2], a.campos[3],
			tipos.NovaDataHora(s.relogio.Agora()), empregoId, a.Ano)
	}
	if err != nil {
		return fmt.Errorf("desfazer o 13º lido: %w", err)
	}
	return nil
}

// Comparar põe o lido de cada parcela ao lado do que o site calculou para o ano (o lido × calculado da tela e da
// prévia): a 1ª contra a metade do 13º; a 2ª, o INSS, o IRRF e o líquido contra o cálculo, e o FGTS de cada parcela
// contra os 8% dela, como o FGTS do 13º estima (fgts.depositos).
func Comparar(c Calculo, l Lidos) []holerite.Comparacao {
	lista := []holerite.Comparacao{}
	juntar := func(descricao string, lido tipos.Decimal, calculado decimal.Decimal) {
		calc := tipos.Centavos(calculado)
		lista = append(lista, holerite.Comparacao{Descricao: descricao, Lido: lido, Calculado: calc,
			Diferenca: tipos.Centavos(lido.Decimal().Sub(calc.Decimal()))})
	}
	if p := l.Primeira; p != nil {
		metade := c.Total.Decimal().Div(decimal.NewFromInt(2))
		juntar("1ª parcela", p.Valor, metade)
		if p.Fgts != nil {
			juntar("FGTS da 1ª parcela", *p.Fgts, metade.Mul(encargos.AliquotaFgts))
		}
	}
	if sg := l.Segunda; sg != nil {
		juntar("INSS do 13º", sg.Inss, c.Inss.Valor.Decimal())
		juntar("IRRF do 13º", sg.Irrf, c.Irrf.Valor.Decimal())
		juntar("2ª parcela (líquido)", sg.Liquido, c.Segunda.Valor.Decimal())
		if sg.Fgts != nil {
			juntar("FGTS da 2ª parcela", *sg.Fgts, c.Total.Decimal().Sub(c.Primeira.Valor.Decimal()).Mul(encargos.AliquotaFgts))
		}
	}
	return lista
}
