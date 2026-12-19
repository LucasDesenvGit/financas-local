// Pacote fontes busca e lê as fontes do módulo Notícias (#10, #958, ADR 0067): o RSS do G1 e da BBC News Brasil e a API
// pública do TabNews, com o título, o resumo e o endereço da imagem, e busca a imagem quando a tela pede. Só o pedido sai,
// sem nada do usuário; na volta, só HTTPS, tamanho e tempo limitados, e só links https:// do domínio da fonte.
package fontes

import (
	"context"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	tempoLimite     = 15 * time.Second
	agenteDoCliente = "FinancasLocal/1.0"
	tamanhoMaximo   = 2 << 20 // 2 MB: um feed tem dezenas de KB
	// MaximoPorFonte é quantas notícias de cada fonte ficam.
	MaximoPorFonte = 20
	// TamanhoDoResumo é o máximo de caracteres do resumo: o card mostra três linhas.
	TamanhoDoResumo = 280
)

// Item é uma notícia lida.
type Item struct {
	Titulo      string
	Link        string
	PublicadaEm time.Time // zero se a fonte não disse
	Resumo      string    // "" se a fonte não deu
	Imagem      string    // o endereço da imagem; "" sem imagem ou fora dos domínios de imagem da fonte
}

// Fonte é uma fonte de notícias.
type Fonte struct {
	ID       string
	Nome     string
	URL      string
	Ler      func([]byte) ([]Item, error)
	Dominios []string // os hosts aceitos nos links das notícias; ".globo.com" aceita qualquer subdomínio dele
	// Imagens são os hosts aceitos nas imagens (a mesma regra dos Dominios); vazio, a fonte fica sem imagem.
	Imagens []string
	// URLDoResumo, quando a lista não traz o resumo (TabNews): onde pedir o texto da notícia; LerResumo (obrigatório com
	// ele) o lê.
	URLDoResumo func(Item) string
	LerResumo   func([]byte) (string, error)
}

// Padrao são as três fontes da #10.
func Padrao() []Fonte {
	return []Fonte{
		// O G1 também linka outros sites da Globo (ge.globo.com, valor.globo.com; revisão do #705).
		{ID: "g1", Nome: "G1", URL: "https://g1.globo.com/rss/g1/", Ler: LerRSS, Dominios: []string{".globo.com"},
			Imagens: []string{"s2-g1.glbimg.com"}},
		{ID: "bbc", Nome: "BBC News Brasil", URL: "https://feeds.bbci.co.uk/portuguese/rss.xml", Ler: LerRSS,
			Dominios: []string{"www.bbc.com", "www.bbc.co.uk"}, Imagens: []string{"ichef.bbci.co.uk"}},
		// O TabNews não tem imagem; o resumo vem do texto de cada notícia, pedido à mesma API (#958).
		{ID: "tabnews", Nome: "TabNews", URL: "https://www.tabnews.com.br/api/v1/contents?strategy=relevant&per_page=20",
			Ler: LerTabNews, Dominios: []string{"www.tabnews.com.br"}, URLDoResumo: URLDoResumoTabNews, LerResumo: LerResumoTabNews},
	}
}

// Destinos são os hosts que as fontes acessam (o Info do módulo): o do feed e os das imagens.
func Destinos(fontes []Fonte) []string {
	var hosts []string
	for _, f := range fontes {
		candidatos := slices.Clone(f.Imagens)
		if u, err := url.Parse(f.URL); err == nil {
			candidatos = append([]string{u.Host}, candidatos...)
		}
		for _, h := range candidatos {
			if !slices.Contains(hosts, h) {
				hosts = append(hosts, h)
			}
		}
	}
	return hosts
}

// Cliente busca as fontes.
type Cliente struct{ http *http.Client }

// NovoCliente: com cliente nil, o padrão (tempo limite e redirecionamento só para o mesmo host).
func NovoCliente(cliente *http.Client) *Cliente {
	if cliente == nil {
		cliente = &http.Client{Timeout: tempoLimite}
	}
	copia := *cliente
	copia.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if len(via) >= 3 || req.URL.Scheme != "https" || req.URL.Host != via[0].URL.Host {
			return errors.New("redirecionamento para fora da fonte")
		}
		return nil
	}
	return &Cliente{http: &copia}
}

// Buscar pede o feed da fonte e devolve as notícias com link permitido, das mais novas para as mais antigas, até
// MaximoPorFonte.
func (c *Cliente) Buscar(ctx context.Context, f Fonte) ([]Item, error) {
	dados, err := c.pedir(ctx, f.URL)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", f.Nome, err)
	}
	itens, err := f.Ler(dados)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", f.Nome, err)
	}
	var bons []Item
	for _, it := range itens {
		it.Titulo = strings.Join(strings.Fields(it.Titulo), " ")
		it.Resumo = Resumir(it.Resumo)
		if it.Imagem = strings.TrimSpace(it.Imagem); !LinkPermitido(it.Imagem, f.Imagens) {
			it.Imagem = ""
		}
		if it.Titulo != "" && LinkPermitido(it.Link, f.Dominios) {
			bons = append(bons, it)
		}
	}
	sort.SliceStable(bons, func(i, j int) bool { return bons[i].PublicadaEm.After(bons[j].PublicadaEm) })
	return bons[:min(len(bons), MaximoPorFonte)], nil
}

// pedir faz o GET, só HTTPS, com o tempo e o tamanho limitados.
func (c *Cliente) pedir(ctx context.Context, endereco string) ([]byte, error) {
	if !strings.HasPrefix(endereco, "https://") {
		return nil, errors.New("a fonte tem de ser HTTPS")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endereco, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", agenteDoCliente)
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("não respondeu: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("respondeu %d", resp.StatusCode)
	}
	dados, err := io.ReadAll(io.LimitReader(resp.Body, tamanhoMaximo+1))
	if err != nil {
		return nil, fmt.Errorf("ler a resposta: %w", err)
	}
	if len(dados) > tamanhoMaximo {
		return nil, errors.New("a resposta passou de 2 MB")
	}
	return dados, nil
}

// BuscarResumo pede o texto da notícia à fonte que não o traz na lista (URLDoResumo), e devolve o resumo; "" se a fonte
// não pede resumo à parte.
func (c *Cliente) BuscarResumo(ctx context.Context, f Fonte, it Item) (string, error) {
	if f.URLDoResumo == nil {
		return "", nil
	}
	endereco := f.URLDoResumo(it)
	if !LinkPermitido(endereco, f.Dominios) {
		return "", fmt.Errorf("%s: endereço do resumo fora da fonte", f.Nome)
	}
	dados, err := c.pedir(ctx, endereco)
	if err != nil {
		return "", fmt.Errorf("%s: resumo: %w", f.Nome, err)
	}
	texto, err := f.LerResumo(dados)
	if err != nil {
		return "", fmt.Errorf("%s: resumo: %w", f.Nome, err)
	}
	return Resumir(texto), nil
}

// tiposDeImagem são os formatos que a tela mostra; o tipo é conferido pelo conteúdo, não pelo que o servidor diz.
var tiposDeImagem = []string{"image/jpeg", "image/png", "image/gif", "image/webp"}

// BuscarImagem pede a imagem da notícia (o endereço guardado, conferido de novo contra os domínios de imagem da fonte) e
// devolve os bytes e o tipo, só se for JPEG, PNG, GIF ou WebP. Nada é guardado: quem chama repassa à tela.
func (c *Cliente) BuscarImagem(ctx context.Context, f Fonte, endereco string) ([]byte, string, error) {
	if !LinkPermitido(endereco, f.Imagens) {
		return nil, "", fmt.Errorf("%s: imagem fora dos domínios da fonte", f.Nome)
	}
	dados, err := c.pedir(ctx, endereco)
	if err != nil {
		return nil, "", fmt.Errorf("%s: imagem: %w", f.Nome, err)
	}
	tipo := http.DetectContentType(dados)
	if !slices.Contains(tiposDeImagem, tipo) {
		return nil, "", fmt.Errorf("%s: a imagem veio como %s", f.Nome, tipo)
	}
	return dados, tipo, nil
}

// LinkPermitido: https:// num dos domínios da fonte, sem usuário e sem porta. Barra javascript:, http:// e outros sites.
// O domínio que começa com ponto aceita os subdomínios dele (".globo.com": ge.globo.com, e não globo.com.exemplo).
func LinkPermitido(link string, dominios []string) bool {
	u, err := url.Parse(strings.TrimSpace(link))
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" {
		return false
	}
	return slices.ContainsFunc(dominios, func(d string) bool {
		if strings.HasPrefix(d, ".") {
			return strings.HasSuffix(u.Host, d) && len(u.Host) > len(d)
		}
		return u.Host == d
	})
}

// rss é o formato RSS 2.0 (só o que interessa), com o subtítulo do Atom (G1) e a miniatura do Media RSS (BBC).
type rss struct {
	Itens []struct {
		Titulo    string `xml:"title"`
		Link      string `xml:"link"`
		Data      string `xml:"pubDate"`
		Descricao string `xml:"description"`
		Subtitulo string `xml:"http://www.w3.org/2005/Atom subtitle"`
		Miniatura struct {
			URL string `xml:"url,attr"`
		} `xml:"http://search.yahoo.com/mrss/ thumbnail"`
	} `xml:"channel>item"`
}

// imagemNoHTML acha a primeira <img src="..."> (o G1 põe a foto no começo do description).
var imagemNoHTML = regexp.MustCompile(`(?i)<img\s[^>]*?src\s*=\s*["']([^"']+)["']`)

// LerRSS lê um RSS 2.0. Resumo: o subtítulo, ou o texto do description. Imagem: a miniatura, ou a <img> do description.
func LerRSS(dados []byte) ([]Item, error) {
	var r rss
	if err := xml.Unmarshal(dados, &r); err != nil {
		return nil, fmt.Errorf("o RSS não abriu: %w", err)
	}
	itens := make([]Item, 0, len(r.Itens))
	for _, i := range r.Itens {
		it := Item{Titulo: i.Titulo, Link: strings.TrimSpace(i.Link), PublicadaEm: lerData(i.Data), Resumo: i.Subtitulo,
			Imagem: i.Miniatura.URL}
		if strings.TrimSpace(it.Resumo) == "" {
			it.Resumo = i.Descricao
		}
		if m := imagemNoHTML.FindStringSubmatch(i.Descricao); it.Imagem == "" && m != nil {
			it.Imagem = html.UnescapeString(m[1])
		}
		itens = append(itens, it)
	}
	return itens, nil
}

// lerData lê a data do RSS (RFC 1123, com o fuso em número ou em nome); sem data legível, zero.
func lerData(texto string) time.Time {
	texto = strings.TrimSpace(texto)
	for _, formato := range []string{time.RFC1123Z, time.RFC1123, "Mon, 2 Jan 2006 15:04:05 -0700", "Mon, 2 Jan 2006 15:04:05 MST"} {
		if t, err := time.Parse(formato, texto); err == nil {
			return t.UTC()
		}
	}
	return time.Time{}
}

// tabnews é um conteúdo da API do TabNews (só o que interessa).
type tabnews struct {
	Titulo  string `json:"title"`
	Slug    string `json:"slug"`
	Autor   string `json:"owner_username"`
	Publico string `json:"published_at"`
}

// LerTabNews lê a lista de conteúdos da API do TabNews; o link é montado do autor e do slug.
func LerTabNews(dados []byte) ([]Item, error) {
	var lista []tabnews
	if err := json.Unmarshal(dados, &lista); err != nil {
		return nil, fmt.Errorf("a resposta não abriu: %w", err)
	}
	itens := make([]Item, 0, len(lista))
	for _, c := range lista {
		if c.Autor == "" || c.Slug == "" {
			continue
		}
		data, _ := time.Parse(time.RFC3339Nano, c.Publico)
		itens = append(itens, Item{Titulo: c.Titulo, PublicadaEm: data.UTC(),
			Link: "https://www.tabnews.com.br/" + url.PathEscape(c.Autor) + "/" + url.PathEscape(c.Slug)})
	}
	return itens, nil
}

// URLDoResumoTabNews: o conteúdo de uma notícia na API (/api/v1/contents/<autor>/<slug>), a partir do link dela.
func URLDoResumoTabNews(it Item) string {
	u, err := url.Parse(it.Link)
	if err != nil {
		return ""
	}
	return "https://" + u.Host + "/api/v1/contents" + u.EscapedPath()
}

// LerResumoTabNews lê o texto (markdown) de um conteúdo do TabNews e o devolve sem a marcação.
func LerResumoTabNews(dados []byte) (string, error) {
	var c struct {
		Corpo string `json:"body"`
	}
	if err := json.Unmarshal(dados, &c); err != nil {
		return "", fmt.Errorf("a resposta não abriu: %w", err)
	}
	return TextoDoMarkdown(c.Corpo), nil
}

var (
	blocoDeCodigo = regexp.MustCompile("(?s)```.*?(```|$)")
	imagemMD      = regexp.MustCompile(`!\[[^\]]*\]\([^)]*\)`)
	linkMD        = regexp.MustCompile(`\[([^\]]*)\]\([^)]*\)`)
	inicioDeLinha = regexp.MustCompile(`(?m)^\s*(#{1,6}|>+|[-*+]|\d+\.)\s+`)
	enfaseMD      = regexp.MustCompile("[*_~`]+")
)

// TextoDoMarkdown tira a marcação mais comum do markdown: blocos de código e imagens somem, link fica só o texto, e
// títulos, citações, listas e ênfase perdem os sinais.
func TextoDoMarkdown(md string) string {
	md = blocoDeCodigo.ReplaceAllString(md, " ")
	md = imagemMD.ReplaceAllString(md, " ")
	md = linkMD.ReplaceAllString(md, "$1")
	md = inicioDeLinha.ReplaceAllString(md, "")
	return enfaseMD.ReplaceAllString(md, "")
}

var etiquetaHTML = regexp.MustCompile(`<[^>]*>`)

// Resumir tira o HTML, junta os espaços e corta em TamanhoDoResumo caracteres, com "…": no fim de uma palavra, se a última
// palavra inteira passa da metade; senão (uma palavra enorme), no limite.
func Resumir(texto string) string {
	texto = html.UnescapeString(etiquetaHTML.ReplaceAllString(texto, " "))
	texto = strings.Join(strings.Fields(texto), " ")
	if utf8.RuneCountInString(texto) <= TamanhoDoResumo {
		return texto
	}
	runas := []rune(texto)[:TamanhoDoResumo]
	corte := string(runas)
	if i := strings.LastIndex(corte, " "); i > TamanhoDoResumo/2 {
		corte = corte[:i]
	}
	return strings.TrimRight(corte, " ,.;:-–") + "…"
}
