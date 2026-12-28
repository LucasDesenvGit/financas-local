package oportunidades

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/patrimonio/cotacoes"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/testeapoio"
)

var dec = testeapoio.Valor

type cena struct {
	db  *sql.DB
	s   *Servico
	mux *http.ServeMux
	fab *testeapoio.Fabrica
}

func novaCena(t *testing.T) cena {
	t.Helper()
	db := testeapoio.NovoBancoVazio(t)
	r := testeapoio.HojeEmBrasilia(2026, 10, 14)
	s := NovoServico(db, r, slog.New(slog.DiscardHandler))
	mux := http.NewServeMux()
	Registrar(mux, s)
	return cena{db, s, mux, testeapoio.NovaFabrica(t, db, r)}
}

// fii grava um FII com 10 cotas compradas ao preço médio dado.
func (c cena) fii(ticker, medio, atual string, ajustes ...func(*testeapoio.Ativo)) testeapoio.Ativo {
	a := c.fab.Ativo(append([]func(*testeapoio.Ativo){func(a *testeapoio.Ativo) {
		a.Ticker, a.Tipo = ticker, tipoFii
		if atual != "" {
			a.PrecoAtual = new(dec(atual))
		}
	}}, ajustes...)...)
	c.fab.OperacaoAtivo(a, func(o *testeapoio.OperacaoAtivo) { o.PrecoUnitario = dec(medio) })
	return a
}

func (c cena) executar(t *testing.T, comando string, args ...any) {
	t.Helper()
	if _, err := c.db.Exec(comando, args...); err != nil {
		t.Fatal(err)
	}
}

func (c cena) cotar(t *testing.T, a testeapoio.Ativo, preco string) {
	t.Helper()
	c.executar(t, `UPDATE "Ativo" SET "PrecoAtual" = ? WHERE "Id" = ?`, dec(preco), a.Id)
}

func (c cena) ligarQueda(t *testing.T, percentual string) {
	t.Helper()
	if err := c.s.gravarRegra(t.Context(), regraGeral{true, dec(percentual)}); err != nil {
		t.Fatal(err)
	}
}

func (c cena) historico(t *testing.T) []OportunidadeDto {
	t.Helper()
	lista, err := c.s.Historico(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return lista
}

// Regra: avisa com a cotação X% ou mais abaixo do preço médio; o limite exato vale, sem arredondar a conta.
func TestCaiu(t *testing.T) {
	t.Parallel()
	for _, caso := range []struct {
		cotacao, medio, percentual string
		quero                      bool
	}{
		{"90.00", "100.00", "10", true},
		{"90.01", "100.00", "10", false},
		{"50.00", "100.00", "10", true},
		{"110.00", "100.00", "10", false},
		{"9.2999999", "10.333333333333333333", "10", true},
		{"9.3000001", "10.333333333333333333", "10", false},
		{"99.99", "100.00", "0.01", true},
		{"100.00", "100.00", "0.01", false},
		{"0.00", "0.00", "10", false},
	} {
		if obtido := caiu(dec(caso.cotacao), dec(caso.medio), dec(caso.percentual)); obtido != caso.quero {
			t.Errorf("caiu(%s, %s, %s) = %v, esperado %v", caso.cotacao, caso.medio, caso.percentual, obtido, caso.quero)
		}
	}
}

// Regra: o mesmo FII não avisa de novo pela mesma regra enquanto a condição continuar; só depois de sair e voltar.
func TestNaoRepeteEnquantoACondicaoContinua(t *testing.T) {
	t.Parallel()
	c := novaCena(t)
	a := c.fii("AAAA11", "100.0", "80.0")
	c.ligarQueda(t, "10")

	for _, passo := range []struct {
		cotacao      string
		linhas       int
		ultimaAberta bool
	}{
		{"80.0", 1, true},
		{"70.0", 1, true}, // continua: não repete
		{"95.0", 1, false},
		{"95.0", 1, false},
		{"85.0", 2, true}, // saiu e voltou
	} {
		c.cotar(t, a, passo.cotacao)
		lista := c.historico(t)
		if len(lista) != passo.linhas || lista[0].Ativa != passo.ultimaAberta {
			t.Fatalf("com a cotação %s: %d linhas, a última ativa=%v; esperado %d e %v", passo.cotacao, len(lista), lista[0].Ativa,
				passo.linhas, passo.ultimaAberta)
		}
	}
	lista := c.historico(t)
	if lista[0].Cotacao.String() != "85.0" || lista[0].PrecoReferencia.String() != "100.0" || lista[0].Regra != RegraQueda ||
		lista[0].EncerradaEm != nil || lista[1].EncerradaEm == nil || lista[1].EncerradaEm.String() != "2026-10-14" {
		t.Errorf("histórico: %+v", lista)
	}
}

// Regra: o preço-alvo avisa com a cotação no alvo ou abaixo dele, à parte da queda.
func TestPrecoAlvo(t *testing.T) {
	t.Parallel()
	c := novaCena(t)
	c.fii("AAAA11", "100.0", "95.01", func(a *testeapoio.Ativo) { a.PrecoAlvo = new(dec("95.0")) })
	no := c.fii("BBBB11", "100.0", "95.0", func(a *testeapoio.Ativo) { a.PrecoAlvo = new(dec("95.0")) })
	abaixo := c.fii("CCCC11", "100.0", "9.5", func(a *testeapoio.Ativo) { a.PrecoAlvo = new(dec("10.0")) })

	lista := c.historico(t) // a regra geral desligada não impede o alvo
	if len(lista) != 2 || lista[0].AtivoId != abaixo.Id || lista[1].AtivoId != no.Id || lista[0].Regra != RegraPrecoAlvo {
		t.Fatalf("histórico: %+v", lista)
	}
	c.ligarQueda(t, "10")
	if lista := c.historico(t); len(lista) != 3 { // só o CCCC11 caiu 10% também
		t.Errorf("as duas regras: %+v", lista)
	}
	// Tirar o alvo encerra o aviso dele.
	c.executar(t, `UPDATE "Ativo" SET "PrecoAlvo" = NULL WHERE "Id" = ?`, no.Id)
	for _, o := range c.historico(t) {
		if o.AtivoId == no.Id && o.Ativa {
			t.Errorf("sem alvo, continuou aberta: %+v", o)
		}
	}
}

// Regra: só FII em carteira; sem cotação nada muda; regra desligada encerra.
func TestQuemConta(t *testing.T) {
	t.Parallel()
	c := novaCena(t)
	c.ligarQueda(t, "10")
	c.fii("ACAO3", "100.0", "50.0", func(a *testeapoio.Ativo) { a.Tipo = 2 })
	c.fii("SEMC11", "100.0", "")
	vendido := c.fii("AVEN11", "100.0", "50.0") // o primeiro por ticker: os de depois ainda são conferidos
	c.fab.OperacaoAtivo(vendido, func(o *testeapoio.OperacaoAtivo) { o.Tipo, o.PrecoUnitario = 2, dec("50.0") })
	if lista := c.historico(t); len(lista) != 0 {
		t.Fatalf("não devia achar nada: %+v", lista)
	}

	a := c.fii("AAAA11", "100.0", "50.0")
	if lista := c.historico(t); len(lista) != 1 {
		t.Fatalf("AAAA11: %+v", lista)
	}
	c.executar(t, `UPDATE "Ativo" SET "PrecoAtual" = NULL WHERE "Id" = ?`, a.Id)
	if lista := c.historico(t); len(lista) != 1 || !lista[0].Ativa {
		t.Errorf("sem cotação, a aberta continua: %+v", lista)
	}
	c.cotar(t, a, "50.0")
	c.fab.OperacaoAtivo(a, func(o *testeapoio.OperacaoAtivo) { o.Tipo, o.PrecoUnitario = 2, dec("50.0") })
	if lista := c.historico(t); len(lista) != 1 || lista[0].Ativa {
		t.Errorf("fora da carteira, encerra: %+v", lista)
	}

	depois := c.fii("BBBB11", "100.0", "50.0")
	if lista := c.historico(t); len(lista) != 2 || lista[0].AtivoId != depois.Id {
		t.Fatalf("quem está fora da carteira não interrompe os seguintes: %+v", lista)
	}
	if err := c.s.gravarRegra(t.Context(), regraGeral{false, dec("10")}); err != nil {
		t.Fatal(err)
	}
	for _, o := range c.historico(t) {
		if o.Ativa {
			t.Errorf("regra desligada, continuou aberta: %+v", o)
		}
	}
}

// Regra: o aviso diz o dia, a cotação e a referência, e o texto não muda enquanto a condição continua.
func TestTextoDosAvisos(t *testing.T) {
	t.Parallel()
	c := novaCena(t)
	c.ligarQueda(t, "10")
	a := c.fii("BBBB11", "100.0", "87.66")
	c.fii("AAAA11", "1500.0", "1400.0", func(a *testeapoio.Ativo) { a.PrecoAlvo = new(dec("1450.5")) })
	quero := []string{
		"AAAA11 chegou ao preço-alvo em 14/10: cotação R$ 1.400,00, alvo R$ 1.450,50. Veja em Investimentos › FIIs.",
		"BBBB11 ficou 12,34% abaixo do seu preço médio em 14/10: cotação R$ 87,66, preço médio R$ 100,00. Veja em Investimentos › FIIs.",
	}
	for _, preco := range []string{"87.66", "60.0"} {
		c.cotar(t, a, preco)
		avisos, err := c.s.Avisos(t.Context())
		if err != nil || len(avisos) != 2 || avisos[0] != quero[0] || avisos[1] != quero[1] {
			t.Errorf("Avisos() com %s = %q %v, esperado %q", preco, avisos, err, quero)
		}
	}
}

func TestRotas(t *testing.T) {
	t.Parallel()
	c := novaCena(t)
	chamar := func(metodo, caminho, corpo string, status int) testeapoio.Resposta {
		t.Helper()
		r := testeapoio.Chamar(t, c.mux, metodo, caminho, corpo)
		r.ConferirStatus(t, status)
		return r
	}
	chamar("GET", "/api/oportunidades", "", 200).ConferirJSON(t, `{"quedaLigada":false,"quedaPercentual":10,"fiis":[]}`)
	chamar("GET", "/api/oportunidades/historico", "", 200).ConferirJSON(t, `[]`)

	a := c.fii("AAAA11", "100.0", "85.0")
	acao := c.fii("ACAO3", "10.0", "9.0", func(a *testeapoio.Ativo) { a.Tipo = 2 })

	for _, corpo := range []string{`{"quedaLigada":true}`, `{"quedaLigada":true,"quedaPercentual":0}`,
		`{"quedaLigada":true,"quedaPercentual":99.5}`, `{`} {
		chamar("PUT", "/api/oportunidades/queda", corpo, 400)
	}
	chamar("PUT", "/api/oportunidades/queda", `{"quedaLigada":true,"quedaPercentual":12.345}`, 204)
	// 12,34% (arredondamento bancário) e a conferência na hora.
	chamar("GET", "/api/oportunidades", "", 200).ConferirJSON(t, `{"quedaLigada":true,"quedaPercentual":12.34,"fiis":[
		{"ativoId":1,"ticker":"AAAA11","nome":null,"precoMedio":100.00,"precoAtual":85.0,"precoAlvo":null}]}`)
	if abertas, err := c.s.abertas(t.Context()); err != nil || len(abertas) != 1 {
		t.Errorf("o PUT confere na hora: %v %v", abertas, err)
	}

	caminho := "/api/oportunidades/fiis/1"
	chamar("PUT", caminho, `{"precoAlvo":0}`, 400)
	chamar("PUT", "/api/oportunidades/fiis/x", `{"precoAlvo":1}`, 404)
	chamar("PUT", "/api/oportunidades/fiis/999", `{"precoAlvo":1}`, 404)
	if acao.Id != 2 || a.Id != 1 {
		t.Fatal("ids da cena mudaram")
	}
	chamar("PUT", "/api/oportunidades/fiis/2", `{"precoAlvo":1}`, 404)
	chamar("PUT", caminho, `{"precoAlvo":90.123456}`, 204)
	chamar("GET", "/api/oportunidades/historico", "", 200).ConferirJSON(t, `[
		{"id":2,"ativoId":1,"ticker":"AAAA11","regra":2,"data":"2026-10-14","cotacao":85.0,"precoReferencia":90.1235,"ativa":true,"encerradaEm":null},
		{"id":1,"ativoId":1,"ticker":"AAAA11","regra":1,"data":"2026-10-14","cotacao":85.0,"precoReferencia":100.0,"ativa":true,"encerradaEm":null}]`)
	chamar("PUT", caminho, `{"precoAlvo":null}`, 204)
	if abertas, err := c.s.abertas(t.Context()); err != nil || len(abertas) != 1 {
		t.Errorf("tirar o alvo encerra o dele: %v %v", abertas, err)
	}

	// Excluir o ativo leva o histórico junto.
	c.executar(t, `DELETE FROM "Ativo" WHERE "Id" = ?`, a.Id)
	chamar("GET", "/api/oportunidades/historico", "", 200).ConferirJSON(t, `[]`)

	c.db.Close()
	chamar("GET", "/api/oportunidades", "", 500)
	chamar("GET", "/api/oportunidades/historico", "", 500)
	chamar("PUT", "/api/oportunidades/queda", `{"quedaLigada":true,"quedaPercentual":10}`, 500)
	chamar("PUT", caminho, `{"precoAlvo":1}`, 500)
}

// Regra: pedido cancelado não vira erro 500.
func TestPedidoCanceladoNaoResponde(t *testing.T) {
	t.Parallel()
	c := novaCena(t)
	ctx, cancelar := context.WithCancel(t.Context())
	cancelar()
	w := httptest.NewRecorder()
	c.s.erroInterno(w, httptest.NewRequestWithContext(ctx, "GET", "/api/oportunidades", nil), "teste", errors.New("falhou"))
	if w.Body.Len() != 0 {
		t.Errorf("pedido cancelado respondeu %d %s", w.Code, w.Body)
	}
}

type cotacoesFalsas struct {
	pedidos [][]int64
	err     error
}

func (f *cotacoesFalsas) Atualizar(_ context.Context, somente []int64) (cotacoes.Resultado, error) {
	f.pedidos = append(f.pedidos, somente)
	return cotacoes.Resultado{}, f.err
}

// Regra: a busca em segundo plano só acessa a internet pelos FIIs com aviso ligado.
func TestCicloDaTarefa(t *testing.T) {
	t.Parallel()
	c := novaCena(t)
	falsas := &cotacoesFalsas{}
	tarefa := NovaTarefa(c.s, falsas, slog.New(slog.DiscardHandler))
	a := c.fii("AAAA11", "100.0", "50.0")
	b := c.fii("BBBB11", "100.0", "50.0")
	ciclo := func() {
		t.Helper()
		if err := tarefa.Ciclo(t.Context()); err != nil {
			t.Fatal(err)
		}
	}

	ciclo()
	if len(falsas.pedidos) != 0 {
		t.Fatalf("sem regra, não busca: %v", falsas.pedidos)
	}
	c.executar(t, `UPDATE "Ativo" SET "PrecoAlvo" = ? WHERE "Id" = ?`, dec("60.0"), b.Id)
	ciclo()
	c.ligarQueda(t, "10")
	ciclo()
	if len(falsas.pedidos) != 2 || len(falsas.pedidos[0]) != 1 || falsas.pedidos[0][0] != b.Id ||
		len(falsas.pedidos[1]) != 2 || falsas.pedidos[1][0] != a.Id {
		t.Errorf("pedidos: %v", falsas.pedidos)
	}
	if abertas, err := c.s.abertas(t.Context()); err != nil || len(abertas) != 3 {
		t.Errorf("o ciclo confere as regras: %v %v", abertas, err)
	}

	falsas.err = errors.New("sem banco")
	if err := tarefa.Ciclo(t.Context()); !errors.Is(err, falsas.err) {
		t.Errorf("erro da atualização: %v", err)
	}
	ctx, cancelar := context.WithCancel(t.Context())
	cancelar()
	tarefa.Rodar(ctx) // contexto encerrado: volta sem esperar o atraso
	c.db.Close()
	if err := tarefa.Ciclo(t.Context()); err == nil {
		t.Error("banco fechado devia dar erro")
	}
}
