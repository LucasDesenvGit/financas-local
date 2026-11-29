package leitor

import (
	"bytes"
	"errors"
	"fmt"
	"math"
	"strings"
	"testing"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/modulos/trabalho/leitor/ficticios"
)

// Os PDFs de verdade que os sistemas de folha e os portais de RH geram e que a biblioteca é rígida demais para abrir
// (a biblioteca exige o "%PDF-1.x" no byte 0 e o "%%EOF" nos últimos 100 bytes; a especificação deixa 1024 bytes para
// os dois). Cada caso parte do mesmo holerite fictício e tem de dar a mesma leitura.

const quero = "EMPRESA FICTÍCIA DE TESTES LTDA Recibo de Pagamento de Salário"

func viaClassica() []byte { return ficticios.GerarPDF([][]ficticios.Texto{ficticios.ViaClassica()}) }

// objetosDe tira os objetos (o corpo de cada "N 0 obj") do PDF feito pelo ficticios.Montar.
func objetosDe(t *testing.T, pdf []byte) []string {
	t.Helper()
	var objs []string
	for i := 1; ; i++ {
		cab := fmt.Sprintf("\n%d 0 obj\n", i)
		ini := bytes.Index(pdf, []byte(cab))
		if ini < 0 {
			return objs
		}
		corpo := pdf[ini+len(cab):]
		objs = append(objs, string(corpo[:bytes.Index(corpo, []byte("\nendobj\n"))]))
	}
}

// emFluxos refaz o PDF como o PDF 1.5 em diante: os objetos sem fluxo num ObjStm, o conteúdo comprimido e a tabela de
// referências (xref) também num fluxo, como o Chrome, o Word e o iText fazem.
func emFluxos(t *testing.T, objs []string) []byte {
	t.Helper()
	var b bytes.Buffer
	b.WriteString("%PDF-1.5\n%\xE2\xE3\xCF\xD3\n")
	n := len(objs)
	objstm, xref := n+1, n+2
	type entrada struct{ tipo, a, b int } // tipo 1: o objeto está no deslocamento a; tipo 2: no ObjStm a, na posição b
	tabela := make([]entrada, xref+1)
	var cab, corpo strings.Builder
	dentro := 0
	for i, o := range objs {
		k := strings.Index(o, "stream\n")
		if k < 0 {
			fmt.Fprintf(&cab, "%d %d ", i+1, corpo.Len())
			corpo.WriteString(o + "\n")
			tabela[i+1] = entrada{2, objstm, dentro}
			dentro++
			continue
		}
		tabela[i+1] = entrada{1, b.Len(), 0}
		b.WriteString(fmt.Sprintf("%d 0 obj\n", i+1) + fluxo(o[k+7:len(o)-len("\nendstream")], true) + "\nendobj\n")
	}
	tabela[objstm] = entrada{1, b.Len(), 0}
	b.WriteString(fmt.Sprintf("%d 0 obj\n", objstm) + strings.Replace(fluxo(cab.String()+corpo.String(), true), "<< ",
		fmt.Sprintf("<< /Type /ObjStm /N %d /First %d ", dentro, cab.Len()), 1) + "\nendobj\n")
	pos := b.Len()
	tabela[xref] = entrada{1, pos, 0}
	var x bytes.Buffer
	x.Write([]byte{0, 0, 0, 0, 0, 0xff, 0xff})
	for _, e := range tabela[1:] {
		x.Write([]byte{byte(e.tipo), byte(e.a >> 24), byte(e.a >> 16), byte(e.a >> 8), byte(e.a), byte(e.b >> 8), byte(e.b)})
	}
	b.WriteString(fmt.Sprintf("%d 0 obj\n", xref) + strings.Replace(fluxo(x.String(), true), "<< ",
		fmt.Sprintf("<< /Type /XRef /Size %d /W [1 4 2] /Root 1 0 R ", xref+1), 1) + "\nendobj\n")
	fmt.Fprintf(&b, "startxref\n%d\n%%%%EOF\n", pos)
	return b.Bytes()
}

// atualizado acrescenta uma revisão (a atualização incremental, com outro %%EOF) que repete o objeto 3.
func atualizado(t *testing.T, pdf []byte, objs []string) []byte {
	t.Helper()
	var anterior int
	i := bytes.LastIndex(pdf, []byte("startxref\n")) + len("startxref\n")
	if _, err := fmt.Sscanf(string(pdf[i:]), "%d", &anterior); err != nil {
		t.Fatal(err)
	}
	saida := bytes.Clone(pdf)
	novo := len(saida)
	saida = append(saida, fmt.Sprintf("3 0 obj\n%s\nendobj\n", objs[2])...)
	return append(saida, fmt.Sprintf("xref\n3 1\n%010d 00000 n \ntrailer\n<< /Size %d /Root 1 0 R /Prev %d >>\nstartxref\n%d\n%%%%EOF\n",
		novo, len(objs)+1, anterior, len(saida))...)
}

func TestLerPDFDeOutrosSistemas(t *testing.T) {
	base := viaClassica()
	objs := objetosDe(t, base)
	casos := []struct {
		nome  string
		dados []byte
	}{
		{"BOM antes do cabeçalho", append([]byte("\xEF\xBB\xBF"), base...)},
		{"linha em branco antes (PHP que imprime um \\n)", append([]byte("\r\n\r\n"), base...)},
		{"lixo de 1000 bytes antes", append(bytes.Repeat([]byte("x"), 1000), base...)},
		{"cabeçalho 2.0", bytes.Replace(base, []byte("%PDF-1.4"), []byte("%PDF-2.0"), 1)},
		{"cabeçalho sem a quebra de linha", bytes.Replace(base, []byte("%PDF-1.4\n"), []byte("%PDF-1.4 \n"), 1)},
		{"bytes zero depois do %%EOF", append(bytes.Clone(base), make([]byte, 300)...)},
		{"texto depois do %%EOF", append(bytes.Clone(base), bytes.Repeat([]byte("fim\r\n"), 100)...)},
		{"o %%EOF no começo dos últimos 1024 bytes", append(bytes.Clone(base), make([]byte, 1024-len("%%EOF\n"))...)},
		{"xref e objetos em fluxos (PDF 1.5)", emFluxos(t, objs)},
		{"atualização incremental", atualizado(t, base, objs)},
		{"atualização incremental e bytes depois", append(atualizado(t, base, objs), make([]byte, 300)...)},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			paginas, err := LerPDF(c.dados, "")
			if err != nil {
				t.Fatalf("err = %v", err)
			}
			if got := paginas[0][0].Texto(); got != quero {
				t.Errorf("leu %q", got)
			}
		})
	}
}

// A criptografia de 256 bits (AES-256, a do Acrobat e a dos portais de RH mais novos) a biblioteca não abre: não é
// senha, nem arquivo corrompido, e a mensagem tem de dizer o que fazer.
func TestLerPDFComCriptografiaQueONaoAbre(t *testing.T) {
	objs := append(objetosDe(t, viaClassica()), "<< /Filter /Standard /V 5 /R 6 /Length 256 /P -1 /O <00> /U <00> /StmF /StdCF /StrF /StdCF >>")
	pdf := bytes.Replace(ficticios.Montar(objs), []byte("/Root 1 0 R"), []byte("/Root 1 0 R /Encrypt 6 0 R /ID [<0123> <0123>]"), 1)
	_, err := LerPDF(pdf, "")
	if !errors.Is(err, ErrCriptografia) {
		t.Errorf("err = %v, quero %v", err, ErrCriptografia)
	}
}

// paginaCID monta o holerite com a fonte do Chrome, do Word e do JasperReports: Type0, Identity-H, os códigos de 2 bytes
// (aqui o próprio código Unicode), ToUnicode e as larguras no /W do CIDFont (uma faixa, e a lista de um trecho).
func paginaCID(t *testing.T, textos []ficticios.Texto, dw, w string) []byte {
	t.Helper()
	var c strings.Builder
	c.WriteString("BT /F1 9 Tf\n")
	for _, tx := range textos {
		fmt.Fprintf(&c, "1 0 0 1 %d %d Tm <", tx.X, tx.Y)
		for _, r := range tx.Texto {
			fmt.Fprintf(&c, "%04X", r)
		}
		c.WriteString("> Tj\n")
	}
	c.WriteString("ET\n")
	cmap := "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def\n" +
		"1 begincodespacerange <0000> <FFFF> endcodespacerange\n1 beginbfrange <0000> <FFFF> <0000> endbfrange\nendcmap end end"
	return ficticios.Montar([]string{"<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>",
		"<< /Type /Font /Subtype /Type0 /BaseFont /Arial /Encoding /Identity-H /DescendantFonts [5 0 R] /ToUnicode 6 0 R >>",
		"<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Arial /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> " + dw + " " + w + " >>",
		fluxo(cmap, false), fluxo(c.String(), false)})
}

// direita põe o texto com o fim em x (a fonte tem 600/1000 de 9 pontos por letra), como as colunas de valores fazem.
func direita(x int, texto string) ficticios.Texto {
	return ficticios.Texto{X: x - int(5.4*float64(len([]rune(texto)))+0.5), Texto: texto}
}

// Com valores alinhados à direita e colunas apertadas, a posição certa de cada valor depende da largura das letras.
// A biblioteca só dá a largura da fonte simples; a da Type0 vem do /W (antes disso era zero: o valor "5,00" parecia
// começar e acabar no mesmo ponto, caía perto do Descontos e virava desconto).
func TestFonteCIDUsaALarguraDasLetras(t *testing.T) {
	linha := func(y int, esquerda string, ref, venc, desc string) []ficticios.Texto {
		l := []ficticios.Texto{{X: 30, Y: y, Texto: esquerda}}
		for _, v := range []struct {
			fim int
			t   string
		}{{330, ref}, {520, venc}, {590, desc}} {
			if v.t != "" {
				d := direita(v.fim, v.t)
				d.Y = y
				l = append(l, d)
			}
		}
		return l
	}
	var textos []ficticios.Texto
	for _, l := range [][]ficticios.Texto{
		{{X: 30, Y: 800, Texto: "EMPRESA FICTÍCIA DE TESTES LTDA"}, {X: 330, Y: 800, Texto: "Competência: 10/2026"}},
		{{X: 30, Y: 788, Texto: "CNPJ: 12.345.678/0001-95"}},
		{{X: 30, Y: 776, Texto: "Descrição"}, {X: 280, Y: 776, Texto: "Ref."}, {X: 450, Y: 776, Texto: "Vencimentos"}, {X: 530, Y: 776, Texto: "Descontos"}},
		linha(764, "SALARIO", "30,00", "5.000,00", ""),
		linha(752, "BONUS", "", "5,00", ""),
		linha(740, "INSS", "12,02", "", "601,22"),
		linha(728, "VALE", "", "", "5,00"),
		{{X: 30, Y: 716, Texto: "Total de Vencimentos"}, {X: 330, Y: 716, Texto: "Total de Descontos"}},
		{{X: 30, Y: 704, Texto: "5.005,00"}, {X: 330, Y: 704, Texto: "606,22"}},
		{{X: 30, Y: 692, Texto: "Valor Líquido"}, {X: 330, Y: 692, Texto: "4.398,78"}},
	} {
		textos = append(textos, l...)
	}
	lerRubricas := func(pdf []byte) string {
		linhas, err := LerPDF(pdf, "")
		if err != nil {
			t.Fatalf("LerPDF: %v", err)
		}
		lido, err := Interpretar(linhas)
		if err != nil {
			t.Fatalf("Interpretar: %v", err)
		}
		return rubricas(lido)
	}
	// ASCII visível em lista; o resto de 160 a 255 em faixa; o que não está no /W vale o /DW (1000, largo de propósito).
	w := "/W [32 [" + strings.TrimSpace(strings.Repeat("600 ", 95)) + "] 160 255 600]"
	simples, cid := lerRubricas(ficticios.GerarPDF([][]ficticios.Texto{textos})), lerRubricas(paginaCID(t, textos, "/DW 1000", w))
	if !strings.Contains(simples, "BONUS||5.00|P") {
		t.Fatalf("a fonte simples não leu o bônus como provento:\n%s", simples)
	}
	if cid != simples {
		t.Errorf("a fonte Type0 leu diferente da simples:\n%s\nquero:\n%s", cid, simples)
	}
}

// As formas do /DW e do /W (PDF 32000-1, §9.7.4.3): a largura de um texto é a soma das larguras dos códigos dele.
func TestLarguraDosCodigosDaFonteCID(t *testing.T) {
	casos := []struct {
		nome, dw, w, texto string
		quero              float64 // em milésimos da fonte
	}{
		{"sem /DW nem /W: 1000", "", "", "ab", 2000},
		{"o /DW", "/DW 500", "", "ab", 1000},
		{"o /DW zero cai na meia fonte", "/DW 0", "", "ab", 500},
		{"a lista", "/DW 1000", "/W [97 [300 400]]", "abc", 1700},
		{"a faixa", "/DW 1000", "/W [97 99 300]", "abcd", 1900},
		{"lista e faixa", "/DW 1000", "/W [97 [300] 98 99 200]", "abc", 700},
		{"o código 0 fora do /W", "/DW 1000", "/W [97 [300]]", "\x00a", 1300},
		{"a faixa enorme pára nos 65536 códigos", "/DW 1000", "/W [-100 70000 700]", "\uFF9B\uFF9C", 1700},
		{"a lista também pára nos 65536 códigos", "/DW 1000", "/W [-10 [" + strings.Repeat("1 ", 65546) + "]]", "\uFFF5\uFFF6", 1001},
		{"a faixa de trás para a frente", "/DW 1000", "/W [99 97 300]", "abc", 3000},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			paginas, err := LerPDF(paginaCID(t, []ficticios.Texto{{X: 100, Y: 700, Texto: c.texto}}, c.dw, c.w), "")
			if err != nil {
				t.Fatal(err)
			}
			cel := paginas[0][0].Celulas[0]
			if got := (cel.X1 - cel.X0) / 9 * 1000; math.Abs(got-c.quero) > 0.01 {
				t.Errorf("largura = %.2f, quero %.2f", got, c.quero)
			}
		})
	}
}
