# 0044. Conferência de investimentos: prévia com "Desfazer", e só o troco sem dúvida vai sozinho

- **Status:** Aceita
- **Data:** 2026-10-17
- **Relacionadas:** [0023](0023-edicao-em-massa-no-modo-edicao-de-transacoes.md) (prévia e desfazer), [0018](0018-estado-da-tela-na-url-e-detalhe-por-navegacao.md) (detalhe por navegação), [0072](0072-cotacoes-de-acoes-e-fiis-so-pelo-yahoo-sem-a-brapi.md) (Yahoo); issues #170, #173

## Contexto

O Open Finance da corretora (Nubank) deixa a carteira de renda variável diferente da real:
1. **FII entra como ação:** vem com o subtipo `STOCK`, às vezes sem emissor.
2. **Compras fora do histórico:** a posição tem cotas cuja compra não está em `/investments/{id}/transactions`; o extrato tem o débito "Compra de Renda Variável".
3. **Créditos todos com a mesma descrição:** a corretora debita um pouco a mais na compra e devolve a sobra dias depois. Esse troco, o valor das vendas e os proventos chegam como "Valor recebido de Investimentos", e a regra padrão leva tudo para Rendimentos: o troco conta como receita.

Nos dias em que todas as compras têm operação, a conta fecha ao centavo: o que saiu da conta − o troco que voltou − cotas × preço = a taxa da B3 que o app mostra.

## Alternativas consideradas

- **Corrigir tudo sozinho na sincronização:** a separação entre troco e provento é estimativa; um erro some com uma receita sem ninguém ver.
- **Ligar cada crédito ao provento esperado** (cotas na data-com × valor por cota): depende da data de pagamento, que a fonte nem sempre informa, e não resolve compras que faltam nem venda.
- **Só o passo a passo no Manual:** na primeira tentativa, o usuário mudou todos os créditos e os proventos deixaram de contar como receita.
- **Opção em Configurações para ligar a classificação automática:** mais uma tela; o aviso com "Desfazer" já deixa voltar atrás.
- **Conferência sob demanda, com prévia e "Desfazer"; na sincronização, só o troco sem dúvida, com aviso** (escolhida).

## Decisão

**Conferência sob demanda.** Em Investimentos, "Conferir investimentos" abre uma prévia (`GET /api/carteira/conferencia`) com cinco grupos, cada correção já marcada:
- **FII cadastrado como outro tipo:** pelo nome do fundo ou pelo emissor (`cotacoes.PareceFii`).
- **Cotas diferentes da corretora:** sugere o débito de compra sem operação cujo valor, sem o troco, dividido pelas cotas que faltam, fica até 3,5% do fechamento do dia (Yahoo; sem resposta, o fechamento do mês guardado). A compra é lançada ligada ao débito (`Origem = Extrato`, `TransacaoId`).
- **Troco ou venda contando como rendimento:** vai para a categoria de transferência "Investimentos", como escolha manual.
- **Taxa da B3 que falta:** num dia em que todos os débitos têm operação, nenhuma operação tem taxa e já passaram 5 dias, a taxa é débitos − trocos − cotas × preço, sugerida entre R$ 0,01 e o menor de 1% do valor e R$ 5, dividida pelas operações do dia pelo valor de cada uma e recalculada na API ao aplicar. Entra no custo e no preço médio; o mês a mês dos FIIs continua com cotas × preço, como as "Entradas" do app.
- **Rendimento contando como investimento:** volta para a categoria automática, se as regras derem uma de receita.

**Leitura do extrato:**
- cada débito de compra liga à operação (ou execuções do mesmo ativo e dia) cujo custo fica de −0,2% a +4% abaixo dele, de 3 dias antes a 1 dia depois;
- um troco por compra: créditos da corretora do dia até 3 dias depois, os mais próximos e menores primeiro, até 2,5% do débito; sobra de centavos até 5 dias depois, sem passar do que os débitos tiveram a mais que o custo;
- venda: crédito com o valor da venda (até 2% ou R$ 0,05), até 5 dias depois do pregão.

**Aplicar e desfazer:** `POST .../corrigir` grava tudo junto; o estado anterior fica na memória da API por 10 minutos para o "Desfazer". A tela de Investimentos avisa quando as cotas não batem com a corretora (`CotasDiferentes`), e o Painel avisa quando há trocos ou vendas ainda como receita (`CreditosComoReceita`), com o link `/investimentos?conferir=1`.

**Troco sem dúvida, na sincronização.** Depois de cada sincronização e na partida, `ClassificarTrocosSemDuvida` leva para a categoria "Investimentos", como escolha manual, o troco:
- de um dia de compras em que a conta fecha: todos os débitos com operação, 5 dias passados, e débitos − trocos − custo das cotas sobra só a taxa da B3 (de zero até o menor de 1% e R$ 5). Um provento tomado por troco quebraria a conta;
- que ainda conta como receita e cuja categoria não foi escolhida à mão. Venda fica de fora, na conferência.

O que mudou fica em `Configuracao` (`Investimentos.TrocosAutomaticos`, até 500 itens), com o estado de antes. O Painel mostra um aviso com **Ver em Transações** (`?ids=&de=trocos-automaticos`), **Desfazer** (volta cada crédito à categoria de antes, como escolha manual, para não ser classificado de novo) e **Ok**. Um erro na classificação não desfaz a sincronização.

Também: ativo do Open Finance como `STOCK` vira FII pelo emissor ou pelo nome oficial, e lançamento seu num ativo que já tem histórico da corretora só completa esse histórico.

## Consequências

- **Positivas:**
  - os rendimentos do mês batem com o app sem abrir a conferência;
  - o resto vira uma lista para revisar e desfazer (Nielsen 3 e 5), em vez de mudanças silenciosas.
- **Negativas:**
  - as regras são estimativas calibradas no Nubank (*inferido* para outras corretoras): um provento menor que o troco, no dia de uma compra, pode ser marcado como troco na conferência;
  - o troco sem dúvida é mudado sem confirmação; quem não olha o Painel só sabe pelo aviso. O troco recente conta como receita por até 5 dias;
  - o "Desfazer" do troco automático fixa a categoria de antes como manual, e as regras deixam de mexer nela (*inferido*);
  - precisa de uma categoria de transferência; sem ela, o grupo do troco aparece travado;
  - o "Desfazer" da conferência se perde se a API reiniciar nos 10 minutos.
- **Na prática:**
  - tudo em `internal/patrimonio/carteira` (`conferencia.go`, `conferencia_corrigir.go`); os limites (2,5%, 4%, 3,5%, dias) são constantes no topo, com o porquê;
  - corretora com outra descrição: ajuste `ehCompraSemCodigo` e `ehCreditoDaCorretora` e confira com dados reais;
  - o critério "sem dúvida" fica em `analisarExtrato` (a mesma conta da taxa da B3); mudá-lo é mudar esta ADR;
  - endpoints do troco automático: `POST /api/carteira/conferencia/trocos-automaticos/desfazer` e `.../dispensar`; o resumo vai no `PainelDto.TrocosAutomaticos`.
