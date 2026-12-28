// Pacote oportunidades (#7) avisa quando um FII da carteira fica barato pelas regras da pessoa: queda sobre o preço
// médio (uma regra geral) e preço-alvo (por fundo). Usa só a cotação que o site já busca; não há fonte nova.
//
// Um FII não avisa de novo pela mesma regra enquanto a condição continuar: a linha de OportunidadeFii fica aberta
// (EncerradaEm nulo) e só se fecha quando a condição sai.
package oportunidades

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"strings"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/patrimonio/carteira"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/banco"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/configuracao"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/relogio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/texto"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// As regras, como gravadas em OportunidadeFii.Regra.
const (
	RegraQueda     int64 = 1
	RegraPrecoAlvo int64 = 2
)

const (
	chaveQuedaLigada     = "Oportunidades.QuedaLigada"
	chaveQuedaPercentual = "Oportunidades.QuedaPercentual"
	// tipoFii é o Ativo.Tipo dos fundos imobiliários.
	tipoFii      = 1
	casasDoPreco = 4
)

// percentualPadrao é o que a tela mostra antes de a pessoa escolher o dela.
var percentualPadrao = tipos.DecimalDeInteiro(10)

// Servico guarda as regras e confere os fundos.
type Servico struct {
	db      *sql.DB
	config  *configuracao.Servico
	relogio relogio.Relogio
	log     *slog.Logger
}

// NovoServico monta o serviço.
func NovoServico(db *sql.DB, r relogio.Relogio, log *slog.Logger) *Servico {
	return &Servico{db: db, config: configuracao.Novo(db, r), relogio: r, log: log}
}

// regraGeral é a queda sobre o preço médio.
type regraGeral struct {
	ligada     bool
	percentual tipos.Decimal
}

// fundo é um FII com o que as regras olham.
type fundo struct {
	id         int64
	ticker     string
	nome       *string
	precoAtual *tipos.Decimal
	precoAlvo  *tipos.Decimal
	precoMedio tipos.Decimal
	emCarteira bool
}

type chave struct{ ativo, regra int64 }

func (s *Servico) lerRegra(ctx context.Context) (regraGeral, error) {
	r := regraGeral{percentual: percentualPadrao}
	var err error
	if r.ligada, err = s.config.ObterBool(ctx, chaveQuedaLigada, false); err != nil {
		return r, err
	}
	gravado, err := s.config.Obter(ctx, chaveQuedaPercentual)
	if err != nil || gravado == nil {
		return r, err
	}
	if r.percentual, err = tipos.NovoDecimal(*gravado); err != nil {
		return r, fmt.Errorf("ler o percentual da queda: %w", err)
	}
	return r, nil
}

// gravarRegra grava a regra geral.
func (s *Servico) gravarRegra(ctx context.Context, r regraGeral) error {
	ligada, percentual := "false", r.percentual.String()
	if r.ligada {
		ligada = "true"
	}
	return banco.EmTransacao(ctx, s.db, func(tx *sql.Tx) error {
		if err := s.config.ComTx(tx).Definir(ctx, chaveQuedaLigada, &ligada); err != nil {
			return err
		}
		return s.config.ComTx(tx).Definir(ctx, chaveQuedaPercentual, &percentual)
	})
}

// lerFundos lê os FIIs, por ticker, sem a posição (lerPosicoes a calcula).
func (s *Servico) lerFundos(ctx context.Context) ([]fundo, error) {
	linhas, err := s.db.QueryContext(ctx, `SELECT "Id", "Ticker", "Nome", "PrecoAtual", "PrecoAlvo" FROM "Ativo"
		WHERE "Tipo" = ? ORDER BY "Ticker", "Id"`, tipoFii)
	if err != nil {
		return nil, fmt.Errorf("ler os FIIs: %w", err)
	}
	defer linhas.Close()
	var lista []fundo
	for linhas.Next() {
		var f fundo
		if err := linhas.Scan(&f.id, &f.ticker, &f.nome, &f.precoAtual, &f.precoAlvo); err != nil {
			return nil, fmt.Errorf("ler FII: %w", err)
		}
		lista = append(lista, f)
	}
	if err := linhas.Err(); err != nil {
		return nil, fmt.Errorf("ler os FIIs: %w", err)
	}
	return lista, nil
}

// lerPosicoes marca quem está em carteira e o preço médio, pela mesma conta da carteira.
func (s *Servico) lerPosicoes(ctx context.Context, fundos []fundo) error {
	linhas, err := s.db.QueryContext(ctx, `SELECT o."Id", o."AtivoId", o."Tipo", o."Data", o."Quantidade", o."PrecoUnitario", o."Taxas",
		o."Cambio" FROM "OperacaoAtivo" AS o INNER JOIN "Ativo" AS a ON a."Id" = o."AtivoId" WHERE a."Tipo" = ?`, tipoFii)
	if err != nil {
		return fmt.Errorf("ler as operações dos FIIs: %w", err)
	}
	defer linhas.Close()
	operacoes := map[int64][]carteira.Operacao{}
	for linhas.Next() {
		var o carteira.Operacao
		if err := linhas.Scan(&o.Id, &o.AtivoId, &o.Tipo, &o.Data, &o.Quantidade, &o.PrecoUnitario, &o.Taxas, &o.Cambio); err != nil {
			return fmt.Errorf("ler operação de FII: %w", err)
		}
		operacoes[o.AtivoId] = append(operacoes[o.AtivoId], o)
	}
	if err := linhas.Err(); err != nil {
		return fmt.Errorf("ler as operações dos FIIs: %w", err)
	}
	for i := range fundos {
		p, err := carteira.Calcular(operacoes[fundos[i].id], nil)
		if err != nil {
			return fmt.Errorf("calcular a posição de %s: %w", fundos[i].ticker, err)
		}
		fundos[i].emCarteira, fundos[i].precoMedio = p.Quantidade.Decimal().IsPositive(), p.PrecoMedio
	}
	return nil
}

// abertas são as oportunidades cuja condição ainda valia na última conferência.
func (s *Servico) abertas(ctx context.Context) (map[chave]int64, error) {
	linhas, err := s.db.QueryContext(ctx, `SELECT "Id", "AtivoId", "Regra" FROM "OportunidadeFii" WHERE "EncerradaEm" IS NULL`)
	if err != nil {
		return nil, fmt.Errorf("ler as oportunidades abertas: %w", err)
	}
	defer linhas.Close()
	mapa := map[chave]int64{}
	for linhas.Next() {
		var id int64
		var k chave
		if err := linhas.Scan(&id, &k.ativo, &k.regra); err != nil {
			return nil, fmt.Errorf("ler oportunidade aberta: %w", err)
		}
		mapa[k] = id
	}
	if err := linhas.Err(); err != nil {
		return nil, fmt.Errorf("ler as oportunidades abertas: %w", err)
	}
	return mapa, nil
}

// caiu diz se a cotação está o percentual ou mais abaixo do preço médio. Multiplica em vez de dividir, para o limite
// exato valer: cotação × 100 <= médio × (100 − percentual).
func caiu(cotacao, medio, percentual tipos.Decimal) bool {
	if !medio.Decimal().IsPositive() {
		return false
	}
	cem := tipos.DecimalDeInteiro(100)
	limite := tipos.Multiplicar(medio, tipos.Subtrair(cem, percentual))
	return tipos.Multiplicar(cotacao, cem).Decimal().LessThanOrEqual(limite.Decimal())
}

type nova struct {
	chave
	cotacao, referencia tipos.Decimal
}

// Verificar confere as regras contra as cotações guardadas: abre a oportunidade que passou a valer e fecha a que deixou
// de valer (condição que saiu, regra desligada ou fundo fora da carteira). Sem cotação, não muda nada no fundo. Não
// acessa a internet, e rodar de novo sem nada ter mudado não grava.
func (s *Servico) Verificar(ctx context.Context) error {
	regra, err := s.lerRegra(ctx)
	if err != nil {
		return err
	}
	fundos, err := s.lerFundos(ctx)
	if err != nil {
		return err
	}
	abertas, err := s.abertas(ctx)
	if err != nil {
		return err
	}
	temAlvo := false
	for _, f := range fundos {
		temAlvo = temAlvo || f.precoAlvo != nil
	}
	if !regra.ligada && !temAlvo && len(abertas) == 0 {
		return nil
	}
	if err := s.lerPosicoes(ctx, fundos); err != nil {
		return err
	}

	var novas []nova
	continuam := map[chave]bool{}
	conferir := func(f fundo, id int64, vale func(cotacao tipos.Decimal) bool, referencia tipos.Decimal) {
		k := chave{f.id, id}
		_, aberta := abertas[k]
		switch {
		case f.precoAtual == nil:
			continuam[k] = aberta
		case vale(*f.precoAtual):
			continuam[k] = true
			if !aberta {
				novas = append(novas, nova{k, *f.precoAtual, tipos.Arredondar(referencia, casasDoPreco)})
			}
		}
	}
	for _, f := range fundos {
		if !f.emCarteira {
			continue
		}
		if regra.ligada {
			conferir(f, RegraQueda, func(c tipos.Decimal) bool { return caiu(c, f.precoMedio, regra.percentual) }, f.precoMedio)
		}
		if f.precoAlvo != nil {
			conferir(f, RegraPrecoAlvo, func(c tipos.Decimal) bool { return c.Decimal().LessThanOrEqual(f.precoAlvo.Decimal()) }, *f.precoAlvo)
		}
	}

	var fechar []int64
	for k, id := range abertas {
		if !continuam[k] {
			fechar = append(fechar, id)
		}
	}
	if len(novas) == 0 && len(fechar) == 0 {
		return nil
	}
	hoje := relogio.Hoje(s.relogio)
	return banco.EmTransacao(ctx, s.db, func(tx *sql.Tx) error {
		for _, id := range fechar {
			if _, err := tx.ExecContext(ctx, `UPDATE "OportunidadeFii" SET "EncerradaEm" = ? WHERE "Id" = ?`, hoje, id); err != nil {
				return fmt.Errorf("encerrar a oportunidade: %w", err)
			}
		}
		for _, n := range novas {
			// Duas conferências ao mesmo tempo (o Painel e os avisos): o índice único deixa uma linha só.
			if _, err := tx.ExecContext(ctx, `INSERT INTO "OportunidadeFii" ("AtivoId", "Regra", "Data", "Cotacao", "PrecoReferencia")
				VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`, n.ativo, n.regra, hoje, n.cotacao, n.referencia); err != nil {
				return fmt.Errorf("gravar a oportunidade: %w", err)
			}
		}
		return nil
	})
}

// OportunidadeDto é uma linha do histórico.
type OportunidadeDto struct {
	Id              int64         `json:"id"`
	AtivoId         int64         `json:"ativoId"`
	Ticker          string        `json:"ticker"`
	Regra           int64         `json:"regra"`
	Data            tipos.Data    `json:"data"`
	Cotacao         tipos.Decimal `json:"cotacao"`
	PrecoReferencia tipos.Decimal `json:"precoReferencia"`
	Ativa           bool          `json:"ativa"`
	EncerradaEm     *tipos.Data   `json:"encerradaEm"`
}

// Historico confere e devolve as oportunidades já encontradas, a mais nova primeiro.
func (s *Servico) Historico(ctx context.Context) ([]OportunidadeDto, error) {
	if err := s.Verificar(ctx); err != nil {
		return nil, err
	}
	return s.lerOportunidades(ctx, `ORDER BY o."Data" DESC, o."Id" DESC`)
}

func (s *Servico) lerOportunidades(ctx context.Context, filtro string) ([]OportunidadeDto, error) {
	linhas, err := s.db.QueryContext(ctx, `SELECT o."Id", o."AtivoId", a."Ticker", o."Regra", o."Data", o."Cotacao", o."PrecoReferencia",
		o."EncerradaEm" FROM "OportunidadeFii" AS o INNER JOIN "Ativo" AS a ON a."Id" = o."AtivoId" `+filtro)
	if err != nil {
		return nil, fmt.Errorf("ler as oportunidades: %w", err)
	}
	defer linhas.Close()
	lista := []OportunidadeDto{}
	for linhas.Next() {
		var o OportunidadeDto
		var encerrada sql.Null[tipos.Data]
		if err := linhas.Scan(&o.Id, &o.AtivoId, &o.Ticker, &o.Regra, &o.Data, &o.Cotacao, &o.PrecoReferencia, &encerrada); err != nil {
			return nil, fmt.Errorf("ler oportunidade: %w", err)
		}
		o.Ativa = !encerrada.Valid
		if encerrada.Valid {
			o.EncerradaEm = &encerrada.V
		}
		lista = append(lista, o)
	}
	if err := linhas.Err(); err != nil {
		return nil, fmt.Errorf("ler as oportunidades: %w", err)
	}
	return lista, nil
}

// Avisos confere e devolve o texto das oportunidades abertas, para o Painel e as notificações. O texto é o do dia em
// que a oportunidade apareceu e não muda com a cotação: a tela esconde o aviso lido pelo texto.
func (s *Servico) Avisos(ctx context.Context) ([]string, error) {
	if err := s.Verificar(ctx); err != nil {
		return nil, err
	}
	abertas, err := s.lerOportunidades(ctx, `WHERE o."EncerradaEm" IS NULL ORDER BY a."Ticker", o."Regra"`)
	if err != nil {
		return nil, err
	}
	avisos := []string{}
	for _, o := range abertas {
		avisos = append(avisos, textoDoAviso(o))
	}
	return avisos, nil
}

func textoDoAviso(o OportunidadeDto) string {
	dia := fmt.Sprintf("%02d/%02d", o.Data.Dia(), int(o.Data.Mes()))
	cotacao, referencia := texto.Reais(o.Cotacao.Decimal()), texto.Reais(o.PrecoReferencia.Decimal())
	if o.Regra == RegraPrecoAlvo {
		return fmt.Sprintf("%s chegou ao preço-alvo em %s: cotação %s, alvo %s. Veja em Investimentos › FIIs.", o.Ticker, dia, cotacao, referencia)
	}
	um, cem := tipos.DecimalDeInteiro(1).Decimal(), tipos.DecimalDeInteiro(100).Decimal()
	queda := um.Sub(o.Cotacao.Decimal().Div(o.PrecoReferencia.Decimal())).Mul(cem).StringFixed(2)
	return fmt.Sprintf("%s ficou %s%% abaixo do seu preço médio em %s: cotação %s, preço médio %s. Veja em Investimentos › FIIs.",
		o.Ticker, strings.Replace(queda, ".", ",", 1), dia, cotacao, referencia)
}
