package noticias

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/noticias/fontes"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/modulos"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/testeapoio"
)

// relogioMovel deixa o teste andar o tempo (o "Atualizar agora" espera 5 minutos).
type relogioMovel struct {
	mu sync.Mutex
	t  time.Time
}

func (r *relogioMovel) Agora() time.Time      { r.mu.Lock(); defer r.mu.Unlock(); return r.t }
func (r *relogioMovel) andar(d time.Duration) { r.mu.Lock(); r.t = r.t.Add(d); r.mu.Unlock() }

type ambiente struct {
	t   *testing.T
	m   *Modulo
	mux *http.ServeMux
	srv *testeapoio.ServicoDeFora
	rel *relogioMovel
}

func novo(t *testing.T) ambiente {
	t.Helper()
	db := testeapoio.NovoBancoVazio(t)
	srv := testeapoio.NovoServicoDeFora(t)
	// O resumo do TabNews (e a imagem) sem rota própria: falha, e a notícia fica sem ele.
	srv.Em("GET", "*", testeapoio.ErroDoServidor)
	lista := []fontes.Fonte{
		{ID: "g1", Nome: "G1", URL: srv.URL() + "/g1", Ler: fontes.LerRSS, Dominios: []string{"g1.globo.com"}, Imagens: []string{"s2-g1.glbimg.com"}},
		{ID: "bbc", Nome: "BBC News Brasil", URL: srv.URL() + "/bbc", Ler: fontes.LerRSS, Dominios: []string{"www.bbc.com"}, Imagens: []string{"ichef.bbci.co.uk"}},
		{ID: "tabnews", Nome: "TabNews", URL: srv.URL() + "/tabnews", Ler: fontes.LerTabNews, Dominios: []string{"www.tabnews.com.br"},
			URLDoResumo: fontes.URLDoResumoTabNews, LerResumo: fontes.LerResumoTabNews},
	}
	rel := &relogioMovel{t: time.Date(2026, 11, 14, 15, 0, 0, 0, time.UTC)}
	log := slog.New(slog.DiscardHandler)
	// O cliente de host fixo leva à fonte falsa também os pedidos do resumo e da imagem, que vão aos hosts de verdade.
	m := NovoCom(db, fontes.NovoCliente(srv.ClienteDeHostFixo()), lista, rel, log)
	cat := modulos.NovoCatalogo(db, rel, log)
	cat.Adicionar(m)
	mux := http.NewServeMux()
	cat.Montar(mux)
	return ambiente{t: t, m: m, mux: mux, srv: srv, rel: rel}
}

const bbcFicticio = `<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><item><title>BBC fictícia</title>
	<link>https://www.bbc.com/portuguese/articles/ficticio</link><pubDate>Sat, 14 Nov 2026 11:00:00 GMT</pubDate>
	<media:thumbnail url="https://ichef.bbci.co.uk/bbc-ficticia.jpg"/></item></channel></rss>`

func (a ambiente) lista() Lista {
	a.t.Helper()
	l, err := a.m.Listar(a.t.Context())
	if err != nil {
		a.t.Fatal(err)
	}
	return l
}

func TestModuloNasceDesligado(t *testing.T) {
	t.Parallel()
	a := novo(t)
	i := a.m.Info()
	if i.ID != ID || !i.AcessaInternet() || i.LigadoPorPadrao || strings.Join(i.Destinos, ",") != "g1.globo.com,s2-g1.glbimg.com,feeds.bbci.co.uk,ichef.bbci.co.uk,www.tabnews.com.br" {
		t.Fatalf("info = %+v", i)
	}
	if ts := a.m.Tarefas(); len(ts) != 1 || ts[0].Intervalo != 45*time.Minute {
		t.Fatalf("tarefas = %+v", ts)
	}
	// Desligado, nem a lista nem o "Atualizar agora" passam, e nada sai.
	testeapoio.Chamar(t, a.mux, "GET", "/api/noticias", "").ConferirStatus(t, http.StatusConflict)
	testeapoio.Chamar(t, a.mux, "POST", "/api/noticias/atualizar", "").ConferirStatus(t, http.StatusConflict)
	testeapoio.Chamar(t, a.mux, "GET", "/api/noticias/imagens/"+chaveDaImagem("https://s2-g1.glbimg.com/x.jpg"), "").ConferirStatus(t, http.StatusConflict)
	if n := len(a.srv.Pedidos()); n != 0 {
		t.Fatalf("saíram %d pedidos com o módulo desligado", n)
	}
}

func TestUmaFonteQueFalhaNaoDerrubaAsOutras(t *testing.T) {
	t.Parallel()
	a := novo(t)
	a.srv.Em("GET", "/g1", testeapoio.RespostaDeFora{Arquivo: "../fontes/testdata/g1.xml", TipoConteudo: "application/xml"})
	a.srv.Em("GET", "/bbc", testeapoio.ErroDoServidor, testeapoio.RespostaDeFora{Corpo: bbcFicticio, TipoConteudo: "application/xml"})
	a.srv.Em("GET", "/tabnews", testeapoio.RespostaDeFora{Arquivo: "../fontes/testdata/tabnews.json"}, testeapoio.ErroDoServidor)

	err := a.m.Atualizar(t.Context())
	var fontes *FalhaDasFontes
	if !errors.As(err, &fontes) || !strings.Contains(err.Error(), "BBC News Brasil: respondeu 500") {
		t.Fatalf("erro = %v", err)
	}
	l := a.lista()
	// G1 (3) e TabNews (2); a BBC com o erro e sem notícia.
	if len(l.Noticias) != 5 || l.Fontes[1].Erro == nil || l.Fontes[1].AtualizadoEm != nil || l.Fontes[0].Erro != nil || l.Fontes[0].AtualizadoEm == nil {
		t.Fatalf("lista = %+v", l)
	}
	// A mais nova primeiro (G1, 9h30 em Brasília = 12h30 UTC; o TabNews é das 12h UTC), a sem data no fim.
	if l.Noticias[0].Titulo != "Notícia fictícia de hoje com espaços" || l.Noticias[1].FonteNome != "TabNews" || l.Noticias[4].PublicadaEm != nil {
		t.Fatalf("ordem = %+v", l.Noticias)
	}

	// Na próxima, a BBC volta e o TabNews cai: as notícias do TabNews de antes ficam.
	a.rel.andar(45 * time.Minute)
	if err := a.m.Atualizar(t.Context()); err == nil || !strings.Contains(err.Error(), "TabNews") {
		t.Fatalf("erro = %v", err)
	}
	l = a.lista()
	if len(l.Noticias) != 6 || l.Fontes[1].Erro != nil || l.Fontes[2].Erro == nil || l.Fontes[2].AtualizadoEm == nil {
		t.Fatalf("depois = %+v", l)
	}
}

func TestRotasLigado(t *testing.T) {
	t.Parallel()
	a := novo(t)
	a.srv.Em("GET", "/g1", testeapoio.RespostaDeFora{Arquivo: "../fontes/testdata/g1.xml", TipoConteudo: "application/xml"})
	a.srv.Em("GET", "/bbc", testeapoio.RespostaDeFora{Corpo: bbcFicticio, TipoConteudo: "application/xml"})
	a.srv.Em("GET", "/tabnews", testeapoio.RespostaDeFora{Arquivo: "../fontes/testdata/tabnews.json"})
	testeapoio.Chamar(t, a.mux, "PUT", "/api/modulos/noticias", `{"ligado":true}`).ConferirStatus(t, http.StatusOK)

	// Antes de atualizar: as fontes sem data e nenhuma notícia.
	testeapoio.Chamar(t, a.mux, "GET", "/api/noticias", "").ConferirJSON(t, `{"fontes":[
		{"id":"g1","nome":"G1","atualizadoEm":null,"erro":null},
		{"id":"bbc","nome":"BBC News Brasil","atualizadoEm":null,"erro":null},
		{"id":"tabnews","nome":"TabNews","atualizadoEm":null,"erro":null}],"noticias":[]}`)

	r := testeapoio.Chamar(t, a.mux, "POST", "/api/noticias/atualizar", "")
	r.ConferirStatus(t, http.StatusOK)
	var l Lista
	_ = json.Unmarshal(r.Corpo, &l)
	if len(l.Noticias) != 6 || l.Noticias[2].Link != "https://www.bbc.com/portuguese/articles/ficticio" {
		t.Fatalf("depois de atualizar = %+v", l.Noticias)
	}
	// De novo em menos de 5 minutos: 429, sem pedir às fontes.
	pedidos := len(a.srv.Pedidos())
	a.rel.andar(4*time.Minute + 59*time.Second)
	r = testeapoio.Chamar(t, a.mux, "POST", "/api/noticias/atualizar", "")
	r.ConferirStatus(t, http.StatusTooManyRequests)
	r.ConferirJSON(t, fmt.Sprintf(`{"mensagem":%q}`, MensagemEspera))
	if len(a.srv.Pedidos()) != pedidos {
		t.Fatal("pediu às fontes antes dos 5 minutos")
	}
	a.rel.andar(time.Second)
	testeapoio.Chamar(t, a.mux, "POST", "/api/noticias/atualizar", "").ConferirStatus(t, http.StatusOK)
}

func TestFonteQueSaiuDaListaNaoAparece(t *testing.T) {
	t.Parallel()
	a := novo(t)
	if _, err := a.m.db.ExecContext(t.Context(), `INSERT INTO "Noticia" ("Fonte", "Titulo", "Link", "AtualizadoEm")
		VALUES ('antiga', 'Fonte que saiu', 'https://exemplo.invalid', '2026-11-14 10:00:00')`); err != nil {
		t.Fatal(err)
	}
	if l := a.lista(); len(l.Noticias) != 0 {
		t.Fatalf("a fonte que saiu apareceu: %+v", l.Noticias)
	}
}

func TestNovoComAsFontesDaIssue(t *testing.T) {
	t.Parallel()
	m := Novo(testeapoio.NovoBancoVazio(t), testeapoio.RelogioDosTestes(), slog.New(slog.DiscardHandler))
	if len(m.fontes) != 3 || m.fontes[2].ID != "tabnews" {
		t.Fatalf("fontes = %+v", m.fontes)
	}
}

// Revisão do #705: no "Atualizar agora", o erro do banco é 500 e vai para o log (antes, 200 com a lista velha e "Notícias
// atualizadas"); a falha das fontes continua na lista; a tarefa buscando dá 409 na hora, sem gastar a vez; e a busca
// segue com a aba fechada (o pedido cancelado não vira erro nas fontes).
func TestAtualizarAgoraSemEngolirNemEsperar(t *testing.T) {
	t.Parallel()
	a := novo(t)
	var registro bytes.Buffer
	a.m.log = slog.New(slog.NewTextHandler(&registro, nil))
	a.srv.Em("GET", "/g1", testeapoio.RespostaDeFora{Arquivo: "../fontes/testdata/g1.xml", TipoConteudo: "application/xml"})
	a.srv.Em("GET", "/bbc", testeapoio.RespostaDeFora{Corpo: bbcFicticio, TipoConteudo: "application/xml"})
	a.srv.Em("GET", "/tabnews", testeapoio.RespostaDeFora{Arquivo: "../fontes/testdata/tabnews.json"})
	testeapoio.Chamar(t, a.mux, "PUT", "/api/modulos/noticias", `{"ligado":true}`).ConferirStatus(t, http.StatusOK)

	// A tarefa está buscando: 409, sem pedir às fontes, e a vez não é gasta.
	a.m.atualizando.Lock()
	r := testeapoio.Chamar(t, a.mux, "POST", "/api/noticias/atualizar", "")
	r.ConferirStatus(t, http.StatusConflict)
	r.ConferirJSON(t, fmt.Sprintf(`{"mensagem":%q}`, MensagemBuscando))
	a.m.atualizando.Unlock()
	if len(a.srv.Pedidos()) != 0 {
		t.Fatal("pediu às fontes com a tarefa buscando")
	}

	// O pedido cancelado (a aba fechou): a busca segue, e as fontes ficam sem erro.
	ctx, cancelar := context.WithCancel(t.Context())
	cancelar()
	w := httptest.NewRecorder()
	a.m.atualizarHTTP(w, httptest.NewRequestWithContext(ctx, "POST", "/api/noticias/atualizar", nil))
	if l := a.lista(); w.Code != http.StatusOK || len(l.Noticias) != 6 || l.Fontes[0].Erro != nil || l.Fontes[2].Erro != nil {
		t.Fatalf("cancelado: %d, %+v", w.Code, l)
	}

	// Todas as fontes respondem: sem erro nenhum.
	if err := a.m.Atualizar(t.Context()); err != nil {
		t.Fatalf("todas as fontes: %v", err)
	}

	// O banco recusa gravar: 500, e o erro no log.
	if _, err := a.m.db.ExecContext(t.Context(), `CREATE TRIGGER "FalhaAoGuardar" BEFORE INSERT ON "Noticia"
		BEGIN SELECT RAISE(ABORT, 'banco de teste ocupado'); END`); err != nil {
		t.Fatal(err)
	}
	a.rel.andar(IntervaloAMao)
	testeapoio.Chamar(t, a.mux, "POST", "/api/noticias/atualizar", "").ConferirStatus(t, http.StatusInternalServerError)
	if !strings.Contains(registro.String(), "banco de teste ocupado") {
		t.Fatalf("log = %s", registro.String())
	}
	// O erro do banco não é das fontes; o das fontes é.
	var fontes *FalhaDasFontes
	if err := a.m.Atualizar(t.Context()); err == nil || errors.As(err, &fontes) {
		t.Fatalf("erro do banco = %v", err)
	}
}

// pngMinimo é o começo de um PNG: o bastante para o tipo ser reconhecido pelo conteúdo.
const pngMinimo = "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"

// #958: o resumo e a imagem chegam à tela; o resumo do TabNews é pedido só para a notícia nova, e a imagem é repassada
// sem ser guardada, com o cache do navegador no lugar do no-store da API.
func TestResumoEImagem(t *testing.T) {
	t.Parallel()
	a := novo(t)
	a.srv.Em("GET", "/g1", testeapoio.RespostaDeFora{Arquivo: "../fontes/testdata/g1.xml", TipoConteudo: "application/xml"})
	a.srv.Em("GET", "/bbc", testeapoio.RespostaDeFora{Corpo: bbcFicticio, TipoConteudo: "application/xml"})
	a.srv.Em("GET", "/tabnews", testeapoio.RespostaDeFora{Arquivo: "../fontes/testdata/tabnews.json"})
	resumoTabNews := "/api/v1/contents/autorficticio/artigo-ficticio-sobre-go"
	// O resumo do primeiro artigo falha na primeira vez; o do outro falha sempre (o "*" do ambiente).
	a.srv.Em("GET", resumoTabNews, testeapoio.ErroDoServidor, testeapoio.RespostaDeFora{Corpo: `{"body":"Texto **fictício** do artigo."}`})
	a.srv.Em("GET", "/ficticio=/foto.jpeg", testeapoio.RespostaDeFora{Corpo: pngMinimo, TipoConteudo: "image/jpeg"}, testeapoio.ErroDoServidor)
	testeapoio.Chamar(t, a.mux, "PUT", "/api/modulos/noticias", `{"ligado":true}`).ConferirStatus(t, http.StatusOK)

	contar := func(caminho string) (n int) {
		for _, u := range a.srv.URIs() {
			if u == caminho {
				n++
			}
		}
		return n
	}
	porTitulo := func() map[string]Noticia {
		mapa := map[string]Noticia{}
		for _, n := range a.lista().Noticias {
			mapa[n.Titulo] = n
		}
		return mapa
	}
	if err := a.m.Atualizar(t.Context()); err != nil {
		t.Fatal(err)
	}
	// O resumo que falha fica de fora, sem erro na fonte, e não para os outros.
	if tab := porTitulo()["Artigo fictício sobre Go"]; tab.Resumo != nil || contar(resumoTabNews) != 1 {
		t.Fatalf("resumo que falhou = %+v", tab)
	}
	a.rel.andar(Intervalo)
	if err := a.m.Atualizar(t.Context()); err != nil {
		t.Fatal(err)
	}
	n := porTitulo()
	hoje, ontem, tab, outro := n["Notícia fictícia de hoje com espaços"], n["Notícia fictícia de ontem"], n["Artigo fictício sobre Go"], n["Outro artigo fictício"]
	caminho := "/api/noticias/imagens/" + chaveDaImagem("https://s2-g1.glbimg.com/ficticio=/foto.jpeg")
	if hoje.Resumo == nil || *hoje.Resumo != "Subtítulo fictício da notícia de hoje." || hoje.Imagem == nil || *hoje.Imagem != caminho {
		t.Fatalf("G1 = %+v", hoje)
	}
	if ontem.Imagem != nil || n["BBC fictícia"].Resumo != nil || n["BBC fictícia"].Imagem == nil {
		t.Fatalf("sem imagem e sem resumo: %+v, %+v", ontem, n["BBC fictícia"])
	}
	if tab.Resumo == nil || *tab.Resumo != "Texto fictício do artigo." || outro.Resumo != nil || tab.Imagem != nil {
		t.Fatalf("TabNews = %+v, %+v", tab, outro)
	}
	if l := a.lista(); l.Fontes[2].Erro != nil {
		t.Fatalf("o resumo virou erro da fonte: %v", *l.Fontes[2].Erro)
	}

	// Na próxima atualização, o resumo guardado vale para o mesmo link: não é pedido de novo.
	a.rel.andar(Intervalo)
	if err := a.m.Atualizar(t.Context()); err != nil {
		t.Fatal(err)
	}
	// O que falhou é pedido de novo.
	outros := 0
	for _, u := range a.srv.URIs() {
		if strings.Contains(u, "outro") {
			outros++
		}
	}
	if got := contar(resumoTabNews); got != 2 || outros != 3 {
		t.Fatalf("o resumo foi pedido %d vezes; o que falhou, %d", got, outros)
	}
	if tab = porTitulo()["Artigo fictício sobre Go"]; tab.Resumo == nil || *tab.Resumo != "Texto fictício do artigo." {
		t.Fatalf("o resumo guardado sumiu: %+v", tab)
	}

	// A imagem: repassada com o tipo do conteúdo e o cache do navegador, no lugar do no-store que a API põe.
	comNoStore := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Pragma", "no-cache")
		a.mux.ServeHTTP(w, r)
	})
	r := testeapoio.Chamar(t, comNoStore, "GET", caminho, "")
	r.ConferirStatus(t, http.StatusOK)
	if r.Cabecalho.Get("Content-Type") != "image/png" || r.Cabecalho.Get("Cache-Control") != CacheDaImagem ||
		r.Cabecalho.Get("Pragma") != "" || string(r.Corpo) != pngMinimo {
		t.Fatalf("imagem: %v", r.Cabecalho)
	}
	// A imagem da BBC, a segunda guardada: a busca passa pela primeira até achar a dela.
	a.srv.Em("GET", "/bbc-ficticia.jpg", testeapoio.RespostaDeFora{Corpo: pngMinimo, TipoConteudo: "image/jpeg"})
	testeapoio.Chamar(t, a.mux, "GET", *n["BBC fictícia"].Imagem, "").ConferirStatus(t, http.StatusOK)
	// A fonte da imagem falha: 502, e a imagem não ficou guardada em lugar nenhum.
	testeapoio.Chamar(t, a.mux, "GET", caminho, "").ConferirStatus(t, http.StatusBadGateway)
	// Chave que não é de imagem guardada: 404, sem pedir nada.
	antes := len(a.srv.Pedidos())
	testeapoio.Chamar(t, a.mux, "GET", "/api/noticias/imagens/"+chaveDaImagem("https://s2-g1.glbimg.com/outra.jpeg"), "").ConferirStatus(t, http.StatusNotFound)
	testeapoio.Chamar(t, a.mux, "GET", "/api/noticias/imagens/qualquer", "").ConferirStatus(t, http.StatusNotFound)
	if len(a.srv.Pedidos()) != antes {
		t.Fatal("a chave desconhecida pediu à fonte")
	}
}

// #958: a imagem de uma fonte que saiu da lista não é buscada.
func TestImagemDeFonteQueSaiu(t *testing.T) {
	t.Parallel()
	a := novo(t)
	testeapoio.Chamar(t, a.mux, "PUT", "/api/modulos/noticias", `{"ligado":true}`).ConferirStatus(t, http.StatusOK)
	if _, err := a.m.db.ExecContext(t.Context(), `INSERT INTO "Noticia" ("Fonte", "Titulo", "Link", "AtualizadoEm", "Imagem")
		VALUES ('antiga', 'Fonte que saiu', 'https://exemplo.invalid', '2026-11-14 10:00:00', 'https://exemplo.invalid/a.png')`); err != nil {
		t.Fatal(err)
	}
	testeapoio.Chamar(t, a.mux, "GET", "/api/noticias/imagens/"+chaveDaImagem("https://exemplo.invalid/a.png"), "").ConferirStatus(t, http.StatusNotFound)
	if len(a.srv.Pedidos()) != 0 {
		t.Fatal("buscou a imagem da fonte que saiu")
	}
}
