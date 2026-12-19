package fontes

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/testeapoio"
)

// fonteDeTeste aponta a fonte para o serviço de fora dos testes.
func fonteDeTeste(srv *testeapoio.ServicoDeFora, caminho string, ler func([]byte) ([]Item, error), dominios ...string) Fonte {
	return Fonte{ID: "t", Nome: "Teste", URL: srv.URL() + caminho, Ler: ler, Dominios: dominios}
}

func TestBuscarRSS(t *testing.T) {
	t.Parallel()
	srv := testeapoio.NovoServicoDeFora(t)
	srv.Exigir("User-Agent", "FinancasLocal/1.0")
	srv.Em("GET", "/rss/g1/", testeapoio.RespostaDeFora{Arquivo: "g1.xml", TipoConteudo: "application/rss+xml"})
	f := fonteDeTeste(srv, "/rss/g1/", LerRSS, "g1.globo.com")
	f.Imagens = []string{"s2-g1.glbimg.com"}
	itens, err := NovoCliente(srv.Cliente()).Buscar(t.Context(), f)
	if err != nil {
		t.Fatal(err)
	}
	// O javascript:, o outro site e o sem título ficam de fora; os espaços somem; a mais nova primeiro; a sem data no fim.
	var titulos []string
	for _, i := range itens {
		titulos = append(titulos, i.Titulo)
	}
	if got := strings.Join(titulos, " | "); got != "Notícia fictícia de hoje com espaços | Notícia fictícia de ontem | Sem data" {
		t.Fatalf("títulos = %s", got)
	}
	if !itens[0].PublicadaEm.Equal(time.Date(2026, 11, 14, 12, 30, 0, 0, time.UTC)) || !itens[2].PublicadaEm.IsZero() {
		t.Fatalf("datas = %v, %v", itens[0].PublicadaEm, itens[2].PublicadaEm)
	}
	if len(srv.Pedidos()) != 1 {
		t.Fatalf("pedidos = %d", len(srv.Pedidos()))
	}
	// #958: o subtítulo é o resumo e a <img> do description é a imagem (só do domínio de imagens); sem subtítulo, o texto
	// do description, sem o HTML.
	if itens[0].Resumo != "Subtítulo fictício da notícia de hoje." || itens[0].Imagem != "https://s2-g1.glbimg.com/ficticio=/foto.jpeg" {
		t.Fatalf("hoje = %+v", itens[0])
	}
	if itens[1].Resumo != "Sem subtítulo, o resumo vem do texto & a imagem de outro site fica de fora." || itens[1].Imagem != "" {
		t.Fatalf("ontem = %+v", itens[1])
	}
	if itens[2].Resumo != "" || itens[2].Imagem != "" {
		t.Fatalf("sem data = %+v", itens[2])
	}
}

// #958: a BBC dá o resumo no description e a imagem no media:thumbnail.
func TestLerRSSDaBBC(t *testing.T) {
	t.Parallel()
	itens, err := LerRSS([]byte(`<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><item>
		<title>BBC fictícia</title><description><![CDATA[Resumo fictício da BBC.]]></description>
		<link>https://www.bbc.com/portuguese/articles/ficticio</link>
		<media:thumbnail width="240" height="135" url="https://ichef.bbci.co.uk/ficticia.jpg"/></item></channel></rss>`))
	if err != nil || len(itens) != 1 || itens[0].Resumo != "Resumo fictício da BBC." || itens[0].Imagem != "https://ichef.bbci.co.uk/ficticia.jpg" {
		t.Fatalf("itens = %+v (%v)", itens, err)
	}
}

func TestBuscarTabNews(t *testing.T) {
	t.Parallel()
	srv := testeapoio.NovoServicoDeFora(t)
	srv.Em("GET", "/api/v1/contents", testeapoio.RespostaDeFora{Arquivo: "tabnews.json"})
	itens, err := NovoCliente(srv.Cliente()).Buscar(t.Context(), fonteDeTeste(srv, "/api/v1/contents?strategy=relevant", LerTabNews, "www.tabnews.com.br"))
	if err != nil {
		t.Fatal(err)
	}
	// O link é montado do autor e do slug, escapados; sem autor fica de fora.
	if len(itens) != 2 || itens[0].Link != "https://www.tabnews.com.br/autorficticio/artigo-ficticio-sobre-go" ||
		itens[1].Link != "https://www.tabnews.com.br/outra%2Fpessoa/outro%20artigo" {
		t.Fatalf("itens = %+v", itens)
	}
}

func TestBuscarFalhas(t *testing.T) {
	t.Parallel()
	casos := []struct {
		nome     string
		resposta testeapoio.RespostaDeFora
		ler      func([]byte) ([]Item, error)
		erro     string
	}{
		{"servidor caiu", testeapoio.ErroDoServidor, LerRSS, "respondeu 500"},
		{"RSS quebrado", testeapoio.RespostaDeFora{Corpo: "<rss><channel><item>", TipoConteudo: "application/xml"}, LerRSS, "o RSS não abriu"},
		{"JSON quebrado", testeapoio.JSONQuebrado, LerTabNews, "a resposta não abriu"},
		{"grande demais", testeapoio.RespostaDeFora{Corpo: strings.Repeat("a", tamanhoMaximo+1), TipoConteudo: "text/plain"}, LerRSS, "passou de 2 MB"},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			t.Parallel()
			srv := testeapoio.NovoServicoDeFora(t)
			srv.Em("GET", "/feed", c.resposta)
			_, err := NovoCliente(srv.Cliente()).Buscar(t.Context(), fonteDeTeste(srv, "/feed", c.ler, "g1.globo.com"))
			if err == nil || !strings.Contains(err.Error(), c.erro) || !strings.HasPrefix(err.Error(), "Teste: ") {
				t.Fatalf("erro = %v; quer %q", err, c.erro)
			}
		})
	}
	t.Run("exatamente 2 MB passa", func(t *testing.T) {
		t.Parallel()
		srv := testeapoio.NovoServicoDeFora(t)
		srv.Em("GET", "/feed", testeapoio.RespostaDeFora{Corpo: "[" + strings.Repeat(" ", tamanhoMaximo-2) + "]"})
		if _, err := NovoCliente(srv.Cliente()).Buscar(t.Context(), fonteDeTeste(srv, "/feed", LerTabNews)); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("sem HTTPS", func(t *testing.T) {
		t.Parallel()
		_, err := NovoCliente(nil).Buscar(t.Context(), Fonte{Nome: "X", URL: "http://g1.globo.com/rss"})
		if err == nil || !strings.Contains(err.Error(), "tem de ser HTTPS") {
			t.Fatalf("erro = %v", err)
		}
	})
	t.Run("fora do ar", func(t *testing.T) {
		t.Parallel()
		_, err := NovoCliente(nil).Buscar(t.Context(), Fonte{Nome: "X", URL: "https://127.0.0.1:1/rss"})
		if err == nil || !strings.Contains(err.Error(), "não respondeu") {
			t.Fatalf("erro = %v", err)
		}
	})
	t.Run("URL inválida", func(t *testing.T) {
		t.Parallel()
		if _, err := NovoCliente(nil).Buscar(t.Context(), Fonte{Nome: "X", URL: "https://\x7f"}); err == nil {
			t.Fatal("URL inválida passou")
		}
	})
}

func TestRedirecionamento(t *testing.T) {
	t.Parallel()
	srv := testeapoio.NovoServicoDeFora(t)
	srv.Em("GET", "/feed", testeapoio.RespostaDeFora{Status: http.StatusFound, Cabecalhos: map[string]string{"Location": "https://exemplo.invalid/feed"}})
	srv.Em("GET", "/volta", testeapoio.RespostaDeFora{Status: http.StatusFound, Cabecalhos: map[string]string{"Location": "/rss"}})
	srv.Em("GET", "/rss", testeapoio.RespostaDeFora{Arquivo: "g1.xml", TipoConteudo: "application/xml"})
	srv.Em("GET", "/laco", testeapoio.RespostaDeFora{Status: http.StatusFound, Cabecalhos: map[string]string{"Location": "/laco"}})
	// Até 2 redirecionamentos: /dois → /volta → /rss passa; /tres → /dois → /volta → /rss não.
	srv.Em("GET", "/dois", testeapoio.RespostaDeFora{Status: http.StatusFound, Cabecalhos: map[string]string{"Location": "/volta"}})
	srv.Em("GET", "/tres", testeapoio.RespostaDeFora{Status: http.StatusFound, Cabecalhos: map[string]string{"Location": "/dois"}})
	c := NovoCliente(srv.Cliente())
	if _, err := c.Buscar(t.Context(), fonteDeTeste(srv, "/feed", LerRSS, "g1.globo.com")); err == nil {
		t.Fatal("seguiu o redirecionamento para fora")
	}
	if itens, err := c.Buscar(t.Context(), fonteDeTeste(srv, "/volta", LerRSS, "g1.globo.com")); err != nil || len(itens) != 3 {
		t.Fatalf("redirecionamento no mesmo host: %v, %d", err, len(itens))
	}
	if _, err := c.Buscar(t.Context(), fonteDeTeste(srv, "/dois", LerRSS, "g1.globo.com")); err != nil {
		t.Fatalf("2 redirecionamentos: %v", err)
	}
	if _, err := c.Buscar(t.Context(), fonteDeTeste(srv, "/tres", LerRSS, "g1.globo.com")); err == nil {
		t.Fatal("seguiu 3 redirecionamentos")
	}
	if _, err := c.Buscar(t.Context(), fonteDeTeste(srv, "/laco", LerRSS, "g1.globo.com")); err == nil {
		t.Fatal("seguiu o laço de redirecionamentos")
	}
}

func TestLinkPermitido(t *testing.T) {
	t.Parallel()
	dominios := []string{"g1.globo.com"}
	casos := map[string]bool{
		"https://g1.globo.com/a.ghtml":         true,
		"  https://g1.globo.com/a.ghtml  ":     true,
		"http://g1.globo.com/a.ghtml":          false,
		"javascript:alert(1)":                  false,
		"https://g1.globo.com.exemplo.invalid": false,
		"https://usuario@g1.globo.com/a":       false,
		"https://g1.globo.com:8443/a":          false,
		"https://outro.globo.com/a":            false,
		"%zz":                                  false,
	}
	for link, quer := range casos {
		if got := LinkPermitido(link, dominios); got != quer {
			t.Errorf("%q = %v; quer %v", link, got, quer)
		}
	}
	// Revisão do #705: ".globo.com" aceita os subdomínios da Globo, e só eles.
	globo := map[string]bool{
		"https://ge.globo.com/futebol/ficticio.ghtml": true,
		"https://valor.globo.com/ficticio":            true,
		"https://g1.globo.com/a.ghtml":                true,
		"https://globo.com/a":                         false,
		"https://.globo.com/a":                        false,
		"https://globo.com.exemplo.invalid/a":         false,
		"https://naoglobo.com/a":                      false,
		"http://ge.globo.com/a":                       false,
	}
	for link, quer := range globo {
		if got := LinkPermitido(link, []string{".globo.com"}); got != quer {
			t.Errorf(".globo.com, %q = %v; quer %v", link, got, quer)
		}
	}
}

func TestMaximoPorFonteEPadrao(t *testing.T) {
	t.Parallel()
	var b strings.Builder
	b.WriteString(`<rss><channel>`)
	for i := range 25 {
		b.WriteString(`<item><title>N` + string(rune('a'+i)) + `</title><link>https://g1.globo.com/` + string(rune('a'+i)) + `</link></item>`)
	}
	b.WriteString(`</channel></rss>`)
	srv := testeapoio.NovoServicoDeFora(t)
	srv.Em("GET", "/feed", testeapoio.RespostaDeFora{Corpo: b.String(), TipoConteudo: "application/xml"})
	itens, err := NovoCliente(srv.Cliente()).Buscar(t.Context(), fonteDeTeste(srv, "/feed", LerRSS, "g1.globo.com"))
	if err != nil || len(itens) != MaximoPorFonte || itens[0].Titulo != "Na" {
		t.Fatalf("%d itens (%v)", len(itens), err)
	}
	p := Padrao()
	if got := strings.Join(Destinos(p), ","); got != "g1.globo.com,s2-g1.glbimg.com,feeds.bbci.co.uk,ichef.bbci.co.uk,www.tabnews.com.br" {
		t.Fatalf("destinos = %s", got)
	}
	if got := Destinos(append(p, Fonte{URL: "https://g1.globo.com/outro", Imagens: []string{"ichef.bbci.co.uk"}}, Fonte{URL: "%zz"})); len(got) != 5 {
		t.Fatalf("destinos repetidos = %v", got)
	}
}

func TestResumir(t *testing.T) {
	t.Parallel()
	longo := strings.Repeat("palavras ", 40) // 360 caracteres; o corte no limite cairia no meio de uma palavra
	casos := []struct{ nome, texto, quer string }{
		{"vazio", "", ""},
		{"só espaços", "  \n\t ", ""},
		{"HTML e entidades", "<p>Um <b>texto</b>&nbsp;com &quot;aspas&quot;</p>", "Um texto com \"aspas\""},
		{"curto fica inteiro", "Frase curta.", "Frase curta."},
		{"longo corta na palavra", longo, strings.TrimSpace(strings.Repeat("palavras ", 31)) + "…"},
		{"espaço passada a metade corta nele", strings.Repeat("a", 141) + " " + strings.Repeat("b", 200), strings.Repeat("a", 141) + "…"},
		{"espaço na metade corta no limite", strings.Repeat("a", 140) + " " + strings.Repeat("b", 200),
			strings.Repeat("a", 140) + " " + strings.Repeat("b", 139) + "…"},
		{"acento conta como um", strings.Repeat("ç", TamanhoDoResumo), strings.Repeat("ç", TamanhoDoResumo)},
		{"sem espaço corta no limite", strings.Repeat("ç", TamanhoDoResumo+1), strings.Repeat("ç", TamanhoDoResumo) + "…"},
	}
	for _, c := range casos {
		if got := Resumir(c.texto); got != c.quer {
			t.Errorf("Resumir(%s) = %q; quer %q", c.nome, got, c.quer)
		}
	}
}

func TestTextoDoMarkdown(t *testing.T) {
	t.Parallel()
	md := "# Título\n\nUm **texto** com [link](https://exemplo.invalid) e ![foto](https://exemplo.invalid/a.png).\n\n" +
		"```go\nfmt.Println(1)\n```\n- item `código`\n> citação\n1. primeiro"
	if got := Resumir(TextoDoMarkdown(md)); got != "Título Um texto com link e . item código citação primeiro" {
		t.Fatalf("TextoDoMarkdown = %q", got)
	}
}

// #958: o TabNews não traz o resumo na lista; ele vem do texto da notícia, pedido à mesma API.
func TestBuscarResumoTabNews(t *testing.T) {
	t.Parallel()
	srv := testeapoio.NovoServicoDeFora(t)
	srv.Em("GET", "/api/v1/contents/autor-ficticio/artigo-ficticio", testeapoio.RespostaDeFora{Corpo: `{"body":"## Olá\n\nTexto **fictício** do post."}`})
	srv.Em("GET", "/api/v1/contents/autor/quebrado", testeapoio.JSONQuebrado)
	f := Fonte{Nome: "TabNews", Dominios: []string{"example.com"}, URLDoResumo: URLDoResumoTabNews, LerResumo: LerResumoTabNews}
	c := NovoCliente(srv.ClienteDeHostFixo())
	resumo, err := c.BuscarResumo(t.Context(), f, Item{Link: "https://example.com/autor-ficticio/artigo-ficticio"})
	if err != nil || resumo != "Olá Texto fictício do post." {
		t.Fatalf("resumo = %q (%v)", resumo, err)
	}
	if _, err := c.BuscarResumo(t.Context(), f, Item{Link: "https://example.com/autor/quebrado"}); err == nil || !strings.Contains(err.Error(), "TabNews: resumo: a resposta não abriu") {
		t.Fatalf("JSON quebrado: %v", err)
	}
	// O endereço do resumo fica nos domínios da fonte; e fonte sem resumo à parte não pede nada.
	f.URLDoResumo = func(Item) string { return "https://exemplo.invalid/x" }
	if _, err := c.BuscarResumo(t.Context(), f, Item{}); err == nil || !strings.Contains(err.Error(), "fora da fonte") {
		t.Fatalf("fora da fonte: %v", err)
	}
	if r, err := c.BuscarResumo(t.Context(), Fonte{}, Item{}); r != "" || err != nil {
		t.Fatalf("sem resumo à parte = %q, %v", r, err)
	}
	if len(srv.Pedidos()) != 2 {
		t.Fatalf("pedidos = %d", len(srv.Pedidos()))
	}
	if got := URLDoResumoTabNews(Item{Link: "https://www.tabnews.com.br/autor/slug"}); got != "https://www.tabnews.com.br/api/v1/contents/autor/slug" {
		t.Fatalf("URLDoResumoTabNews = %s", got)
	}
	if got := URLDoResumoTabNews(Item{Link: "%zz"}); got != "" {
		t.Fatalf("link inválido = %s", got)
	}
}

// pngMinimo é o começo de um PNG: o bastante para o tipo ser reconhecido pelo conteúdo.
const pngMinimo = "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"

// #958: a imagem só é buscada nos domínios de imagem da fonte, e só volta se o conteúdo for uma imagem.
func TestBuscarImagem(t *testing.T) {
	t.Parallel()
	srv := testeapoio.NovoServicoDeFora(t)
	srv.Em("GET", "/foto.png", testeapoio.RespostaDeFora{Corpo: pngMinimo, TipoConteudo: "text/html"})
	srv.Em("GET", "/pagina", testeapoio.RespostaDeFora{Corpo: "<html><script>alert(1)</script></html>", TipoConteudo: "image/png"})
	srv.Em("GET", "/sumiu", testeapoio.ErroDoServidor)
	f := Fonte{Nome: "G1", Imagens: []string{"example.com"}}
	c := NovoCliente(srv.ClienteDeHostFixo())
	// O tipo vem do conteúdo, e não do que o servidor diz.
	dados, tipo, err := c.BuscarImagem(t.Context(), f, "https://example.com/foto.png")
	if err != nil || tipo != "image/png" || string(dados) != pngMinimo {
		t.Fatalf("foto = %s, %v", tipo, err)
	}
	casos := map[string]string{
		"https://example.com/pagina":       "a imagem veio como text/html",
		"https://example.com/sumiu":        "G1: imagem: respondeu 500",
		"https://exemplo.invalid/foto.png": "fora dos domínios",
		"http://example.com/foto.png":      "fora dos domínios",
	}
	for endereco, quer := range casos {
		if _, _, err := c.BuscarImagem(t.Context(), f, endereco); err == nil || !strings.Contains(err.Error(), quer) {
			t.Errorf("BuscarImagem(%s) = %v; quer %q", endereco, err, quer)
		}
	}
	if n := len(srv.Pedidos()); n != 3 {
		t.Fatalf("pedidos = %d (os de fora dos domínios não saem)", n)
	}
}
