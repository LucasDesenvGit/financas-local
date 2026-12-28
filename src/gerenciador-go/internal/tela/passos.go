package tela

import "time"

// Usuario é o que se sabe do usuário do site (GET /api/auth/estado): com o site fora do ar, nada.
type Usuario int

const (
	UsuarioDesconhecido Usuario = iota
	SemUsuario
	ComUsuario
)

// Passo é um item dos "Primeiros passos" (#196). Estado vai em palavras, e Ponto é só a cor dele (WCAG 1.4.1). Botao ""
// esconde o botão; com Acao, ele pede uma ação ao gerenciador; sem, abre a Pagina do site.
type Passo struct {
	Numero     int    `json:"-"`
	Titulo     string `json:"-"`
	Estado     string `json:"estado"`
	Ponto      string `json:"ponto"`
	Texto      string `json:"texto"`
	Botao      string `json:"botao"`
	Habilitado bool   `json:"habilitado"`
	Acao       string `json:"-"`
	Pagina     string `json:"-"`
	Icone      string `json:"-"`
}

// Passos são os quatro primeiros passos, cada um só "Feito" quando o gerenciador tem como conferir.
func (t Tela) Passos() []Passo {
	passos := []Passo{t.passoNoAr(), t.passoUsuario(), t.passoBancos(), t.passoCopia()}
	for i := range passos {
		passos[i].Numero = i + 1
	}
	return passos
}

func feito(p Passo) Passo {
	p.Estado, p.Ponto = "Feito", "positivo"
	return p
}

func aFazer(p Passo) Passo {
	p.Estado, p.Ponto = "A fazer", "alerta"
	return p
}

func (t Tela) passoNoAr() Passo {
	p := Passo{Titulo: "O site está no ar"}
	switch t.Situacao.Estado {
	case NoAr:
		p.Texto = "Nada a fazer: o site responde."
		return feito(p)
	case Desligado:
		p.Texto = "Clique em “Ligar”, acima."
	default:
		p.Texto = "Veja a situação acima."
	}
	return aFazer(p)
}

func (t Tela) passoUsuario() Passo {
	p := Passo{Titulo: "Abrir o site e criar o usuário", Icone: "abrir", Habilitado: t.responde()}
	switch t.Situacao.Usuario {
	case ComUsuario:
		p.Texto = "O usuário e a senha já foram criados."
		return feito(p)
	case SemUsuario:
		p.Texto, p.Botao = "Abra o site e escolha o usuário e a senha.", "Abrir o site"
		return aFazer(p)
	}
	p.Estado, p.Ponto = "Não conferido", "neutro"
	p.Texto = "Só dá para conferir com o site no ar."
	return p
}

// passoBancos: o site não diz sem login se há conexão, então o gerenciador nunca marca "Feito". Sem usuário, com certeza
// não há conexão. Quando o assistente do Open Finance existir (#195), o botão abre direto nele.
func (t Tela) passoBancos() Passo {
	p := Passo{Titulo: "Conectar os bancos", Botao: "Abrir o Open Finance", Icone: "abrir", Pagina: "configuracoes",
		Habilitado: t.Situacao.Estado == NoAr && t.Situacao.Usuario == ComUsuario}
	if t.Situacao.Usuario == SemUsuario {
		p.Texto = "Primeiro crie o usuário (passo 2)."
		return aFazer(p)
	}
	p.Estado, p.Ponto = "Confira no site", "neutro"
	p.Texto = "O gerenciador não consegue conferir as conexões. Elas ficam em Configurações › Open Finance."
	return p
}

func (t Tela) passoCopia() Passo {
	p := Passo{Titulo: "Salvar uma cópia do banco", Botao: "Salvar uma cópia…", Acao: "copia", Icone: "salvar",
		Habilitado: t.instalado()}
	onde := "Os dados ficam em " + t.PastaDados + "."
	if dia, err := time.Parse(time.DateOnly, t.UltimaCopia); err == nil {
		p.Texto = "Última cópia pelo gerenciador: " + dia.Format("02/01/2006") + ". Repita de vez em quando. " + onde
		return feito(p)
	}
	p.Texto = "Salve de vez em quando e guarde em outro lugar. " + onde
	return aFazer(p)
}
