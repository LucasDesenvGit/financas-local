# 0008. Moeda estrangeira só em investimentos e na carteira manual

- **Status:** Aceita
- **Data:** 2026-10-16
- **Relacionadas:** [0007](0007-cotacao-de-cambio-pela-ptax-do-banco-central.md) (PTAX)

## Contexto

Com a cotação de câmbio guardada ([0007](0007-cotacao-de-cambio-pela-ptax-do-banco-central.md)), falta decidir em quais registros a moeda vale. A necessidade é de investimentos em outras moedas: os do Open Finance e ativos comprados no exterior lançados à mão (ex.: AAPL, VOO). Contas, transações, orçamentos e empréstimos continuam em reais.

A Pluggy envia `currencyCode` em contas, investimentos e empréstimos, e a sincronização o grava na coluna `Moeda` (padrão `'BRL'`) de `Conta`, `Investimento` e `Emprestimo`. Transações não têm moeda. Para o investidor brasileiro, o que importa é o resultado em reais: o custo de cada compra é o preço em dólar vezes o câmbio daquele dia, e o ganho inclui a variação do dólar.

## Alternativas consideradas

- **Moeda em todos os registros:** modelo completo. Contra: toda soma, orçamento, projeção e relatório passa a converter, e a transação precisa de valor original, valor em reais e taxa. Muito trabalho para uma necessidade que não existe.
- **Gravar o valor já convertido** (ex.: `SaldoEmReais`) junto do original. Contra: dado duplicado que envelhece a cada variação do câmbio.
- **Na carteira manual, converter no lançamento** e gravar só o preço em reais. Contra: o valor fica congelado no câmbio da compra, o preço original se perde e a cotação automática não funciona.
- **Na carteira manual, um câmbio médio por ativo.** Contra: compras em datas diferentes têm câmbios diferentes, e o câmbio médio distorce o custo e o lucro de cada venda.

## Decisão

A moeda vale só em **`Investimento.Moeda`** e em **`Ativo.Moeda`**; o resto é real.

**Investimentos do Open Finance**
- `Saldo`, `ValorAplicado` e `Rendimento` ficam na moeda original, como vêm.
- A conversão para reais acontece na leitura, onde os valores são somados ou comparados, com a última PTAX de compra guardada (`cambio.Conversor`). Nenhum valor convertido é gravado.
- Investimento sem cotação da moeda fica fora dos totais, com aviso; nunca é somado como real.
- `Conta.Moeda` e `Emprestimo.Moeda` são gravadas, mas não usadas. A conta em outra moeda gera um aviso no Painel, sugerindo tirá-la do saldo (#172).

**Carteira manual (`Ativo` e `OperacaoAtivo`)**
- `Ativo.Moeda` (ISO 4217, padrão `BRL`) é definida no primeiro lançamento e não muda. Ativo em reais é da B3; em outra moeda, usa o código do Yahoo (ex.: `AAPL`, `SAP.DE`) e não pode ser FII nem BDR.
- `OperacaoAtivo.Cambio` guarda os reais por unidade da moeda naquela operação (`1` para BRL). `PrecoUnitario` e `Taxas` ficam na moeda do ativo.
- No formulário, o câmbio vem com a PTAX da data e pode ser editado para a taxa da corretora: na compra, a PTAX de venda; na venda, a de compra.
- Custo, preço médio, lucro realizado e comparação com a Selic usam cada operação convertida pelo próprio câmbio.
- Valor atual = quantidade × cotação na moeda do ativo × última PTAX de compra. A valorização em reais inclui o câmbio.
- Proventos são convertidos pela PTAX de compra da data-com (último dia útil anterior, até 7 dias); sem ela, pela última guardada.
- A cotação vem do Yahoo, com o código sem `.SA`, e é recusada se a moeda informada for diferente da do ativo. O histórico de câmbio é baixado desde a primeira operação, quando as cotações são atualizadas.

## Consequências

- **Positivas:** o valor original nunca se perde, e trocar o critério de conversão não exige migrar dados; o resultado em reais da carteira manual inclui o câmbio, com o custo real de cada compra; ativos da B3 seguem iguais (moeda BRL, câmbio 1).
- **Negativas:**
  - o valor em reais muda com o câmbio mesmo sem o investimento mudar, e a cotação usada pode ter um dia útil de atraso;
  - conta ou empréstimo em moeda estrangeira é somado como real (só a conta tem aviso);
  - investimento em moeda sem PTAX nunca entra nos totais: o patrimônio fica menor, com aviso;
  - a rentabilidade dos investimentos do Open Finance é na moeda deles, sem o câmbio: um investimento em dólar parado mostra 0% mesmo que o dólar suba;
  - proventos do exterior aparecem brutos (nos EUA, 30% retidos na fonte), então ficam maiores que o recebido;
  - código do exterior digitado errado só aparece como "sem cotação"; sem cotação da moeda, o ativo é avaliado pelo custo em reais;
  - a moeda de um ativo não muda: lançou errado, exclui e lança de novo;
  - o painel de FIIs, a importação pelo extrato e a do Open Finance continuam só para a B3.
- **Na prática:**
  - toda soma de `Investimento` com valores em reais passa por `cambio.Servico.ObterConversor` e `Conversor.ParaReais` (que devolve `nil` sem cotação); quem soma devolve `MoedasSemCotacao`, e os DTOs expõem `Moeda`, `Saldo` e `SaldoEmReais`;
  - toda conta com `OperacaoAtivo` usa o valor convertido pelo `Cambio` da operação (`carteira.Calcular`), nunca `Quantidade × PrecoUnitario` direto; `Ativo.PrecoAtual` é na moeda do ativo e passa pelo conversor antes de somar;
  - **quando revisitar:** conta ou empréstimo em moeda estrangeira, ou o valor original de compras internacionais no cartão, pedem ADR nova. `Conta.Moeda` e `Emprestimo.Moeda` já estão gravadas; transações precisariam de colunas novas pelo processo de [BANCO-DE-DADOS.md](../BANCO-DE-DADOS.md).
