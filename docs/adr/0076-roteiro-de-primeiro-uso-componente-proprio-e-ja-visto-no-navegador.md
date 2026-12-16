# 0076. Roteiro de primeiro uso: componente próprio, "já visto" no navegador, passos como dados

- **Status:** Proposta (espera o aval do Felipe; a #194 só começa depois)
- **Data:** 2026-12-16
- **Relacionadas:** [0017](0017-preferencias-de-exibicao-no-navegador.md) (preferências no navegador), [0015](0015-parametros-do-sistema-no-banco-editaveis-pelo-site.md) (parâmetros no banco), [0020](0020-glossario-unico-com-balao-na-top-layer.md) (balão na top layer), [0034](0034-sem-sri-no-build-do-front-end.md) (CSP), [0046](0046-menu-lateral-em-grupos-que-abrem-e-fecham.md) (menu em grupos), [0071](0071-manual-do-site.md) (Manual como dados)

## Contexto

A #194 é a base dos roteiros do épico #193: na primeira vez que a pessoa abre uma tela, um balão mostra de 3 a 6 passos apontando para elementos dela, e um botão permite rever depois. As histórias #198 a #203 só escrevem os passos de cada grupo do menu. O que já existe e pesa na decisão:

- CSP com `script-src 'self'` e `style-src 'self' 'unsafe-inline'` (`intermediarios.go:17`): uma biblioteca só entra empacotada no build, e estilo inline não é o obstáculo.
- Há um usuário só (ADR 0075): "por usuário", no épico, quer dizer "por instalação".
- O menu já tem `data-roteiro` e `mostrarTelaNoMenu(rota)` (`shell.component.ts:425`, ADR 0046).
- O balão do glossário já usa a Popover API (`termo.component.ts`, ADR 0020).
- O texto do Manual (~120 KB) fica fora do bundle do shell de propósito (`ajuda-por-rota.ts`, #755).

## 1. Biblioteca ou componente próprio

Conferido em 16/12/2026 no npm, no GitHub e no pacote baixado:

| Biblioteca | Licença | Tamanho | Serve? |
|---|---|---|---|
| driver.js 1.14.0 | MIT | JS 47 KB (15 KB gzip), CSS 7,5 KB (1,9 KB gzip) | sim |
| Shepherd 16.0.0 | AGPL-3.0 ou comercial (`LICENSE.md`) | 368 KB descompactado | não |
| Intro.js 8.7.0 | AGPL-3.0 ou comercial (`license.md`) | 1,06 MB descompactado | não |
| ngx-ui-tour 17 | MIT | núcleo de 146 KB descompactado | não |

- **Shepherd e Intro.js:** o projeto é MIT, e AGPL exigiria licenciar o site distribuído no `.msi` sob AGPL ou comprar licença. Fora, sem decisão de licença do projeto *(julgamento; não é parecer jurídico)*. Acessibilidade e CSP deles não foram avaliadas.
- **ngx-ui-tour:** o núcleo precisa de um pacote de tela por cima, e os existentes pedem Angular Material (com CDK) ou ng-bootstrap. O projeto não tem nenhum.
- **driver.js:** sem dependências; no código há `aria-live="polite"`, foco no balão, Esc e setas, e `prefers-reduced-motion` em dois efeitos. Reservas: o comportamento do foco mudou em três versões (1.11, 1.12.1 e 1.14), saíram 5 versões entre 8 e 13/11/2026 e 99 dos últimos 100 commits são da mesma pessoa. Pelo changelog, a página parada atrás do escurecimento é o padrão (`allowPageInteraction` veio na 1.14). Não foi rodado sob a nossa CSP.
- **Próprio:** a biblioteca faria o recorte escurecido, a posição do balão e a rolagem. O resto (alvos, "já visto", menu, Manual, temas, testes) é nosso nos dois caminhos, e a posição e a top layer o glossário já resolve. Pela régua de [SIMPLICIDADE.md](../SIMPLICIDADE.md) ("o que ela faz que poucas linhas não fazem?"), a biblioteca não se paga.

**Decisão:** componente próprio (`layout/roteiro.component.ts`), sem escurecer a página. O elemento do passo ganha um contorno (`data-roteiro-ativo`); o balão é `popover="manual"`, com `role="dialog"` sem modal e `aria-labelledby`. Ao abrir, o foco vai para "Próximo" (Enter não encerra o roteiro por engano); a troca de passo é anunciada numa região `aria-live="polite"`; ao fechar, o foco volta a onde estava. Sem animação própria e com rolagem instantânea, "reduzir movimento" sai do desenho. Se o escurecimento for pedido depois, o driver.js é a única saída que passa na licença, carregada com `import()` só quando o roteiro abre.

## 2. Onde guardar o "já visto"

- **Banco** (`Configuracao`, como os módulos, ADR 0064): vale em qualquer navegador, que é o pedido do épico. Custa uma rota `GET/PUT` no Go com teste (ADR 0051), método no `ApiService`, resposta na API falsa e uma chamada a mais ao abrir o site.
- **`localStorage`** (`financas.roteiros`, lista de ids como o `financas.menuGrupos`): nenhuma API.

**Decisão:** `localStorage`. "Já visto" é só como a tela se apresenta (ADR 0017), não muda o comportamento do sistema (ADR 0015), e há um usuário. Outro navegador, o celular (outra origem: o IP da rede de casa, ADR 0061) e dados do navegador limpos mostram os roteiros de novo; o custo é um Esc por tela, e "Rever" continua ali. *Inferido:* o Felipe não confirmou que isso é aceitável, e o épico pedia o contrário. Se não for, o caminho é o banco.

## 3. Como o passo aponta para o elemento

- O template leva `data-roteiro="<nome>"`, nome estável (`menu-grupo-<id>`, como no menu); nunca classe nem posição. O passo traz o mesmo nome.
- **Elemento ausente ou invisível: o passo é pulado.** A lista é refeita a cada passo, e "1 de 4" conta só os que cabem. Vale para lista vazia, módulo desligado (o shell já tira a tela do menu) e o que mais faltar.
- **Nenhum passo visível:** não abre e não conta como visto; "Rever" diz "Nada para mostrar nesta tela agora."
- **A primeira vez costuma ser com a tela vazia.** Regra de escrita: o alvo existe mesmo sem dados (título, filtros, botões, o cartão com a frase de vazio). Dados que chegam depois: o roteiro espera até 3 s o alvo do 1º passo *(inferido; ajustar com o Painel)*.
- **Menu:** o passo com `menu: '<rota>'` chama `mostrarTelaNoMenu` antes de destacar (abre o grupo e, no celular, a gaveta), e fecha a gaveta ao sair do passo se foi ele que a abriu.
- **Visto:** terminar, "Pular o roteiro" e Esc marcam. Sair para outra tela no meio fecha sem marcar.
- **Teste no navegador** percorre todos os passos de todos os roteiros com a API falsa e falha se um alvo sumiu.

## 4. Passos como dados e o Manual

Um arquivo, `compartilhado/roteiro/roteiros.ts`: `ROTEIROS` por chave de rota (a mesma do `AJUDA_POR_ROTA`), cada passo `{ alvo, titulo, texto, menu? }`, carregado com `import()` quando um roteiro abre. Fica fora do `manual-conteudo.ts`: o shell não importa os 120 KB do Manual, mas o Manual pode importar os roteiros.

O Manual não copia nada: a `SecaoManual` ganha `roteiro?: string` e, com ele, os `topicos` da seção saem dos passos (`titulo` → `texto`). Daí duas regras: texto de passo sem "aqui", "abaixo" ou "ao lado" (no Manual o elemento não está à vista), e **3 a 4 passos**, o teto de tópicos do Manual (ADR 0071). O texto é fixo e sem valores em reais; um teste confere.

## O que a #194 não paga agora

- **"Mostrar de novo os roteiros de todas as telas":** adiar. "Rever" por tela cobre, e roteiro novo aparece sozinho porque o id é novo. Reabrir se alguém pedir.
- **"Ajuda › Rever" como menu:** o "Ajuda" de hoje é um link para o Manual; virar menu pede um componente novo. Proposta: um segundo botão, "Roteiro", ao lado, só em tela com roteiro. A barra em 320 px não foi medida; se não couber, vira item do menu do usuário.
- **ⓘ do glossário dentro do balão** (pedido em #198 a #203): cortar. O ⓘ já está na tela, no elemento destacado, e o Manual lista os termos. Dois popovers abertos dividiriam o Esc.
- **"Respeita ocultar valores e reduzir movimento":** não são recursos; saem do desenho (texto fixo, sem animação).
- **#195 e #196 não usam este balão.** O assistente do Open Finance tem formulários e conferências, não destaca elementos; o gerenciador é outro programa, com preferências próprias. Sugiro tirar o "bloqueada por #194" da #195 ou decidir lá o que reaproveita (só a ideia de passos como dados).
- **Abrir sozinho em toda tela** é a regra do épico. *Julgamento, não validado com uso real:* são ~13 roteiros e ~50 balões na primeira semana; avaliar com o Painel antes de ligar nas outras.

## Consequências

- **Positivas:** sem dependência, API nem banco novos; o balão, o contraste e o tema usam as peças do projeto; Manual e roteiro dizem o mesmo texto; um teste pega `data-roteiro` renomeado.
- **Negativas:**
  - os defeitos de posição são nossos (alvo dentro de área com rolagem, barra fixa cobrindo, redimensionar);
  - sem escurecimento, o destaque é mais fraco *(julgamento)*;
  - o "já visto" não acompanha a pessoa entre navegadores (item 2);
  - com a tela vazia, passos pulados deixam o roteiro mais curto e ele conta como visto; "Rever" mostra o resto quando houver dados, e "1 de 4" pode virar "1 de 3" sem explicação;
  - `data-roteiro` vira contrato: renomear quebra o roteiro, e o teste avisa;
  - a frase do passo serve ao balão e ao Manual, e fica menos "falada";
  - a ordem do Tab a partir do balão (ele fica no fim do documento) não foi validada: conferir por teclado na implementação.
- **Na prática:**
  - a chave `financas.roteiros` entra na lista da ADR 0017 junto com a #194;
  - tela com roteiro: passos em `roteiros.ts`, `data-roteiro` nos elementos, `roteiro` na seção do Manual, chave presente no `AJUDA_POR_ROTA` (teste);
  - contorno e balão com os tokens do tema (WCAG 1.4.11 e 1.4.3), botões de 24 px ou mais (2.5.8), balão que cabe em 320 px (1.4.10) e sem depender de hover (1.4.13);
  - Jest com o substituto de `testes/jest/apoio/popover.ts`; o navegador cobre primeira vez, segunda, "Rever" e teclado.
