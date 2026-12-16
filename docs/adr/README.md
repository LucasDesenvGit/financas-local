# Registros de decisão de arquitetura (ADRs)

Cada ADR registra **uma** decisão técnica que afeta a forma do sistema: o problema, as alternativas consideradas, o que foi escolhido e o custo dessa escolha. O objetivo é que quem chegar depois (inclusive o Claude Code) entenda **por que** o código é como é antes de mudar.

## Quando escrever uma ADR

Só para decisão difícil de desfazer ou com alternativas de peso:

- **dependência ou integração externa** (biblioteca, API, domínio de saída de rede novo);
- **segurança:** login, segredos, CSP, exposição de rede, permissões;
- **banco** além da tabela ou coluna rotineira (motor, estratégia de esquema, forma de guardar um tipo de dado);
- **infraestrutura ou publicação:** CI, instalação, serviço do sistema.

O resto (padrão de código, tela, endpoint, detalhe de uma decisão que já existe) vira uma linha no [docs/ARQUITETURA.md](../ARQUITETURA.md) ou no guia do assunto.

## Como escrever

1. Copie [0000-modelo.md](0000-modelo.md) para `NNNN-titulo-em-kebab-case.md`, com o próximo número livre.
2. Contexto, alternativas, decisão e consequências, **com as negativas**, até ~1,5 mil palavras.
3. Uma linha no índice, no assunto certo.
4. No mesmo pull request da mudança.

## Ciclo de vida

- **Proposta:** em discussão (pull request aberto). **Aceita:** vale para o código atual.
- **Mesma decisão, novo detalhe:** edite o texto. Ele diz o que vale hoje, sem seção "Atualização de <data>"; a história fica no git e no PR.
- **A decisão mudou:** ADR nova. A antiga **sai da pasta** e fica uma linha em "Números que saíram", com o link para o texto num commit fixo do GitHub. O mesmo vale para a descontinuada e a juntada a outra. O número nunca é reusado.

As ADRs mais antigas foram escritas depois das decisões, a partir do código e dos pull requests; o que não estava registrado está marcado como *inferido*.

## Índice

### Registro e documentação

- [0001](0001-registrar-decisoes-em-adrs.md) Decisões registradas em ADRs
- [0055](0055-documentacao-de-arquitetura-em-diagramas-mermaid.md) Arquitetura em diagramas Mermaid

### Back-end e banco

- [0049](0049-back-end-em-go-trocado-aos-poucos-atras-do-dotnet.md) Back-end em Go
- [0056](0056-arquitetura-do-codigo-go-camadas-por-assunto-e-ddd-estrategico.md) Código Go em camadas por assunto
- [0002](0002-sqlite-e-kestrel-no-lugar-de-sql-server-e-iis.md) SQLite no lugar do SQL Server
- [0003](0003-esquema-por-scripts-sql-idempotentes.md) Esquema por scripts SQL idempotentes
- [0074](0074-consultas-escritas-a-mao-sem-o-sqlc.md) Consultas escritas à mão, sem o sqlc
- [0015](0015-parametros-do-sistema-no-banco-editaveis-pelo-site.md) Parâmetros do sistema no banco
- [0022](0022-erros-do-sistema-gravados-no-banco.md) Erros do sistema gravados no banco
- [0064](0064-modulos-compilados-no-executavel-e-ligados-no-banco.md) Módulos compilados no executável, ligados no banco

### Open Finance e cotações

- [0006](0006-cliente-http-proprio-para-a-pluggy.md) Cliente HTTP próprio para a Pluggy
- [0019](0019-status-da-sincronizacao-por-consulta-periodica.md) Status da sincronização por consulta periódica
- [0014](0014-emprestimos-e-financiamentos-pelo-open-finance.md) Empréstimos e financiamentos pelo Open Finance
- [0045](0045-historico-de-saldo-dos-investimentos-do-open-finance.md) Histórico de saldo dos investimentos, um por dia
- [0007](0007-cotacao-de-cambio-pela-ptax-do-banco-central.md) Câmbio pela PTAX, guardado para uso offline
- [0008](0008-moeda-estrangeira-somente-em-investimentos.md) Moeda estrangeira só em investimentos
- [0072](0072-cotacoes-de-acoes-e-fiis-so-pelo-yahoo-sem-a-brapi.md) Ações e FIIs só pelo Yahoo Finance
- [0073](0073-cotacao-de-criptomoedas-pela-binance.md) Criptomoedas pela Binance
- [0067](0067-noticias-g1-bbc-e-tabnews-so-com-o-modulo-ligado.md) Notícias só com o módulo ligado

### Lançamentos e contas

- [0025](0025-tipo-de-lancamento-pelo-open-finance-e-descricao.md) Tipo de lançamento pelo Open Finance
- [0030](0030-regras-de-descricao-em-tabela-propria.md) Regras de descrição em tabela própria
- [0031](0031-transferencia-fora-dos-relatorios-so-entre-contas-suas.md) Transferência fora dos relatórios só entre contas suas
- [0036](0036-receita-e-despesa-pelo-tipo-estorno-abate-gasto.md) Receita e despesa pelo tipo; estorno abate o gasto
- [0042](0042-contas-fora-do-saldo-continuam-nos-relatorios.md) Contas fora do saldo continuam nos relatórios
- [0023](0023-edicao-em-massa-no-modo-edicao-de-transacoes.md) Edição de categorias em massa
- [0024](0024-banco-de-cada-conta-com-selo-local.md) Banco de cada conta, com selo desenhado no site
- [0043](0043-assinaturas-e-recorrentes-em-contas-a-pagar.md) Assinaturas e recorrentes em Contas a pagar

### Patrimônio e planejamento

- [0037](0037-reservas-pelo-valor-do-open-finance.md) Reservas pelo Open Finance e pelo extrato
- [0063](0063-gasto-pago-direto-de-um-cofrinho.md) Gasto pago direto de um cofrinho
- [0044](0044-conferencia-de-investimentos.md) Conferência de investimentos
- [0035](0035-plano-das-metas-pelo-caixa-calculado-na-tela.md) Plano das metas pelo caixa do mês

### Trabalho

- [0065](0065-trabalho-emprego-salario-com-vigencia-e-tabelas-oficiais.md) Emprego, salário e tabelas oficiais
- [0066](0066-fgts-fora-do-patrimonio-estimado-no-trabalho.md) FGTS fora do patrimônio
- [0068](0068-holerite-em-pdf-lido-no-go-com-ledongthuc-pdf.md) Holerite em PDF lido no Go

### Front-end

- [0004](0004-front-end-publicado-no-wwwroot-da-api.md) Front-end na mesma origem da API
- [0034](0034-sem-sri-no-build-do-front-end.md) Build sem SRI, CSP sem script inline
- [0058](0058-pastas-do-front-end-por-grupo-do-menu-e-por-assunto.md) Pastas por grupo do menu e por assunto
- [0059](0059-paginas-grandes-divididas-em-tela-apresentacao-e-funcoes-puras.md) Páginas grandes divididas em tela, apresentação e funções puras
- [0017](0017-preferencias-de-exibicao-no-navegador.md) Preferências de exibição no navegador
- [0018](0018-estado-da-tela-na-url-e-detalhe-por-navegacao.md) Estado da tela na URL
- [0016](0016-icones-do-lucide-empacotados-no-build.md) Ícones do Lucide no build
- [0020](0020-glossario-unico-com-balao-na-top-layer.md) Glossário único, com balão na top layer
- [0021](0021-componentes-padrao-para-graficos-e-telas-densas.md) Gráficos e telas densas
- [0032](0032-controles-padrao-interruptor-e-campo-de-valor.md) Controles padrão
- [0057](0057-confirmacao-pelo-modal-do-site-e-nao-pelo-confirm.md) Confirmação pelo modal do site
- [0046](0046-menu-lateral-em-grupos-que-abrem-e-fecham.md) Menu lateral em grupos (sanfona)
- [0071](0071-manual-do-site.md) Manual do site

### Testes e CI

- [0013](0013-testes-do-front-end-com-jest.md) Testes do front-end com Jest
- [0041](0041-testes-no-navegador-com-playwright.md) Testes no navegador com Playwright
- [0051](0051-testes-do-back-end-em-go-cada-regra-com-teste.md) Testes do back-end em Go
- [0047](0047-ci-paralela-so-testes-afetados-no-pr.md) CI em jobs paralelos, com o check build
- [0054](0054-analise-de-seguranca-do-codigo-com-o-codeql.md) Segurança do código com o CodeQL

### Instalação, versão e gerenciador

- [0011](0011-ferramentas-de-instalacao-portateis-sem-python.md) Ferramentas de instalação portáteis, sem Python
- [0012](0012-instalador-do-windows-em-powershell.md) Instalador do Windows em PowerShell
- [0029](0029-instalador-msi-com-wix-gerado-pela-ci.md) Instalador .msi com WiX, gerado pela CI
- [0050](0050-msi-gerado-no-merge-e-nao-no-pr.md) O .msi é gerado no merge, não no PR
- [0070](0070-versao-calculada-no-build-e-changelog-um-arquivo-por-pr.md) Versão calculada no build e changelog.d
- [0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md) Gerenciador em Go com o Wails
- [0040](0040-atualizar-pelo-develop-so-na-instalacao-de-desenvolvimento.md) Atualizar pelo develop na instalação de desenvolvimento
- [0053](0053-receber-versoes-de-desenvolvimento-por-escolha.md) Versões de desenvolvimento por escolha
- [0075](0075-configuracao-inicial-so-com-o-segredo-do-gerenciador.md) Configuração inicial só com o segredo do gerenciador

### Acesso pelo celular

- [0061](0061-acesso-pelo-celular-na-rede-local.md) Acesso pelo celular na rede de casa
- [0062](0062-qr-code-do-acesso-pelo-celular-desenhado-no-site.md) QR code desenhado no site

### Em discussão

- [0060](0060-cdbs-e-caixinhas-com-rendimento-e-a-regra-caixinha-x-reserva.md) CDBs e caixinhas numa aba própria (#338, proposta)
- [0069](0069-ocr-do-holerite-escaneado-ou-foto.md) OCR do holerite escaneado (#229, proposta)
- [0076](0076-roteiro-de-primeiro-uso-componente-proprio-e-ja-visto-no-navegador.md) Roteiro de primeiro uso das telas (#194, proposta)

## Números que saíram

O número não é reusado; o link abre o texto como estava.

- 0005 · substituída pela [0049](0049-back-end-em-go-trocado-aos-poucos-atras-do-dotnet.md) · [texto antigo](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0005-segredos-criptografados-com-data-protection.md)
- 0009 · juntada à [0008](0008-moeda-estrangeira-somente-em-investimentos.md) · [texto antigo](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0009-ativos-no-exterior-na-carteira-manual.md)
- 0010 · substituída pela [0037](0037-reservas-pelo-valor-do-open-finance.md) · [texto antigo](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0010-reservas-estimadas-pelo-extrato.md)
- 0026 · juntada à [0071](0071-manual-do-site.md) · [texto antigo](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0026-manual-do-site-como-dados-no-front-end.md)
- 0027 · juntada à [0044](0044-conferencia-de-investimentos.md) · [texto antigo](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0027-conferencia-de-investimentos-com-previa-e-desfazer.md)
- 0028 · substituída pela [0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md) · [texto antigo](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0028-gerenciador-do-windows-e-atualizacao-pelo-github.md)
- 0033 · substituída pela [0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md) · [texto antigo](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0033-gerenciador-no-linux-com-avalonia.md)
- 0038 · juntada à [0037](0037-reservas-pelo-valor-do-open-finance.md) · [texto antigo](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0038-meli-dolar-como-reserva-em-dolar.md)
- 0039 · substituída pela [0070](0070-versao-calculada-no-build-e-changelog-um-arquivo-por-pr.md) · [texto antigo](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0039-versao-sobe-a-cada-pr-pelo-tipo-do-commit.md)
- 0048 · substituída pela [0073](0073-cotacao-de-criptomoedas-pela-binance.md) · [texto antigo](https://github.com/LucasDesenvGit/financas-local/blob/2a65722d89561cbb8752df1b8869235b1bdb452e/docs/adr/0048-cotacao-de-criptomoedas-pelo-mercado-bitcoin.md)
