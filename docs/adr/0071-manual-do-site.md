# 0071. Manual do site como dados no front-end, com prints gerados das telas

- **Status:** Aceita
- **Data:** 2026-11-27 (o Manual como dados é de 2026-10-17, #113; os prints, da #752, com o aval do Felipe em 26/11/2026; o formato objetivo, da #817)
- **Relacionadas:** [0013](0013-testes-do-front-end-com-jest.md) e [0041](0041-testes-no-navegador-com-playwright.md) (Jest, Playwright e API falsa, que o gerador reaproveita); [0017](0017-preferencias-de-exibicao-no-navegador.md) (o tema fica no navegador); [0018](0018-estado-da-tela-na-url-e-detalhe-por-navegacao.md) (estado na URL); [0020](0020-glossario-unico-com-balao-na-top-layer.md) (glossário único); [0034](0034-sem-sri-no-build-do-front-end.md) (CSP); [0061](0061-acesso-pelo-celular-na-rede-local.md) (acesso pelo celular)

## Contexto

O site tem Open Finance, cartões e faturas, categorias e regras, metas, investimentos e módulos. A ajuda fica numa página **Manual**, com uma seção por tela, link que abre a tela certa, ajuda na tela aberta e busca (#113). O risco principal de um manual é **ficar velho**: a tela muda e o texto não. Quem abre o Manual escaneia: um muro de passos numerados afasta a leitura, mesmo com imagem (#752, #817).

## Alternativas consideradas

### Formato do conteúdo

- **Markdown no build.** Contras: renderizador novo, e links e âncoras viram texto solto, que nenhum teste confere.
- **Um componente Angular por capítulo.** Contras: templates que divergem, e a busca teria de ler o DOM.
- **Conteúdo como dados tipados (TypeScript), desenhado por um componente só:** escolhido. Formato igual em todas as seções, busca simples, e os testes conferem rotas, âncoras e termos. Custa escrever texto dentro de código.

### Imagens

- **Só texto.** Contras: quem aprende vendo depende do "Abrir a tela".
- **GIF ou vídeo curto.** Contras: pesa muito mais (*inferido*), não sai igual a cada vez e pede pausa e descrição (WCAG 2.2.2).
- **"Mostrar na tela"** (o "Abrir a tela" destaca o controle). Não fica velho, mas pede código em cada tela; complementa os prints e fica para depois.
- **Prints gerados pelo Playwright com a API falsa:** escolhidos. Mostram o caminho (Nielsen 6 e 10), com dados inventados, regerados em segundos.

### Como saber que um print ficou velho

- **Comparar pixels na CI.** Contras: falharia em boa parte dos PRs que mexem em tela, e a referência muda com o sistema e a fonte.
- **Gerar no build.** Contras: todo build precisaria de navegador, e ninguém olharia os prints antes de saírem.
- **Regerar todos antes de cada versão estável**, e no PR que muda de propósito a tela de um print: escolhido. Nenhum check a mais nos PRs.

### Formato do arquivo

PNG pesa ~3× o WebP; AVIF pede o `avifenc` (não vem no Windows) ou o `sharp` (dependência nativa). **WebP pelo `canvas.toBlob` do Chromium**, sem ferramenta nova. Um print por tema (com um só, o Manual no escuro teria um bloco branco, Nielsen 4, *julgamento próprio*); só o computador, em escala 1 (o celular é opcional e dobraria o total; o que se lê é o texto, *julgamento próprio*).

## Decisão

**O Manual é um arquivo de dados, `paginas/manual/manual-conteudo.ts` (capítulos → seções), desenhado pelo `ManualComponent`. Cada seção pode ter um print gerado da tela pelo Playwright com a API falsa, em WebP, um por tema, guardado no repositório e regerado antes de cada versão estável. O texto continua bastando sozinho: o print é complemento.**

- **A seção é objetiva** (decidido pelo Felipe em 27/11/2026): uma linha do que é (`paraQueServe`), o print, **até 4 `topicos` curtos** (o quê → onde) sem numeração, `passos` numerados **só** quando a ordem importa (até 6, curtos), os botões "Abrir a tela" (rota e parâmetros) e, no fim, o resto (teclado, celular, casos raros) em `detalhes`, num `<details>` "Mais detalhes" fechado (divulgação progressiva, NN/g). Termos do glossário são reaproveitados. O `manual.spec.ts` segura o tamanho *(julgamento próprio)*.
- **Endereços:** `/manual` mostra o índice e a busca (`?busca=` na URL, com `replaceUrl`), que procura também nos `detalhes` e no `alt`; `/manual/<capitulo>#<secao>` rola até a seção (`withInMemoryScrolling`).
- **Ajuda em cada tela:** o botão "Ajuda" da barra de cima abre a seção da tela aberta (`ajuda-por-rota.ts`), num lugar só em vez de repetido em cada página.
- **O print:** `SecaoManual.print?: { id, alt }`, com os arquivos `public/imagens/manual/<id>-claro.webp` e `<id>-escuro.webp`. O `alt` diz numa frase o que o print mostra (WCAG 1.1.1). Na página, um `<img>` depois do `paraQueServe`, com o `src` do tema aberto, `width` e `height` (a página não pula), `loading="lazy"` e `max-width: 100%`.
- **O gerador:** `testes/navegador/prints-manual.spec.ts`, só com `PRINTS_MANUAL=1`, pelo `npm run prints:manual`. Uma tabela com a rota, o preparo (clique, aba) e, nas telas de módulo, as respostas a mais da API falsa de cada `id`; dia fixo no navegador e na API falsa; projeto "computador", escala 1, os dois temas, movimento reduzido; WebP do `canvas.toBlob('image/webp', 0.8)`; as medidas vão para `prints-manual.ts` (gerado). O conjunto guardado sai sempre do mesmo ambiente, para a fonte não trocar: o workflow manual "Prints do Manual" (`windows-latest`).
- **O servidor** serve `.webp` (`tiposDeConteudo` do Go e `servidor.mjs` dos testes); a CSP não muda.
- **Os testes de regressão conferem:** toda tela do menu tem capítulo; todo "Abrir a tela" aponta para uma rota existente; âncoras únicas; termos existentes no glossário; o `alt` (sem começar por "Imagem", "Print" ou "Foto", até 160 caracteres), os dois arquivos e as medidas de cada print, um print por tela do menu (na seção que o "Ajuda" abre), que nada sobra na pasta, e o teto de 50 KiB por arquivo e 2 MiB na pasta *(julgamento próprio)*.

## Consequências

- **Positivas:**
  - ajuda no contexto, que mostra onde fica cada coisa (Nielsen 6 e 10), em formato igual em todas as seções (Nielsen 4);
  - links que não quebram em silêncio, busca sem dependência, glossário reaproveitado;
  - nenhum dado pessoal nos prints, só os inventados da API falsa;
  - o build continua sem navegador, e os PRs não ganham check nem tempo de CI; nenhuma saída de rede nem dependência nova.
- **Negativas:**
  - **O texto não é verificado por teste:** se um botão muda de nome, o Manual só fica certo se alguém atualizar. Só a revisão do PR confere: o aviso da CI saiu na #954, porque em 423 PRs não fez nenhum mudar o Manual.
  - **Entre duas versões, um print pode ficar velho** no `develop`; só regerar pega. Mais um passo na versão estável, e uma tabela no gerador que acompanha a tela.
  - **O repositório, o `.msi` e a pasta publicada crescem** até ~1 MiB cada vez que todos os prints mudam (o WebP não comprime de novo, *inferido*); o bundle JS não muda.
  - **O print mostra a paleta padrão:** com uma cor personalizada, fica diferente da tela. No celular, aparece reduzido, com o texto pequeno.
  - **Imagem de texto** (WCAG 1.4.5): vale porque o mesmo conteúdo está em texto *(julgamento próprio)*.
- **Na prática:**
  - **Toda mudança que o usuário vê atualiza o Manual no mesmo PR** (CLAUDE.md, #177); senão, "Manual: não se aplica" na descrição do PR.
  - **Tela nova no menu:** entra em `MENU` e em `ajuda-por-rota.ts`, com o capítulo ou a seção no `manual-conteudo.ts` (o teste cobra). Nomes de botões vão entre aspas curvas, como na tela.
  - **Seção nova com print:** uma linha na tabela do gerador, `print: { id, alt }` na seção e `npm run prints:manual`; envie os dois WebP e o `prints-manual.ts`. Mudou a tela de um print: regere, e ajuste a seção e o `alt`. O passo da versão estável está no [CONTRIBUINDO.md, "Publicar uma versão"](../../CONTRIBUINDO.md#publicar-uma-versão).
