package oportunidades

import (
	"context"
	"log/slog"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/patrimonio/cotacoes"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tarefas"
)

// Agenda da busca: pouco depois de subir e, dali em diante, no prazo em que a carteira considera a cotação velha.
const (
	AtrasoDaTarefa    = 2 * time.Minute
	IntervaloDaTarefa = 4 * time.Hour
)

// atualizador é o que a tarefa usa das cotações: a mesma atualização do botão da carteira.
type atualizador interface {
	Atualizar(ctx context.Context, somente []int64) (cotacoes.Resultado, error)
}

// Tarefa busca em segundo plano as cotações dos FIIs que têm aviso ligado. Sem regra, nada sai para a internet.
type Tarefa struct {
	servico  *Servico
	cotacoes atualizador
	log      *slog.Logger
}

// NovaTarefa cria a tarefa.
func NovaTarefa(s *Servico, c atualizador, log *slog.Logger) *Tarefa {
	return &Tarefa{servico: s, cotacoes: c, log: log}
}

// Rodar roda a tarefa até o ctx acabar (chame numa goroutine).
func (t *Tarefa) Rodar(ctx context.Context) {
	tarefas.Periodica(ctx, t.log, "a cotação dos FIIs", AtrasoDaTarefa, IntervaloDaTarefa, t.Ciclo)
}

// Ciclo atualiza as cotações dos FIIs vigiados (todos os da carteira com a regra geral ligada; senão, só os com
// preço-alvo) e confere as regras.
func (t *Tarefa) Ciclo(ctx context.Context) error {
	regras, err := t.servico.Regras(ctx)
	if err != nil {
		return err
	}
	var vigiados []int64
	for _, f := range regras.Fiis {
		if regras.QuedaLigada || f.PrecoAlvo != nil {
			vigiados = append(vigiados, f.AtivoId)
		}
	}
	if len(vigiados) > 0 {
		if _, err := t.cotacoes.Atualizar(ctx, vigiados); err != nil {
			return err
		}
	}
	return t.servico.Verificar(ctx)
}
