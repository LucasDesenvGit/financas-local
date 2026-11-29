# 0032. Componentes padrão de UI

- **Status:** Aceita
- **Data:** 2026-10-16 a 2026-11-04 (#26, #55, #53, #56, #130, #132, #133, #631)
- **Relacionadas:** [0049](0049-back-end-em-go-sqlite-e-front-na-mesma-origem.md) (front na mesma origem, CSP restritiva), [0034](0034-sem-sri-no-build-do-front-end.md) (nada de terceiros no front-end), [0059](0059-organizacao-e-estado-do-front-end.md) (estado na URL e no navegador, pastas)

**Como usar cada controle** (marcação, parâmetros, teclado, testes): [docs/UI-UX.md, "Controles padrão: como usar"](../UI-UX.md#controles-padrão-como-usar-adr-0032). Aqui ficam a decisão, as alternativas e o custo.

## Contexto

Cada tela resolvia do seu jeito o que se repete no site todo, e o resultado era inconsistente (Nielsen 4) e esquecia a acessibilidade:

- **Ícones** eram caracteres (⟳, 👁, ☰), que mudam entre sistemas. A CSP não deixa carregar fonte de ícones por CDN.
- **Termos técnicos** (DY, CET, Selic, preço médio) eram explicados em `title=`, que não aparece no toque nem no teclado (WCAG 1.4.13), e de jeitos diferentes em cada tela. Um balão em `position: fixed` saía cortado em tabelas com rolagem e deslocado em cartões com `transform`.
- **Gráficos** não diziam o que concluir nem como ler, e o `<canvas>` não tinha alternativa em texto (WCAG 1.1.1). Telas densas (FIIs, Visão anual) mostravam tudo com o mesmo peso (NN/g, *Progressive Disclosure*).
- **Liga/desliga com efeito imediato** era uma caixa de marcar solta, igual às de formulário que esperam "Salvar".
- **Dinheiro** em `<input type="number">`: "1.500" podia virar 1,5, colar "R$ 1.234,56" deixava o campo vazio, a rodinha do mouse mudava o valor.
- **Data** no campo nativo aceitava ano de 6 dígitos, com o calendário fora do visual do site.
- **Confirmação** pelo `window.confirm()`: título "localhost:5443 diz", botões "OK"/"Cancelar" sem o verbo, sem tema, trava a página e não se testa no Jest sem espiar o `window` (Nielsen 5).

## Alternativas consideradas

- **Cada tela resolve sozinha** — flexível; inconsistente, e a acessibilidade fica esquecida.
- **Bibliotecas de UI** (fonte de ícones por CDN, CDK Overlay/Dialog, Material, máscara de valor, calendário) — resolvem cada caso; a de CDN quebra a CSP, e as outras são dependência nova para componentes pequenos.
- **Página de glossário separada** — tira a pessoa do contexto (Nielsen 10 pede ajuda no ponto de uso).
- **Abas em todas as telas densas** — esconde demais e muda telas já conhecidas.
- **Componente Angular `app-interruptor`** — refaria teclado, `ngModel` e leitor de tela que o checkbox nativo já dá.
- **`type="number"` com `lang="pt-BR"`** — vírgula e ponto variam por navegador, e o "R$" colado continua sem funcionar.
- **Um modal de confirmação em cada tela** — 19 cópias do mesmo HTML e estado, que divergem com o tempo.
- **Componentes próprios, num lugar só, que impõem o padrão** (escolhida), com uma dependência pequena só para os ícones.

## Decisão

Usamos componentes próprios em `compartilhado/` (`ui/`, `graficos/`, `glossario/`), sem dependência nova além do Lucide.

- **Ícones:** `@lucide/angular` (ISC) em versão fixa no `package.json`, empacotado no build (só os usados entram). Os ícones ficam registrados em `compartilhado/ui/icones.ts` e são desenhados por `<app-icone>`, decorativo (`aria-hidden`) e na cor do texto. O nome do botão fica no `aria-label` ou no texto.
- **Glossário:** as definições ficam em `compartilhado/glossario/glossario.ts` (1 a 2 frases), usadas por `<app-termo chave="...">`: um ⓘ de 24×24 px abre a definição por clique, toque ou teclado; Esc e clique fora fecham sem mover o foco. O balão usa a **Popover API** (`popover="manual"`, top layer), acima de qualquer `overflow`/`transform`, e encosta na margem quando não cabe.
- **Gráficos:** todo gráfico fica em `<app-grafico-explicado [resumo] comoLer>`: a conclusão em uma frase (calculada pela tela, respeitando "Ocultar valores"), o gráfico e a linha "como ler", que juntos viram o `aria-label` (`role="img"`). As cores vêm de `CORES_GRAFICO` (`cores-graficos.ts`), com significado fixo. O `<app-grafico>` aplica sozinho dois padrões do Chart.js:
  - **barras com linha** (`linhaPorCimaDasBarras`, `grafico-misto.ts`): a linha por cima (`order: 0`), com um ponto por mês; as barras com `order: 1`;
  - **linha** (`linhasNoPadrao`, `grafico-linhas.ts`): a primeira linha contínua preenchida até a base (`fill: 'start'`, não `true`, que preenche até o zero e inverte a área com valor negativo), com pontos; as tracejadas (ano anterior, Selic, média) sem área nem pontos.
  O valor de cada ponto também fica na tabela do bloco.
- **Telas densas:** mostram primeiro o que responde à pergunta da tela; o resto vai para `<app-mais-analises chave conteudo>`, um botão com `aria-expanded` que diz o que está recolhido. O conteúdo vem num `<ng-template>` e só é criado ao abrir; a escolha fica lembrada por tela no navegador.
- **Interruptor:** `label.interruptor` (`styles.css`) sobre o checkbox nativo com `role="switch"`, só onde o efeito é **imediato** (NN/g, *Toggle-Switch Guidelines*). O que depende de "Salvar" continua caixa de marcar. Rótulo curto que não muda com o estado (WAI-ARIA APG, *Switch*); alvo ≥ 24 px (WCAG 2.5.8). Os filtros da barra de Transações continuam caixa de marcar, pela consistência da barra (*julgamento próprio*).
- **Caixa de marcar:** visual próprio em todo o site (`appearance: none` sobre o input nativo, borda ≥ 3:1, WCAG 1.4.11), por decisão do usuário. Em tabela, a célula inteira é o alvo, a linha marcada fica destacada e o nome da caixa diz a linha. Trocar de página mantém a seleção; trocar o filtro a limpa, com aviso (*julgamento próprio*).
- **Campo de data:** `app-campo-data` no lugar de todo `<input type="date">`, com calendário próprio no padrão *Date Picker Dialog* do WAI-ARIA APG; o título sobe de nível (dias → meses → anos). **Seletor de mês:** o nome do mês abre o ano e os 12 meses.
- **Lista suspensa:** a `ListaSuspensaDirective` mostra no computador a lista do site por cima do `<select>` nativo, que continua dono do valor; no toque fica a do sistema. `appearance: base-select` foi descartado (no Edge o texto passava por baixo da seta).
- **Campo de valor:** todo campo de dinheiro usa `app-campo-valor` (`ControlValueAccessor` + `Validator`, `<input type="text" inputmode="decimal">`), que entrega ao `ngModel` um `number` ou `null`. Lê "1234,56", "1.234,56", "R$ 1.234,56" e "1234.56"; um ponto seguido de exatamente 3 dígitos é milhar (*julgamento próprio*). Formata enquanto se digita, completa as casas ao sair e mostra o erro em texto depois de sair (WCAG 3.3.1). Ficam de fora: cotas, câmbio, parâmetros, dias e a Sugestão de orçamentos. "Ocultar valores" não vale em campo de edição.
- **Confirmação:** `ConfirmacaoService.confirmar({ titulo, mensagem, confirmar, perigo })` devolve `Promise<boolean>`, desenhado por `<app-confirmacao>`, uma vez só no `layout/shell.component.ts`, sobre o `<app-modal>`. Segue o padrão *Alert and Message Dialogs* do WAI-ARIA: `role="alertdialog"`, a pergunta em `aria-describedby`, o foco inicial no **Cancelar**. O botão diz o verbo ("Excluir"), vermelho (`botao-perigo`) quando `perigo`; Cancelar, Esc e "×" dão `false` (Nielsen 3). Um pedido novo responde `false` ao que estava aberto.

## Consequências

- **Positivas:**
  - o mesmo controle, a mesma definição e o mesmo gráfico em toda tela, com teclado, toque e leitor de tela já resolvidos num lugar;
  - nada baixado de fora (CSP inalterada); trocar um ícone é uma linha em `icones.ts`;
  - gráfico recolhido não é desenhado; colar valor do banco funciona; a rodinha não muda valor; a API recebe os mesmos números;
  - no Jest, a tela espia `ConfirmacaoService.confirmar` (`mockResolvedValue`), sem tocar no `window`.
- **Negativas:**
  - o Lucide acompanha as versões do Angular (o `lucide-angular` foi descontinuado e obrigou a migrar para o `@lucide/angular`), e a versão fixa só sobe à mão;
  - a Popover API pede navegador de 2023–2024 em diante; o balão fecha ao rolar (*julgamento próprio*); o jsdom não a tem, e os testes usam um substituto (`testes/jest/apoio/popover.ts`);
  - cada gráfico novo pede uma regra de resumo, e uma regra ingênua engana; o que fica recolhido em cada tela é *julgamento próprio*, não validado com uso real; o Ctrl+F não acha conteúdo recolhido;
  - interruptor, caixa de marcar, calendário e lista são desenhados à mão: conferir nos dois temas a cada mudança de cor; escolher entre interruptor e caixa de marcar fica com quem cria a tela;
  - mais código próprio de controle (teclado, posição, foco, cursor em `formatarDigitando`) para manter, coberto por testes;
  - "12.345" no campo de valor vira doze mil, mesmo numa cotação que fosse 12,345; a conta dentro do campo e "selecionar todas as N do filtro" ficaram de fora;
  - a função que confirma vira `async`; fora do `layout` (login) não há `<app-confirmacao>`, e um pedido ali nunca responde.
- **Na prática:**
  - ícone: registre em `icones.ts` e use `<app-icone>`, nunca import direto do `@lucide/angular`; botão só com ícone leva `aria-label` e `appDica` com o mesmo texto;
  - termo técnico novo entra em `glossario.ts` e ganha `<app-termo>`; nunca só `title=`;
  - gráfico novo: `app-grafico-explicado` com resumo e "como ler", cor de `CORES_GRAFICO`; não repita `order` nem `pointRadius` na tela (para fugir do padrão num conjunto, declare `order`, `fill: false` ou `pointRadius`); bloco de apoio em tela densa vai para o `app-mais-analises` dela;
  - dinheiro em formulário: `app-campo-valor`; data: `app-campo-data`;
  - não use `confirm()`, `alert()` nem `prompt()`: `await this.confirmacao.confirmar({...})`, com o objeto da ação na mensagem e `perigo: true` para o que apaga ou não tem volta; num componente que já tem um campo `confirmacao`, chame o serviço de `pedirConfirmacao`;
  - testes: `glossario-termo.spec.ts`, `termo-balao.spec.ts` e `confirmacao.spec.ts`, em `testes/jest/`.
