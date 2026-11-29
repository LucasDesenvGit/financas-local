# 0055. Decisões em ADRs e arquitetura em diagramas Mermaid

- **Status:** Aceita
- **Data:** 2026-10-16 (ADRs); 2026-10-31 (diagramas, #462)
- **Relacionadas:** [0049](0049-back-end-em-go-sqlite-e-front-na-mesma-origem.md), [0056](0056-arquitetura-do-codigo-go-camadas-por-assunto-e-ddd-estrategico.md)

## Contexto

As decisões técnicas ficavam espalhadas entre README, `CLAUDE.md`, `docs/ARQUITETURA.md` e commits, com **o que** foi feito e quase nunca **por quê**. Parte do código é escrita com o Claude Code, que só respeita uma decisão escrita num lugar que ele consulta.

A arquitetura também precisava de desenho, da visão de cima (HLD) ao detalhe (LLD): o texto por pasta não mostrava o todo nem onde cada parte roda. O repositório é público, e o GitHub é onde a documentação é lida, nos temas claro e escuro.

## Alternativas consideradas

- **Só o `ARQUITETURA.md`:** um arquivo, mas mistura o estado atual com a justificativa.
- **Wiki ou Confluence:** fora do repositório, não acompanha o PR e o Claude Code não lê.
- **Sintaxe C4 do Mermaid** (`C4Context`, `C4Container`): a [documentação](https://mermaid.js.org/syntax/c4.html) a dá como inacabada; testada no tema escuro, usa cores fixas e os rótulos das setas somem.
- **Imagens de outra ferramenta** (draw.io, Structurizr): o diff não mostra o que mudou, a imagem não segue o tema e quem muda o código precisa da ferramenta.

## Decisão

- **Cada decisão de arquitetura é uma ADR** em `docs/adr/`, no formato do [modelo](0000-modelo.md), no mesmo PR da mudança. Quando escrever e o ciclo de vida estão no [índice](README.md#ciclo-de-vida); o `CLAUDE.md` manda conferir as ADRs antes de mudanças desse tipo.
- **A arquitetura em `flowchart` do Mermaid, com a notação do C4 escrita nas caixas** (nome, `[Contêiner: Go]`, uma linha do que faz) e `subgraph` para as fronteiras, versionada com o código.

| | HLD | LLD |
|---|---|---|
| **Pergunta** | Quais são as partes, onde rodam e com quem falam? | Como uma parte funciona por dentro? |
| **O que tem** | C4 nível 1 (Contexto) e 2 (Contêineres), mapa de contextos e implantação | C4 nível 3 (Componentes, só do Go), modelo de dados e fluxos em sequência |
| **Onde mora** | `docs/ARQUITETURA.md` | `docs/BANCO-DE-DADOS.md`, `docs/ARQUITETURA.md` ou `docs/arquitetura/` |

- O nível 4 do C4 (Código) fica de fora.
- **Quem muda atualiza:** mudou um contêiner, uma saída de rede ou uma fronteira, os diagramas de Contexto, de Contêineres e de implantação mudam no mesmo PR. Pacote novo em `internal/` entra na tabela dos Componentes.
- **Componentes:** são mais de 50 pacotes, então o desenho os agrupa pelo papel (assuntos com rotas, regras sem HTTP, clientes de fora, transversais, base), e uma tabela abaixo põe cada pacote num grupo. *Inferido.*

## Consequências

- **Positivas:** o motivo de cada escolha e o desenho ficam junto do código e são revisados no PR; quem chega vê o todo antes de abrir o código.
- **Negativas:**
  - ADR ou desenho desatualizado engana mais que nenhum: depende da revisão do PR;
  - só o teste de arquitetura, local (#476), confere algo: todo pacote na tabela dos Componentes e nenhum pacote que saiu. As setas e os outros diagramas não são conferidos;
  - a disposição é do Mermaid: com muitas setas, é preciso agrupar, e as caixas não têm a cara padrão do C4.
- **Na prática:**
  - use `flowchart`, sem cor fixa nas caixas (o tracejado por `classDef` vale nos dois temas), e confira nos temas claro e escuro;
  - as setas do mapa de contextos vêm do código (`go list -f '{{.ImportPath}} {{.Imports}}' ./internal/...`); nos Componentes, as setas que todo pacote tem ficam fora do desenho, e o "quem pode importar quem" vem do teste de arquitetura;
  - mudou uma fronteira (saída de rede, processo, porta, pasta `dados`, login): revise o [modelo de ameaças](../MODELO-DE-AMEACAS.md);
  - o checklist do PR em `CONTRIBUINDO.md` pergunta pela ADR.
