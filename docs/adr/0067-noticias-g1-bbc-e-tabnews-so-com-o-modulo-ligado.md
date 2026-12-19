# 0067. Notícias: G1, BBC News Brasil e TabNews pelo site, só com o módulo ligado

- **Status:** Aceita
- **Data:** 2026-11-14
- **Relacionadas:** [0064](0064-modulos-compilados-no-executavel-e-ligados-no-banco.md), [0073](0073-cotacao-de-criptomoedas-pela-binance.md)

## Contexto

A #10 pede as notícias do dia no site: G1 (geral), BBC News Brasil (política) e TabNews (tecnologia). A #958 as mostra em cards, com a imagem, o título e um resumo. São três **saídas de rede novas**, para fora do assunto do site (finanças). O épico dos módulos (#190, ADR 0064) já decidiu que uma visualização assim é um **módulo**, desligado por padrão quando acessa a internet; esta ADR decide como as notícias chegam e o que pode sair.

Restrições: a CSP do site não deixa o navegador buscar nada de fora (nem imagem); tudo o que sai é por HTTPS e com o mínimo (`docs/SEGURANCA.md`); uma fonte que falha não pode derrubar as outras.

## Alternativas consideradas

- **O navegador busca os feeds:** a CSP bloqueia, e abri-la para três domínios de notícia é ruim. Rejeitada.
- **Buscar a cada vez que a tela abre:** depende da internet na hora e pode estourar o limite das fontes. Rejeitada.
- **O site busca de tempos em tempos e guarda** (escolhida): uma tarefa do módulo a cada 45 minutos, com a lista guardada no banco; a tela mostra o que está guardado.
- **A imagem, abrindo a CSP para os hosts das imagens** (#958): o navegador falaria com a Globo e a BBC a cada vez que a tela abre. Rejeitada.
- **A imagem, baixada pela tarefa e guardada** (no banco ou em disco): disco e memória para fotos de até centenas de KB que trocam a cada 45 minutos, e baixadas mesmo sem ninguém abrir a tela. Rejeitada.
- **A imagem, repassada pelo site quando a tela pede, sem guardar** (escolhida, #958): o banco guarda só o endereço; o cache é o do navegador.

## Decisão

- **Módulo `noticias`** (ADR 0064): `Destinos` = `g1.globo.com`, `s2-g1.glbimg.com` (imagens do G1), `feeds.bbci.co.uk`, `ichef.bbci.co.uk` (imagens da BBC) e `www.tabnews.com.br`; nasce **desligado**. Desligado, a tarefa não roda (nada sai) e as rotas respondem 409.
- **As fontes:**
  - G1: o RSS geral, `https://g1.globo.com/rss/g1/`;
  - BBC News Brasil: o RSS `https://feeds.bbci.co.uk/portuguese/rss.xml`. *Inferido:* não há um feed só de política da BBC News Brasil que se confirmou; fica o geral, e a tela não diz "política";
  - TabNews: a API pública `https://www.tabnews.com.br/api/v1/contents?strategy=relevant&per_page=20`.
- **Resumo** (#958): o `atom:subtitle` do G1 (ou o texto do `description`), o `description` da BBC e, no TabNews, o começo do texto do post, pedido à mesma API (`/api/v1/contents/<autor>/<slug>`) só para o post novo, em até 20 s por busca. Sem HTML nem markdown, até 280 caracteres. O resumo que falha não vira erro da fonte: o card fica sem ele.
- **Imagem** (#958): a `<img>` do `description` do G1 e o `media:thumbnail` da BBC; o TabNews não tem. O endereço só é guardado se for `https://` no host de imagens da fonte. A tela pede `/api/noticias/imagens/<chave>` (o começo do SHA-256 do endereço): a rota nunca recebe um endereço, só acha um guardado, e o site o busca na hora (o host conferido de novo, 15 s, 2 MB, no máximo 4 ao mesmo tempo), confere pelo conteúdo que é JPEG, PNG, GIF ou WebP e o repassa, sem guardar. Só essa rota troca o `no-store` da API por `Cache-Control: private, max-age=86400`: é a foto pública da notícia, não dado financeiro, e o endereço não muda.
- **O que sai:** só o pedido do feed, do texto do post do TabNews e da imagem, com `User-Agent: FinancasLocal/1.0` e nada do usuário (sem cookie, sem identificador).
- **Defesas na entrada:** só HTTPS, host fixo no código e redirecionamento só para o mesmo host; tempo limite de 15 s; resposta de no máximo 2 MB; o link de cada notícia só é guardado se for `https://` num domínio da fonte (os sites da Globo, `*.globo.com`, para o G1; `www.bbc.com`/`www.bbc.co.uk`; `www.tabnews.com.br`), o que barra `javascript:` e endereços estranhos; o título é texto (o Angular escapa). O G1 linka outros sites da Globo (ge.globo.com, valor.globo.com), que antes ficavam de fora em silêncio (revisão do #705): o domínio com ponto na frente (`.globo.com`) aceita os subdomínios dele, e só eles. O link só é aberto pelo navegador, numa aba nova: o site não busca nada nele.
- **O "Atualizar agora"** (revisão do #705): erro do banco vira log e 500 (a falha das fontes continua na lista); a busca não para se a aba fechar, com prazo de 1 minuto; com a tarefa de 45 minutos buscando, responde na hora que as notícias estão sendo buscadas, sem esperar por ela.
- **Guardar:** a tabela `Noticia` (a fonte, o título, o link, a data de publicação, o resumo e o endereço da imagem), com as 20 mais novas de cada fonte, e `NoticiaFonte` (quando cada fonte foi atualizada e o último erro). Uma fonte que falha guarda o erro e deixa as outras como estão.
- **Na tela:** cards com a imagem, o título, o resumo, a fonte e o horário; o card inteiro é o link, que abre fora do site (`target="_blank"`, `rel="noopener noreferrer"`). A imagem que não carrega some do card. "Atualizar agora" busca na hora, no máximo uma vez a cada 5 minutos.

## Consequências

- **Positivas:** as notícias no mesmo lugar das finanças, sem abrir a CSP, e nada sai enquanto o módulo está desligado.
- **Negativas:**
  - Cinco saídas de rede novas (três fontes e dois hosts de imagem), com o assunto de fora das finanças: a tabela "O que sai para a internet", o README e o modelo de ameaças crescem.
  - As fontes mudam o formato sem avisar: o leitor pode parar de achar notícias (o erro aparece por fonte, em Configurações › Erros e na tela).
  - As fontes ficam sabendo o IP de quem pede, a cada 45 minutos, com o módulo ligado; e os hosts de imagem, quando a tela abre (o pedido sai do site, não do navegador, e sem cookie).
  - A imagem passa pela memória do site (até 2 MB cada, 4 de cada vez) e cada navegador a pede uma vez; um 502 quando a fonte da imagem falha.
- **Na prática:** pacotes `internal/modulos/noticias` (o módulo, as rotas, o cache, a tarefa e o repasse da imagem) e `internal/modulos/noticias/fontes` (os clientes, a leitura dos feeds, o resumo e a busca da imagem). Fonte nova é uma entrada na lista de fontes, com o host, o leitor, o domínio dos links e, se tiver, o das imagens, e uma linha nesta ADR e na tabela de `docs/SEGURANCA.md`.
