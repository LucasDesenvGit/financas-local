# 0003. Esquema do banco por scripts SQL idempotentes, sem migrations

- **Status:** Aceita
- **Data:** 2026-10-15
- **Relacionadas:** [0002](0002-sqlite-e-kestrel-no-lugar-de-sql-server-e-iis.md) (SQLite), [0049](0049-back-end-em-go-trocado-aos-poucos-atras-do-dotnet.md) (Go)

## Contexto

O banco é criado e atualizado na máquina de quem usa, pelos scripts de instalação ou pelo `.msi`, por alguém que não conhece ferramenta de migração. O mesmo caminho precisa criar um banco novo e atualizar um existente, podendo rodar de novo sem perder dados.

*Inferido:* a escolha também mantém o esquema legível e revisável em SQL puro no pull request.

## Alternativas consideradas

- **Migrations geradas a partir do modelo** (as do EF Core, na época do .NET): guardam o histórico, mas pedem a ferramenta ou código de migração na subida, e no SQLite recriam tabelas em várias alterações.
- **Ferramenta de versionamento de esquema (DbUp, Flyway, goose):** histórico explícito, mas mais uma dependência para um banco de um usuário.
- **Scripts SQL idempotentes:** `CREATE TABLE/INDEX IF NOT EXISTS` em `banco/01-estrutura.sql`, dados iniciais em `banco/02-dados-iniciais.sql` e tabelas oficiais em `banco/03-tabelas-oficiais.sql`.

## Decisão

Não usamos migrations. O esquema vive em scripts SQL idempotentes, embutidos no executável do Go, que os aplica:

- **Ao iniciar o site:** `PRAGMA user_version` guarda um número tirado do conteúdo da estrutura e das colunas novas. Igual, não faz nada. Diferente, copia o banco em `dados/backups` (`FinancasLocal-antes-atualizacao-*.db`, guarda as 5 mais recentes) e aplica tudo numa transação. O `02` só entra no banco novo (rodá-lo de novo recriaria categorias apagadas); o `03` (tabelas do INSS e do IRRF, [0065](0065-trabalho-emprego-salario-com-vigencia-e-tabelas-oficiais.md)) entra a cada partida, fora da assinatura: uma vigência nova não gera cópia.
- **Pelos scripts de instalação:** o `2-criar-banco.sh` e o `instalar-windows.ps1` chamam `financas-go aplicar-esquema -banco <caminho>`, que aplica o esquema e depois os dados iniciais, também em banco existente. Rodar os dois caminhos não atrapalha, porque tudo é idempotente.
- **Coluna nova em tabela existente** não é idempotente em SQL puro no SQLite: a checagem fica no Go (`esquema.ColunasNovas` e `AplicarEsquema`, via `PRAGMA table_info`).

## Consequências

- **Positivas:** um caminho só para criar e atualizar; pode rodar quantas vezes for preciso; o esquema se lê direto em SQL; o `.msi` não precisa de `sqlite3` nem de bash.
- **Negativas:**
  - não há histórico de qual versão do esquema cada banco tem: o `user_version` diz só "mesmos scripts da última vez";
  - um erro de SQL nos scripts impede o site de subir, com o erro no log (melhor que atender com o esquema pela metade);
  - consulta e esquema podem divergir sem erro de compilação: aparece na execução e nos testes com o banco real.
- **Na prática:** toda mudança de estrutura atualiza `banco/01-estrutura.sql` (e `ColunasNovas`, se for coluna nova), roda `go generate ./...` em `src/backend` e `scripts/ci/banco/verificar-sql.py` e usa `feat(banco)!:` no commit. Passo a passo em [BANCO-DE-DADOS.md](../BANCO-DE-DADOS.md).
