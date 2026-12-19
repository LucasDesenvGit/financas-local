# 0051. Testes do back-end em Go: cada regra com teste, além do contrato

- **Status:** Aceita
- **Data:** 2026-10-23 (issue #368, épico de testes #374)
- **Relacionadas:** [0049](0049-back-end-em-go-trocado-aos-poucos-atras-do-dotnet.md) (back-end e bibliotecas); [0013](0013-testes-do-front-end-com-jest.md) e [0041](0041-testes-no-navegador-com-playwright.md) (testes do front-end); [0047](0047-ci-paralela-so-testes-afetados-no-pr.md) (a CI); [0054](0054-analise-de-seguranca-do-codigo-com-o-codeql.md) (o CodeQL)

**Como testar, no dia a dia:** [CONTRIBUINDO.md, "Testes do back-end (Go)"](../../CONTRIBUINDO.md#testes-do-back-end-go). Aqui ficam a decisão, as alternativas e o custo.

## Contexto

- Os testes de contrato (status, JSON e linhas do banco) foram gravados do .NET, que não tinha teste nenhum. Sem ele (#86), não há outra referência: só o teste do próprio Go protege uma regra.
- O contrato olha de fora: caso-limite de cálculo (arredondamento, dia 31, virada do ano, `NULL`, negativo) custa um caso inteiro, e a falha diz que o JSON mudou, não qual regra quebrou.

## Alternativas consideradas

- **Só o contrato:** não chega aos casos-limite e não aponta a regra. Fica obrigatório, mas não sozinho.
- **Mock do banco** (interface falsa, `go-sqlmock`): boa parte do que erra está no banco (formato em `TEXT`, cascata, `LIKE` com acento, ordem, chave estrangeira), e o mock devolve o que o teste mandou. O SQLite real abre rápido com o esquema inteiro, e o guia do Go pede não criar interface "for mocking" ([Go Code Review Comments](https://go.dev/wiki/CodeReviewComments#interfaces)). O `:memory:` também fica de fora: cada conexão do pool abre outro banco, e WAL e `busy_timeout` só existem com arquivo.
- **`testify` ou outra asserção:** a documentação do Go desaconselha ([Go Test Comments](https://go.dev/wiki/TestComments#assert-libraries)), o `require` para na primeira falha de uma tabela, e seria dependência fora da [0049](0049-back-end-em-go-trocado-aos-poucos-atras-do-dotnet.md). O `go-cmp` também fica de fora por ora. *Inferido.*
- **Pasta separada para os testes:** o `go test` compila o pacote com os `*_test.go` da mesma pasta, que enxergam o não exportado. A exceção é o contrato, que testa o servidor de fora.
- **Mutação:** o [gremlins](https://github.com/go-gremlins/gremlins) trabalha numa cópia e não entra no `go.mod`; o go-mutesting da Avito troca o arquivo original, o ooze entraria no `go.mod`, o go-mutesting original parou em 2021.
- **Regras de ouro num analisador do `go vet`:** o `go/analysis` é do `golang.org/x/tools`, fora da 0049. Ficou um script em Python, como os outros da CI.
- **Piso de cobertura por pacote, que só sobe:** esteve na CI de 24/10 a 18/12/2026 e saiu na #939: falhou 39 vezes, em 28 branches, sem pegar defeito; a resposta era um teste do ramo de erro ou um piso novo.

## Decisão

**Toda regra do back-end em Go nasce com teste unitário**, além do caso de contrato do endpoint. Um comportamento é testado num lugar só, na camada mais barata que o alcança. Só a biblioteca padrão (`testing`, `net/http/httptest`, `testing/synctest`), sem asserção nem mock de terceiros.

- **Camadas:** unitário em tabela no pacote do assunto; integração com o SQLite de verdade, num arquivo do `t.TempDir()`, com o esquema real; HTTP com `httptest`, sem porta; contrato em `testes/contrato`; dependência externa por um servidor HTTPS de teste com respostas gravadas; o que é só do Windows num `_windows_test.go`. O apoio comum fica no `internal/plataforma/testeapoio`, só para `_test.go`.
- **Os esperados do contrato são a regressão do Go.** Um esperado muda só de propósito, com o motivo no PR; diferença sem querer é regressão, e o código volta. Endpoint novo ganha caso gravado do Go, mais o teste HTTP da validação. Gabarito nunca vem do código que ele testa e só é regravado olhando a diferença.
- **Pronto quando:** a lista do guia (tabela regra → teste no PR, contrato inclusive de erro, SQLite real nas consultas, casos-limite, teste novo que falha com o código estragado de propósito).
- **Bug corrigido ganha teste que falha antes da correção.**
- **Proibido em teste:** `time.Now()`, `time.Sleep` para esperar, rede de verdade, dado real, biblioteca de asserção ou de mock; as exceções aceitas estão no guia e em `scripts/ci/go/regras-go-excecoes.txt`.
- **Conferido pela CI** ([0047](0047-ci-paralela-so-testes-afetados-no-pr.md)): no PR, trava de tempo e regras de ouro (`float64`, `time.Now`, `time.Sleep`). Toda segunda, fuzz nos tipos de dinheiro e data e mutação (gremlins) nas listas inteiras, com piso por pacote; a rodada da mutação que cai abre uma issue, e pacote novo é medido sem piso. A mutação fica fora do PR porque, nele, rodava quase tanto quanto a CI e chegava a 27 min (#940).
- **Teste de arquitetura:** só local, fora da CI.
- Benchmark só para código quente, antes de otimizar (skill `go-no-projeto`).

## Consequências

- **Positivas:**
  - cada regra tem um teste que diz **qual** regra quebrou, e os casos-limite ficam baratos, em Windows e Linux;
  - o revisor tem uma lista para conferir;
  - sem dependência nova: quem lê o teste lê Go puro.
- **Negativas:**
  - **mais tempo por etapa:** tabela de casos, integração e mutações;
  - **"cada regra tem teste" depende da revisão:** a mutação é só um indicador;
  - **o contrato prova "igual a antes", não "certo":** um defeito que já estava no esperado fica até alguém vê-lo;
  - **a mutação não vê `case` nem remoção de comando,** e pacote novo fica sem piso até entrar em `mutacao-go.txt`;
  - **a mutação roda só na semana:** o teste fraco é achado depois do merge, não antes, numa issue que outra pessoa pode pegar, e não no PR de quem o escreveu. No PR, vale a mutação à mão;
  - **as regras de ouro são conferidas por texto:** um `import t "time"` escapa, e `time.Since`/`time.Until` não entram;
  - teste mais verboso sem asserção pronta, e sobreposição entre unitário e contrato que pede julgamento;
  - `t.Parallel()` mal usado dá teste instável, e o `-race` só pega parte.
- **Na prática:** o passo a passo e como gravar um caso de contrato estão no [CONTRIBUINDO.md](../../CONTRIBUINDO.md#testes-do-back-end-go). A regra também está no `CLAUDE.md`, na skill `go-no-projeto` e no agente `dev-go`.
