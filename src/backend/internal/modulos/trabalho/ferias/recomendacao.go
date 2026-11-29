package ferias

import (
	"cmp"
	"context"
	"net/http"
	"slices"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/emprego"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/feriados"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/relogio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/respostas"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// As melhores datas para pedir férias (#850, ADR 0065): as janelas em que os dias de férias, somados aos dias de folga
// seguidos antes e depois (fim de semana e feriado), dão a maior folga. Os dias de férias contam no calendário, fins
// de semana e feriados dentro deles inclusive; o ganho está nas pontas.

// Mensagem do 400 do filtro de tamanho.
const MensagemRecomendar = "Os dias da fração vão de 5 a 30."

// limiteDeJanelas é quantas janelas a recomendação devolve por tamanho: as melhores, sem sobreposição.
const limiteDeJanelas = 10

// margemDeFeriados são os dias a mais de cada lado do período que a busca olha, para a folga que passa dele.
const margemDeFeriados = 15

// Intervalo é um trecho de dias, do primeiro ao último, inclusive.
type Intervalo struct {
	Inicio, Fim tipos.Data
}

func (a Intervalo) cruza(b Intervalo) bool { return !a.Inicio.Depois(b.Fim) && !b.Inicio.Depois(a.Fim) }

// Janela é uma sugestão de férias: o início e o fim, os dias, a folga seguida que elas dão (os dias de férias mais os de
// folga antes e depois), o ganho (a folga menos os dias de férias) e os feriados dessa folga.
type Janela struct {
	Inicio      tipos.Data         `json:"inicio"`
	Fim         tipos.Data         `json:"fim"`
	Dias        int                `json:"dias"`
	FolgaInicio tipos.Data         `json:"folgaInicio"` // o primeiro dia da folga seguida (o das férias, se não há folga antes)
	FolgaFim    tipos.Data         `json:"folgaFim"`    // o último dia da folga seguida
	FolgaTotal  int                `json:"folgaTotal"`
	Ganho       int                `json:"ganho"`
	Feriados    []feriados.Feriado `json:"feriados"` // os que dão folga a mais, antes e depois das férias (não o que cai no fim de semana)
}

// Tamanho são as melhores janelas de um número de dias, do maior ganho para o menor e, no empate, da data mais cedo.
type Tamanho struct {
	Dias    int      `json:"dias"`
	Janelas []Janela `json:"janelas"`
}

// Recomendacao são as sugestões de um período com saldo.
type Recomendacao struct {
	PeriodoInicio tipos.Data `json:"periodoInicio"`
	Fim           tipos.Data `json:"fim"`           // o último dia do aquisitivo
	FimConcessivo tipos.Data `json:"fimConcessivo"` // as férias têm de acabar até aqui
	Saldo         int        `json:"saldo"`
	Tamanhos      []Tamanho  `json:"tamanhos"` // vazio quando não há data possível (o concessivo já passou, por exemplo)
}

// Calendario é o que a busca sabe do emprego: a semana de trabalho, os feriados e as férias já agendadas.
type Calendario struct {
	semana    int64
	feriados  map[int][]feriados.Feriado // pelo número do dia
	agendadas []Intervalo
}

// NovoCalendario monta o calendário: semana é 5 (segunda a sexta) ou 6 (segunda a sábado); feriados devem cobrir os dias
// que a busca olha.
func NovoCalendario(semana int64, lista []feriados.Feriado, agendadas []Intervalo) Calendario {
	c := Calendario{semana: semana, feriados: map[int][]feriados.Feriado{}, agendadas: agendadas}
	for _, f := range lista {
		c.feriados[f.Data.NumeroDoDia()] = append(c.feriados[f.Data.NumeroDoDia()], f)
	}
	return c
}

// descanso é o dia de descanso da semana de trabalho: o domingo e, na semana de segunda a sexta, o sábado.
func (c Calendario) descanso(d tipos.Data) bool {
	switch time.Date(d.Ano(), d.Mes(), d.Dia(), 12, 0, 0, 0, time.UTC).Weekday() {
	case time.Sunday:
		return true
	case time.Saturday:
		return c.semana != emprego.SemanaSegundaASabado
	}
	return false
}

// folga é o dia sem trabalho: o de descanso ou feriado.
func (c Calendario) folga(d tipos.Data) bool {
	return c.descanso(d) || len(c.feriados[d.NumeroDoDia()]) > 0
}

// feriadosDe são os feriados que dão folga a mais nos dias de primeiro a ultimo: o que cai num dia de descanso não
// entra, porque não muda nada.
func (c Calendario) feriadosDe(primeiro, ultimo tipos.Data) []feriados.Feriado {
	lista := []feriados.Feriado{}
	for d := primeiro; !d.Depois(ultimo); d = d.SomarDias(1) {
		if !c.descanso(d) {
			lista = append(lista, c.feriados[d.NumeroDoDia()]...)
		}
	}
	return lista
}

// emFerias é o dia que já está numa fração agendada.
func (c Calendario) emFerias(d tipos.Data) bool {
	return slices.ContainsFunc(c.agendadas, func(a Intervalo) bool { return a.cruza(Intervalo{d, d}) })
}

// podeComecar é a regra do art. 134, § 3º da CLT: as férias não começam nos 2 dias antes de feriado ou do descanso
// semanal, nem num dia de folga. Aqui, "descanso semanal" é todo dia de folga da semana de trabalho do emprego.
func (c Calendario) podeComecar(d tipos.Data) bool {
	return !c.folga(d) && !c.folga(d.SomarDias(1)) && !c.folga(d.SomarDias(2))
}

// janela monta as férias que começam em inicio, com n dias. Não serve (false) a que não pode começar ali, a que cruza
// uma fração agendada e a que não dá folga nenhuma. A folga de antes e de depois para na fração agendada: aqueles dias
// já são férias, e não ganho.
func (c Calendario) janela(inicio tipos.Data, n int) (Janela, bool) {
	fim := inicio.SomarDias(n - 1)
	if !c.podeComecar(inicio) || slices.ContainsFunc(c.agendadas, Intervalo{inicio, fim}.cruza) {
		return Janela{}, false
	}
	antes, depois := 0, 0
	for d := inicio.SomarDias(-1); c.folga(d) && !c.emFerias(d); d = d.SomarDias(-1) {
		antes++
	}
	for d := fim.SomarDias(1); c.folga(d) && !c.emFerias(d); d = d.SomarDias(1) {
		depois++
	}
	if antes+depois == 0 {
		return Janela{}, false
	}
	j := Janela{Inicio: inicio, Fim: fim, Dias: n, FolgaInicio: inicio.SomarDias(-antes), FolgaFim: fim.SomarDias(depois),
		FolgaTotal: n + antes + depois, Ganho: antes + depois}
	j.Feriados = append(c.feriadosDe(j.FolgaInicio, inicio.SomarDias(-1)), c.feriadosDe(fim.SomarDias(1), j.FolgaFim)...)
	return j, true
}

// melhores são as janelas de n dias que começam e acabam entre primeiro e ultimo: as de maior ganho, da data mais cedo
// no empate, sem uma cruzar com a outra, até o limite.
func (c Calendario) melhores(primeiro, ultimo tipos.Data, n int) []Janela {
	var todas []Janela
	for inicio := primeiro; !inicio.SomarDias(n - 1).Depois(ultimo); inicio = inicio.SomarDias(1) {
		if j, ok := c.janela(inicio, n); ok {
			todas = append(todas, j)
		}
	}
	slices.SortStableFunc(todas, func(a, b Janela) int { return cmp.Compare(b.Ganho, a.Ganho) }) // as datas já vêm em ordem
	escolhidas := []Janela{}
	for _, j := range todas {
		cruza := slices.ContainsFunc(escolhidas, func(e Janela) bool { return Intervalo{e.Inicio, e.Fim}.cruza(Intervalo{j.Inicio, j.Fim}) })
		if len(escolhidas) < limiteDeJanelas && !cruza {
			escolhidas = append(escolhidas, j)
		}
	}
	return escolhidas
}

// Recomendar são as sugestões de um período: cada tamanho que cabe no saldo e na regra das frações (ValidarFracoes, junto
// com as que já estão agendadas) e tem alguma data, com as melhores janelas dele. As datas são de amanhã em diante,
// depois do fim do aquisitivo e dentro do concessivo (e antes da saída, se houver). dias != 0 olha só esse tamanho.
func Recomendar(c Calendario, p PeriodoComFerias, hoje tipos.Data, saida *tipos.Data, dias int) Recomendacao {
	r := Recomendacao{PeriodoInicio: p.Inicio, Fim: p.Fim, FimConcessivo: p.FimConcessivo, Saldo: p.Saldo, Tamanhos: []Tamanho{}}
	primeiro := p.Fim.SomarDias(1)
	if amanha := hoje.SomarDias(1); amanha.Depois(primeiro) {
		primeiro = amanha
	}
	ultimo := p.FimConcessivo
	if saida != nil && saida.Antes(ultimo) {
		ultimo = *saida
	}
	existentes := make([]int, 0, len(p.Agendamentos))
	for _, a := range p.Agendamentos {
		existentes = append(existentes, a.Dias)
	}
	for n := 5; n <= p.Saldo; n++ {
		if (dias != 0 && n != dias) || ValidarFracoes(existentes, p.DiasVendidos, p.DiasDireito, n, 0) != "" {
			continue
		}
		if janelas := c.melhores(primeiro, ultimo, n); len(janelas) > 0 {
			r.Tamanhos = append(r.Tamanhos, Tamanho{Dias: n, Janelas: janelas})
		}
	}
	return r
}

// Recomendacoes são as sugestões de férias do emprego, por período com saldo (dias != 0: só esse tamanho).
func (s *Servico) Recomendacoes(ctx context.Context, empregoId int64, dias int) ([]Recomendacao, error) {
	e, err := s.emprego(ctx, empregoId)
	if err != nil {
		return nil, err
	}
	periodos, err := s.Listar(ctx, empregoId)
	if err != nil {
		return nil, err
	}
	hoje := relogio.Hoje(s.relogio)
	lista := []Recomendacao{}
	var agendadas []Intervalo
	ultimo := hoje
	for _, p := range periodos {
		for _, a := range p.Agendamentos {
			agendadas = append(agendadas, Intervalo{a.Inicio, a.Inicio.SomarDias(a.Dias - 1)})
		}
		if p.FimConcessivo.Depois(ultimo) {
			ultimo = p.FimConcessivo
		}
	}
	feriadosDoPeriodo, err := s.feriados.Entre(ctx, hoje.SomarDias(-margemDeFeriados), ultimo.SomarDias(margemDeFeriados))
	if err != nil {
		return nil, err
	}
	c := NovoCalendario(e.SemanaDeTrabalho, feriadosDoPeriodo, agendadas)
	for _, p := range periodos {
		if p.Saldo > 0 {
			lista = append(lista, Recomendar(c, p, hoje, e.Saida, dias))
		}
	}
	return lista, nil
}

// recomendacoesHTTP: ?dias=14 (opcional) limita a um tamanho.
func (s *Servico) recomendacoesHTTP(w http.ResponseWriter, r *http.Request) {
	dias := 0
	if texto, veio := respostas.ParametroDaQuery(r, "dias"); veio {
		n, ok := respostas.InteiroDaQuery(texto)
		if !ok || n < 5 || n > 30 {
			respostas.Mensagem(w, http.StatusBadRequest, MensagemRecomendar)
			return
		}
		dias = int(n)
	}
	lista, err := s.Recomendacoes(r.Context(), respostas.IdDe(r, "id"), dias)
	s.responder(w, r, lista, err)
}
