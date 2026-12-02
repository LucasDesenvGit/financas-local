# 0024. Banco de cada conta e cartão, com selo desenhado no próprio site

- **Status:** Aceita
- **Data:** 2026-10-17
- **Relacionadas:** [0016](0016-icones-do-lucide-empacotados-no-build.md) (ícones empacotados no build), [0018](0018-estado-da-tela-na-url-e-detalhe-por-navegacao.md) (`?faturas=` na URL), [0021](0021-componentes-padrao-para-graficos-e-telas-densas.md) (detalhe sob demanda)

## Contexto

Na tela de Contas e cartões não dava para reconhecer de relance qual conta ou cartão era de qual banco (Nubank, Itaú, Mercado Pago…). Havia só o nome da instituição em texto pequeno, quando a Pluggy informava. Pelo Meu Pluggy, essa informação nem sempre é o banco de verdade (*inferido*). O usuário pediu para:
- indicar o banco de cada conta e a conta de cada cartão;
- ver o logo de cada banco.

Restrições:
- a CSP não deixa carregar imagem de fora (ADR 0016);
- tudo roda local;
- sair para um domínio novo exige o padrão das saídas de rede (README › Segurança).

## Alternativas consideradas

- **Logos oficiais baixados da Pluggy** (`imageUrl` dos conectores, em `cdn.pluggy.ai`), guardados no banco e servidos pela API.
  - Prós: logo oficial de qualquer banco que a Pluggy atende.
  - Contras:
    - domínio de saída novo, e o pedido de cada logo diz à CDN quais bancos a pessoa usa;
    - depende das credenciais da Pluggy;
    - servir SVG de terceiros pela própria origem pede cuidado extra (SVG pode conter script);
    - pelo Meu Pluggy, o conector é o próprio Meu Pluggy, não o banco.
- **Arquivos de logo oficiais no repositório** (kits de imprensa ou Wikimedia).
  - Prós: visual fiel.
  - Contras: arquivos de marca de terceiros versionados no projeto, com licença de uso incerta.
- **Simple Icons (licença CC0) onde houver, e selo próprio (cor da marca + sigla) nos demais**, tudo no build.
  - Prós: nada sai da máquina, licença livre e a CSP continua igual.
  - Contras:
    - o Simple Icons não tem Itaú, Bradesco, Santander, Banco do Brasil, Caixa, Inter, C6, BTG, XP;
    - para esses, o selo é uma aproximação, não o logotipo.
- **Só o nome do banco em texto.**
  - Prós: nenhuma decisão de marca.
  - Contras: não resolve o pedido (reconhecer de relance).

## Decisão

Cada conta tem um **banco**, que vale nesta ordem:
1. o **escolhido** pelo usuário (`Conta.Banco`; "Outro (sem banco)" desliga);
2. no cartão sem escolha, o banco da **conta a que ele pertence** (`Conta.ContaVinculadaId`, escolhida no cartão);
3. o **detectado** pelo nome da instituição informado pela Pluggy e pelo nome da conta, por palavras inteiras sem acento ("Nubank Ultravioleta" → Nubank).

O catálogo e a detecção ficam no `BancoService`, no back-end. A API devolve o código que vale (`ContaDto.Banco`) e se ele foi escolhido.

O **selo** é desenhado no front-end (`compartilhado/bancos/bancos.ts` e `app-logo-banco`), sem baixar nada:
- **Com desenho:** o da marca, do Simple Icons (CC0), copiado para o código (sem dependência npm nova) para Nubank, Mercado Pago, PicPay, PagBank, Nomad, Wise, Revolut e PayPal.
- **Selo próprio:** cor da marca + sigla para os demais.
- **Banco não identificado:** ícone neutro.
- **Leitor de tela:** o selo é decorativo quando o nome do banco vem escrito ao lado (WCAG 1.1.1).
- **Cor do cartão:** o cartão desenhado usa a cor do banco.

O mesmo selo identifica o **serviço de cada cobrança** (YouTube, Netflix, TIM, iFood…) em Transações, no Painel e em Contas a pagar, pelo componente `<app-selo-servico>`, sobre o `<app-logo-banco>`:
- lista mantida à mão em `compartilhado/bancos/servicos.ts`: o desenho do Simple Icons quando houver, senão cor da marca e sigla (a maioria das marcas brasileiras), nunca o logotipo oficial;
- reconhecido no front-end pelo texto do banco, depois pelo estabelecimento e pelo nome, do mais específico para o mais geral; termo de até 4 letras só casa com a palavra inteira ("TIM" não casa com "TIMBRE");
- sem serviço conhecido, o ícone da categoria (`IconesCategoria`) num quadrado neutro; sem categoria, um recibo;
- sem mudar a API e sem rede: o texto já vem na lista.

No Câmbio de Investimentos, cada moeda da PTAX mostra a **bandeira do país**: SVGs do [flag-icons](https://github.com/lipis/flag-icons) (MIT, pasta `flags/4x3`), copiados sem alteração para `src/frontend/public/bandeiras/` com a licença ao lado e conferidos antes (só desenho, sem script nem link). Arquivo, e não SVG no HTML, porque a CSP já permite `img-src 'self'` e o SVG inline passaria pelo sanitizador do Angular; emoji de bandeira foi descartado (no Windows vira duas letras). Decorativa (`alt=""`), com borda suave para a bandeira do Japão não sumir no tema claro.

Na mesma mudança, o cartão passa a mostrar a **fatura do mês** (o que entrou no mês, a mesma conta do Painel, que foi para o `ContaService`) separada da **dívida total** (com parcelas futuras). O **histórico de faturas** sai do modal e fica recolhido no próprio cartão; `?faturas=ID` abre o histórico daquele cartão (ADR 0018).

## Consequências

- **Positivas:**
  - contas e cartões reconhecíveis de relance;
  - o cartão "com a cara" do banco;
  - nenhum domínio novo nem arquivo de logo oficial no repositório;
  - fatura do mês e dívida total com o mesmo significado no Painel e em Contas (Nielsen 4).
- **Negativas:**
  - para os bancos sem desenho no Simple Icons (Itaú, Bradesco, Santander, BB, Caixa, Inter, C6…), o selo é uma aproximação (cor + sigla), não o logotipo oficial;
  - **banco novo entra em dois lugares:** `BancoService.Catalogo` (código, nome, termos) e `compartilhado/bancos/bancos.ts` (selo). Sem os dois, o banco aparece sem selo (ícone neutro);
  - a detecção por palavras pode errar (ex.: conta chamada "Next" sem ser do banco Next). Por isso o banco é sempre editável, e "Outro" desliga;
  - `ContaVinculadaId` não tem FK no banco (coluna nova num SQLite já existente): a API limpa a referência ao excluir a conta;
  - a lista de serviços é mantida à mão: serviço novo, ou que mudou de nome no extrato, fica com o ícone da categoria até entrar em `servicos.ts`; um termo pode casar com texto de outro serviço (o efeito é só o selo errado, com o nome escrito ao lado);
  - as marcas continuam sendo dos donos; aqui servem só para identificar a conta na tela do próprio usuário.
- **Na prática:**
  - **Banco novo:** acrescentar no `BancoService` e em `bancos.ts`; o desenho, quando houver no Simple Icons, é o `path` do SVG dele.
  - **Selo em outra tela:** use `<app-logo-banco [codigo]="...">`, decorativo quando o nome vem escrito ao lado e com `rotulo` quando aparece sozinho.
  - **Fatura do mês:** é só o `ContaService.FaturasDoMesAsync`, para o Painel e Contas não divergirem.
  - **Serviço novo:** entra em `servicos.ts` com o termo do extrato; o teste `testes/jest/regressao/selo-servico.spec.ts` confere que todo serviço tem desenho ou sigla. Tela nova com lançamentos usa `<app-selo-servico>`.
  - **Moeda nova na PTAX:** a bandeira de `flags/4x3` do mesmo pacote e a entrada em `MOEDAS_CAMBIO` (`investimentos-cambio.component.ts`).
