# 0013. Testes automatizados do front-end com Jest

- **Status:** Aceita
- **Data:** 2026-10-16
- **Relacionadas:** [0004](0004-front-end-publicado-no-wwwroot-da-api.md) (front-end Angular); [0041](0041-testes-no-navegador-com-playwright.md) (testes no navegador, que completam estes com o que o jsdom não desenha); [0058](0058-pastas-do-front-end-por-grupo-do-menu-e-por-assunto.md) e [0059](0059-paginas-grandes-divididas-em-tela-apresentacao-e-funcoes-puras.md) (regras do teste de arquitetura)

## Contexto

O projeto não tinha teste automatizado: a validação era build e checklist manual do PR. O épico de UX (#30) trouxe comportamentos fáceis de quebrar sem perceber (filtros na URL, balão do glossário que não pode sair da tela, conteúdo criado só ao abrir, atributos de acessibilidade). O usuário pediu testes de **regressão** e de **usabilidade** com **Jest**.

## Alternativas consideradas

- **Karma + Jasmine (padrão antigo do Angular CLI):** integrado ao `ng test`, mas o Karma foi descontinuado e roda num navegador de verdade (mais lento, precisa de Chrome na CI).
- **Builder experimental de Jest do Angular CLI:** sem configuração extra, mas experimental e deixado de lado em favor do Vitest.
- **Vitest:** o caminho que o Angular está adotando, mas não foi o pedido, e o suporte era experimental.
- **Jest + `jest-preset-angular`:** maduro, roda em Node com jsdom (rápido, sem navegador), aceita componentes standalone. Escolhido pelo usuário.

## Decisão

Os testes do front-end usam **Jest + `jest-preset-angular`**, com `jsdom`, fora do build do Angular:

- ficam em `src/frontend/testes/`, um nível por ferramenta: `jest/` (a única pasta do `npm test`, `roots` do `jest.config.js`), `navegador/` ([0041](0041-testes-no-navegador-com-playwright.md)) e `arquitetura/`. Dentro de `jest/`, por objetivo: `regressao/` (o que já quebrou ou um PR garantiu), `usabilidade/` (critérios de [docs/UI-UX.md](../UI-UX.md) verificáveis sem navegador: nome e estado acessível, teclado, Esc, conteúdo sob demanda, filtro ativo visível) e `apoio/`;
- `npm test` roda tudo; `test:regressao` e `test:usabilidade`, cada grupo; `test:tipos` confere os tipos (o ts-jest só transpila); a CI roda `test:tipos` e `npm test`;
- **no Jest fica** a lógica, o componente, o texto, a acessibilidade e as propriedades simples que o jsdom calcula (`width`, `min-height`, `visibility`), além do contraste calculado a partir das cores do tema. Estilo que depende de `cssRules`, cascata ou layout vai para o navegador;
- **ícones substituídos:** o `@lucide/angular` é um arquivo de ~10 MB com ~1.900 componentes, que o Angular em JIT compila a cada arquivo de teste. No Jest ele é trocado por um substituto (`moduleNameMapper` → `testes/jest/apoio/lucide-falso.js`): a mesma diretiva `[lucideIcon]`, sem desenhar, com um objeto fixo por nome, para conferir **qual** ícone a tela usa;
- **limite de tempo:** a CI falha com arquivo de teste acima de 20 s ou suíte acima de 150 s, e avisa a partir de 10 s por arquivo (`scripts/ci/front/verificar-tempo-testes.py`). Os limites e como medir estão em "Testes rápidos", no [CONTRIBUINDO.md](../../CONTRIBUINDO.md#testes-rápidos-padrões-de-ci);
- **teste de arquitetura, só local** (`testes/arquitetura/arquitetura.spec.ts`, `npm run test:arquitetura`), no estilo do ArchUnit, sem dependência nova (imports lidos por expressão regular). As regras: o `HttpClient` só no `ApiService` (exceção: `auth.service.ts`); `core/` não importa `compartilhado/`, `layout/` nem `paginas/`; `compartilhado/` não importa `paginas/` nem `layout/`; `layout/` não importa `paginas/` (exceção: o `shell` com o `manual-conteudo`); página com rota não importa outra página com rota; `compartilhado/ui/` não importa os assuntos ([0058](0058-pastas-do-front-end-por-grupo-do-menu-e-por-assunto.md)); a lógica da tela e o componente de apresentação seguem a [0059](0059-paginas-grandes-divididas-em-tela-apresentacao-e-funcoes-puras.md).

## Consequências

- **Positivas:** os comportamentos de UX têm rede de proteção; cada teste diz qual issue ou princípio protege; a suíte roda em segundos, sem navegador.
- **Negativas:**
  - dependências de desenvolvimento novas (`jest`, `jest-environment-jsdom`, `jest-preset-angular`, `@types/jest`, `@types/node`) e centenas de pacotes no `package-lock.json`, fora do bundle mas no `npm ci`;
  - o jsdom não calcula layout nem implementa a Popover API: tamanho de alvo, contraste na tela e posição real ficam com o navegador; a posição do balão é testada com `getBoundingClientRect` simulado, e a Popover API com um substituto mínimo (`testes/jest/apoio/popover.ts`);
  - o Jest não confere o desenho do ícone; isso fica com os testes no navegador, que usam o pacote de verdade;
  - o teste de arquitetura não roda na CI: depende de quem mexe em import rodá-lo;
  - se o Angular padronizar o Vitest, migrar será trabalho extra (a API é quase igual).
- **Na prática:** bug corrigido ganha teste em `testes/jest/regressao/` no mesmo PR; padrão novo de UI/UX ganha teste em `testes/jest/usabilidade/`. Telas com roteador abrem com `RouterTestingHarness` (veja `testes/jest/apoio/transacoes.ts`), sempre com a API falsa. O `import` do `jest-preset-angular/setup-env/zone` é o primeiro do `testes/jest/configurar-jest.ts`. Mexeu em import ou pasta: `npm run test:arquitetura`.
