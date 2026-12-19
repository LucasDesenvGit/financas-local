# 0041. Testes no navegador com Playwright, com a CSP da API e uma API falsa

- **Status:** Aceita
- **Data:** 2026-10-20 (issue #185)
- **Relacionadas:** [0013](0013-testes-do-front-end-com-jest.md) (testes com Jest, que continuam); [0034](0034-sem-sri-no-build-do-front-end.md) (CSP sem script inline); [0004](0004-front-end-publicado-no-wwwroot-da-api.md) (front-end servido pela API)

## Contexto

Os testes com Jest e jsdom ([0013](0013-testes-do-front-end-com-jest.md)) são rápidos, mas não desenham a tela. Não pegam CSS, layout, gráfico (`<canvas>`), animação, erro de console no build de produção nem bloqueio da CSP. Casos reais:

- o erro de CSP do import map (#157) só aparecia no console do navegador, com o build de produção;
- vários PRs ficavam com "falta conferir no navegador", porque dependia de alguém abrir e olhar.

A issue #185 pediu um jeito de o Claude Code (e qualquer pessoa) conferir sozinho, no navegador, as mudanças do front-end, e testes regressivos que mostrem que nada quebrou.

## Alternativas consideradas

- **Selenium:** precisa do driver de cada navegador e de espera escrita à mão; mais teste instável com o Angular.
- **Cypress:** roda o teste dentro do navegador, com servidor próprio; mais pesado e sem o Edge do sistema tão direto.
- **Servidor MCP do Playwright (`@playwright/mcp`), só para o Claude dirigir o navegador:** útil para explorar, mas não deixa teste na CI. Pode vir depois, sem mudar esta decisão.
- **Playwright Test, com o build de produção, a CSP da API e uma API falsa:** escolhida.

## Decisão

Testes no navegador com **`@playwright/test`** (dependência só de desenvolvimento), em `src/frontend/testes/navegador/`:

- **O que é testado:** o **build de produção** (`dist/`), servido por `testes/navegador/servidor.mjs` com a **mesma CSP do site**, lida do Go (`internal/plataforma/servidor/intermediarios.go`, sem cópia para ficar velha). O servidor se recusa a subir se a CSP lida parecer vazia.
- **Sem back-end:** as chamadas `/api/**` são respondidas pela **API falsa** (`api-falsa.ts`), com dados de exemplo; nenhum dado real. Chamada que a API falsa não conhece **faz o teste falhar**, com o caminho.
- **O que conta como "quebrou"**, em todo teste (fixtures automáticas em `base.ts`): erro no console, exceção, **violação de CSP** (evento `securitypolicyviolation`) e erro que o site manda para `/api/erros/front-end`.
- **Testes:** cada tela do menu abre (projetos "computador" e "celular"), entrada no site, gaveta do menu no celular, nada passando da largura do celular, navegação e voltar. **Estilo calculado** (colunas, alturas, subgrid, rolagem, cascata, animações, "reduzir movimento") se testa aqui, medindo o efeito na tela (`estilos.spec.ts`), e não no Jest; só o que protege um bug que aconteceu ou uma regra de acessibilidade (a preferência de layout fica com os prints). Mais **prints sob demanda** (`fotos.spec.ts`), em claro e escuro.
- **Navegador:** no dia a dia, o **Edge instalado** (`channel: msedge`, nada baixado); na CI, o **Chromium do Playwright**. Antes de subir mudança no front-end, roda também com `NAVEGADOR=chromium` (o mesmo da CI); teste novo, com `--repeat-each=5`. Fontes e toque diferem entre os dois, e só o Chromium mostrou defeitos do celular (#264).
- **Skill do Claude Code** `.claude/skills/testar-no-navegador/`: rodar, olhar os prints, acrescentar o teste do que é novo e derrubar tudo no fim.

A eficácia foi provada recolocando o bug da #157 (SRI ligado): o teste falha com "CSP bloqueou: script-src-elem (inline)".

## Consequências

- **Positivas:**
  - toda tela do menu abre num navegador de verdade a cada PR, com a CSP real: erro de console e bloqueio de CSP aparecem antes do merge;
  - os prints deixam conferir o visual sem subir o site nem usar dados reais;
  - o Jest fica com o que é rápido sem navegador; os dois se completam.
- **Negativas:**
  - **dependência nova** (`@playwright/test`) e o **download do Chromium** na CI e, uma vez, neste computador (~150 MB); o site não ganha saída de rede;
  - **mais tempo de CI** (instalar o Chromium e rodar a suíte), e a suíte roda duas vezes antes de subir (Edge e Chromium);
  - **a API falsa precisa acompanhar a API:** endpoint novo usado por uma tela exige a resposta em `api-falsa.ts` (o teste avisa). Ela testa o front-end, não o contrato: uma mudança de formato que ela não acompanhe passa despercebida;
  - fontes do Linux da CI diferem das daqui: quando só lá falha, o artefato `testes-navegador-<parte>` (print e `error-context.md`) é a fonte de verdade.
- **Na prática:**
  - `npm run test:navegador` (compila e roda) e `npx playwright test` (só roda), em `src/frontend`;
  - tela nova no menu: uma linha em `TELAS` (`base.ts`) e as respostas dela em `api-falsa.ts`;
  - teste novo de estilo prova que falha estragando a regra no CSS ([CONTRIBUINDO.md, "Testes rápidos"](../../CONTRIBUINDO.md#testes-rápidos-padrões-de-ci));
  - mudou tela ou CSS: rodar a skill antes de dizer que terminou, e dizer no PR o que foi conferido no navegador e o que não foi.
