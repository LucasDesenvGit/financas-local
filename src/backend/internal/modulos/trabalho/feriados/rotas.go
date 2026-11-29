package feriados

import (
	"errors"
	"net/http"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/modulos"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/relogio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/respostas"
)

// Registrar põe as rotas dos feriados, em /api/trabalho/feriados.
func Registrar(r modulos.Registrador, s *Servico) {
	r.HandleFunc("GET /api/trabalho/feriados", s.doAnoHTTP)
	r.HandleFunc("GET /api/trabalho/feriados/locais", s.locaisHTTP)
	r.HandleFunc("POST /api/trabalho/feriados/locais", s.criarHTTP)
	r.HandleFunc("PUT /api/trabalho/feriados/locais/{id}", s.atualizarHTTP)
	r.HandleFunc("DELETE /api/trabalho/feriados/locais/{id}", s.excluirHTTP)
}

// responder responde o resultado ou o erro: 404, 400 com a mensagem, ou 500 (no log).
func (s *Servico) responder(w http.ResponseWriter, r *http.Request, status int, corpo any, err error) {
	var v erroDeValidacao
	switch {
	case err == nil && corpo == nil:
		respostas.SemCorpo(w, status)
	case err == nil:
		respostas.JSON(w, status, respostas.ConteudoJSON, corpo)
	case errors.Is(err, ErrNaoEncontrado):
		respostas.SemCorpo(w, http.StatusNotFound)
	case errors.As(err, &v):
		respostas.Mensagem(w, http.StatusBadRequest, string(v))
	default:
		s.log.ErrorContext(r.Context(), "trabalho: feriados", "erro", err)
		respostas.SemCorpo(w, http.StatusInternalServerError)
	}
}

// doAnoHTTP: ?ano=2026 (sem ?ano, o ano de hoje em Brasília).
func (s *Servico) doAnoHTTP(w http.ResponseWriter, r *http.Request) {
	ano := relogio.Hoje(s.relogio).Ano()
	if texto, veio := respostas.ParametroDaQuery(r, "ano"); veio {
		n, ok := respostas.InteiroDaQuery(texto)
		if !ok {
			respostas.Mensagem(w, http.StatusBadRequest, MensagemAno)
			return
		}
		ano = int(n)
	}
	lista, err := s.DoAno(r.Context(), ano)
	s.responder(w, r, http.StatusOK, lista, err)
}

func (s *Servico) locaisHTTP(w http.ResponseWriter, r *http.Request) {
	lista, err := s.Locais(r.Context())
	s.responder(w, r, http.StatusOK, lista, err)
}

// lerDados lê o corpo do POST e do PUT; false se já respondeu o 400.
func lerDados(w http.ResponseWriter, r *http.Request) (Dados, bool) {
	data := respostas.CampoData{Propriedade: "Data", Obrigatoria: true}
	nome := respostas.CampoTexto{Propriedade: "Nome", Minimo: 1, Maximo: 100, MensagemDoTamanho: MensagemNome}
	repete := respostas.CampoBool{Propriedade: "RepeteTodoAno"}
	if !respostas.LerObjeto(w, r, &data, &nome, &repete) {
		return Dados{}, false
	}
	return Dados{Data: data.Valor, Nome: *nome.Valor, RepeteTodoAno: repete.Valor}, true
}

func (s *Servico) criarHTTP(w http.ResponseWriter, r *http.Request) {
	d, ok := lerDados(w, r)
	if !ok {
		return
	}
	l, err := s.Criar(r.Context(), d)
	s.responder(w, r, http.StatusCreated, l, err)
}

func (s *Servico) atualizarHTTP(w http.ResponseWriter, r *http.Request) {
	d, ok := lerDados(w, r)
	if !ok {
		return
	}
	l, err := s.Atualizar(r.Context(), respostas.IdDe(r, "id"), d)
	s.responder(w, r, http.StatusOK, l, err)
}

func (s *Servico) excluirHTTP(w http.ResponseWriter, r *http.Request) {
	s.responder(w, r, http.StatusNoContent, nil, s.Excluir(r.Context(), respostas.IdDe(r, "id")))
}
