package oportunidades

import (
	"context"
	"errors"
	"net/http"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/respostas"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/servidor"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// Registrar põe as rotas de /api/oportunidades no mux.
func Registrar(mux *http.ServeMux, s *Servico) {
	mux.HandleFunc("GET /api/oportunidades", s.regras)
	mux.HandleFunc("GET /api/oportunidades/historico", s.historico)
	mux.HandleFunc("PUT /api/oportunidades/queda", s.definirQueda)
	mux.HandleFunc("PUT /api/oportunidades/fiis/{id}", s.definirPrecoAlvo)
}

// RegrasDto são as regras e os FIIs da carteira.
type RegrasDto struct {
	QuedaLigada     bool          `json:"quedaLigada"`
	QuedaPercentual tipos.Decimal `json:"quedaPercentual"`
	Fiis            []FiiDto      `json:"fiis"`
}

// FiiDto é um FII da carteira com o preço-alvo dele.
type FiiDto struct {
	AtivoId    int64          `json:"ativoId"`
	Ticker     string         `json:"ticker"`
	Nome       *string        `json:"nome"`
	PrecoMedio tipos.Decimal  `json:"precoMedio"`
	PrecoAtual *tipos.Decimal `json:"precoAtual"`
	PrecoAlvo  *tipos.Decimal `json:"precoAlvo"`
}

// Regras devolve as regras e os FIIs em carteira, por ticker.
func (s *Servico) Regras(ctx context.Context) (RegrasDto, error) {
	regra, err := s.lerRegra(ctx)
	if err != nil {
		return RegrasDto{}, err
	}
	fundos, err := s.lerFundos(ctx)
	if err != nil {
		return RegrasDto{}, err
	}
	if err := s.lerPosicoes(ctx, fundos); err != nil {
		return RegrasDto{}, err
	}
	d := RegrasDto{QuedaLigada: regra.ligada, QuedaPercentual: regra.percentual, Fiis: []FiiDto{}}
	for _, f := range fundos {
		if f.emCarteira {
			d.Fiis = append(d.Fiis, FiiDto{f.id, f.ticker, f.nome, tipos.Arredondar(f.precoMedio, casasDoPreco), f.precoAtual, f.precoAlvo})
		}
	}
	return d, nil
}

func (s *Servico) erroInterno(w http.ResponseWriter, r *http.Request, etapa string, err error) {
	if errors.Is(err, context.Canceled) || r.Context().Err() != nil {
		return
	}
	s.log.ErrorContext(r.Context(), "erro nas oportunidades", "origem", "API", "etapa", etapa, "erro", err)
	servidor.ResponderErroInterno(w)
}

func (s *Servico) regras(w http.ResponseWriter, r *http.Request) {
	d, err := s.Regras(r.Context())
	if err != nil {
		s.erroInterno(w, r, "regras", err)
		return
	}
	respostas.JSON(w, http.StatusOK, respostas.ConteudoJSON, d)
}

func (s *Servico) historico(w http.ResponseWriter, r *http.Request) {
	lista, err := s.Historico(r.Context())
	if err != nil {
		s.erroInterno(w, r, "histórico", err)
		return
	}
	respostas.JSON(w, http.StatusOK, respostas.ConteudoJSON, lista)
}

func (s *Servico) definirQueda(w http.ResponseWriter, r *http.Request) {
	ligada := respostas.CampoBool{Propriedade: "QuedaLigada"}
	percentual := respostas.CampoDecimalOpcional{Propriedade: "QuedaPercentual", Faixa: &respostas.Faixa{Minimo: 0.01, Maximo: 99}}
	if !respostas.LerObjeto(w, r, &ligada, &percentual) {
		return
	}
	if percentual.Valor == nil {
		respostas.Validacao(w, map[string][]string{"QuedaPercentual": {respostas.Obrigatorio("QuedaPercentual")}})
		return
	}
	if err := s.gravarRegra(r.Context(), regraGeral{ligada.Valor, tipos.Arredondar(*percentual.Valor, 2)}); err != nil {
		s.erroInterno(w, r, "gravar a regra", err)
		return
	}
	s.conferirEResponder(w, r)
}

// definirPrecoAlvo grava o preço-alvo de um FII; null tira o alvo.
func (s *Servico) definirPrecoAlvo(w http.ResponseWriter, r *http.Request) {
	id, ok := respostas.IdDaRota(w, r)
	if !ok {
		return
	}
	alvo := respostas.CampoDecimalOpcional{Propriedade: "PrecoAlvo", Faixa: &respostas.Faixa{Minimo: 0.01, Maximo: 100000000}}
	if !respostas.LerObjeto(w, r, &alvo) {
		return
	}
	if alvo.Valor != nil {
		alvo.Valor = new(tipos.Arredondar(*alvo.Valor, casasDoPreco))
	}
	res, err := s.db.ExecContext(r.Context(), `UPDATE "Ativo" SET "PrecoAlvo" = ? WHERE "Id" = ? AND "Tipo" = ?`, alvo.Valor, id, tipoFii)
	if err != nil {
		s.erroInterno(w, r, "gravar o preço-alvo", err)
		return
	}
	n, err := res.RowsAffected()
	switch {
	case err != nil:
		s.erroInterno(w, r, "gravar o preço-alvo", err)
	case n == 0:
		respostas.Mensagem(w, http.StatusNotFound, "Registro não encontrado.")
	default:
		s.conferirEResponder(w, r)
	}
}

// conferirEResponder confere na hora, para a regra nova já valer, e responde 204.
func (s *Servico) conferirEResponder(w http.ResponseWriter, r *http.Request) {
	if err := s.Verificar(r.Context()); err != nil {
		s.erroInterno(w, r, "conferir", err)
		return
	}
	respostas.SemCorpo(w, http.StatusNoContent)
}
