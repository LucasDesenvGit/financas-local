package tela

import (
	"strings"
	"testing"
)

// Regra (#196): cada passo só fica "Feito" quando o gerenciador tem como conferir; o dos bancos nunca, porque o site
// não diz sem login se há conexão.
func TestEstadoDosPassos(t *testing.T) {
	t.Parallel()
	casos := []struct {
		nome    string
		tela    Tela
		estados [4]string
		botoes  [4]bool // à vista e habilitado
	}{
		{"não instalado", Tela{Situacao: Situacao{Estado: NaoInstalado}},
			[4]string{"A fazer", "Não conferido", "Confira no site", "A fazer"}, [4]bool{false, false, false, false}},
		{"desligado", Tela{Situacao: Situacao{Estado: Desligado}},
			[4]string{"A fazer", "Não conferido", "Confira no site", "A fazer"}, [4]bool{false, false, false, true}},
		{"no ar, sem usuário", Tela{Situacao: Situacao{Estado: NoAr, Usuario: SemUsuario}},
			[4]string{"Feito", "A fazer", "A fazer", "A fazer"}, [4]bool{false, true, false, true}},
		{"no ar, com usuário", Tela{Situacao: Situacao{Estado: NoAr, Usuario: ComUsuario}},
			[4]string{"Feito", "Feito", "Confira no site", "A fazer"}, [4]bool{false, false, true, true}},
		{"com cópia salva", Tela{Situacao: Situacao{Estado: NoAr, Usuario: ComUsuario}, UltimaCopia: "2026-12-27"},
			[4]string{"Feito", "Feito", "Confira no site", "Feito"}, [4]bool{false, false, true, true}},
	}
	for _, c := range casos {
		passos := c.tela.Passos()
		if len(passos) != 4 {
			t.Fatalf("%s: %d passos", c.nome, len(passos))
		}
		for i, p := range passos {
			ponto := map[string]string{"Feito": "positivo", "A fazer": "alerta"}[p.Estado]
			if ponto == "" {
				ponto = "neutro"
			}
			botao := p.Botao != "" && p.Habilitado
			if p.Numero != i+1 || p.Estado != c.estados[i] || p.Ponto != ponto || botao != c.botoes[i] {
				t.Errorf("%s, passo %d: %+v", c.nome, i+1, p)
			}
		}
	}
}

// Regra: o passo da cópia diz o dia da última e onde ficam os dados; dia que não se lê não vale como feito.
func TestPassoDaCopia(t *testing.T) {
	t.Parallel()
	p := Tela{PastaDados: "/d", UltimaCopia: "2026-03-05"}.Passos()[3]
	if quer := "Última cópia pelo gerenciador: 05/03/2026. Repita de vez em quando. Os dados ficam em /d."; p.Texto != quer {
		t.Errorf("%q", p.Texto)
	}
	p = Tela{PastaDados: "/d", UltimaCopia: "ontem"}.Passos()[3]
	if p.Estado != "A fazer" || !strings.HasSuffix(p.Texto, "Os dados ficam em /d.") || p.Acao != "copia" {
		t.Errorf("%+v", p)
	}
}

// Regra: o quadro fica no lugar dos outros cartões; fechado, ele some, e o "Rever" está em "Mais opções". Cada passo e
// o botão dele têm nome acessível (WCAG 4.1.2).
func TestPaginaDosPassos(t *testing.T) {
	t.Parallel()
	aberto := escrever(t, Tela{Situacao: Situacao{Estado: NoAr, Usuario: SemUsuario}, PrimeirosPassos: true})
	for _, trecho := range []string{`<section class="cartao" id="passos" aria-labelledby="titulo-passos">`,
		`<div id="resto" hidden>`, `<li aria-labelledby="passo-2">`, `<strong id="passo-2">2. Abrir o site e criar o usuário</strong>`,
		`aria-describedby="passo-2" data-pagina="">`, `aria-describedby="passo-3" data-pagina="configuracoes" disabled>`,
		`aria-describedby="passo-4" data-acao="copia">`, `data-acao="fechar-passos"`} {
		if !strings.Contains(aberto, trecho) {
			t.Errorf("sem %s", trecho)
		}
	}
	fechado := escrever(t, Tela{})
	for _, trecho := range []string{`aria-labelledby="titulo-passos" hidden>`, `<div id="resto">`, `data-acao="rever-passos"`} {
		if !strings.Contains(fechado, trecho) {
			t.Errorf("sem %s", trecho)
		}
	}
	a := Tela{PrimeirosPassos: true}.Atualizacao()
	if !a.PrimeirosPassos || len(a.Passos) != 4 {
		t.Errorf("a atualização da página não leva os passos: %+v", a)
	}
}
