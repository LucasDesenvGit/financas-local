# 0059. Organização e estado do front-end

- **Status:** Aceita
- **Data:** 2026-10-16 a 2026-11-05 (épico de UX #30, #634, #475)
- **Relacionadas:** [0015](0015-parametros-do-sistema-no-banco-editaveis-pelo-site.md) (parâmetros do sistema no banco), [0032](0032-componentes-padrao-de-ui.md) (componentes padrão), [0041](0041-testes-do-front-end-jest-e-playwright.md) (testes do front-end), [0046](0046-menu-lateral-em-grupos-que-abrem-e-fecham.md) (grupos do menu), [0056](0056-arquitetura-do-codigo-go-camadas-por-assunto-e-ddd-estrategico.md) (um pacote por assunto no Go)

## Contexto

- **Preferências de exibição** (tema, paleta, "ocultar valores", itens por página, seções abertas ou fechadas) só mudam como a tela aparece, não o que o sistema faz.
- **Resumos** (Painel, Orçamentos, Visão anual, Categorias) mostravam totais sem caminho para as transações por trás deles, e o filtro de Transações se perdia no F5, sem link. Shneiderman (*overview first … details on demand*) e Nielsen 3 e 4 pedem o detalhe a um clique e o navegador (voltar, F5, favorito) funcionando.
- **Pastas:** `paginas/` e `compartilhado/` tinham dezenas de arquivos cada, com componente e lógica pura misturados, e parte do "compartilhado" era usada só pelo `shell` ou por uma tela.
- **Páginas grandes** (Transações, Investimentos, Metas, Contas) juntavam template, CSS e toda a lógica num arquivo, e testar uma regra pedia montar a tela inteira com o `TestBed`, o que é lento e frágil.

## Alternativas consideradas

- **Preferência na tabela `Configuracao`** — vale em qualquer navegador; mas o tema escuro do celular passaria ao computador, e cada clique viraria chamada à API.
- **Detalhe num modal em cada resumo** — duplica a lista de transações, sem link, e o voltar não fecha o modal.
- **Estado da tela em serviço ou memória** — perde tudo no F5 e não gera link.
- **Uma pasta por tela** — o mais comum no style guide do Angular; a maioria das telas tem um arquivo só, e abas e janelas ficariam soltas.
- **Pastas pelo tipo de arquivo** (`componentes/`, `funcoes/`) — separa a tela da lógica dela, o contrário do style guide.
- **MVP "de livro"** (tela sem lógica e um *presenter* à parte, citado na #475) — no Angular o template se liga à classe do componente; o *presenter* vira um segundo componente ou um serviço que repete o estado (*julgamento próprio*).
- **Store por tela** (NgRx, signal store) — dependência ou padrão novo, e o projeto não usa store.

## Decisão

- **Preferência de exibição no `localStorage`**, com chaves `financas.<nome>` (`financas.tema`, `financas.ocultarValores`, `financas.maisAnalises.<tela>`, `financas.menuGrupos`…). Toda leitura e escrita fica em `try/catch`: sem armazenamento, a tela usa o padrão e só não lembra. O que muda o comportamento do sistema vai para a Parametrização no banco (ADR 0015).
- **Detalhe por navegação:** total por categoria (gráfico, lista, orçamento) leva a `/transacoes` filtrada, com categoria, período, tipo e conta montados **sempre** por `paramsTransacoes()` (`compartilhado/utilidades.ts`). Clique em gráfico tem equivalente em `<a>` ou `<button>` (WCAG 2.1.1). Quando o número não é um total por categoria, o link leva o mês e os lançamentos que o formam (`ids`, até 200, com `de` para o chip).
- **Estado na URL:** Transações lê e grava o filtro em query params (`categoria`, `conta`, `tipo`, `inicio`, `fim`, `emergencias`, `busca`, `ids`, `de`, `pagina`), só o que difere do padrão. Cada parâmetro é validado sozinho; o inválido é ignorado e a URL se corrige. Filtro usa `replaceUrl`, para o voltar levar à tela anterior (*julgamento próprio*); a busca vai para a URL no Enter. Tela que pode abrir filtrada mostra chips com ✕ e "Limpar filtros" (Nielsen 1 e 3).
- **Pastas:** `paginas/` tem uma subpasta por grupo do menu (`MENU` em `layout/shell.component.ts`: `painel/`, `movimentacao/`, `planejamento/`, `patrimonio/`, `analises/`, `ajustes/`, `manual/` e as dos módulos, como `trabalho/` e `noticias/`); `entrar.component.ts` fica na raiz. Aba, janela ou função pura de uma tela ficam na pasta da tela. `compartilhado/` guarda só o que duas ou mais partes usam: `ui/` (sem assunto do domínio) ou por assunto (`graficos/`, `bancos/`, `lancamentos/`, `glossario/`, `modulos/`); na raiz, só o que quase tudo usa. O que só o `shell` usa vai para `layout/`; serviços e modelos ficam em `core/`. O `compartilhado/ui/` não importa as pastas de assunto: recebe o dado pronto.
- **Página grande em três partes:**
  - **componente da tela** (`paginas/<grupo>/<tela>.component.ts`): busca pelo `ApiService`, guarda o estado e reage aos filtros e à URL; quando há regra, o método só chama a função pura;
  - **componentes de apresentação** (`<tela>-<parte>.component.ts`): recebem por `input()`, avisam por `output()`, não chamam a API nem leem a rota; vão a `compartilhado/` só quando outra tela também usa;
  - **funções puras** (`<tela>.ts`, ao lado da página): cálculo, decisão, texto, filtro ↔ URL e montagem do que vai para a API, sem Angular (a URL entra como `{ get(nome) }`; tipo de componente só com `import type`), testadas em `testes/jest/regressao/` sem `TestBed`;
  - template e CSS em arquivo próprio (`templateUrl`/`styleUrl`) quando o template passa de 150 linhas (*julgamento próprio*);
  - aos poucos: as outras páginas grandes seguem o padrão quando alguém mexe nelas. Separe a parte com fronteira clara (um modal, uma barra), não a tabela inteira; em Transações, os filtros ficaram na tela (decisão do usuário).

## Consequências

- **Positivas:**
  - preferência muda na hora, por aparelho, sem chamada à API;
  - uma lista de transações só; link compartilhável; F5 e voltar funcionam;
  - a pasta diz de quem é o arquivo, e o que está em `compartilhado/` é compartilhado de verdade;
  - a regra se testa em milissegundos, sem montar a tela; o componente da tela fica só com estado, API e rota.
- **Negativas:**
  - a preferência não acompanha a pessoa entre aparelhos e some ao limpar o navegador; "ocultar valores" é privacidade de tela, não controle de acesso;
  - o nome dos parâmetros da URL vira contrato: renomear exige aceitar o antigo por um tempo; parâmetro inválido é descartado sem mensagem; com `replaceUrl`, não se volta ao filtro anterior; a lista de `ids` é uma foto do clique (*inferido*);
  - imports um nível mais fundos; mudar uma tela de grupo no menu pede mover o arquivo; PR antigo pode criar arquivo no lugar velho;
  - uma regra mora em dois arquivos (o método e a função); testes que já montam a tela continuam lá até alguém movê-los; `input()`/`output()` em tela com muito estado ligado complica mais do que ajuda;
  - template em `.html` some de quem lê só o `.ts`, e o elemento do componente entra no meio do DOM (regra CSS com `>` deixa de casar).
- **Na prática:**
  - preferência visual nova: chave `financas.<nome>`, `try/catch` e padrão seguro; nada de dado financeiro ou segredo no `localStorage`; os testes o limpam entre casos (`testes/jest/configurar-jest.ts`);
  - link para Transações usa `paramsTransacoes()`; filtro novo pede leitura validada em `aplicarParametrosDaUrl`, gravação em `gravarFiltroNaUrl`, chip em `chipsFiltro` e teste de regressão (`transacoes-filtros-url.spec.ts`);
  - tela nova vai na pasta do grupo do menu; grupo novo ganha pasta; componente compartilhado novo vai a `ui/` se não sabe do domínio, senão à pasta do assunto;
  - regra nova de tela vai para `<tela>.ts`, com teste sem `TestBed`; componente de apresentação novo entra na tabela `APRESENTACAO` do teste de arquitetura (`npm run test:arquitetura`, só local), que confere o `ui/` sem as pastas de assunto (regra 6), a função pura sem `@angular/*`, `rxjs` nem `ApiService` (regra 7) e a apresentação sem `ApiService` nem `@angular/router` (regra 8);
  - janela que edita recebe o formulário por `input()`, edita uma cópia (`linkedSignal`) e avisa em `output()`: fechar sem salvar não muda a tela (Nielsen 3). Exemplo: `transacoes-lancamento.component.ts`;
  - lista editada linha a linha: o filho liga com `[ngModel]` e avisa por `output()` com a chave da linha; a tela refaz a lista num signal. Nada de `[(ngModel)]` no objeto da linha. Exemplo: `transacoes-sugestoes.component.ts`; escolha que a tela também usa liga por `model()`;
  - ao mover template para um filho, o CSS que ele usava vai junto (é encapsulado); quando o pedaço é um bloco, o elemento do componente vira o bloco (`:host { display: block }`, `role="region"` com nome; exemplo: `transacoes-barra-edicao.component.ts`); compare os prints antes e depois;
  - teste que lê o código de um componente como texto usa `testes/jest/apoio/codigo.ts`, que junta o template e o CSS; o `codigo-dos-componentes.spec.ts` falha se um `.html` ou `.css` não é apontado por nenhum componente.
