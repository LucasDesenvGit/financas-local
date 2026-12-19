// Pacote noticias é o módulo Notícias (#10, #958, ADRs 0064 e 0067): as notícias do dia do G1, da BBC News Brasil e do
// TabNews. Nasce desligado (acessa a internet). Ligado, a tarefa busca as fontes a cada 45 minutos e guarda as 20 mais
// novas de cada uma, com o resumo e o endereço da imagem; a tela mostra o que está guardado. A imagem não é guardada: a
// tela a pede ao site, que a busca na fonte e repassa. Uma fonte que falha guarda o erro e não derruba as outras.
package noticias

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"sort"
	"sync"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/noticias/fontes"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/banco"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/modulos"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/relogio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/respostas"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// ID é o id do módulo: o prefixo /api/noticias/ e a chave Modulos.noticias.Ligado.
const ID = "noticias"

// Intervalos: a tarefa, e o mínimo entre dois "Atualizar agora".
const (
	Intervalo      = 45 * time.Minute
	IntervaloAMao  = 5 * time.Minute
	PrazoAMao      = time.Minute // o "Atualizar agora" inteiro (cada fonte tem 15 segundos)
	MensagemEspera = "As notícias foram atualizadas há pouco. Tente de novo em alguns minutos."
	// MensagemBuscando: a tarefa de 45 minutos está buscando agora; o pedido não espera por ela (revisão do #705).
	MensagemBuscando = "As notícias estão sendo buscadas agora. Veja de novo em alguns segundos."
	// PrazoDosResumos é o tempo de buscar, numa atualização, os resumos que a fonte não traz na lista (TabNews); o que
	// faltar fica para a próxima (#958).
	PrazoDosResumos = 20 * time.Second
	// ImagensAoMesmoTempo é quantas imagens o site busca de uma vez: cada uma fica na memória (até 2 MB) até ir à tela.
	ImagensAoMesmoTempo = 4
	// CacheDaImagem: o navegador guarda a imagem um dia; o endereço dela não muda (#958).
	CacheDaImagem = "private, max-age=86400"
)

// FalhaDasFontes são as fontes que não responderam: cada uma já guardou o erro (NoticiaFonte.Erro), e a lista volta com
// ele. Erro de outro tipo (o banco) é do pedido, e não das fontes (revisão do #705).
type FalhaDasFontes struct{ err error }

func (f *FalhaDasFontes) Error() string { return f.err.Error() }
func (f *FalhaDasFontes) Unwrap() error { return f.err }

// Modulo é o Notícias.
type Modulo struct {
	db      *sql.DB
	cliente *fontes.Cliente
	fontes  []fontes.Fonte
	relogio relogio.Relogio
	log     *slog.Logger

	mu          sync.Mutex
	ultimaAMao  time.Time
	atualizando sync.Mutex    // uma atualização por vez (a tarefa e o botão)
	imagens     chan struct{} // as vagas de busca de imagem (ImagensAoMesmoTempo)
}

// Novo monta o módulo com as fontes da #10.
func Novo(db *sql.DB, r relogio.Relogio, log *slog.Logger) *Modulo {
	return NovoCom(db, fontes.NovoCliente(nil), fontes.Padrao(), r, log)
}

// NovoCom monta o módulo com o cliente e as fontes dados (os testes apontam para um servidor de mentira).
func NovoCom(db *sql.DB, cliente *fontes.Cliente, lista []fontes.Fonte, r relogio.Relogio, log *slog.Logger) *Modulo {
	return &Modulo{db: db, cliente: cliente, fontes: lista, relogio: r, log: log, imagens: make(chan struct{}, ImagensAoMesmoTempo)}
}

// Info é o que Configurações › Módulos mostra.
func (m *Modulo) Info() modulos.Info {
	return modulos.Info{
		ID:        ID,
		Nome:      "Notícias",
		Descricao: "As notícias do dia do G1, da BBC News Brasil e do TabNews, em cards com a imagem, o título e um resumo; o card abre a notícia no site dela. Busca as fontes a cada 45 minutos.",
		Destinos:  fontes.Destinos(fontes.Padrao()),
	}
}

// Registrar põe as rotas do módulo, guardadas pelo núcleo.
func (m *Modulo) Registrar(r *modulos.Rotas) {
	r.HandleFunc("GET /api/noticias", m.listarHTTP)
	r.HandleFunc("POST /api/noticias/atualizar", m.atualizarHTTP)
	r.HandleFunc("GET /api/noticias/imagens/{chave}", m.imagemHTTP)
}

// Tarefas: buscar as fontes a cada 45 minutos (só com o módulo ligado; quem confere é o núcleo).
func (m *Modulo) Tarefas() []modulos.Tarefa {
	return []modulos.Tarefa{{Nome: "as notícias", Atraso: time.Minute, Intervalo: Intervalo, Ciclo: m.Atualizar}}
}

// Atualizar busca cada fonte e troca as notícias guardadas dela, uma atualização por vez. A fonte que falha guarda o erro
// e fica com as notícias de antes; o erro de todas volta junto, num FalhaDasFontes (vira log, e aparece em
// Configurações › Erros).
func (m *Modulo) Atualizar(ctx context.Context) error {
	m.atualizando.Lock()
	defer m.atualizando.Unlock()
	return m.buscar(ctx)
}

// buscar é o Atualizar, com a vez já tomada.
func (m *Modulo) buscar(ctx context.Context) error {
	var falhas []error
	for _, f := range m.fontes {
		agora := tipos.NovaDataHora(m.relogio.Agora())
		itens, err := m.cliente.Buscar(ctx, f)
		if err != nil {
			falhas = append(falhas, err)
			if _, errGravar := m.db.ExecContext(ctx, `INSERT INTO "NoticiaFonte" ("Fonte", "TentadaEm", "Erro") VALUES (?, ?, ?)
				ON CONFLICT ("Fonte") DO UPDATE SET "TentadaEm" = excluded."TentadaEm", "Erro" = excluded."Erro"`, f.ID, agora, err.Error()); errGravar != nil {
				return errGravar
			}
			continue
		}
		if err := m.completarResumos(ctx, f, itens); err != nil {
			return err
		}
		err = banco.EmTransacao(ctx, m.db, func(tx *sql.Tx) error {
			if _, err := tx.ExecContext(ctx, `DELETE FROM "Noticia" WHERE "Fonte" = ?`, f.ID); err != nil {
				return err
			}
			for _, it := range itens {
				var publicada *tipos.DataHora
				if !it.PublicadaEm.IsZero() {
					p := tipos.NovaDataHora(it.PublicadaEm)
					publicada = &p
				}
				if _, err := tx.ExecContext(ctx, `INSERT INTO "Noticia" ("Fonte", "Titulo", "Link", "PublicadaEm", "AtualizadoEm", "Resumo", "Imagem")
					VALUES (?, ?, ?, ?, ?, ?, ?)`, f.ID, it.Titulo, it.Link, publicada, agora, nuloSeVazio(it.Resumo), nuloSeVazio(it.Imagem)); err != nil {
					return err
				}
			}
			_, err := tx.ExecContext(ctx, `INSERT INTO "NoticiaFonte" ("Fonte", "AtualizadoEm", "TentadaEm", "Erro") VALUES (?, ?, ?, NULL)
				ON CONFLICT ("Fonte") DO UPDATE SET "AtualizadoEm" = excluded."AtualizadoEm", "TentadaEm" = excluded."TentadaEm", "Erro" = NULL`,
				f.ID, agora, agora)
			return err
		})
		if err != nil {
			return fmt.Errorf("guardar as notícias de %s: %w", f.Nome, err)
		}
	}
	if len(falhas) > 0 {
		return &FalhaDasFontes{errors.Join(falhas...)}
	}
	return nil
}

// completarResumos põe o resumo nas notícias da fonte que não o traz na lista (TabNews): o que já está guardado para o
// mesmo link, ou pedido à fonte, só para as novas e dentro do PrazoDosResumos. O resumo que falha fica de fora, sem
// virar erro da fonte: o card mostra só o título. Só o erro do banco volta.
func (m *Modulo) completarResumos(ctx context.Context, f fontes.Fonte, itens []fontes.Item) error {
	if f.URLDoResumo == nil {
		return nil
	}
	guardados := map[string]string{}
	linhas, err := m.db.QueryContext(ctx, `SELECT "Link", "Resumo" FROM "Noticia" WHERE "Fonte" = ? AND "Resumo" IS NOT NULL`, f.ID)
	if err != nil {
		return fmt.Errorf("ler os resumos de %s: %w", f.Nome, err)
	}
	for linhas.Next() {
		var link, resumo string
		if err := linhas.Scan(&link, &resumo); err != nil {
			linhas.Close()
			return err
		}
		guardados[link] = resumo
	}
	if err := errors.Join(linhas.Err(), linhas.Close()); err != nil {
		return err
	}
	ctxResumos, cancelar := context.WithTimeout(ctx, PrazoDosResumos)
	defer cancelar()
	for i := range itens {
		if r, ok := guardados[itens[i].Link]; ok {
			itens[i].Resumo = r
			continue
		}
		if ctxResumos.Err() != nil {
			continue
		}
		r, err := m.cliente.BuscarResumo(ctxResumos, f, itens[i])
		if err != nil {
			m.log.WarnContext(ctx, "notícias: resumo", "erro", err)
			continue
		}
		itens[i].Resumo = r
	}
	return nil
}

func nuloSeVazio(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// chaveDaImagem é o nome da imagem na rota: o começo do SHA-256 do endereço. A rota não recebe o endereço (só busca o que
// está guardado), e a chave não muda entre as atualizações, o que deixa o cache do navegador valer.
func chaveDaImagem(endereco string) string {
	soma := sha256.Sum256([]byte(endereco))
	return hex.EncodeToString(soma[:12])
}

// SituacaoDaFonte é o estado de uma fonte para a tela.
type SituacaoDaFonte struct {
	Id           string          `json:"id"`
	Nome         string          `json:"nome"`
	AtualizadoEm *tipos.DataHora `json:"atualizadoEm"` // a última vez que deu certo
	Erro         *string         `json:"erro"`         // o erro da última tentativa
}

// Noticia é uma notícia guardada.
type Noticia struct {
	Fonte       string          `json:"fonte"`
	FonteNome   string          `json:"fonteNome"`
	Titulo      string          `json:"titulo"`
	Link        string          `json:"link"`
	PublicadaEm *tipos.DataHora `json:"publicadaEm"`
	Resumo      *string         `json:"resumo"`
	Imagem      *string         `json:"imagem"` // o caminho da imagem neste site (/api/noticias/imagens/<chave>), ou null
}

// Lista é o que a tela mostra.
type Lista struct {
	Fontes   []SituacaoDaFonte `json:"fontes"`
	Noticias []Noticia         `json:"noticias"`
}

// Listar devolve as fontes com a situação e as notícias guardadas, das mais novas para as mais antigas.
func (m *Modulo) Listar(ctx context.Context) (Lista, error) {
	nomes := map[string]string{}
	l := Lista{Fontes: []SituacaoDaFonte{}, Noticias: []Noticia{}}
	for _, f := range m.fontes {
		nomes[f.ID] = f.Nome
		s := SituacaoDaFonte{Id: f.ID, Nome: f.Nome}
		err := m.db.QueryRowContext(ctx, `SELECT "AtualizadoEm", "Erro" FROM "NoticiaFonte" WHERE "Fonte" = ?`, f.ID).Scan(&s.AtualizadoEm, &s.Erro)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return Lista{}, fmt.Errorf("ler a fonte %s: %w", f.Nome, err)
		}
		l.Fontes = append(l.Fontes, s)
	}
	linhas, err := m.db.QueryContext(ctx, `SELECT "Fonte", "Titulo", "Link", "PublicadaEm", "Resumo", "Imagem" FROM "Noticia" ORDER BY "Id"`)
	if err != nil {
		return Lista{}, fmt.Errorf("ler as notícias: %w", err)
	}
	defer linhas.Close()
	for linhas.Next() {
		var n Noticia
		var imagem *string
		if err := linhas.Scan(&n.Fonte, &n.Titulo, &n.Link, &n.PublicadaEm, &n.Resumo, &imagem); err != nil {
			return Lista{}, err
		}
		if imagem != nil {
			caminho := "/api/noticias/imagens/" + chaveDaImagem(*imagem)
			n.Imagem = &caminho
		}
		n.FonteNome = nomes[n.Fonte]
		if n.FonteNome != "" { // fonte que saiu da lista não aparece
			l.Noticias = append(l.Noticias, n)
		}
	}
	sort.SliceStable(l.Noticias, func(i, j int) bool { return depois(l.Noticias[i].PublicadaEm, l.Noticias[j].PublicadaEm) })
	return l, linhas.Err()
}

// depois: a mais nova primeiro; a sem data conta como a mais antiga de todas (fica no fim).
func depois(a, b *tipos.DataHora) bool { return tempo(a).After(tempo(b)) }

func tempo(d *tipos.DataHora) time.Time {
	if d == nil {
		return time.Time{}
	}
	return d.Tempo()
}

func (m *Modulo) listarHTTP(w http.ResponseWriter, r *http.Request) { m.responderLista(w, r.Context()) }

func (m *Modulo) responderLista(w http.ResponseWriter, ctx context.Context) {
	l, err := m.Listar(ctx)
	if err != nil {
		m.log.ErrorContext(ctx, "notícias: listar", "erro", err)
		respostas.SemCorpo(w, http.StatusInternalServerError)
		return
	}
	respostas.JSON(w, http.StatusOK, respostas.ConteudoJSON, l)
}

// atualizarHTTP é o "Atualizar agora": no máximo uma vez a cada 5 minutos (429 antes disso). A falha de uma fonte não
// é erro do pedido: a lista volta com o erro na fonte. O erro do banco vai para o log (e Configurações › Erros) e é
// 500 (revisão do #705). Com a tarefa de 45 minutos buscando, 409 na hora, sem esperar por ela e sem gastar a vez.
func (m *Modulo) atualizarHTTP(w http.ResponseWriter, r *http.Request) {
	m.mu.Lock()
	agora := m.relogio.Agora()
	if !m.ultimaAMao.IsZero() && agora.Sub(m.ultimaAMao) < IntervaloAMao {
		m.mu.Unlock()
		respostas.Mensagem(w, http.StatusTooManyRequests, MensagemEspera)
		return
	}
	if !m.atualizando.TryLock() {
		m.mu.Unlock()
		respostas.Mensagem(w, http.StatusConflict, MensagemBuscando)
		return
	}
	m.ultimaAMao = agora
	m.mu.Unlock()
	// A busca segue se a aba fechar no meio (senão o "context canceled" virava o erro das fontes que faltavam), com prazo.
	ctx, cancelar := context.WithTimeout(context.WithoutCancel(r.Context()), PrazoAMao)
	defer cancelar()
	err := m.buscar(ctx)
	m.atualizando.Unlock()
	var fontes *FalhaDasFontes
	if err != nil && !errors.As(err, &fontes) {
		m.log.ErrorContext(ctx, "notícias: atualizar", "erro", err)
		respostas.SemCorpo(w, http.StatusInternalServerError)
		return
	}
	m.responderLista(w, ctx)
}

// acharImagem acha, nas notícias guardadas, a fonte e o endereço da imagem com a chave dada; sql.ErrNoRows se não há.
func (m *Modulo) acharImagem(ctx context.Context, chave string) (fontes.Fonte, string, error) {
	linhas, err := m.db.QueryContext(ctx, `SELECT "Fonte", "Imagem" FROM "Noticia" WHERE "Imagem" IS NOT NULL`)
	if err != nil {
		return fontes.Fonte{}, "", err
	}
	defer linhas.Close()
	for linhas.Next() {
		var fonte, endereco string
		if err := linhas.Scan(&fonte, &endereco); err != nil {
			return fontes.Fonte{}, "", err
		}
		if chaveDaImagem(endereco) != chave {
			continue
		}
		for _, f := range m.fontes {
			if f.ID == fonte {
				return f, endereco, nil
			}
		}
	}
	if err := linhas.Err(); err != nil {
		return fontes.Fonte{}, "", err
	}
	return fontes.Fonte{}, "", sql.ErrNoRows
}

// imagemHTTP repassa a imagem de uma notícia guardada (#958): busca na fonte e manda à tela, sem guardar. O navegador a
// guarda um dia (CacheDaImagem, no lugar do no-store da API: é a foto pública da notícia, não dado financeiro). Chave
// desconhecida é 404; a fonte que falha é 502, com o erro no log como aviso (o card fica sem a imagem).
func (m *Modulo) imagemHTTP(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	f, endereco, err := m.acharImagem(ctx, r.PathValue("chave"))
	if errors.Is(err, sql.ErrNoRows) {
		respostas.SemCorpo(w, http.StatusNotFound)
		return
	}
	if err != nil {
		m.log.ErrorContext(ctx, "notícias: achar a imagem", "erro", err)
		respostas.SemCorpo(w, http.StatusInternalServerError)
		return
	}
	select {
	case m.imagens <- struct{}{}:
		defer func() { <-m.imagens }()
	case <-ctx.Done():
		return
	}
	dados, tipo, err := m.cliente.BuscarImagem(ctx, f, endereco)
	if err != nil {
		m.log.WarnContext(ctx, "notícias: imagem", "erro", err)
		respostas.SemCorpo(w, http.StatusBadGateway)
		return
	}
	h := w.Header()
	h.Set("Content-Type", tipo)
	h.Set("Cache-Control", CacheDaImagem)
	h.Del("Pragma")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(dados)
}
