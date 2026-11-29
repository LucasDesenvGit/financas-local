# 0049. Back-end em Go, com SQLite e o front-end na mesma origem

- **Status:** Aceita
- **Data:** 2026-10-15 (SQLite e mesma origem); 2026-10-21 (Go); 2026-11-22 (sem o `sqlc`)
- **Relacionadas:** [0003](0003-esquema-por-scripts-sql-idempotentes.md) (esquema), [0011](0011-ferramentas-de-instalacao-portateis-sem-python.md) e [0012](0012-instalador-do-windows-em-powershell.md) (instalação), [0022](0022-erros-do-sistema-gravados-no-banco.md) (erros), [0051](0051-ci-e-testes-do-back-end-em-go.md) (testes), [0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md) (gerenciador), [0056](0056-arquitetura-do-codigo-go-camadas-por-assunto-e-ddd-estrategico.md) (camadas), [0061](0061-acesso-pelo-celular-na-rede-local.md) (celular), [0070](0070-versao-changelog-e-atualizacao.md) (versão)

## Contexto

O sistema tem um usuário, roda numa máquina só, em Windows e Linux, e guarda dados financeiros. Precisa instalar sem administrar instância de banco nem servidor web, sem runtime na máquina de quem usa, e proteger a sessão contra roubo de cookie, CSRF e scripts de terceiros.

A primeira versão era C#/.NET no IIS, com SQL Server Express; depois, .NET no Kestrel com SQLite. O back-end foi reescrito em Go, um assunto de cada vez, e o .NET saiu na #86 (o código está na tag `v-ultimo-dotnet`). O banco continua no formato que o EF Core gravava, para os bancos existentes seguirem os mesmos.

## Alternativas consideradas

- **SQL Server ou PostgreSQL:** robustos, mas são um serviço para instalar, atualizar, copiar e proteger com senha, num sistema de um usuário. O IIS não existe no Linux.
- **Manter o .NET:** a decisão do time foi ter tudo em Go (instalação mais leve, aprender a linguagem).
- **Node + TypeScript ou Python:** levam um runtime para a máquina de quem usa; a [0011](0011-ferramentas-de-instalacao-portateis-sem-python.md) tirou o Python dos scripts de propósito.
- **Front-end em outra origem** (servidor estático em outra porta): publica em separado, mas exige CORS, cookie entre origens (`SameSite=None`) e dois processos.
- **`sqlc` para gerar as consultas:** atendia 16 de ~440 consultas, gerava 48 structs com 1 usada, pedia cgo (~1 min por job Go da CI) e um esquema reescrito só para ele. As outras eram escritas à mão.
- **Framework HTTP, ORM, biblioteca de asserção:** dependência a mais para o que a biblioteca padrão já faz.

## Decisão

O back-end é **um executável Go** (`src/backend`), que roda como serviço do sistema (systemd no Linux, Serviço do Windows) e serve HTTPS direto, sem IIS nem proxy, em `127.0.0.1` (e, com o acesso pelo celular ligado, também num IP da rede de casa, [0061](0061-acesso-pelo-celular-na-rede-local.md)).

- **Banco:** SQLite num arquivo (`dados/sql/FinancasLocal.db`), sem senha: o acesso é a permissão de arquivo sobre `dados/`. Em WAL, com `busy_timeout` de 30 s, `BEGIN IMMEDIATE` e transação curta; decimal, data e GUID como texto, no formato do EF Core ([README do banco](../../src/backend/internal/plataforma/banco/README.md)). O Go aplica o esquema ao iniciar ([0003](0003-esquema-por-scripts-sql-idempotentes.md)); os scripts vão no executável por uma cópia do `go generate`, porque o `//go:embed` não sai do módulo.
- **Consultas escritas à mão**, com `database/sql` e `?`, no pacote do assunto, sobre um `banco.DBTX` (a interface que `*sql.DB` e `*sql.Tx` cumprem, em `internal/plataforma/banco`). Nunca texto do usuário no SQL.
- **Front-end na mesma origem:** o build do Angular vai no `wwwroot` ao lado do executável, e o Go serve os arquivos e devolve o `index.html` nas rotas do Angular.
- **Sessão:** cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Strict`, assinado com HMAC-SHA256 (`dados/chaves/sessao-go.chave`); CSRF *double-submit* assinado e ligado ao usuário (`X-XSRF-TOKEN`, que o `HttpClient` do Angular já envia). A senha fica no hash v3 do ASP.NET Identity.
- **Segredos** (o Client Secret da Pluggy): AES-256-GCM na tabela `Configuracao`, valor `v2:` com nonce novo a cada gravação e o nome da chave como dado autenticado. A chave fica em `dados/chaves/segredos.chave` (DPAPI no Windows, `0600` no Linux); chave que não se lê é erro, nunca uma chave nova por cima.
- **Rotinas de partida:** uma transação por rotina; a que falha vira aviso, e a partida segue.
- **Erros** por um handler do `slog` ([0022](0022-erros-do-sistema-gravados-no-banco.md)); **versão** pelo `-ldflags` ([0070](0070-versao-changelog-e-atualizacao.md)); **instalação** com o Go portátil, `GOTOOLCHAIN=local`, sem cgo ([0011](0011-ferramentas-de-instalacao-portateis-sem-python.md)).

### Bibliotecas

| Necessidade | Biblioteca | Por quê |
|---|---|---|
| HTTP e rotas | `net/http` | O `ServeMux` entende método e parâmetro (`GET /api/contas/{id}`) desde o Go 1.22. |
| SQLite | `modernc.org/sqlite` | Sem cgo: compila para Windows sem compilador C. |
| Dinheiro | `github.com/shopspring/decimal` | `float64` erra centavos; `RoundBank` é o arredondamento que os números de antes usam. Exceção: o fator da Selic (`internal/selic`) acumula em `float64` só dentro da série e devolve decimal. |
| Serviço e log de eventos do Windows | `golang.org/x/sys/windows/svc` | Do time do Go. |
| Texto sem acento e ordem pt-BR | `golang.org/x/text` (`unicode/norm`, `collate`) | A biblioteca padrão não normaliza Unicode nem ordena pela cultura. As tabelas do `collate` são antigas (CLDR 23): letra nova pode sair noutra posição. |
| Holerite em PDF | `github.com/ledongthuc/pdf` ([0068](0068-holerite-em-pdf-lido-no-go-com-ledongthuc-pdf.md)) | Texto com posição e PDF com senha, em Go puro; só no módulo Trabalho. |
| Logs | `log/slog` | Log estruturado da biblioteca padrão. |
| Certificado `.pfx` | `software.sslmate.com/src/go-pkcs12` | A biblioteca padrão não lê PKCS#12, e o `x/crypto/pkcs12` está congelado e não lê o `.pfx` com AES do OpenSSL 3. |
| Janela, bandeja e ícone do gerenciador | `github.com/wailsapp/wails/v3`, `github.com/tc-hib/go-winres` ([0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md)) | Só no gerenciador. |

Dependência fora desta lista precisa de atualização desta ADR, ou de uma ADR nova.

## Consequências

- **Positivas:**
  - a mesma instalação em Windows e Linux, sem runtime, sem instância nem senha de banco; um processo e um certificado;
  - um executável pequeno, com memória baixa (metas nos [requisitos não funcionais](../REQUISITOS-NAO-FUNCIONAIS.md));
  - sem CORS; CSP restritiva possível, porque nada vem de outra origem;
  - consultas num estilo só, sem código gerado nem cgo.
- **Negativas:**
  - o SQLite não tem decimal nativo nem `ADD COLUMN IF NOT EXISTS`: dinheiro é `TEXT`, somado e comparado em Go; a escrita é serializada no arquivo, o que basta para um usuário só;
  - as chaves estrangeiras dependem de `PRAGMA foreign_keys = ON` em cada conexão;
  - o compilador não confere a consulta contra o esquema: coluna errada só aparece rodando, e o teste com SQLite real ([0051](0051-ci-e-testes-do-back-end-em-go.md)) é quem pega; `NULL` e tipos do banco são cuidado de quem escreve o `Scan`;
  - front e back são publicados juntos; em desenvolvimento, o proxy do `npm start` (`/api` → API) simula a mesma origem;
  - voltar à tag `v-ultimo-dotnet` pede informar os segredos de novo (o .NET não lê o `v2:`);
  - a instalação baixa o Go de `go.dev`, `dl.google.com` e `proxy.golang.org` ([0011](0011-ferramentas-de-instalacao-portateis-sem-python.md)).
- **Na prática:**
  - consulta nova vai no pacote do assunto, com `?` e `QueryRowContext`/`QueryContext`/`ExecContext` sobre um `banco.DBTX`; quem grava junto com a auditoria repassa a transação a `auditoria.Registrar`;
  - nada de T-SQL em `banco/*.sql` (a CI recusa); mudou a estrutura, siga o [BANCO-DE-DADOS.md](../BANCO-DE-DADOS.md);
  - restaurar uma cópia apaga o `-wal` e o `-shm` ([guia de operação](../OPERACAO.md));
  - o front-end chama a API só pelo `ApiService`, com caminhos relativos `/api/...`, e não carrega nada de terceiros;
  - as regras de ouro do Go estão no [`estilo.md`](../../.claude/skills/go-no-projeto/referencias/estilo.md) da skill `go-no-projeto`.
