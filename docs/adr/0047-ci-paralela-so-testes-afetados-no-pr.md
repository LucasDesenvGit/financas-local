# 0047. CI em jobs paralelos, com o check `build`

- **Status:** Aceita
- **Data:** 2026-10-21 (issue #255)
- **Relacionadas:** [0013](0013-testes-do-front-end-com-jest.md) (Jest); [0041](0041-testes-no-navegador-com-playwright.md) (navegador); [0050](0050-msi-gerado-no-merge-e-nao-no-pr.md) (o `.msi` só no merge); [0051](0051-testes-do-back-end-em-go-cada-regra-com-teste.md) (testes do Go)

**Os jobs e quando rodam:** [CONTRIBUINDO.md, "O que a CI roda"](../../CONTRIBUINDO.md#o-que-a-ci-roda).

## Contexto

O `build` da CI fazia tudo em sequência (API, front-end, Jest, navegador): o tempo do PR era a soma. E cada job novo exigiria mudar a proteção do `develop` e da `main`, que pede os checks pelo nome.

## Alternativas consideradas

- **Escolher os testes afetados no PR** (grafo de imports, `--findRelatedTests`): não poupou tempo, porque a preparação da máquina pesa mais que os testes, e podia deixar escapar um teste. Saiu na #774; fica só para uso local (`npm run test:afetados`).
- **Imagem Docker do Playwright:** baixar a imagem leva mais que o Chromium em cache.
- **Mais partes no navegador (3, 4):** cada parte repete a preparação da máquina. Com 2, o ganho já cobre.

## Decisão

- **`ci.yml` em jobs paralelos:** "o que mudou" decide, por filtro de caminho, quais rodam no PR (front-end, Go, gerenciador, contrato); no push do `develop` e da `main`, todos. API e banco, Go, Go (Windows), gerenciador (Windows e Linux), contrato, Jest e navegador em 2 partes (`--shard`) rodam juntos. Quando o front-end muda, Jest e navegador rodam inteiros.
- **Um job final chamado `build`** junta todos: passa só se cada um passou ou foi pulado de propósito; falhou ou cancelou, falha. É o check que a proteção exige pelo nome, e job novo entra só no `needs` dele.
- **"API e banco"** liga o site de verdade num banco temporário (`scripts/ci/ligar-api.sh`), para pegar o que só aparece ao iniciar (configuração, esquema).
- **Cache:** módulos e compilação do Go, `node_modules`, build do Angular (`cli.cache.environment: "all"`), Jest e o Chromium do Playwright. A chave leva só o que muda o conteúdo (`go.sum`, `package-lock.json`), nunca algo que muda em todo PR: o repositório tem 10 GB de cache, e o GitHub apaga os mais antigos sem avisar (#526). A compilação do Go é a exceção: salva só no push do `develop`, uma entrada por mudança no código Go, e o PR restaura a mais recente para compilar só o que mudou (#858).

## Consequências

- **Positivas:**
  - o tempo do PR é o do job mais lento, não a soma;
  - PR que não mexe numa parte não roda os testes dela;
  - mudar os jobs não mexe na proteção das branches.
- **Negativas:**
  - mais minutos de CI no total: cada job prepara a própria máquina, e PR de uma tela roda o front-end inteiro;
  - cache estragado pode passar adiante: as chaves mudam com o `package-lock.json` e, no build do Angular e no Jest, por commit, e no Go, por mudança no código;
  - filtro de caminho errado pula um job que devia rodar; o push do `develop` roda tudo e pega depois.
- **Na prática:**
  - job novo entra no `needs` do `build`, e caminho novo que um job lê entra no filtro do "o que mudou";
  - **mexeu em CI:** tempo antes e depois no PR, por job; PR só de CI usa o título `ci:`;
  - acompanhe o total do cache em Actions › Caches.
