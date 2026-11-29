# 0041. Testes do front-end com Jest e com Playwright

- **Status:** Aceita
- **Data:** 2026-10-20 (Jest em 2026-10-16, #30; navegador na #185; divisão entre os dois na #204)
- **Relacionadas:** [0034](0034-sem-sri-no-build-do-front-end.md) (CSP sem script inline); [0049](0049-back-end-em-go-sqlite-e-front-na-mesma-origem.md) (front-end servido pelo back-end); [0059](0059-organizacao-e-estado-do-front-end.md) (regras de import conferidas no teste de arquitetura); [0071](0071-manual-do-site.md) (prints do Manual pelo Playwright)

## Contexto

O front-end tem comportamentos fáceis de quebrar sem perceber: filtros lidos e gravados na URL, balão do glossário que não pode sair da tela, conteúdo recolhido criado só ao abrir, atributos de acessibilidade, CSS de layout, gráficos em `<canvas>`, e a CSP, que só aparece no console do navegador com o build de produção (#157). O usuário pediu testes de regressão e de usabilidade com **Jest**, e depois um jeito de o Claude Code (e qualquer pessoa) conferir sozinho, num navegador de verdade, o que mudou na tela (#185).

O Jest roda em Node com jsdom: é rápido, mas não calcula layout, não desenha, não implementa a Popover API e não aplica a CSP.

## Alternativas consideradas

### Testes sem navegador

- **Karma + Jasmine** (padrão antigo do Angular CLI). Contras: descontinuado, e roda num navegador de verdade (mais lento).
- **Builder experimental de Jest do Angular CLI.** Contras: experimental e deixado de lado em favor do Vitest.
- **Vitest.** Contras: não foi o pedido, e o suporte no Angular era experimental.
- **Jest + `jest-preset-angular`:** escolhido pelo usuário. Maduro, em Node com jsdom, com componentes standalone.

### Testes no navegador

- **Selenium.** Contras: driver de cada navegador e espera escrita à mão; mais teste instável com o Angular.
- **Cypress.** Contras: roda dentro do navegador, com servidor próprio; mais pesado.
- **Só o servidor MCP do Playwright**, para o Claude dirigir o navegador. Contras: não deixa teste na CI. Pode vir depois, sem mudar esta decisão.
- **Playwright Test, com o build de produção, a CSP da API e uma API falsa:** escolhido.

## Decisão

**Dois níveis, cada comportamento testado num lugar só:** o **Jest** testa lógica, cálculo, componente isolado, texto e acessibilidade; o **Playwright** testa o que precisa de navegador: desenho, CSS calculado, rota de verdade, CSP, console e celular. As pastas ficam em `src/frontend/testes/`, um nível por ferramenta:

- **`testes/jest/`** (Jest + `jest-preset-angular`, jsdom), a única pasta do `npm test`: `regressao/` (comportamento que já quebrou ou que um PR garantiu), `usabilidade/` (critérios de [docs/UI-UX.md](../UI-UX.md) verificáveis sem navegador: nome e estado acessível, teclado, Esc, conteúdo sob demanda) e `apoio/`. O `npm run test:tipos` confere os tipos, porque o ts-jest só transpila.
  - **O `@lucide/angular` é trocado por um substituto** (`moduleNameMapper` → `apoio/lucide-falso.js`): o pacote real, um arquivo só com ~1.900 componentes, custava ~15 s por arquivo de teste em JIT. O substituto mantém a diretiva `[lucideIcon]` e um objeto por nome, então dá para conferir **qual** ícone a tela usa, mas não o desenho.
  - **Não se testa estilo lendo o `styles.css`** (`cssRules`, ordem das regras): quebra quando a regra é reescrita com o mesmo efeito e passa quando outra a anula. Só propriedades simples que o jsdom calcula (`width`, `min-height`, `visibility`) e o contraste calculado das cores do tema.
- **`testes/navegador/`** (`@playwright/test`), fora do `npm test`:
  - testa o **build de produção**, servido por `servidor.mjs` com a **mesma CSP do back-end**, lida do `internal/plataforma/servidor/intermediarios.go` (sem cópia); o servidor não sobe se a CSP lida parecer vazia;
  - as chamadas `/api/**` vão para a **API falsa** (`api-falsa.ts`), com dados de exemplo; chamada que ela não conhece faz o teste falhar, com o caminho;
  - **conta como "quebrou"**, em todo teste (fixtures de `base.ts`): erro no console, exceção, violação de CSP (`securitypolicyviolation`) e erro mandado para `/api/erros/front-end`;
  - dois projetos, **computador** e **celular**: cada tela do menu abre, nada passa da largura do celular, navegação e voltar; o estilo calculado mora em `estilos.spec.ts`, medindo o efeito (`boundingBox`), não a regra; prints sob demanda em `fotos.spec.ts`;
  - navegador: aqui, o **Edge instalado** (`channel: msedge`) no dia a dia e, antes do push, `NAVEGADOR=chromium`, o **mesmo Chromium da CI** (fontes e toque diferentes já esconderam defeito do site, #264).
- **`testes/arquitetura/`**, só local (`npm run test:arquitetura`), fora do `npm test` e da CI: quem pode importar quem em `src/app` (o `HttpClient` só no `ApiService`, as camadas `core`/`compartilhado`/`layout`/`paginas`, página com rota não importa outra), com os imports lidos por expressão regular, sem dependência nova.
- **Skills do Claude Code:** `testar-no-navegador` (rodar, olhar os prints, acrescentar o teste do que é novo) e `revisar-no-celular`.

## Consequências

- **Positivas:**
  - toda tela do menu abre num navegador de verdade a cada PR, com a CSP real: erro de console e bloqueio de CSP aparecem antes do merge;
  - o Jest fica rápido (segundos) e o navegador cobre o que o jsdom não vê; os prints deixam conferir o visual sem dados reais;
  - cada teste diz qual issue ou princípio protege.
- **Negativas:**
  - **Dependências de desenvolvimento:** `jest`, `jest-environment-jsdom`, `jest-preset-angular`, `@types/jest`, `@types/node` e `@playwright/test`, com centenas de pacotes no `package-lock.json` (fora do bundle, mas no `npm ci`), e o download do Chromium na CI (o site não ganha saída de rede).
  - **O Jest não vê** layout, tamanho de alvo, contraste real, Popover API (substituto mínimo em `apoio/popover.ts`) nem o desenho dos ícones.
  - **A API falsa precisa acompanhar a API:** endpoint novo usado por uma tela exige a resposta em `api-falsa.ts`. Ela testa o front-end, não o contrato: mudança no formato da API que ela não acompanhe passa despercebida.
  - **Mais tempo de CI** no job do navegador, e a suíte roda duas vezes antes de subir (Edge e Chromium). As fontes do Linux da CI continuam diferentes: quando só lá falha, o artefato da CI é a fonte de verdade.
  - **Se o Angular padronizar o Vitest**, migrar os testes do Jest é trabalho extra (as APIs são quase iguais).
- **Na prática:**
  - bug corrigido ganha teste em `testes/jest/regressao/` (ou no navegador, se é de tela) no mesmo PR; padrão novo de UI/UX ganha teste em `testes/jest/usabilidade/`; telas com rota são abertas com `RouterTestingHarness`, sempre com a API falsa;
  - o `import` do `jest-preset-angular/setup-env/zone` é o primeiro do `testes/jest/configurar-jest.ts`;
  - tela nova no menu: uma linha em `TELAS` (`base.ts`) e as respostas dela em `api-falsa.ts`;
  - teste novo de estilo prova que falha (estragando a regra no CSS do build); teste novo no navegador roda com `--repeat-each=5` nos dois projetos; falha só na CI se investiga pelo artefato `testes-navegador` (print e `error-context.md`), sem subir tentativas;
  - os limites de tempo do Jest e os comandos estão em [CONTRIBUINDO.md, "Testes rápidos"](../../CONTRIBUINDO.md#testes-rápidos-padrões-de-ci).
