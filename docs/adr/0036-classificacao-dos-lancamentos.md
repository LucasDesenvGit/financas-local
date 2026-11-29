# 0036. Classificação dos lançamentos: tipo, nome, transferências e estornos

- **Status:** Aceita
- **Data:** 2026-10-19
- **Relacionadas:** [0006](0006-cliente-http-proprio-para-a-pluggy.md), [0023](0023-edicao-em-massa-no-modo-edicao-de-transacoes.md), [0037](0037-reservas-pelo-valor-do-open-finance.md), [0043](0043-assinaturas-e-recorrentes-em-contas-a-pagar.md); issues #111, #123, #166, #172, #241, #257

## Contexto

Os lançamentos chegam do Open Finance com descrições pouco claras ("PIX ENVIADO 12345") e sem dizer se são Pix para você ou para outra pessoa, pagamento de fatura ou estorno. Os relatórios precisam separar o que é gasto e ganho do que é dinheiro passando entre contas suas. Quatro erros apareceram na base real:
- não dava para saber de relance o que era cada lançamento;
- toda transferência saía dos relatórios, inclusive Pix para terceiros e o salário;
- todo crédito no cartão que não era pagamento virava receita (estorno, cashback), inflando a renda;
- uma compra parcelada cancelada, estornada inteira no mês da 1ª parcela, deixava as despesas do mês negativas.

A Pluggy manda `operationType` (classificação da instituição: `PIX`, `TED`, `BOLETO`, `PAGAMENTO_FATURA`, `ESTORNO`…) e `paymentData` (meio, e nome e documento de pagador e recebedor).

## Alternativas consideradas

- **Tipo de lançamento só pela descrição:** depende de cada banco escrever "PIX", e Pix para você e para outra pessoa ficam iguais.
- **Guardar o `paymentData` inteiro:** grava CPF e nome de terceiros sem necessidade.
- **Gravar o tipo já calculado:** a regra muda e as transações antigas ficam com o tipo velho.
- **Regras de nome dentro de `RegraCategorizacao`:** `CategoriaId` é `NOT NULL`, e a prioridade das regras de categoria não se encaixa no nome.
- **Nome automático só por `Descricao == DescricaoOriginal`:** não distingue nome dado por regra de nome editado à mão.
- **Transferência para terceiros só pelo dado de mesmo titular:** vazio na maioria das transações.
- **Tipo novo "Estorno":** mexe em todos os filtros, telas e DTOs; para os totais, continua sendo despesa negativa.
- **Estorno "ignorar nos relatórios":** some da receita, mas não abate o gasto da categoria.
- **Na parcelada estornada, contar só as parcelas já cobradas:** o estorno ficaria com valor diferente do banco.

## Decisão

**1. Tipo de lançamento** (`internal/movimentacao/tipolancamento`). A sincronização grava em `Transacao` só o mínimo:
- `MeioPagamento`: o `operationType` ou, sem ele, o `paymentData.paymentMethod`;
- `MesmaTitularidade`: compara os documentos de pagador e recebedor; `null` quando algum vem mascarado ou falta. Nomes e documentos não são gravados.

O `TipoLancamento` é calculado na leitura (`tipolancamento.Classificar`), nesta ordem: transferência lançada pelo site → "entre suas contas"; no cartão, o `operationType`, ou o sinal e a descrição; na conta, pagamento de fatura pela descrição, depois o `operationType` ou meio (Pix com mesma titularidade → "entre suas contas"); sem dado do banco, palavras inteiras da descrição; nada indica → "outro". O filtro `lancamento` calcula em memória. A tela mostra o tipo com ícone, "fora dos gastos" e, quando um pagamento de fatura ou transferência própria está somando nos totais, "somando nos gastos/receitas".

**2. Nome do lançamento** (`internal/ajustes/regrasdescricao`). Tabela `RegraDescricao` (texto, tipo de correspondência, nova descrição, faixa de valor opcional, ativa) e, em `Transacao`, `RegraDescricaoId` e `DescricaoManual`. O nome do banco fica sempre em `DescricaoOriginal`, visível e pesquisável.
- **Nome automático** (`NomeAutomatico`): não manual, com `DescricaoOriginal`, e dado por regra ou igual ao do banco. Só esse as regras mudam.
- **Qual regra vale:** a com faixa de valor antes; depois "é igual a", "começa com", "contém"; depois o texto mais longo; depois a mais antiga. Compara com a descrição do banco, sem acento e sem maiúsculas.
- **Faixa de valor:** a regra só vale com o valor, sem sinal, na faixa (pontas inclusas). Separa cobranças com a mesma descrição e valores diferentes, como duas contas do condomínio em Contas a pagar. "De" maior que "Até" é recusado.
- **Onde vale:** na sincronização (depois de gravar o valor); ao renomear com "também nas outras" (cria a regra; recusa quando ela não vale para a própria transação); em massa (só nas selecionadas, ou uma regra "é igual a" por descrição, até 50); ao criar, editar, desligar ou excluir pela tela de regras, com prévia. O "Desfazer" fica na memória da API por 10 minutos (`plataforma/desfazer`).
- Formulário, "Só nesta" e "Voltar à descrição do banco" marcam `DescricaoManual`. Categoria e etiquetas continuam vindo da descrição do banco.

**3. Transferências** (`internal/movimentacao/transferencias`). Na categoria genérica "Transferências" (achada pelo nome), o lançamento só fica fora dos relatórios quando é entre contas suas:
1. lançado pelo site como transferência entre contas;
2. o banco informa o mesmo titular;
3. sem titular informado, um Pix ou TED que cita o nome de Configurações › Open Finance (`Transferencias.MeuNome`: primeiro e último nome como palavras inteiras; um nome só não vale);
4. o par em outra conta sua: mesmo valor, sinal oposto, até `DiasDoPar` (5) dias;
5. dinheiro de uma reserva ([0037](0037-reservas-pelo-valor-do-open-finance.md)).

O banco informar outro titular vale mais que o nome e o par. Entre contas suas: `Tipo = Transferência` e `IgnorarRelatorios`; senão, `Tipo` pelo sinal, nos relatórios, e a categoria continua "Transferências". Investimentos, Pagamento de fatura e as categorias do tipo transferência criadas pela pessoa ficam sempre fora. Antes disso, débito reconhecido como pagamento de fatura, com o crédito do mesmo valor num cartão seu em até `DiasDoPar` dias, vai para "Pagamento de fatura"; sem o crédito, fica ("fatura" também é conta de luz). Roda no fim da sincronização, na partida e depois de mudar categoria, valor ou excluir.

**4. Receita e despesa pelo tipo, não pelo sinal** (`internal/ajustes/categorizacao`).
- `TipoPeloSinal`: saída é despesa; entrada é receita, menos no cartão, onde é estorno: despesa positiva.
- Entrada no cartão que é pagamento de fatura (pela categoria, ou pelo texto e a operação) vira transferência fora dos relatórios. Na categoria de transferências, só vira estorno quando o texto diz estorno, cashback ou devolução, e ganha a categoria do texto sem "Estorno de" ou fica sem categoria; os outros créditos ali seguem o item 3.
- Relatórios somam pelo tipo: receitas = soma das `Receita`; despesas = −soma das `Despesa`, líquida dos estornos. Vale para totais do mês, fluxo, Projeção, Visão anual, Saúde financeira, renda, Transações e o caixa das Metas. No gasto por categoria, categoria só com estorno no período fica fora do gráfico.
- **Parcelada estornada inteira:** estorno igual a parcela × número de parcelas (tolerância de 10 centavos por parcela) casa com a 1ª parcela da compra (mesma conta, as 8 primeiras letras da descrição, até 400 dias antes; `parcelas.ComprasEstornadas`). O estorno, a 1ª parcela e as outras já lançadas (até 35 dias depois do estorno) ficam fora dos relatórios. Estorno de parte da compra não casa e abate o gasto do mês. Na Projeção, as parcelas futuras do cartão do Open Finance voltam ao "Disponível hoje" e saem uma vez só, no mês em que vencem.
- Acertos da partida e da sincronização: `ReclassificarEntradasNosCartoes` e `IgnorarComprasParceladasEstornadas`, antes da conferência das transferências; rodar de novo não muda nada.

## Consequências

- **Positivas:**
  - o que é cada lançamento, e o nome claro, aparecem em toda tela; nenhum dado pessoal de terceiros gravado;
  - receitas e despesas incluem salário e pagamentos a terceiros por Pix; "fora dos gastos" só no que é movimento seu;
  - receita, gasto por categoria e orçamento batem com a realidade, descontando a compra devolvida;
  - a regra do tipo pode melhorar sem migrar dados.
- **Negativas:**
  - a qualidade depende do banco: sem `operationType` ou documento, vale a descrição, que pode errar; transações antigas só ganham o dado do banco quando relidas;
  - "somando nos gastos" só aponta o problema: a correção é trocar a categoria (o modo edição, [0023](0023-edicao-em-massa-no-modo-edicao-de-transacoes.md), faz em lote);
  - filtro por lançamento e reaplicação de regras calculam em memória (milhares de transações, não milhões);
  - o "Desfazer" se perde se a API reiniciar nos 10 minutos; o "Renomear" de uma transação ainda não cria regra com faixa;
  - cobrança que sai da faixa volta ao nome do banco até a faixa ser editada; faixas sobrepostas valem pela ordem;
  - transferência para conta sua não conectada conta como despesa (saída: uma categoria de transferência própria); xará com o mesmo primeiro e último nome conta como seu, e o par é estimado (*inferido*);
  - renomear a categoria "Transferências" volta o comportamento antigo (tudo fora); "ignorar nos relatórios" marcado à mão numa transferência para terceiros, ou numa parcelada estornada, é refeito pela rotina;
  - despesa pode ter valor positivo; num mês só com estorno numa categoria, a soma das categorias pode passar do total de despesas;
  - a regra da parcelada é *inferida* de dois bancos; parcela mandada mais de 35 dias depois do estorno conta como gasto; a Projeção supõe que o banco informa a dívida com as parcelas futuras (*não conferido banco a banco*).
- **Na prática:**
  - **some receita e despesa pelo `Tipo`, nunca pelo sinal**; para o tipo de um lançamento novo, use `categorizacao.TipoPeloSinal` ou `Regras.AplicarTipo`; filtros "só gastos" e "só receitas" usam o tipo;
  - código que muda categoria, valor ou exclui transações chama `transferencias.Reclassificar` depois de salvar;
  - não grave `Transacao.Descricao` direto na sincronização ou importação: deixe as regras de descrição decidirem; ação do usuário que troca o nome marca `DescricaoManual`;
  - novo `operationType` entra no `switch` do `tipolancamento`; novo tipo de lançamento: o enum `TipoLancamento` (Go e `core/modelos.ts`), rótulo e ícone em `compartilhado/lancamentos/tipos-lancamento.ts` e o grupo do filtro nos dois lados.
