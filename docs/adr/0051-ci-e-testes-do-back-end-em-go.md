# 0051. CI e testes do back-end em Go

- **Status:** Aceita
- **Data:** 2026-10-21 (CI em jobs paralelos, #255); 2026-10-23 (testes do Go, #368); 2026-10-29 (CodeQL, #451)
- **Relacionadas:** [0049](0049-back-end-em-go-sqlite-e-front-na-mesma-origem.md) (back-end e bibliotecas), [0041](0041-testes-do-front-end-jest-e-playwright.md) (testes do front-end), [0050](0050-msi-gerado-no-merge-e-nao-no-pr.md) (o `.msi` só no merge), [0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md) (gerenciador), [0056](0056-arquitetura-do-codigo-go-camadas-por-assunto-e-ddd-estrategico.md) (camadas)

**No dia a dia:** os jobs e quando rodam estão em [CONTRIBUINDO.md, "O que a CI roda"](../../CONTRIBUINDO.md#o-que-a-ci-roda); como testar o Go, em ["Testes do back-end (Go)"](../../CONTRIBUINDO.md#testes-do-back-end-go). Aqui ficam a decisão, as alternativas e o custo.

## Contexto

- Os testes de contrato (status, JSON e linhas do banco) foram gravados do .NET; sem ele (#86), não há outra referência: só o teste do próprio Go protege uma regra.
- O contrato olha de fora: caso-limite de cálculo (arredondamento, dia 31, virada do ano, `NULL`, negativo) custa um caso inteiro, e a falha diz que o JSON mudou, não qual regra quebrou.
- O `build` da CI rodava tudo em sequência; o tempo do PR era a soma.
- As regras de segurança do código (SQL parametrizado, comando sem shell, caminho de arquivo vindo de fora, HTML sem escape) e as injeções em workflow (`${{ github.event.pull_request.title }}` num `run:`) só eram vistas na revisão. O `govulncheck` e o Dependabot olham as bibliotecas, não o nosso código. O repositório é público, então o CodeQL sai de graça.

## Alternativas consideradas

- **Só o contrato:** não chega aos casos-limite e não aponta a regra. Fica obrigatório, mas não sozinho.
- **Mock do banco** (interface falsa, `go-sqlmock`): boa parte do que erra está no banco (formato em `TEXT`, cascata, `LIKE` com acento, ordem, chave estrangeira), e o mock devolve o que o teste mandou. O SQLite real abre em ~0,02 s com o esquema inteiro. O `:memory:` também fica de fora: cada conexão do pool abre outro banco, e WAL e `busy_timeout` só existem com arquivo.
- **`testify` ou outra asserção:** a documentação do Go desaconselha ([Go Test Comments](https://go.dev/wiki/TestComments#assert-libraries)), o `require` para na primeira falha de uma tabela, e seria dependência fora da [0049](0049-back-end-em-go-sqlite-e-front-na-mesma-origem.md). O `go-cmp` também fica de fora por ora. *Inferido.*
- **Pasta separada para os testes:** o `go test` compila o pacote com os `*_test.go` da mesma pasta, que enxergam o não exportado. A exceção é o contrato.
- **Mutação:** o [gremlins](https://github.com/go-gremlins/gremlins) trabalha numa cópia e não entra no `go.mod`; o go-mutesting da Avito troca o arquivo original, o ooze entraria no `go.mod`, o go-mutesting original parou em 2021.
- **Regras de ouro num analisador do `go vet`:** o `go/analysis` é do `golang.org/x/tools`, fora da 0049. Ficou um script em Python, como os outros da CI.
- **Escolher os testes afetados na CI:** não poupou tempo (a preparação da máquina pesa mais que os testes) e podia deixar escapar um teste. Saiu na #774.
- **Mais partes no navegador (3, 4):** cada parte repete ~1 min de preparação. Com 2, o ganho já cobre.
- **CodeQL pelo "Default setup":** um clique, mas não compila o Go à mão (o gerenciador pede GTK 4, WebKitGTK e cgo) e tira a configuração do repositório. **Semgrep:** mais uma ferramenta, com fluxo de dados mais limitado na versão gratuita.

## Decisão

**Toda regra do back-end em Go nasce com teste unitário**, além do caso de contrato do endpoint. Um comportamento é testado num lugar só, na camada mais barata que o alcança. Só a biblioteca padrão (`testing`, `net/http/httptest`, `testing/synctest`), sem asserção nem mock de terceiros.

- **Camadas:** unitário em tabela no pacote do assunto; integração com o SQLite de verdade, num arquivo do `t.TempDir()`, com o esquema real; HTTP com `httptest`, sem porta; contrato em `testes/contrato`; dependência externa por um servidor HTTPS de teste com respostas gravadas; o que é só do Windows num `_windows_test.go`. O apoio comum fica no `internal/plataforma/testeapoio`, só para `_test.go`.
- **Os esperados do contrato são a regressão do Go.** Um esperado muda só de propósito, com o motivo no PR; diferença sem querer é regressão, e o código volta. Endpoint novo ganha caso gravado do Go, mais o teste HTTP da validação. Gabarito nunca vem do código que ele testa e só é regravado olhando a diferença.
- **Bug corrigido ganha teste que falha antes da correção.**
- **Proibido em teste:** `time.Now()`, `time.Sleep` para esperar, rede de verdade, dado real, biblioteca de asserção ou de mock; as exceções aceitas estão no guia e em `scripts/ci/go/regras-go-excecoes.txt`.
- **A CI em jobs paralelos** (`ci.yml`): "o que mudou" decide, por filtro de caminho, quais rodam no PR (no push do `develop`/`main`, todos); "API e banco" liga o site de verdade (`scripts/ci/ligar-api.sh`); Go, Go (Windows), gerenciador (Windows e Linux), contrato, Jest e navegador em 2 partes rodam juntos, e o front-end roda inteiro quando muda. Um job final chamado **`build`** junta todos: passa só se cada um passou ou foi pulado de propósito. É o check que a proteção do `develop` e da `main` exige pelo nome.
- **O job Go:** `gofmt`, `go vet`, regras de ouro (`float64`, `time.Now`, `time.Sleep`), `go test -race` com cobertura por pacote que só sobe e trava de tempo, `go generate` em dia, compilação para Windows e `govulncheck` no Linux e com `GOOS=windows` (ele só olha os arquivos do sistema em que roda).
- **Fora do PR:** fuzz nos tipos de dinheiro e data, toda segunda. **Mutação** (gremlins), com piso por pacote, nos pacotes que o PR mudou e, toda segunda, nas listas inteiras; pacote novo é medido sem piso. **Teste de arquitetura**, só local.
- **CodeQL por workflow próprio** (`codeql.yml`), uma linguagem por job: `actions`, `go` (compilado à mão, com GTK 4 e WebKitGTK para o gerenciador), `javascript-typescript` e `python`. Roda em todo PR e push para `develop` e `main`, toda quinta (as consultas ganham regras novas) e à mão. Os achados vão para Security › Code scanning e anotações no PR, sem bloquear o merge.
- **Cache:** módulos e compilação do Go, `node_modules`, build do Angular, Jest e o Chromium do Playwright. A chave leva só o que muda o conteúdo, nunca algo que muda em todo PR (o repositório tem 10 GB de cache, e o GitHub apaga os mais antigos sem avisar).
- O `.msi` não roda no PR ([0050](0050-msi-gerado-no-merge-e-nao-no-pr.md)).

## Consequências

- **Positivas:**
  - cada regra tem um teste que diz **qual** regra quebrou, e os casos-limite ficam baratos, em Windows e Linux;
  - o tempo do PR é o do job mais lento, não a soma;
  - SQL, comando, caminho, HTML e injeção em workflow são conferidos em todo PR, com histórico no Code scanning;
  - sem dependência nova nos testes: quem lê lê Go puro.
- **Negativas:**
  - **"cada regra tem teste" depende da revisão:** cobertura e mutação são só indicadores;
  - **o contrato prova "igual a antes", não "certo":** um defeito que já estava no esperado fica até alguém vê-lo;
  - **a mutação não vê `case` nem remoção de comando;** no PR mede só os pacotes mudados, e um teste fraco noutro pacote aparece só na rodada da semana; pacote novo fica sem piso até entrar em `mutacao-go.txt`. A mutação no PR leva vários minutos; continua em todo PR por decisão do aval da #689;
  - **as regras de ouro são conferidas por texto:** um `import t "time"` escapa, e `time.Since`/`time.Until` não entram;
  - teste mais verboso sem asserção pronta, e sobreposição entre unitário e contrato que pede julgamento;
  - `t.Parallel()` mal usado dá teste instável, e o `-race` só pega parte;
  - mais minutos de CI no total (cada job prepara a máquina, e o CodeQL soma 4 jobs), e o front-end inteiro em todo PR que o toca;
  - alerta falso do CodeQL é fechado à mão, com o motivo; o `github/codeql-action` tem `security-events: write` só no job dele;
  - cache estragado pode passar adiante: as chaves mudam com o `package-lock.json` e, no build do Angular, por commit.
- **Na prática:**
  - o passo a passo e a lista "pronto quando" estão no [CONTRIBUINDO.md](../../CONTRIBUINDO.md#testes-do-back-end-go);
  - **mexeu em CI:** tempo antes e depois no PR, por job; PR só de CI usa o título `ci:`;
  - job novo entra no `needs` do `build`; linguagem nova entra na matriz do `codeql.yml`, e mudou a compilação do Go, o passo "Compilar o Go" dele acompanha;
  - anotação do CodeQL no PR: corrija, ou feche o alerta com o motivo;
  - subir o piso de cobertura ou de mutação é de quem subiu, no mesmo PR.
