# Registros de decisão de arquitetura (ADRs)

Cada ADR registra **uma** decisão técnica que afeta a forma do sistema: o problema, as alternativas consideradas, o que foi escolhido e o custo dessa escolha. O objetivo é que quem chegar depois (inclusive o Claude Code) entenda **por que** o código é como é antes de mudar.

## Quando escrever uma ADR

Escreva (ou atualize) uma ADR quando a mudança:

- adiciona ou troca uma **dependência, biblioteca ou integração externa** (nova API, novo domínio de saída de rede);
- muda o **banco** além de uma tabela/coluna rotineira (motor, estratégia de esquema, cache, forma de guardar um tipo de dado);
- muda **segurança**: autenticação, segredos, CSP, exposição de rede, permissões;
- muda **infraestrutura** ou publicação: hospedagem, serviço do sistema, scripts, CI;
- estabelece ou quebra um **padrão de código** que vale para o projeto todo (camadas, nomes, forma de chamar a API).

Não precisa de ADR: correção de bug, refatoração local, ajuste visual, nova tela ou endpoint que só segue padrões já registrados.

## Como escrever

1. Copie [0000-modelo.md](0000-modelo.md) para `NNNN-titulo-em-kebab-case.md`, com o próximo número livre.
2. Preencha contexto, alternativas, decisão e consequências — **as consequências negativas são obrigatórias**.
3. Adicione a linha no índice abaixo.
4. Inclua a ADR no mesmo pull request da mudança que ela justifica.

## Ciclo de vida

| Status | Significado |
|---|---|
| Proposta | Em discussão (pull request aberto). |
| Aceita | Vale para o código atual. |

- **Mesma decisão, novo detalhe ou nova consequência:** edite o texto. Ele diz o que vale hoje, sem seção "Atualização de <data>"; a história fica no git e no PR.
- **A decisão mudou:** crie uma ADR nova.
- **Substituída, descontinuada ou juntada a outra:** a ADR sai da pasta. O índice guarda uma linha por número antigo ("0039 · substituída pela 0070", "0040 · juntada à 0070"), com o link para o texto antigo num commit fixo do GitHub. O número nunca é reusado.

As ADRs mais antigas foram escritas depois das decisões, a partir do código e dos pull requests; o que não estava registrado está marcado como *inferido*.

## Índice

| ADR | Título | Status |
|---|---|---|
| [0003](0003-esquema-por-scripts-sql-idempotentes.md) | Esquema do banco por scripts SQL idempotentes | Aceita |
| [0006](0006-cliente-http-proprio-para-a-pluggy.md) | Cliente HTTP próprio para a Pluggy | Aceita |
| [0008](0008-moeda-estrangeira-somente-em-investimentos.md) | Moeda estrangeira só em investimentos e na carteira manual | Aceita |
| [0011](0011-ferramentas-de-instalacao-portateis-sem-python.md) | Ferramentas de instalação portáteis, sem Python | Aceita |
| [0012](0012-instalador-do-windows-em-powershell.md) | Instalador do Windows em PowerShell | Aceita |
| [0014](0014-emprestimos-e-financiamentos-pelo-open-finance.md) | Empréstimos e financiamentos pelo Open Finance | Aceita |
| [0015](0015-parametros-do-sistema-no-banco-editaveis-pelo-site.md) | Parâmetros do sistema no banco, editáveis pelo site | Aceita |
| [0019](0019-status-da-sincronizacao-por-consulta-periodica.md) | Status da sincronização por consulta periódica | Aceita |
| [0022](0022-erros-do-sistema-gravados-no-banco.md) | Erros do sistema gravados no banco | Aceita |
| [0023](0023-edicao-em-massa-no-modo-edicao-de-transacoes.md) | Edição de categorias em massa em Transações | Aceita |
| [0024](0024-banco-de-cada-conta-com-selo-local.md) | Banco de cada conta, com selo desenhado no site | Aceita |
| [0029](0029-instalador-msi-com-wix-gerado-pela-ci.md) | Instalador .msi com WiX, gerado pela CI | Aceita |
| [0032](0032-componentes-padrao-de-ui.md) | Componentes padrão de UI | Aceita |
| [0034](0034-sem-sri-no-build-do-front-end.md) | Build do front-end sem SRI | Aceita |
| [0035](0035-plano-das-metas-pelo-caixa-calculado-na-tela.md) | Plano das metas pelo caixa do mês | Aceita |
| [0036](0036-classificacao-dos-lancamentos.md) | Classificação dos lançamentos | Aceita |
| [0037](0037-reservas-pelo-valor-do-open-finance.md) | Reservas pelo Open Finance e pelo extrato | Aceita |
| [0041](0041-testes-do-front-end-jest-e-playwright.md) | Testes do front-end com Jest e Playwright | Aceita |
| [0042](0042-contas-fora-do-saldo-continuam-nos-relatorios.md) | Contas fora do saldo continuam nos relatórios | Aceita |
| [0043](0043-assinaturas-e-recorrentes-em-contas-a-pagar.md) | Assinaturas e recorrentes em Contas a pagar | Aceita |
| [0044](0044-conferencia-de-investimentos.md) | Conferência de investimentos | Aceita |
| [0045](0045-historico-de-saldo-dos-investimentos-do-open-finance.md) | Histórico de saldo dos investimentos, um por dia | Aceita |
| [0046](0046-menu-lateral-em-grupos-que-abrem-e-fecham.md) | Menu lateral em grupos (sanfona) | Aceita |
| [0049](0049-back-end-em-go-sqlite-e-front-na-mesma-origem.md) | Back-end em Go, SQLite e front-end na mesma origem | Aceita |
| [0050](0050-msi-gerado-no-merge-e-nao-no-pr.md) | O .msi é gerado no merge, não no PR | Aceita |
| [0051](0051-ci-e-testes-do-back-end-em-go.md) | CI e testes do back-end em Go | Aceita |
| [0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md) | Gerenciador em Go com o Wails | Aceita |
| [0055](0055-documentacao-de-arquitetura-em-diagramas-mermaid.md) | Decisões em ADRs e diagramas Mermaid | Aceita |
| [0056](0056-arquitetura-do-codigo-go-camadas-por-assunto-e-ddd-estrategico.md) | Arquitetura do código Go | Aceita |
| [0059](0059-organizacao-e-estado-do-front-end.md) | Organização e estado do front-end | Aceita |
| [0060](0060-cdbs-e-caixinhas-com-rendimento-e-a-regra-caixinha-x-reserva.md) | CDBs e caixinhas numa aba própria (#338) | Proposta |
| [0061](0061-acesso-pelo-celular-na-rede-local.md) | Acesso pelo celular na rede de casa | Aceita |
| [0062](0062-qr-code-do-acesso-pelo-celular-desenhado-no-site.md) | QR code do acesso pelo celular desenhado no site | Aceita |
| [0063](0063-gasto-pago-direto-de-um-cofrinho.md) | Gasto pago direto de um cofrinho | Aceita |
| [0064](0064-modulos-compilados-no-executavel-e-ligados-no-banco.md) | Módulos compilados no executável, ligados no banco | Aceita |
| [0065](0065-trabalho-emprego-salario-com-vigencia-e-tabelas-oficiais.md) | Trabalho: emprego, salário e tabelas oficiais | Aceita |
| [0066](0066-fgts-fora-do-patrimonio-estimado-no-trabalho.md) | FGTS fora do patrimônio | Aceita |
| [0067](0067-noticias-g1-bbc-e-tabnews-so-com-o-modulo-ligado.md) | Notícias só com o módulo ligado | Aceita |
| [0068](0068-holerite-em-pdf-lido-no-go-com-ledongthuc-pdf.md) | Holerite em PDF lido no Go | Aceita |
| [0069](0069-ocr-do-holerite-escaneado-ou-foto.md) | OCR do holerite escaneado (#229) | Proposta |
| [0070](0070-versao-changelog-e-atualizacao.md) | Versão, CHANGELOG e atualização pelo gerenciador | Aceita |
| [0071](0071-manual-do-site.md) | Manual do site | Aceita |
| [0073](0073-fontes-de-cotacao.md) | Fontes de cotação: PTAX, Yahoo e Binance | Aceita |

## Números que saíram da pasta

O número continua reservado; o link abre a ADR como estava antes de sair.

| Nº | Onde está a decisão | Texto antigo |
|---|---|---|
| 0001 | juntada à [0055](0055-documentacao-de-arquitetura-em-diagramas-mermaid.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0001-registrar-decisoes-em-adrs.md) |
| 0002 | juntada à [0049](0049-back-end-em-go-sqlite-e-front-na-mesma-origem.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0002-sqlite-e-kestrel-no-lugar-de-sql-server-e-iis.md) |
| 0004 | juntada à [0049](0049-back-end-em-go-sqlite-e-front-na-mesma-origem.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0004-front-end-publicado-no-wwwroot-da-api.md) |
| 0005 | substituída pela [0049](0049-back-end-em-go-sqlite-e-front-na-mesma-origem.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0005-segredos-criptografados-com-data-protection.md) |
| 0007 | juntada à [0073](0073-fontes-de-cotacao.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0007-cotacao-de-cambio-pela-ptax-do-banco-central.md) |
| 0009 | juntada à [0008](0008-moeda-estrangeira-somente-em-investimentos.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0009-ativos-no-exterior-na-carteira-manual.md) |
| 0010 | substituída pela [0037](0037-reservas-pelo-valor-do-open-finance.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0010-reservas-estimadas-pelo-extrato.md) |
| 0013 | juntada à [0041](0041-testes-do-front-end-jest-e-playwright.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0013-testes-do-front-end-com-jest.md) |
| 0016 | juntada à [0032](0032-componentes-padrao-de-ui.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0016-icones-do-lucide-empacotados-no-build.md) |
| 0017 | juntada à [0059](0059-organizacao-e-estado-do-front-end.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0017-preferencias-de-exibicao-no-navegador.md) |
| 0018 | juntada à [0059](0059-organizacao-e-estado-do-front-end.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0018-estado-da-tela-na-url-e-detalhe-por-navegacao.md) |
| 0020 | juntada à [0032](0032-componentes-padrao-de-ui.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0020-glossario-unico-com-balao-na-top-layer.md) |
| 0021 | juntada à [0032](0032-componentes-padrao-de-ui.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0021-componentes-padrao-para-graficos-e-telas-densas.md) |
| 0025 | juntada à [0036](0036-classificacao-dos-lancamentos.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0025-tipo-de-lancamento-pelo-open-finance-e-descricao.md) |
| 0026 | juntada à [0071](0071-manual-do-site.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0026-manual-do-site-como-dados-no-front-end.md) |
| 0027 | juntada à [0044](0044-conferencia-de-investimentos.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0027-conferencia-de-investimentos-com-previa-e-desfazer.md) |
| 0028 | substituída pela [0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0028-gerenciador-do-windows-e-atualizacao-pelo-github.md) |
| 0030 | juntada à [0036](0036-classificacao-dos-lancamentos.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0030-regras-de-descricao-em-tabela-propria.md) |
| 0031 | juntada à [0036](0036-classificacao-dos-lancamentos.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0031-transferencia-fora-dos-relatorios-so-entre-contas-suas.md) |
| 0033 | substituída pela [0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0033-gerenciador-no-linux-com-avalonia.md) |
| 0038 | juntada à [0037](0037-reservas-pelo-valor-do-open-finance.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0038-meli-dolar-como-reserva-em-dolar.md) |
| 0039 | substituída pela [0070](0070-versao-changelog-e-atualizacao.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0039-versao-sobe-a-cada-pr-pelo-tipo-do-commit.md) |
| 0040 | juntada à [0070](0070-versao-changelog-e-atualizacao.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0040-atualizar-pelo-develop-so-na-instalacao-de-desenvolvimento.md) |
| 0047 | juntada à [0051](0051-ci-e-testes-do-back-end-em-go.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0047-ci-paralela-so-testes-afetados-no-pr.md) |
| 0048 | substituída pela [0073](0073-fontes-de-cotacao.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0048-cotacao-de-criptomoedas-pelo-mercado-bitcoin.md) |
| 0053 | juntada à [0070](0070-versao-changelog-e-atualizacao.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0053-receber-versoes-de-desenvolvimento-por-escolha.md) |
| 0054 | juntada à [0051](0051-ci-e-testes-do-back-end-em-go.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0054-analise-de-seguranca-do-codigo-com-o-codeql.md) |
| 0057 | juntada à [0032](0032-componentes-padrao-de-ui.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0057-confirmacao-pelo-modal-do-site-e-nao-pelo-confirm.md) |
| 0058 | juntada à [0059](0059-organizacao-e-estado-do-front-end.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0058-pastas-do-front-end-por-grupo-do-menu-e-por-assunto.md) |
| 0072 | juntada à [0073](0073-fontes-de-cotacao.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0072-cotacoes-de-acoes-e-fiis-so-pelo-yahoo-sem-a-brapi.md) |
| 0074 | juntada à [0049](0049-back-end-em-go-sqlite-e-front-na-mesma-origem.md) | [texto](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0074-consultas-escritas-a-mao-sem-o-sqlc.md) |
