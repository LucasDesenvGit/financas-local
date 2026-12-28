# Domínio

Os estados pelos quais as coisas passam, as classes do centro do domínio e os termos usados no código. As colunas estão no [modelo de dados](../BANCO-DE-DADOS.md#o-modelo-em-diagramas). O padrão dos diagramas está na [ADR 0055](../adr/0055-documentacao-de-arquitetura-em-diagramas-mermaid.md).

> **Data dos diagramas:** 01/11/2026. As regras valem nas duas linguagens, então o desenho sobrevive à troca para Go. Só a linha "Onde está hoje" de cada parte muda.

## Estados

### Conexão com a Pluggy

**Onde está hoje:** Go, em `internal/openfinance/sincronizacao` e `internal/openfinance/openfinance` (#83).

```mermaid
stateDiagram-v2
    direction LR
    state "Ativa" as ativa {
        state "Sem aviso" as ok
        state "Com alerta no Painel" as alerta
        state "Consentimento perto de vencer" as vencendo
        [*] --> ok
        ok --> alerta: LOGIN_ERROR, WAITING_USER_ACTION ou erro na sincronização
        alerta --> ok: sincronização sem erro, com outro status
        ok --> vencendo: faltam menos dias que o parâmetro (30)
        vencendo --> ok: consentimento renovado no Meu Pluggy
    }
    state "Desativada" as desativada
    [*] --> ativa: conexão cadastrada
    ativa --> desativada: desativar
    desativada --> ativa: ativar
```

O sistema não decide o status: a cada sincronização, ele grava o que a Pluggy informar, em `Status` e `StatusExecucao`. Por isso, o diagrama mostra o que o site faz com cada valor, e não a ordem em que a Pluggy passa por eles.

| Status da Pluggy | O que a tela mostra (`configuracoes.component.ts`) | Alerta no Painel (`internal/analises/painel`, `avisosDasConexoes`) |
|---|---|---|
| `UPDATED` | Atualizada | Não |
| `UPDATING` | Atualizando… | Não |
| `OUTDATED` | Desatualizada | Não |
| `LOGIN_ERROR` | Erro de login no banco | Sim |
| `WAITING_USER_INPUT` | Precisa de ação sua | Sim (desde a #532) |
| `WAITING_USER_ACTION` | Precisa de ação sua | Sim |

- **Erro e consentimento são independentes:** a conexão pode estar nos dois alertas ao mesmo tempo.
- **Desativada:** fica fora da sincronização, do status e dos investimentos (as consultas filtram `WHERE "Ativa"`, em `internal/openfinance/openfinance` e `internal/patrimonio/carteira`). A rota de ativar e desativar é o `alterarAtiva` do `internal/openfinance/openfinance`.
- **`DiasAvisoConsentimento`:** parâmetro de 1 a 120 dias, com padrão 30 (o catálogo em `internal/ajustes/parametros/catalogo.go`).

### Transação

**Onde está hoje:** Go. A sincronização, em `internal/openfinance/sincronizacao`; a leitura e a edição, em `internal/movimentacao/extrato`; os acertos que o site faz ao subir (entradas nos cartões, compras parceladas estornadas, transferências), em `internal/ajustes/categorizacao`, `internal/movimentacao/parcelas` e `internal/movimentacao/transferencias`, chamados por `internal/partida` (#444).

```mermaid
stateDiagram-v2
    direction LR
    state "Pendente" as pendente
    state "Efetivada" as efetivada
    [*] --> pendente: a Pluggy manda PENDING
    [*] --> efetivada: a Pluggy manda outro status, ou lançamento à mão
    pendente --> efetivada: a Pluggy manda o mesmo Id, sem PENDING
    efetivada --> pendente: a Pluggy manda o mesmo Id, com PENDING
    efetivada --> efetivada: a Pluggy manda o mesmo Id, e os dados são atualizados
    pendente --> [*]: sumiu da Pluggy no período
    pendente --> [*]: antiga, e há efetivada de mesmo valor em até 10 dias
```

- **Quando a Pluggy manda a mesma transação de novo:** o sistema atualiza pelo `PluggyTransactionId`. Valor, data e status vêm da Pluggy. A categoria só muda se não foi escolhida à mão (`CategoriaManual`), e o nome só muda se ele veio automático.
- **Sumiu da Pluggy:** foi cancelada ou efetivada com outro Id, e a pendente é apagada (`pendentesRemovidas`).
- **Pendente mais antiga que o período buscado:** `RemoverPendentesJaEfetivadasAsync` procura uma efetivada de mesmo valor, de 2 dias antes a `DiasPendenteEfetivada` (10) depois, e apaga a pendente.

### Conta a pagar

**Onde está hoje:** Go, atendendo o site (#79, #555): `internal/movimentacao/contasagendadas` (o `pagar`) e `internal/movimentacao/cobrancas` (a conciliação, que a partida, #444, e a sincronização, #83, também chamam). Os avisos que vão para o sino saem do painel (`internal/analises/painel`, `Servico.Avisos`, #80).

```mermaid
stateDiagram-v2
    direction LR
    state "Aguardando o vencimento" as aberta
    state "Vencida (aviso no Painel)" as vencida
    state "Encerrada" as encerrada
    [*] --> aberta: cadastrada
    aberta --> vencida: passou o vencimento
    aberta --> aberta: paga, vai para o próximo vencimento
    vencida --> aberta: paga, vai para o próximo vencimento
    aberta --> encerrada: paga, sem próximo vencimento
    vencida --> encerrada: paga, sem próximo vencimento
    aberta --> encerrada: desativada à mão
    encerrada --> aberta: reativada à mão
```

- **Paga:** pelo botão (`Pagar`) ou pela cobrança que chegou no extrato (`ConciliarAsync`, débito automático e cartão, de 10 dias antes do vencimento em diante).
- **Próximo vencimento:** `ProximoVencimentoApos`: mais um mês na `Mensal`, mais um ano na `Anual`, nenhum na `Unica`.
- **Encerrada:** não há próximo vencimento, ou ele passou da `DataLimite` (#69).
- **Outro aviso:** a cobrança automática que não apareceu dias depois do vencimento ("nao-veio", em `AvisosAsync`).

### Gerenciador

**Onde está hoje:** a referência é o gerenciador em Go ([ADR 0052](../adr/0052-gerenciador-em-go-com-bandeja-e-pagina-local.md)), em `src/gerenciador-go/internal/tela/tela.go`, `internal/situacao/situacao.go` e `versao_nova.go`.

A situação do site:

```mermaid
stateDiagram-v2
    direction LR
    state "Não instalado" as naoinstalado
    state "Desligado" as desligado
    state "Ligando ou desligando" as mudando
    state "No ar" as noar
    state "Ligado, sem responder" as semresposta
    [*] --> mudando: verificando
    mudando --> naoinstalado: serviço não existe
    mudando --> desligado: serviço parado
    mudando --> noar: serviço rodando, e o site responde
    mudando --> semresposta: serviço rodando, e o site não responde
    desligado --> mudando: Ligar
    noar --> mudando: Desligar ou Reiniciar
    semresposta --> mudando: Desligar ou Reiniciar
    noar --> semresposta: parou de responder
    semresposta --> noar: voltou a responder
    noar --> desligado: o serviço parou (avisa na bandeja)
```

A versão nova, só na instalação pelo `.msi`:

```mermaid
stateDiagram-v2
    direction LR
    state "Em dia" as emdia
    state "Procurando" as procurando
    state "Tem versão nova" as nova
    state "Baixando" as baixando
    state "Abrindo o instalador" as instalador
    [*] --> procurando
    procurando --> emdia: não há versão mais nova
    procurando --> emdia: erro na procura (mostra o aviso)
    procurando --> nova: há versão mais nova
    emdia --> procurando: procura de novo
    nova --> baixando: Atualizar
    baixando --> nova: cancelou ou falhou, e nada foi instalado
    baixando --> instalador: baixou e o SHA256 confere
    instalador --> nova: não abriu
    instalador --> [*]: abriu, e o gerenciador fecha
```

O holerite do mês, no Trabalho (#211; o lido do PDF, #228):

```mermaid
stateDiagram-v2
    direction LR
    state "Aberto (estimativa)" as aberto
    state "Fechado (calculado)" as fechado
    state "Fechado (lido do PDF)" as lido
    [*] --> aberto: Abrir o holerite do mês
    [*] --> lido: Confirmar o PDF (mês sem holerite)
    aberto --> fechado: Fechar o mês
    aberto --> lido: Confirmar o PDF (guarda os lançamentos)
    fechado --> aberto: Reabrir (auditoria)
    lido --> aberto: Reabrir (auditoria), com os lançamentos de antes
    lido --> aberto: Desfazer, se substituiu a estimativa
    lido --> [*]: Desfazer, se o mês não tinha holerite
    aberto --> [*]: Excluir
```

### Oportunidade em FII

**Onde está hoje:** Go, em `internal/patrimonio/oportunidades` (#7). Uma por FII e por regra.

```mermaid
stateDiagram-v2
    direction LR
    state "Aberta: aparece nos avisos" as aberta
    state "Encerrada: fica no histórico" as encerrada
    [*] --> aberta: a condição passa a valer
    aberta --> encerrada: a condição sai, a regra é desligada ou o FII sai da carteira
    encerrada --> [*]
```

Se a condição voltar depois, é uma oportunidade nova. Sem cotação, nada muda.

## Classes do domínio

Só o centro do domínio: quem pertence a quem e a regra principal de cada um.

| Parte | Onde está hoje |
|---|---|
| Conta, fatura, transação, categoria e regras | Go, atendendo o site |
| Ativo, operação e provento | Go, atendendo o site (#82, #299) |
| Orçamento, meta e conta a pagar | Go, atendendo o site (#79, #555) |

```mermaid
classDiagram
    direction LR
    class Conta
    class FaturaCartao
    class Transacao
    class Categoria
    class RegraCategorizacao
    class Orcamento
    class Meta
    class MetaAporte
    class Ativo
    class OperacaoAtivo
    class ProventoAtivo

    Conta "1" *-- "*" Transacao : lançamentos
    Conta "1" *-- "*" FaturaCartao : se for cartão
    FaturaCartao "0..1" o-- "*" Transacao : cobradas nela
    Categoria "0..1" o-- "*" Transacao : classifica
    Categoria "0..1" o-- "*" Categoria : subcategorias
    Categoria "1" *-- "*" RegraCategorizacao : escolhida por
    Categoria "1" *-- "*" Orcamento : limite do mês
    Conta "0..1" o-- "*" Meta : guarda o dinheiro
    Meta "1" *-- "*" MetaAporte : aportes
    Ativo "1" *-- "*" OperacaoAtivo : compras e vendas
    Ativo "1" *-- "*" ProventoAtivo : por data-com

    note for Conta "Open Finance: o saldo vem do banco. Manual: inicial mais lançamentos"
    note for FaturaCartao "Fechada ou paga: vale o total do banco. Aberta: soma do ciclo"
    note for Transacao "O tipo decide onde conta. Entrada no cartão é estorno, nunca receita"
    note for Categoria "A natureza (50/30/20) vale só para despesas"
    note for RegraCategorizacao "Vale a de menor número de prioridade. A categoria escolhida à mão não muda"
    note for Orcamento "Por categoria, ano e mês"
    note for Meta "Guarda numa conta ou num cofrinho dela"
    note for Ativo "A posição sai das operações, pelo preço médio"
    note for OperacaoAtivo "A venda sai pelo preço médio e não passa da quantidade em carteira"
    note for ProventoAtivo "Valor por cota: recebe quem tem cotas na data-com"
```

## Termos para quem desenvolve

O [glossário do site](../../src/frontend/src/app/compartilhado/glossario/glossario.ts) explica o termo para quem usa ([ADR 0020](../adr/0020-glossario-unico-com-balao-na-top-layer.md)). Esta lista diz onde ele está no código, sem repetir a definição. Termo novo do domínio entra aqui.

| Termo | No código | Regra principal | No glossário |
|---|---|---|---|
| Módulo | `modulos.Modulo`, `internal/modulos/<id>`, `ModulosService` | Visualização fora do núcleo que se liga e desliga em Configurações › Módulos; desligada, não roda nem acessa a internet ([ADR 0064](../adr/0064-modulos-compilados-no-executavel-e-ligados-no-banco.md)) | — |
| Salário com vigência | `SalarioVigencia`, `emprego.SalarioDoMes` | O salário de um mês é o da última vigência que começou até ele; um aumento não muda o passado ([ADR 0065](../adr/0065-trabalho-emprego-salario-com-vigencia-e-tabelas-oficiais.md)) | — |
| Tabela do INSS e do IRRF | `encargos.TabelaInss`, `encargos.TabelaIrrf`, `encargos.Vigente` | Vale a da última vigência que começou até o mês; o IRRF usa a dedução que der menos imposto e, desde 2026, a redução da Lei 15.270/2025 | — |
| Holerite | `Holerite`, `holerite.Calcular` | Aberto, é calculado na hora; fechado, guarda o cálculo (`Calculo`) e não muda com o salário ou a tabela depois ([ADR 0065](../adr/0065-trabalho-emprego-salario-com-vigencia-e-tabelas-oficiais.md)). Não é receita | — |
| Holerite do 13º lido do PDF | `decimoterceiro.GravarLido`, `holeritepdf.reconhecerDecimo` | O PDF só do 13º (1ª ou 2ª parcela) vai para o 13º do ano, não para o holerite do mês: a 1ª vale como a informada, e a 2ª guarda INSS, IRRF, líquido e FGTS lidos, ao lado do calculado. O que traz o mês e o 13º juntos fica no holerite do mês ([ADR 0065](../adr/0065-trabalho-emprego-salario-com-vigencia-e-tabelas-oficiais.md)) | — |
| Avos do 13º | `decimoterceiro.Avos` | Cada mês do ano em que a pessoa trabalhou 15 dias ou mais (de calendário) conta 1/12 | — |
| Período aquisitivo e concessivo | `ferias.Periodos` | Cada 12 meses de trabalho dão férias, que têm de ser tiradas nos 12 meses seguintes; vencido com saldo, a empresa paga em dobro | — |
| Abono pecuniário | `ferias.Calcular` | A venda de até 1/3 dos dias de férias; o abono e o 1/3 dele não têm INSS nem IR | — |
| Feriado local | `FeriadoLocal`, `feriados.Servico` | Feriado estadual ou municipal que a pessoa cadastra (data, nome, se repete todo ano); vale para todos os empregos. Os nacionais e os móveis pela Páscoa (Carnaval, Sexta-feira Santa, Corpus Christi) são calculados no código, sem rede ([ADR 0065](../adr/0065-trabalho-emprego-salario-com-vigencia-e-tabelas-oficiais.md)) | — |
| Semana de trabalho | `Emprego.SemanaDeTrabalho` | 5 (segunda a sexta) ou 6 (segunda a sábado): os dias que sobram são a folga da recomendação das férias | — |
| Janela de férias | `ferias.Janela`, `ferias.Recomendar` | Uma sugestão de início e fim: dentro do concessivo, de amanhã em diante, sem cruzar as férias agendadas e sem começar nos 2 dias antes de feriado ou folga (CLT, art. 134, § 3º) | — |
| Ganho | `ferias.Janela.Ganho` | Os dias de folga seguidos antes e depois das férias (fim de semana e feriado); a folga total é os dias de férias mais o ganho. Ordena a recomendação | — |
| FGTS estimado | `fgts.Estimar` | 8% da base de cada mês (e do 13º e das férias), corrigido a 3% ao ano, recomeçando da última conferência com o app; fora do patrimônio ([ADR 0066](../adr/0066-fgts-fora-do-patrimonio-estimado-no-trabalho.md)) | — |
| Recebimento do salário | `HoleriteRecebimento`, `recebimento.Pontuar` | A transação que pagou o holerite; só explica a receita, que continua sendo a transação, uma vez só ([ADR 0065](../adr/0065-trabalho-emprego-salario-com-vigencia-e-tabelas-oficiais.md)) | — |
| Holerite lido do PDF | `Holerite.Origem` = 2, `holerite.GravarLido` | Fechado, com o cálculo montado das linhas que a pessoa confirmou: vale o que a empresa pagou, e o 13º, as férias e o FGTS usam esses números. Reabrir volta para a estimativa ([ADR 0068](../adr/0068-holerite-em-pdf-lido-no-go-com-ledongthuc-pdf.md)) | — |
| Adiantamento quinzenal | `Emprego.AdiantamentoQuinzenal`, `holerite.TipoAdiantamento` | O salário em duas vezes: o adiantamento perto do dia 15 e o saldo no fim do mês. O mês tem um holerite só, o do fim do mês, que desconta o adiantamento; o PDF sem esse desconto é o recibo do dia 15 e só é gravado com "Gravar mesmo assim" (#866) | — |
| Rubrica | `leitor.Rubrica`, `holeritepdf.Classificar`, `HoleriteRubricaEscolha` | Uma linha do holerite da empresa (código, descrição, referência, valor). O tipo vem do dicionário no código ou do que a pessoa escolheu antes para o mesmo emprego | — |
| Prova real do holerite | `leitor.Prova` | A soma das rubricas de cada coluna contra o total impresso, e proventos menos descontos contra o líquido impresso: se não bate, o leitor errou alguma linha | — |
| Aviso prévio proporcional | `rescisao.DiasDeAviso`, `rescisao.AvisoPago` | 30 dias mais 3 por ano de casa, até 90 (Lei 12.506/2011); indenizado, conta como tempo de serviço (a data projetada) | — |
| DSR | `holerite.Calcular`, `DiasDoDsr` | Descanso semanal remunerado sobre as horas extras e o adicional noturno: o total ÷ os dias úteis × os domingos e feriados | — |
| Fatura do mês | `faturas.DoMes` | A fatura que fecha no mês escolhido, a mesma no Painel e em Contas | `faturaDoMes` |
| Patrimônio financeiro | `PainelDto.PatrimonioFinanceiro` | Contas + investimentos − cartões: o destaque do Painel. O patrimônio líquido desconta também financiamentos e empréstimos ([ADR 0014](../adr/0014-emprestimos-e-financiamentos-pelo-open-finance.md)) | `patrimonioFinanceiro`, `patrimonioLiquido` |
| Dívida total | `conferenciabanco.CartaoDto` | O saldo negativo do cartão, com as parcelas futuras; nunca abaixo de zero | `dividaCartao` |
| Natureza do gasto | `NaturezaGasto`, `Categoria.Natureza` | Essencial ou estilo de vida, para a regra 50/30/20 | — |
| Preço médio | `Posicao.PrecoMedio`, `carteira.Calcular` | Custo ÷ quantidade. A venda não muda o preço médio | `precoMedio` |
| Provento | `ProventoAtivo`, `ProventoRecebido` | O previsto vem da data-com; o recebido, do extrato | `dy` |
| Oportunidade em FII | `OportunidadeFii`, `internal/patrimonio/oportunidades` | Queda sobre o preço médio (regra geral) ou cotação no preço-alvo do fundo (`Ativo.PrecoAlvo`), só para FII em carteira; o mesmo FII não avisa de novo pela mesma regra enquanto a condição continuar | `precoAlvo` |
| Troco | `creditoDeOperacao`, `ClassificarTrocosSemDuvida` | Crédito da corretora que volta de uma compra: não é rendimento (ADR 0044) | `trocoDeCompra` |
| Transferência entre contas próprias | `Transacao.TransferenciaGrupo`, `internal/movimentacao/transferencias` | Só ela fica fora dos relatórios ([ADR 0031](../adr/0031-transferencia-fora-dos-relatorios-so-entre-contas-suas.md)) | — |
| Estorno | `TipoPeloSinal`, `AplicarTipo` | Entrada no cartão abate o gasto, sem virar receita ([ADR 0036](../adr/0036-receita-e-despesa-pelo-tipo-estorno-abate-gasto.md)) | — |
| Emergência | `Transacao.Emergencia` | Gasto marcado à mão, destacado nos relatórios e orçamentos | `reservaEmergencia`, para a reserva |
| Cofrinho (no código, Reserva) | `ReservaDto`, `internal/patrimonio/reservas` | Dinheiro separado dentro de uma conta ([ADR 0037](../adr/0037-reservas-pelo-valor-do-open-finance.md)) | — |
| Conta a pagar | `ContaAgendada` | Compromisso com vencimento e recorrência; não confundir com `Conta` | — |
| Prestação ligada ao contrato | `ContaAgendada.EmprestimoId`, `emprestimos.AtualizarContasAPagar` | Conta a pagar cujo valor é a parcela atual de um empréstimo ou financiamento, copiada ao salvar e a cada sincronização (#935) | — |
| Pago com o cofrinho | `ContaAgendada.ReservaNome`, `Transacao.ReservaNome`, `PagamentoCofrinho`, `cobrancas.PagarPeloCofrinho` | Gasto que sai direto de uma reserva, sem passar pela conta: o app lança a despesa (no vencimento, no débito automático), a reserva baixa e o saldo da conta não muda ([ADR 0063](../adr/0063-gasto-pago-direto-de-um-cofrinho.md)) | — |
| Notícia | `noticias.Noticia`, tabela `Noticia` | Uma notícia pública guardada de uma fonte: título, link (`https://` num domínio da fonte), data, resumo e o endereço da imagem (a imagem não é guardada, #958); as 20 mais novas de cada fonte, trocadas a cada busca ([ADR 0067](../adr/0067-noticias-g1-bbc-e-tabnews-so-com-o-modulo-ligado.md)) | — |
| Fonte de notícias | `fontes.Fonte`, tabela `NoticiaFonte` | G1, BBC News Brasil ou TabNews: o endereço, o leitor e os domínios dos links; guarda quando deu certo e o erro da última tentativa | — |
| Acesso pelo celular | `internal/plataforma/celular`, `Configuracao` `AcessoCelular.Ip` | Desligado por padrão; ligado, o site escuta também num IPv4 privado da rede de casa, com o certificado da autoridade local ([ADR 0061](../adr/0061-acesso-pelo-celular-na-rede-local.md)) | — |
