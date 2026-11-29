# 0049. Back-end em Go

- **Status:** Aceita
- **Data:** 2026-10-21
- **Relacionadas:** [0002](0002-sqlite-e-kestrel-no-lugar-de-sql-server-e-iis.md) (SQLite), [0003](0003-esquema-por-scripts-sql-idempotentes.md) (esquema), [0004](0004-front-end-publicado-no-wwwroot-da-api.md) (mesma origem), [0011](0011-ferramentas-de-instalacao-portateis-sem-python.md) (instalação), [0022](0022-erros-do-sistema-gravados-no-banco.md) (erros), [0051](0051-testes-do-back-end-em-go-cada-regra-com-teste.md) (testes), [0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md) (gerenciador), [0056](0056-arquitetura-do-codigo-go-camadas-por-assunto-e-ddd-estrategico.md) (camadas), [0074](0074-consultas-escritas-a-mao-sem-o-sqlc.md) (consultas); épico #70

## Contexto

O back-end era C#/.NET. O time decidiu ter tudo em **Go**: uma instalação mais leve (um executável por programa, sem runtime, com compilação cruzada para Windows e Linux) e aprender a linguagem no caminho. O back-end foi reescrito um assunto de cada vez, e o .NET saiu na #86 (o código está na tag `v-ultimo-dotnet`).

O que o Go tinha de manter: o formato que o EF Core gravava no SQLite (decimal, data e GUID como texto), o JSON da API, que os testes de contrato conferem, e a sessão protegida contra roubo de cookie e CSRF.

## Alternativas consideradas

- **Manter o .NET.** Descartada: a decisão do time é ter tudo em Go.
- **Node + TypeScript.** Reaproveitaria o Node do build do front-end, mas leva um runtime para a máquina de quem usa.
- **Python.** Também precisa de runtime, e a [0011](0011-ferramentas-de-instalacao-portateis-sem-python.md) tirou o Python dos scripts de propósito.
- **Framework HTTP ou ORM.** Dependência a mais para o que a biblioteca padrão já faz.

## Decisão

O back-end é **um executável Go** (`src/backend`), que roda como serviço do sistema e serve HTTPS direto, sem IIS nem proxy.

- **Banco:** em WAL, com `busy_timeout` de 30 s, `BEGIN IMMEDIATE` e transação curta; decimal, data e GUID como texto, no formato do EF Core ([README do banco](../../src/backend/internal/plataforma/banco/README.md)). O Go aplica o esquema ao iniciar ([0003](0003-esquema-por-scripts-sql-idempotentes.md)); os scripts vão no executável por uma cópia do `go generate`, porque o `//go:embed` não sai do módulo.
- **Sessão:** cookie assinado com HMAC-SHA256 (`dados/chaves/sessao-go.chave`) e CSRF *double-submit* assinado e ligado ao usuário. A senha fica no hash v3 do ASP.NET Identity.
- **Segredos** (o Client Secret da Pluggy): AES-256-GCM na tabela `Configuracao`, valor `v2:` com nonce novo a cada gravação e o nome da chave como dado autenticado. A chave fica em `dados/chaves/segredos.chave` (DPAPI no Windows, `0600` no Linux); chave que não se lê é erro, nunca uma chave nova por cima.
- **Rotinas de partida:** uma transação por rotina; a que falha vira aviso, e a partida segue.
- **Erros** por um handler do `slog` ([0022](0022-erros-do-sistema-gravados-no-banco.md)); **versão** pelo `-ldflags` ([0070](0070-versao-calculada-no-build-e-changelog-um-arquivo-por-pr.md)); **instalação** com o Go portátil, `GOTOOLCHAIN=local`, sem cgo e sem `go mod vendor` ([0011](0011-ferramentas-de-instalacao-portateis-sem-python.md)).
- **Convenções:** as regras de ouro estão no [`estilo.md`](../../.claude/skills/go-no-projeto/referencias/estilo.md) da skill `go-no-projeto`; as camadas, na [0056](0056-arquitetura-do-codigo-go-camadas-por-assunto-e-ddd-estrategico.md).

### Bibliotecas

| Necessidade | Biblioteca | Por quê |
|---|---|---|
| HTTP e rotas | `net/http` | O `ServeMux` entende método e parâmetro (`GET /api/contas/{id}`) desde o Go 1.22 ([blog do Go](https://go.dev/blog/routing-enhancements)). |
| SQLite | `modernc.org/sqlite` | Sem cgo: compila para Windows sem compilador C. |
| Consultas | `database/sql`, com `?` | Escritas à mão, sem gerador ([0074](0074-consultas-escritas-a-mao-sem-o-sqlc.md)). |
| Dinheiro | `github.com/shopspring/decimal` | `float64` erra centavos; `RoundBank` é o arredondamento que os números de antes usam. **Exceção:** o fator da Selic (`internal/selic`) acumula em `float64` só dentro da série e devolve decimal. |
| Serviço e log de eventos do Windows | `golang.org/x/sys/windows/svc` e `svc/eventlog` | Do time do Go. |
| Texto sem acento e ordem pt-BR | `golang.org/x/text` (`unicode/norm`, `collate`) | A biblioteca padrão não normaliza Unicode nem ordena pela cultura. As tabelas do `collate` são do CLDR 23: letra nova pode sair noutra posição. |
| Holerite em PDF | `github.com/ledongthuc/pdf` ([0068](0068-holerite-em-pdf-lido-no-go-com-ledongthuc-pdf.md)) | Texto com posição e PDF com senha, em Go puro; só no módulo Trabalho. Os PDFs dos testes usam o `x/text/encoding/charmap`. |
| Logs | `log/slog` | Log estruturado da biblioteca padrão. |
| Certificado `.pfx` | `software.sslmate.com/src/go-pkcs12` | A biblioteca padrão não lê PKCS#12, e o `x/crypto/pkcs12` está congelado e não lê o `.pfx` com AES do OpenSSL 3. *Julgamento a revisar:* o `x/crypto` tiraria uma dependência de terceiro, ao custo de quebrar com um `.pfx` AES. |
| Janela, bandeja e ícone do gerenciador | `github.com/wailsapp/wails/v3`, `github.com/tc-hib/go-winres` ([0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md)) | Só no gerenciador; o go-winres é ferramenta de build. |

Dependência fora desta lista precisa de atualização desta ADR, ou de uma ADR nova.

## Consequências

- **Positivas:**
  - um executável sem runtime, pequeno e com memória baixa (metas nos [requisitos não funcionais](../REQUISITOS-NAO-FUNCIONAIS.md));
  - a mesma instalação em Windows e Linux;
  - menos dependências: o que a biblioteca padrão faz não vem de fora.
- **Negativas:**
  - o formato do EF Core fica: decimal, data e GUID como texto, com cuidado em cada `Scan`;
  - voltar à tag `v-ultimo-dotnet` pede informar os segredos de novo (o .NET não lê o `v2:`);
  - a instalação baixa o Go de `go.dev`, `dl.google.com` e `proxy.golang.org` ([0011](0011-ferramentas-de-instalacao-portateis-sem-python.md));
  - pegadinhas da linguagem (RE2, decimal entre aspas no JSON), registradas no [`estilo.md`](../../.claude/skills/go-no-projeto/referencias/estilo.md) e no README do banco;
  - sem o .NET, não há referência para conferir um comportamento "como era": o contrato e os gabaritos guardam o de 03/11/2026.
- **Na prática:**
  - restaurar uma cópia apaga o `-wal` e o `-shm` ([guia de operação](../OPERACAO.md));
  - a "🎓 Aula rápida" de todo PR com Go está no [README do Go](../../src/backend/README.md).
