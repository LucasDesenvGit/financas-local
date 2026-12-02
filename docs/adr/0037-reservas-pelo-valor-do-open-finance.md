# 0037. Reservas: o valor do Open Finance, e o extrato para o resto

- **Status:** Aceita
- **Data:** 2026-10-19
- **Relacionadas:** [0006](0006-cliente-http-proprio-para-a-pluggy.md), [0008](0008-moeda-estrangeira-somente-em-investimentos.md), [0063](0063-gasto-pago-direto-de-um-cofrinho.md), [0007](0007-cotacao-de-cambio-pela-ptax-do-banco-central.md); issues #25, #89, #168, #169, #237

## Contexto

As reservas do Mercado Pago ("cofrinhos") e o Méli Dólar (o dólar digital da conta) não chegam pelo Open Finance como investimento. No extrato, aparecem como "Dinheiro reservado {Nome}" (saída), "Dinheiro retirado {Nome}" (entrada) e "Compra/Venda de Meli Dólar". Sem tratamento, o dinheiro guardado fica fora do patrimônio, do total investido e da reserva de emergência.

Estimar só pelo extrato fica abaixo do real quando a reserva tinha dinheiro antes da janela importada, e não vê o rendimento. Alguns bancos, porém, informam o valor reservado em `Account.bankData`: `hasReservedBalance`, `reservedBalances` (um `object[]` sem campos documentados) e `automaticallyInvestedBalance`.

## Alternativas consideradas

- **Só a estimativa pelo extrato, com conferência:** depende de a pessoa lembrar de conferir, e o rendimento afasta o valor mesmo depois.
- **Só o valor do banco:** some a informação nos bancos que não mandam o `bankData`.
- **Só cadastro manual:** desatualiza a cada depósito ou retirada.
- **Méli Dólar como ativo da carteira em USD:** contaria como renda variável e misturaria um saldo de conta com ações; as operações teriam de ser importadas uma a uma.
- **Tabela própria para o Méli Dólar:** repetiria a conferência e os avisos das reservas.
- **Valor do banco quando houver; estimativa e conferência quando não; o Méli Dólar como reserva em dólar** (escolhida).

## Decisão

**Estimativa pelo extrato** (vale para os bancos que não informam e para as reservas fora da lista do banco):
- as reservas são descobertas sem cadastro, nos lançamentos efetivados das contas do Open Finance que entram no patrimônio, pela descrição original começando por "Dinheiro reservado " ou "Dinheiro retirado "; o nome é o resto, sem diferenciar maiúsculas;
- saldo estimado = Σ(−valor) desses lançamentos, nunca negativo;
- com conferência (`ReservaConferencia`): saldo conferido + Σ(−valor) dos lançamentos depois da data dela (os do dia já estão no valor);
- avisos para conferir: "pode haver saldo anterior" (sem conferência, e o primeiro lançamento até 7 dias depois do começo do extrato) e "conferência antiga" (mais de 30 dias). A conferência pede confirmação quando o valor foge muito do esperado (menos de 1/10 ou mais de 10×);
- o cálculo é na leitura, não na sincronização.

**Valor do banco** (`reservasDoOpenFinance`, em `internal/openfinance/sincronizacao`):
- as reservas com nome e valor de `reservedBalances` (procurando campos como `amount`/`balance`/`value` e `name`/`description`) vão para `Conta.ReservasInformadas` (JSON), e o total para `Conta.SaldoReservado`; sem detalhes, vale o `automaticallyInvestedBalance` positivo; nada informado é `null`;
- o nome dos campos de cada item (sem valores) vai para o log, para conferir a estrutura real.

**Combinação** (`substituirPeloBanco`, em `internal/patrimonio/reservas`):
- **com nomes:** uma reserva por nome da lista do banco, "informado pelo banco", sem "conferir saldo". O nome do extrato é mantido quando bate, para não quebrar as metas ligadas a um cofrinho;
- **reserva do extrato fora da lista:** continua estimada e conferível, com o aviso `ForaDaListaDoBanco`;
- **só com o total:** cada reserva do extrato continua estimada; o que o total passa da soma delas vira a linha "Reservado" (`RestanteDoBanco`), sem conferência. Se a soma passa do total, a linha não aparece.

**Méli Dólar** (reserva de cada conta, nome "Méli Dólar", `Moeda = "USD"`):
- cada compra soma e cada venda subtrai a quantidade em dólar, lida do "MUSD x" da descrição ou, sem ela, o valor em reais pela PTAX de compra do dia;
- saldo em reais = quantidade × última PTAX guardada; sem cotação do dólar, o que entrou menos o que saiu. O histórico do dólar é baixado quando falta;
- a conferência guarda a quantidade em dólar (8 casas) e pode ser informada em reais, convertida pela PTAX da data;
- compra e venda vão para "Investimentos" (transferência, fora dos relatórios) pela regra padrão "MELI DOLAR". Para quem instalou antes, a partida a cria uma vez (marca `Regras.MeliDolarCriada`) e passa para "Investimentos" os lançamentos cuja categoria a pessoa não escolheu; apagada, a regra não volta.

**Totais:** patrimônio, total investido, reserva de emergência e distribuição da carteira usam o mesmo `internal/patrimonio/reservas`, como "Reservas".

## Consequências

- **Positivas:**
  - nos bancos que informam, o patrimônio bate com o app, com o rendimento, sem conferência;
  - nos outros, cada depósito ou retirada sincronizado já atualiza o saldo, sem chamada externa nova;
  - o Méli Dólar entra no patrimônio com a variação do dólar, e a compra e a venda param de inflar despesas e receitas.
- **Negativas:**
  - sem conferência, a estimativa fica por baixo (dinheiro anterior à janela, rendimento);
  - depende do texto do extrato do Mercado Pago (*inferido* o do Méli Dólar); se mudar, as reservas somem até os prefixos serem ajustados;
  - a estrutura de `reservedBalances` não é documentada: a leitura tenta nomes comuns e pode precisar de ajuste;
  - só com o total, não dá para dividir entre várias reservas. Se as estimadas somam mais que o total, o patrimônio fica acima do banco até a conferência (*inferido*);
  - reserva com nome diferente no banco e no extrato pode contar duas vezes; a tela avisa e sugere conferir com zero (*inferido*);
  - a quantidade do Méli Dólar sem "MUSD" é estimada pela PTAX, sem o spread do Mercado Pago; em qual moeda o app mostra o saldo não foi confirmado (*inferido*), por isso a conferência aceita as duas;
  - "Méli Dólar" é nome reservado nas conferências da conta;
  - não há histórico do saldo da reserva, só o valor atual.
- **Na prática:**
  - prefixos, prazos dos avisos e o reconhecimento do Méli Dólar (`EhMeliDolar`, `QuantidadeNaDescricao`) ficam em `internal/patrimonio/reservas/texto.go`; a leitura do `bankData` só na sincronização, e a combinação só em `reservas`;
  - quem soma reservas usa o `Listar`/`Total` de `internal/patrimonio/reservas` ou o `Composicao` de `internal/patrimonio/carteira`;
  - uma meta acompanha um cofrinho por `Meta.ReservaNome` (conta e nome); renomeado, a meta avisa "não encontrado" e o vínculo não é apagado. Gasto pago direto do cofrinho segue a [0063](0063-gasto-pago-direto-de-um-cofrinho.md);
  - outra instituição com dólar na conta: estender `EhMeliDolar` e `QuantidadeNaDescricao`; regra padrão nova para quem já instalou segue a mesma marca em `Configuracao`.
