# Banco de dados

O banco é **SQLite**, num arquivo local (`dados/sql/FinancasLocal.db`), criado automaticamente na primeira conexão. O projeto **não usa migrations**: a estrutura completa vive em scripts SQL idempotentes, que podem ser executados quantas vezes for preciso:

| Arquivo | Conteúdo |
|---|---|
| `banco/01-estrutura.sql` | Tabelas, índices e restrições, todos com `CREATE TABLE/INDEX IF NOT EXISTS`. |
| `banco/02-dados-iniciais.sql` | Categorias padrão, configurações e regras de categorização iniciais (só em banco novo). |
| `banco/03-tabelas-oficiais.sql` | Tabelas do INSS e do IRRF por vigência, com a fonte. Idempotente e aplicado a cada partida do site, também em banco existente: é como a tabela de um ano novo chega a todos. Vigência nova entra aqui, não no 02. |

Quem aplica os dois é o executável do Go (`src/backend/internal/plataforma/banco/esquema_banco.go`, com os scripts e a lista de colunas novas embutidos nele; os dados iniciais, no site, só no banco novo; o subcomando dos scripts os aplica sempre, também em banco existente): o site, ao iniciar (`-aplicar-esquema`), e os scripts de instalação, que chamam `financas-go aplicar-esquema -banco <caminho>` na etapa 2 (#723; ali o Go roda do código, com `go run`, porque a publicação é a etapa 3), com cópia em `dados/backups` antes de mudar um banco existente ([ADR 0003](adr/0003-esquema-por-scripts-sql-idempotentes.md)). Não há mais script de permissões: o acesso ao banco é a permissão de arquivo do sistema sobre `dados/`.

O `01-estrutura.sql` é uma baseline limpa da troca SQL Server → SQLite: as colunas que antes chegavam por `ALTER TABLE` incremental (blocos `v4`–`v7`) já nascem dentro do `CREATE TABLE`.

## O modelo em diagramas

Um diagrama por assunto, com as chaves primárias e estrangeiras. A seta diz a coluna e o que acontece ao apagar a linha referenciada: `CASCADE` apaga junto, `SET NULL` deixa a coluna vazia e `bloqueia` recusa. Tabela de outro assunto aparece sem colunas, só para mostrar a ligação.

O que o SQL não mostra:
- **Dinheiro em `TEXT`**, no formato do EF Core (`-5000.0`). Por isso, somar e comparar valores é feito no código, nunca no SQL.
- **Datas e horas em `TEXT`:** data de negócio no fuso de Brasília (`2026-10-15`); carimbo em UTC (`2026-10-15 22:55:31.3481471`).
- **GUID em maiúsculas**, e `bool` e `enum` em `INTEGER`.
- **Ligações sem chave estrangeira:** `Conta.ContaVinculadaId`, `Transacao.RegraDescricaoId`, `Transacao.PluggyCategoriaId` (para `CategoriaPluggy`), `CategoriaPluggy.PaiPluggyId`, `OperacaoAtivo.TransacaoId`, `HistoricoInvestimento.ConexaoBancariaId` e `HistoricoInvestimento.PluggyInvestmentId` (para `Investimento`, de propósito: o histórico do investimento resgatado fica) apontam para outra tabela, mas o banco não confere. Quem apaga a linha de cima cuida delas no código.

<!-- diagramas-do-banco: início (gerado por scripts/dev/gerar-diagrama-banco.py) -->

### Segurança

```mermaid
erDiagram
    Usuario {
        INTEGER Id PK
    }
    AuditoriaAcesso {
        INTEGER Id PK
    }
    Configuracao {
        TEXT Chave PK
    }
```

### Open Finance

```mermaid
erDiagram
    ConexaoBancaria {
        INTEGER Id PK
    }
    SincronizacaoLog {
        INTEGER Id PK
        INTEGER ConexaoBancariaId FK
    }
    CategoriaPluggy {
        TEXT PluggyCategoriaId PK
        INTEGER CategoriaId FK
    }
    ConexaoBancaria |o--o{ SincronizacaoLog : "ConexaoBancariaId: SET NULL"
    Categoria |o--o{ CategoriaPluggy : "CategoriaId: SET NULL"
```

### Financeiro

```mermaid
erDiagram
    Conta {
        INTEGER Id PK
        INTEGER ConexaoBancariaId FK
    }
    FaturaCartao {
        INTEGER Id PK
        INTEGER ContaId FK
    }
    Transacao {
        INTEGER Id PK
        INTEGER ContaId FK
        INTEGER CategoriaId FK
        INTEGER FaturaCartaoId FK
    }
    Categoria {
        INTEGER Id PK
        INTEGER CategoriaPaiId FK
    }
    RegraCategorizacao {
        INTEGER Id PK
        INTEGER CategoriaId FK
    }
    RegraDescricao {
        INTEGER Id PK
    }
    ConexaoBancaria |o--o{ Conta : "ConexaoBancariaId: CASCADE"
    Conta ||--o{ FaturaCartao : "ContaId: CASCADE"
    Conta ||--o{ Transacao : "ContaId: CASCADE"
    Categoria |o--o{ Transacao : "CategoriaId: SET NULL"
    FaturaCartao |o--o{ Transacao : "FaturaCartaoId: bloqueia"
    Categoria |o--o{ Categoria : "CategoriaPaiId: bloqueia"
    Categoria ||--o{ RegraCategorizacao : "CategoriaId: CASCADE"
```

### Planejamento

```mermaid
erDiagram
    Orcamento {
        INTEGER Id PK
        INTEGER CategoriaId FK
    }
    Meta {
        INTEGER Id PK
        INTEGER ContaId FK
    }
    MetaAporte {
        INTEGER Id PK
        INTEGER MetaId FK
    }
    ContaAgendada {
        INTEGER Id PK
        INTEGER CategoriaId FK
        INTEGER ContaId FK
    }
    PagamentoCofrinho {
        INTEGER Id PK
        INTEGER ContaAgendadaId FK
        INTEGER TransacaoId FK
    }
    Categoria ||--o{ Orcamento : "CategoriaId: CASCADE"
    Conta |o--o{ Meta : "ContaId: SET NULL"
    Meta ||--o{ MetaAporte : "MetaId: CASCADE"
    Categoria |o--o{ ContaAgendada : "CategoriaId: SET NULL"
    Conta |o--o{ ContaAgendada : "ContaId: SET NULL"
    ContaAgendada ||--o{ PagamentoCofrinho : "ContaAgendadaId: CASCADE"
    Transacao |o--o{ PagamentoCofrinho : "TransacaoId: SET NULL"
```

### Investimentos

```mermaid
erDiagram
    Investimento {
        INTEGER Id PK
        INTEGER ConexaoBancariaId FK
    }
    HistoricoInvestimento {
        INTEGER Id PK
    }
    Ativo {
        INTEGER Id PK
    }
    OperacaoAtivo {
        INTEGER Id PK
        INTEGER AtivoId FK
    }
    ProventoAtivo {
        INTEGER Id PK
        INTEGER AtivoId FK
    }
    PrecoMensalAtivo {
        INTEGER AtivoId PK,FK
        TEXT Mes PK
    }
    Emprestimo {
        INTEGER Id PK
        INTEGER ConexaoBancariaId FK
    }
    PagamentoEmprestimo {
        INTEGER Id PK
        INTEGER EmprestimoId FK
    }
    ReservaConferencia {
        INTEGER Id PK
        INTEGER ContaId FK
    }
    ConexaoBancaria ||--o{ Investimento : "ConexaoBancariaId: CASCADE"
    Ativo ||--o{ OperacaoAtivo : "AtivoId: CASCADE"
    Ativo ||--o{ ProventoAtivo : "AtivoId: CASCADE"
    Ativo ||--o{ PrecoMensalAtivo : "AtivoId: CASCADE"
    ConexaoBancaria ||--o{ Emprestimo : "ConexaoBancariaId: CASCADE"
    Emprestimo ||--o{ PagamentoEmprestimo : "EmprestimoId: CASCADE"
    Conta ||--o{ ReservaConferencia : "ContaId: CASCADE"
```

### Índices e cotações

```mermaid
erDiagram
    TaxaSelicDiaria {
        TEXT Data PK
    }
    IndiceMensal {
        TEXT Codigo PK
        TEXT Mes PK
    }
    CotacaoMoeda {
        TEXT Moeda PK
        TEXT Data PK
    }
    CotacaoCripto {
        TEXT Moeda PK
        TEXT DataHora PK
    }
```

### Sistema

```mermaid
erDiagram
    ErroSistema {
        INTEGER Id PK
    }
```

### Trabalho (módulo)

```mermaid
erDiagram
    Emprego {
        INTEGER Id PK
        INTEGER ContaId FK
    }
    SalarioVigencia {
        INTEGER Id PK
        INTEGER EmpregoId FK
    }
    InssVigencia {
        TEXT Inicio PK
    }
    InssFaixa {
        TEXT Inicio PK,FK
        INTEGER Ordem PK
    }
    IrrfVigencia {
        TEXT Inicio PK
    }
    IrrfFaixa {
        TEXT Inicio PK,FK
        INTEGER Ordem PK
    }
    Holerite {
        INTEGER Id PK
        INTEGER EmpregoId FK
    }
    HoleriteLancamento {
        INTEGER Id PK
        INTEGER HoleriteId FK
    }
    DecimoTerceiro {
        INTEGER EmpregoId PK,FK
        INTEGER Ano PK
    }
    FeriasFaltas {
        INTEGER EmpregoId PK,FK
        TEXT PeriodoInicio PK
    }
    FeriasAgendamento {
        INTEGER Id PK
        INTEGER EmpregoId FK
    }
    FgtsLancamento {
        INTEGER Id PK
        INTEGER EmpregoId FK
    }
    HoleriteRecebimento {
        INTEGER Id PK
        INTEGER HoleriteId FK
        INTEGER TransacaoId FK
    }
    Rescisao {
        INTEGER EmpregoId PK,FK
    }
    HoleriteRubricaEscolha {
        INTEGER Id PK
        INTEGER EmpregoId FK
    }
    FeriadoLocal {
        INTEGER Id PK
    }
    Conta |o--o{ Emprego : "ContaId: SET NULL"
    Emprego ||--o{ SalarioVigencia : "EmpregoId: CASCADE"
    InssVigencia ||--o{ InssFaixa : "Inicio: CASCADE"
    IrrfVigencia ||--o{ IrrfFaixa : "Inicio: CASCADE"
    Emprego ||--o{ Holerite : "EmpregoId: CASCADE"
    Holerite ||--o{ HoleriteLancamento : "HoleriteId: CASCADE"
    Emprego ||--o{ DecimoTerceiro : "EmpregoId: CASCADE"
    Emprego ||--o{ FeriasFaltas : "EmpregoId: CASCADE"
    Emprego ||--o{ FeriasAgendamento : "EmpregoId: CASCADE"
    Emprego ||--o{ FgtsLancamento : "EmpregoId: CASCADE"
    Holerite ||--o{ HoleriteRecebimento : "HoleriteId: CASCADE"
    Transacao |o--o{ HoleriteRecebimento : "TransacaoId: SET NULL"
    Emprego ||--o{ Rescisao : "EmpregoId: CASCADE"
    Emprego ||--o{ HoleriteRubricaEscolha : "EmpregoId: CASCADE"
```

### Notícias (módulo)

```mermaid
erDiagram
    Noticia {
        INTEGER Id PK
    }
    NoticiaFonte {
        TEXT Fonte PK
    }
```

<!-- diagramas-do-banco: fim -->

## Como alterar a estrutura

### Tabela nova

Adicione **no fim** de `01-estrutura.sql`, sempre com `IF NOT EXISTS`:

```sql
/* Assunto: descrição curta. */
CREATE TABLE IF NOT EXISTS NovaTabela
(
    Id      INTEGER NOT NULL CONSTRAINT PK_NovaTabela PRIMARY KEY AUTOINCREMENT,
    Nome    TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS IX_NovaTabela_Nome ON NovaTabela (Nome);
```

### Coluna nova numa tabela existente

O SQLite não tem `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, então essa idempotência fica no Go, não no SQL:

1. Inclua a coluna no `CREATE TABLE` de `01-estrutura.sql` (para quem cria o banco do zero), com a mesma definição do passo 2. Os testes do Go conferem as duas coisas (#367): `TestColunasNovasTambemNoCreateTable` falha se a coluna ficar só na lista, e `TestBancoAntigoAtualizadoFicaIgualAoNovo`, se o banco novo e o antigo atualizado ficarem com tipo, `NOT NULL` ou padrão diferentes.
2. Acrescente uma linha **no fim** de `ColunasNovas`, em `src/backend/internal/plataforma/banco/esquema/colunas_novas.go` (o `AplicarEsquema` só altera se `PRAGMA table_info` não mostra a coluna):

   ```go
   {"Tabela", "NovaColuna", "INTEGER NOT NULL DEFAULT 0"},
   ```

   Coluna `NOT NULL` adicionada a uma tabela com dados precisa de `DEFAULT`. Não mude a ordem nem o texto das linhas que já existem: a lista entra na assinatura do banco (`PRAGMA user_version`), e mudar o que já está faz todo banco antigo ganhar uma cópia de segurança de novo.

   A lista é só essa: o bash, o `instalar-windows.ps1` e o `.msi` não têm cópia nem leem nada ([ADR 0003](adr/0003-esquema-por-scripts-sql-idempotentes.md), [ADR 0012](adr/0012-instalador-do-windows-em-powershell.md)).

### Depois de qualquer mudança

1. Em `src/backend`, rode `go generate ./...` e suba o que ele mudar: o site leva uma cópia dos scripts dentro do executável ([ADR 0049](adr/0049-back-end-em-go-trocado-aos-poucos-atras-do-dotnet.md)). O job Go da CI falha se a cópia ficar velha. Consulta nova vai no pacote do assunto, escrita à mão e sempre parametrizada ([ADR 0074](adr/0074-consultas-escritas-a-mao-sem-o-sqlc.md)).
2. Rode `scripts/geral/2-criar-banco.sh` (chama o Go) e depois `scripts/geral/3-publicar-atualizar.sh`.
3. Rode `python3 scripts/ci/banco/verificar-sql.py` (o CI também aplica os scripts num banco descartável).
4. Tabela nova: entra em `ASSUNTOS` no `scripts/dev/gerar-diagrama-banco.py`. Rode `python3 scripts/dev/gerar-diagrama-banco.py` e suba os diagramas desta página (a CI confere com `--conferir`).
5. No commit, use `feat(banco)!:` para marcar que a estrutura mudou. Quem atualiza não precisa fazer nada: o site aplica o esquema ao iniciar ([ADR 0003](adr/0003-esquema-por-scripts-sql-idempotentes.md)).

**Tabela que mudou antes do merge:** o `CREATE TABLE IF NOT EXISTS` não altera uma tabela que já existe. Quem rodou em desenvolvimento um commit intermediário de um PR fica com a versão antiga dela, e o site falha com "no such column". Caso conhecido: a `HoleriteRecebimento` de um commit antigo da #703 (#751). Sem dado de produção, basta apagar a tabela no banco de desenvolvimento (`DROP TABLE "HoleriteRecebimento";`) e reiniciar o site, que a cria de novo.

Regras:
- Nunca apague ou renomeie colunas em uso sem um bloco de transição.
- Nada de sintaxe do SQL Server (`GO`, `dbo.`, `[...]`, `IDENTITY`, `N'...'`, `OBJECT_ID`, `COL_LENGTH`): o `verificar-sql.py` recusa.
- Restrições e índices com nome explícito: `PK_`, `FK_`, `UQ_`, `CK_`, `DF_` (valor padrão), `IX_` (índice) e `UX_` (índice único, inclusive o parcial, com `WHERE`).
- Decimais e datas são gravados como `TEXT`, no formato que o EF Core usava (`internal/plataforma/tipos`), para os bancos que já existem continuarem os mesmos.
- Chaves estrangeiras só valem com `PRAGMA foreign_keys = ON`, que o `banco.Abrir` liga em toda conexão — não desligue isso, senão os `ON DELETE CASCADE/SET NULL` deixam de valer.
