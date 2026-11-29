# 0073. Fontes de cotação: PTAX, Yahoo Finance e Binance

- **Status:** Aceita
- **Data:** 2026-11-18
- **Relacionadas:** [0006](0006-cliente-http-proprio-para-a-pluggy.md), [0008](0008-moeda-estrangeira-somente-em-investimentos.md), [0022](0022-erros-do-sistema-gravados-no-banco.md), [0056](0056-arquitetura-do-codigo-go-camadas-por-assunto-e-ddd-estrategico.md); issues #81, #279, #762, #763

## Contexto

O site precisa de três cotações: câmbio (moeda estrangeira em reais), ações, FIIs e ativos no exterior, e criptomoedas em reais. Restrições: roda local, sem custo, sem chave sempre que der, só HTTPS com o dado mínimo enviado, e a tela não pode quebrar se a fonte cair: mostra a última cotação guardada, com a data. Para finanças pessoais, a cotação de referência basta; não é preço de compra.

## Alternativas consideradas

**Câmbio**
- **PTAX pela API Olinda do Banco Central** (escolhida): oficial, gratuita, sem chave. Contras: o fechamento do dia sai por volta das 13h; sem boletim em fim de semana e feriado; só as moedas da PTAX.
- **Yahoo Finance** (`USDBRL=X`): cotação durante o dia. Contras: fonte não oficial, valor de mercado.
- **Séries do SGS** (`api.bcb.gov.br`): oficial. Contras: uma série numerada por moeda e por lado, mantida à mão.
- **APIs de terceiros com chave:** cadastro, limite ou custo, e mais um segredo.

**Ações e FIIs**
- **Só o Yahoo Finance** (escolhida): preço, histórico mensal, proventos, IFIX e ativos no exterior, sem chave.
- **Yahoo com a brapi de reserva:** a reserva só valia com token, só para a B3, sem histórico nem proventos, e custava uma saída de rede, um segredo e um campo na tela. Saiu na #763.
- **Só a brapi:** exige token, o plano gratuito tem limite e não traz histórico e proventos no formato da carteira, nem ativos no exterior.

**Criptomoedas**
- **Binance, API pública** (escolhida pelo usuário): pares em reais, sem chave, limite publicado, uma chamada para todas as moedas.
- **Mercado Bitcoin:** foi a fonte até 14/11/2026, quando passou a responder 403 (bloqueio de robôs do Cloudflare). Fingir ser navegador seria contornar a defesa do serviço.
- **CoinGecko:** média de corretoras. Contras: sem chave, o limite por IP não é publicado; o caminho documentado pede cadastro e chave.
- **Yahoo Finance:** só tem cripto em dólar; converter pela PTAX misturaria cotações de horários diferentes.

## Decisão

| Cotação | Fonte | Pacote |
|---|---|---|
| Câmbio | PTAX de fechamento, API Olinda (`olinda.bcb.gov.br`) | `internal/patrimonio/cambio` |
| Ações, FIIs, ativos no exterior, IFIX | Yahoo Finance (`query1.finance.yahoo.com`) | `internal/patrimonio/cotacoes` |
| Criptomoedas | Binance (`api.binance.com/api/v3/ticker/24hr`, forma `MINI`) | `internal/patrimonio/cripto` |

**Câmbio.** Cada fechamento é guardado em `CotacaoMoeda` e serve de fonte sem internet. Data sem boletim usa o último dia útil anterior, até 7 dias para trás; a resposta informa a data pedida e a da cotação usada. A tarefa atualiza todas as moedas uma vez por dia e de novo depois das 13h30 de Brasília, buscando os últimos 7 dias e corrigindo o que o Banco Central republicou. Hoje sem boletim, a API só é consultada de novo depois de 30 minutos. Conversões de datas antigas pedem o histórico sob demanda (`GarantirHistorico`, um ano por consulta). `BRL` é a moeda base, com cotação fixa 1.

**Ações e FIIs.** Cotações, proventos e históricos vêm só do Yahoo. O `cotacoes.Cliente` fala com uma URL só, sem cofre de segredos.

**Criptomoedas.** Só a lista fixa de pares sai do computador (`["BTCBRL","ETHBRL","SOLBRL","USDTBRL"]`). A API do site consulta a cada 30 minutos e guarda em `CotacaoCripto` por 30 dias; a tela só lê o guardado (`GET /api/cripto/cotacoes`). O preço é o `lastPrice`, com a data do `closeTime`. A variação em 24 h é calculada pelo site, contra a cotação guardada entre 22 e 26 h antes; sem cotação nessa janela, não aparece.

**Falhas.** Falta de internet, 5xx, 408 e 429 são passageiros: aviso, e tenta no próximo ciclo. Os outros 4xx (403 do WAF, 418 de IP banido, 451 de país bloqueado) são recusa: erro em Configurações › Erros ([0022](0022-erros-do-sistema-gravados-no-banco.md)), registrado uma vez enquanto a recusa for a mesma.

## Consequências

- **Positivas:**
  - três fontes sem custo, sem chave e sem segredo guardado;
  - a última cotação continua disponível sem internet;
  - só códigos de moeda, de ativo e datas saem do computador;
  - cripto bem abaixo do limite publicado (48 consultas por dia, de peso 2).
- **Negativas:**
  - antes das ~13h de um dia útil, o câmbio "de hoje" é o do dia útil anterior; moedas fora da PTAX ficam sem cotação;
  - a PTAX é referência, não a taxa que o cartão ou o banco cobrou;
  - Yahoo e Binance são fontes sem contrato: se mudarem o formato ou bloquearem, a cotação para até a correção, e a tela mostra a última guardada como desatualizada;
  - cripto é o preço de uma corretora só; com o site desligado, o histórico tem buracos;
  - a Binance não opera em alguns países (451); do Brasil, responde (*inferido* para outros países).
- **Na prática:**
  - quem precisa de câmbio usa o `cambio.Servico`; moedas são códigos ISO 4217 validados por `cambio.NormalizarMoeda`;
  - **cripto nova:** acrescentar em `cripto.Moedas`, conferindo antes que a Binance negocia `XXXBRL`, e o nome em `MOEDAS_CRIPTO`, no front-end, com o ícone (`src/frontend/public/cripto/`, do simple-icons, CC0);
  - os domínios estão na tabela de saídas de `docs/SEGURANCA.md`, no "Como funciona" do `README.md`, na lista do `CLAUDE.md`, nos diagramas de `docs/ARQUITETURA.md` e no modelo de ameaças;
  - uma segunda fonte para ações, se voltar a ser preciso, segue a [0056](0056-arquitetura-do-codigo-go-camadas-por-assunto-e-ddd-estrategico.md) ("Fonte de cotação"); fonte nova ou trocada pede ADR nova;
  - os testes dos clientes usam respostas gravadas (`testdata/`).
