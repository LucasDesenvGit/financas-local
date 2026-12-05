package autenticacao

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/respostas"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/sessao"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/testeapoio"
)

// relogioDeTeste anda só quando o teste manda (bloqueio de 15 minutos sem esperar 15 minutos). O do testeapoio é
// parado, e aqui o tempo precisa passar.
type relogioDeTeste struct {
	mu       sync.Mutex
	instante time.Time
}

func (r *relogioDeTeste) Agora() time.Time {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.instante
}

func (r *relogioDeTeste) andar(d time.Duration) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.instante = r.instante.Add(d)
}

// ambiente é o Go sozinho de verdade (esquema real num SQLite temporário, HTTPS) com a autenticação na frente. Os
// cookies (Secure, __Host-) pedem HTTPS e um navegador com pote de cookies: por isso um servidor de teste, e não o
// testeapoio.Chamar, que chama o handler direto com o usuário já no contexto.
type ambiente struct {
	t       *testing.T
	srv     *httptest.Server
	relogio *relogioDeTeste
	auth    *Autenticacao
}

// iteracoesDosTestes é o custo do hash nos testes que não testam o hash (o real, 100 mil iterações, leva ~0,3 s cada
// em -race). O teste que confere o hash gravado e refeito usa o custo real (novoAmbienteComHashReal).
const iteracoesDosTestes = 1000

func novoAmbiente(t *testing.T) *ambiente {
	t.Helper()
	return novoAmbienteCom(t, iteracoesDosTestes)
}

// novoAmbienteComHashReal é o ambiente com o custo de produção do hash, para o teste que confere o hash gravado.
func novoAmbienteComHashReal(t *testing.T) *ambiente {
	t.Helper()
	return novoAmbienteCom(t, 0)
}

func novoAmbienteCom(t *testing.T, iteracoes int) *ambiente {
	t.Helper()
	rel := &relogioDeTeste{instante: testeapoio.InstanteDosTestes}
	log := slog.New(slog.DiscardHandler)
	db := testeapoio.NovoBanco(t)
	chave, err := CarregarChave(filepath.Join(t.TempDir(), "chaves"))
	if err != nil {
		t.Fatal(err)
	}
	auth := Nova(Opcoes{DB: db, Relogio: rel, Log: log, Chave: chave, Versao: "teste", MinutosSessao: 120,
		MaximoTentativasLogin: 5, MinutosBloqueio: 15, ChaveConfiguracao: segredoDeTeste})
	auth.iteracoesDaSenha = iteracoes
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) { respostas.SemCorpo(w, http.StatusNotFound) })
	auth.Registrar(mux)
	srv := httptest.NewTLSServer(auth.Proteger(mux))
	t.Cleanup(srv.Close)
	return &ambiente{t: t, srv: srv, relogio: rel, auth: auth}
}

// navegador é uma sessão com os próprios cookies, como uma aba do Angular.
type navegador struct {
	a       *ambiente
	cliente *http.Client
	// tokenDeConfiguracao, se não vazio, vai no lugar do token válido que o "configurar" leva por padrão (como o link
	// que o gerenciador abre); semToken tira o cabeçalho.
	tokenDeConfiguracao string
	semToken            bool
}

// segredoDeTeste é o segredo do gerenciador do ambiente.
const segredoDeTeste = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

func (a *ambiente) navegador() *navegador {
	pote, _ := cookiejar.New(nil)
	c := *a.srv.Client() // cópia: o srv.Client() é um só, e cada navegador tem os próprios cookies
	c.Jar = pote
	return &navegador{a: a, cliente: &c}
}

func (n *navegador) cookie(nome string) string {
	u, _ := url.Parse(n.a.srv.URL)
	for _, c := range n.cliente.Jar.Cookies(u) {
		if c.Name == nome {
			return c.Value
		}
	}
	return ""
}

// pedir faz a requisição; nos POST, manda o token CSRF do cookie (pedindo o estado antes, se ainda não há), como o
// HttpClient do Angular. semCsrf manda sem o cabeçalho.
func (n *navegador) pedir(metodo, caminho string, corpo any, semCsrf bool) (int, string) {
	n.a.t.Helper()
	var leitor io.Reader
	if corpo != nil {
		dados, _ := json.Marshal(corpo)
		leitor = strings.NewReader(string(dados))
	}
	r, _ := http.NewRequest(metodo, n.a.srv.URL+caminho, leitor)
	if corpo != nil {
		r.Header.Set("Content-Type", "application/json")
	}
	if caminho == "/api/auth/configurar" && !n.semToken {
		token := n.tokenDeConfiguracao
		if token == "" {
			token = TokenDeConfiguracao(segredoDeTeste, n.a.relogio.Agora())
		}
		r.Header.Set(CabecalhoTokenConfiguracao, token)
	}
	if metodo != http.MethodGet && !semCsrf {
		if n.cookie(CookieXsrf) == "" {
			n.pedir(http.MethodGet, "/api/auth/estado", nil, false)
		}
		r.Header.Set(CabecalhoXsrf, n.cookie(CookieXsrf))
	}
	resp, err := n.cliente.Do(r)
	if err != nil {
		n.a.t.Fatal(err)
	}
	defer resp.Body.Close()
	dados, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(dados)
}

type credenciais struct {
	Login string `json:"login"`
	Senha string `json:"senha"`
}

func (n *navegador) esperar(t *testing.T, metodo, caminho string, corpo any, status int, trecho string) {
	t.Helper()
	got, texto := n.pedir(metodo, caminho, corpo, false)
	if got != status || !strings.Contains(texto, trecho) {
		t.Fatalf("%s %s: %d %q, esperado %d com %q", metodo, caminho, got, texto, status, trecho)
	}
}

func TestLoginBloqueioEDesbloqueio(t *testing.T) {
	t.Parallel()
	a := novoAmbiente(t)
	a.auth.limite = novoLimitador(1000, time.Minute) // aqui o assunto é o bloqueio por usuário, não o limite por IP
	dono := a.navegador()
	dono.esperar(t, "POST", "/api/auth/configurar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"autenticado":true`)

	outro := a.navegador()
	outro.esperar(t, "POST", "/api/auth/entrar", credenciais{"ana.teste", "errada-123"}, 401, "Usuário ou senha inválidos.")
	for i := 2; i <= 5; i++ {
		outro.esperar(t, "POST", "/api/auth/entrar", credenciais{"ana.teste", "errada-123"}, 401, "inválidos")
	}
	// A 5ª errada bloqueou: até a senha certa recebe 429, com os minutos que faltam.
	outro.esperar(t, "POST", "/api/auth/entrar", credenciais{"ana.teste", "Senha-Forte-123"}, 429, "Tente novamente em 15 minuto(s).")
	a.relogio.andar(14*time.Minute + 30*time.Second)
	outro.esperar(t, "POST", "/api/auth/entrar", credenciais{"ana.teste", "Senha-Forte-123"}, 429, "Tente novamente em 1 minuto(s).")
	// O bloqueio não derruba a sessão que já estava aberta.
	dono.esperar(t, "GET", "/api/auth/estado", nil, 200, `"autenticado":true`)

	a.relogio.andar(time.Minute)
	outro.esperar(t, "POST", "/api/auth/entrar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"login":"ana.teste"`)
	outro.esperar(t, "GET", "/api/auth/auditoria", nil, 200, `"evento":"LoginBloqueado"`)
}

func TestLimiteDeCincoPorMinutoPorIP(t *testing.T) {
	t.Parallel()
	a := novoAmbiente(t)
	n := a.navegador()
	for i := 1; i <= 5; i++ {
		if status, _ := n.pedir("POST", "/api/auth/entrar", credenciais{"nao.existe", "Senha-Forte-123"}, false); status != 401 {
			t.Fatalf("%dª: %d", i, status)
		}
	}
	// A 6ª no mesmo minuto: 429 sem corpo, antes de olhar usuário, senha ou CSRF.
	if status, corpo := n.pedir("POST", "/api/auth/entrar", credenciais{"nao.existe", "x"}, true); status != 429 || corpo != "" {
		t.Errorf("6ª: %d %q", status, corpo)
	}
}

func TestPostSemTokenCsrf(t *testing.T) {
	t.Parallel()
	a := novoAmbiente(t)
	n := a.navegador()
	n.pedir("GET", "/api/auth/estado", nil, false)
	status, corpo := n.pedir("POST", "/api/auth/configurar", credenciais{"ana.teste", "Senha-Forte-123"}, true)
	if status != 400 || !strings.Contains(corpo, `"title":"Pedido recusado: o token de segurança não veio ou não confere."`) {
		t.Errorf("%d %s", status, corpo)
	}
	// O token do anônimo não vale depois do login: o Angular pega o novo no cookie que o login devolve.
	n.esperar(t, "POST", "/api/auth/configurar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"autenticado":true`)
	antigo := tokenCsrf(a.auth.o.Chave, n.cookie(CookieAntifalsificacao), 0)
	r, _ := http.NewRequest("POST", a.srv.URL+"/api/auth/sair", nil)
	r.Header.Set(CabecalhoXsrf, antigo)
	resp, err := n.cliente.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 400 {
		t.Errorf("token de antes do login: %d", resp.StatusCode)
	}
}

func TestTrocaDeSenhaDerrubaAOutraSessao(t *testing.T) {
	t.Parallel()
	a := novoAmbiente(t)
	casa := a.navegador()
	casa.esperar(t, "POST", "/api/auth/configurar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"autenticado":true`)
	celular := a.navegador()
	celular.esperar(t, "POST", "/api/auth/entrar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"autenticado":true`)

	casa.esperar(t, "POST", "/api/auth/alterar-senha", map[string]string{"senhaAtual": "Senha-Forte-123", "novaSenha": "Outra-Senha-456"}, 204, "")
	casa.esperar(t, "GET", "/api/auth/estado", nil, 200, `"autenticado":true`)
	celular.esperar(t, "GET", "/api/auth/estado", nil, 200, `"autenticado":false`)
	if status, _ := celular.pedir("GET", "/api/auth/auditoria", nil, false); status != 401 {
		t.Errorf("sessão derrubada ainda vê a auditoria: %d", status)
	}
	celular.esperar(t, "POST", "/api/auth/entrar", credenciais{"ana.teste", "Senha-Forte-123"}, 401, "inválidos")
	celular.esperar(t, "POST", "/api/auth/entrar", credenciais{"ana.teste", "Outra-Senha-456"}, 200, `"autenticado":true`)
}

// Regra (#68): ConfereSenha confere a senha do usuário logado na requisição, como o alterar-senha; sem usuário logado,
// não confere, e usuário que não existe no banco é erro.
func TestConfereSenhaDoUsuarioLogado(t *testing.T) {
	t.Parallel()
	a := novoAmbiente(t)
	a.navegador().esperar(t, "POST", "/api/auth/configurar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"autenticado":true`)
	var id int64
	if err := a.auth.o.DB.QueryRowContext(t.Context(), `SELECT "Id" FROM "Usuario"`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	casos := []struct {
		nome    string
		usuario int64
		senha   string
		confere bool
		erro    bool
	}{
		{"senha certa", id, "Senha-Forte-123", true, false},
		{"senha errada", id, "Senha-Forte-124", false, false},
		{"senha vazia", id, "", false, false},
		{"sem usuário logado", 0, "Senha-Forte-123", false, false},
		{"usuário que não existe", id + 1, "Senha-Forte-123", false, true},
	}
	for _, c := range casos {
		ctx := t.Context()
		if c.usuario != 0 {
			ctx = sessao.ComUsuario(ctx, c.usuario)
		}
		confere, err := ConfereSenha(ctx, a.auth.o.DB, c.senha)
		if confere != c.confere || (err != nil) != c.erro {
			t.Errorf("%s: %v (%v), esperado %v", c.nome, confere, err, c.confere)
		}
	}
}

func TestSessaoExpiraERenova(t *testing.T) {
	t.Parallel()
	a := novoAmbiente(t)
	n := a.navegador()
	n.esperar(t, "POST", "/api/auth/configurar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"autenticado":true`)
	antes := n.cookie(CookieSessao)
	a.relogio.andar(61 * time.Minute) // passou da metade: a próxima requisição renova a janela
	n.esperar(t, "GET", "/api/auth/estado", nil, 200, `"autenticado":true`)
	if n.cookie(CookieSessao) == antes {
		t.Error("não renovou depois da metade da janela")
	}
	a.relogio.andar(119 * time.Minute)
	n.esperar(t, "GET", "/api/auth/estado", nil, 200, `"autenticado":true`)
	a.relogio.andar(121 * time.Minute)
	n.esperar(t, "GET", "/api/auth/estado", nil, 200, `"autenticado":false`)
}

// Regra (#68): "Sair" troca o carimbo, então o cookie copiado antes de sair não vale mais (a sessão é um HMAC sem
// estado). O efeito colateral aceito: os outros aparelhos do usuário também caem.
func TestSairInvalidaOCookieCopiadoEOutrosAparelhos(t *testing.T) {
	t.Parallel()
	a := novoAmbiente(t)
	casa := a.navegador()
	casa.esperar(t, "POST", "/api/auth/configurar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"autenticado":true`)
	celular := a.navegador()
	celular.esperar(t, "POST", "/api/auth/entrar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"autenticado":true`)
	copiado := casa.cookie(CookieSessao)

	casa.esperar(t, "POST", "/api/auth/sair", nil, 204, "")

	for nome, cookie := range map[string]string{"cookie copiado": copiado, "outro aparelho": celular.cookie(CookieSessao)} {
		r, _ := http.NewRequest("GET", a.srv.URL+"/api/auth/auditoria", nil)
		r.AddCookie(&http.Cookie{Name: CookieSessao, Value: cookie})
		resp, err := a.srv.Client().Do(r)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != 401 {
			t.Errorf("%s depois de sair: %d, esperado 401", nome, resp.StatusCode)
		}
	}
	casa.esperar(t, "POST", "/api/auth/entrar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"autenticado":true`)
}

// Regra (#68): a renovação deslizante tem teto desde o login (12 h): quem fica usando continua, até o teto.
func TestSessaoDeslizanteTemTeto(t *testing.T) {
	t.Parallel()
	a := novoAmbiente(t)
	n := a.navegador()
	n.esperar(t, "POST", "/api/auth/configurar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"autenticado":true`)
	for i := 0; i < 7; i++ { // 11h40 de uso: cada passo de 100 min renova a janela
		a.relogio.andar(100 * time.Minute)
		n.esperar(t, "GET", "/api/auth/estado", nil, 200, `"autenticado":true`)
	}
	a.relogio.andar(30 * time.Minute) // 12h10 desde o login, e o cookie renovado ainda não expirou
	n.esperar(t, "GET", "/api/auth/estado", nil, 200, `"autenticado":false`)
	if status, _ := n.pedir("GET", "/api/auth/auditoria", nil, false); status != 401 {
		t.Errorf("passou do teto e ainda vê a auditoria: %d", status)
	}
}

// Regra (#328): a autoridade do acesso pelo celular passa sem login, porque o celular a baixa antes de confiar no site e
// de entrar (é só o certificado público). Aqui o mux não tem a rota: o 404 mostra que ela passou da autenticação.
func TestAutoridadeDoCelularSemLogin(t *testing.T) {
	t.Parallel()
	a := novoAmbiente(t)
	n := a.navegador()
	if status, _ := n.pedir("GET", "/api/celular/autoridade", nil, true); status != 404 {
		t.Errorf("sem login: %d, esperado o 404 do mux (passou da autenticação)", status)
	}
	// Só o GET: outro método na mesma rota exige login.
	if status, _ := n.pedir("POST", "/api/celular/autoridade", map[string]string{}, true); status != 401 {
		t.Errorf("POST sem login: %d", status)
	}
}

func TestRotaQueNaoEAnonimaExigeLogin(t *testing.T) {
	t.Parallel()
	a := novoAmbiente(t)
	n := a.navegador()
	for _, c := range []struct{ metodo, caminho string }{
		{"GET", "/api/auth/auditoria"}, {"POST", "/api/auth/alterar-senha"}, {"GET", "/api/contas"}, {"GET", "/api/go/saude"},
		{"GET", "/api/celular"}, {"POST", "/api/celular/ligar"}, {"POST", "/api/celular/desligar"},
	} {
		if status, corpo := n.pedir(c.metodo, c.caminho, nil, true); status != 401 || corpo != "" {
			t.Errorf("%s %s: %d %q", c.metodo, c.caminho, status, corpo)
		}
	}
	// Logado, a rota que não existe é 404, sem pedir CSRF (no .NET é o MapFallback, que não é controller).
	n.esperar(t, "POST", "/api/auth/configurar", credenciais{"ana.teste", "Senha-Forte-123"}, 200, `"autenticado":true`)
	if status, _ := n.pedir("POST", "/api/nao-existe", map[string]string{}, true); status != 404 {
		t.Errorf("rota inexistente: %d", status)
	}
}

// Regra (#684): as rotas do gerenciador passam sem login e sem CSRF (o pacote celular exige o loopback e o segredo
// dele); outra rota anônima continua pedindo o CSRF nos POST.
func TestRotasDoGerenciadorSemLoginNemCsrf(t *testing.T) {
	t.Parallel()
	a := novoAmbiente(t)
	mux := http.NewServeMux()
	feito := func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }
	for _, rota := range []string{"POST /api/celular/gerenciador/ligar", "POST /api/celular/gerenciador/desligar",
		"POST /api/auth/sair", "POST /api/celular/ligar", "GET /api/celular/gerenciador/ligar"} {
		mux.HandleFunc(rota, feito)
	}
	protegido := a.auth.Proteger(mux)
	for _, c := range []struct {
		metodo, caminho string
		status          int
	}{
		{"POST", "/api/celular/gerenciador/ligar", 204},
		{"POST", "/api/celular/gerenciador/desligar", 204},
		{"POST", "/api/auth/sair", 400},                // anônima, mas com CSRF
		{"POST", "/api/celular/ligar", 401},            // o ligar do site exige login
		{"GET", "/api/celular/gerenciador/ligar", 401}, // só o POST é anônimo
	} {
		w := httptest.NewRecorder()
		protegido.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), c.metodo, c.caminho, nil))
		if w.Code != c.status {
			t.Errorf("%s %s: %d, esperado %d", c.metodo, c.caminho, w.Code, c.status)
		}
	}
}
