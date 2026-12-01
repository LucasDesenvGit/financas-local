# 0070. Versão calculada no build pelos merges do develop, e o CHANGELOG com um arquivo por PR

- **Status:** Aceita (aval de Felipe em 16/11/2026, na #721)
- **Data:** 2026-11-16 (issue #721)
- **Relacionadas:** substitui a 0039 (a versão subia em cada PR); [0053](0053-receber-versoes-de-desenvolvimento-por-escolha.md) (o gerenciador só oferece versão maior); [0050](0050-msi-gerado-no-merge-e-nao-no-pr.md) (o `.msi` só no merge e na tag); [0029](0029-instalador-msi-com-wix-gerado-pela-ci.md) (o `.msi` na CI); [0011](0011-ferramentas-de-instalacao-portateis-sem-python.md) (sem Python na instalação); [0003](0003-esquema-por-scripts-sql-idempotentes.md) (o esquema só acrescenta)

## Contexto

Cada merge no `develop` gera uma versão de desenvolvimento com `.msi` próprio, e o gerenciador oferece a versão nova a quem tem o site instalado. Por isso:

- **o número precisa subir a cada merge** e dizer o tamanho da mudança: o gerenciador só oferece versão maior que a que roda ([0053](0053-receber-versoes-de-desenvolvimento-por-escolha.md));
- **cada entrada do CHANGELOG precisa ficar sob a versão em que entrou:** o `notas.sh` monta as notas dos Releases, e o "O que mudou" do gerenciador mostra as seções `### X.Y.Z — ` mais novas que a versão instalada;
- **número e CHANGELOG gravados pelo próprio PR conflitam:** todos os PRs mexem nas mesmas linhas, e com vários PRs abertos cada merge deixava os outros em conflito;
- **os merges guardam o tipo:** todo PR entra por merge commit, com o título (`feat(web): …`) no corpo, então o git sozinho diz o tipo de cada merge.

## Alternativas consideradas

### Número da versão

- **O PR sobe o número no `Directory.Build.props`** (a 0039). Prós: o número aparece no PR. Contras: o conflito a cada merge.
- **Um job do `develop` grava a versão depois do merge.** Contras: o commit feito com o `GITHUB_TOKEN` não dispara workflows ([documentação do GitHub](https://docs.github.com/en/actions/concepts/security/github_token#when-github_token-triggers-workflow-runs)), então o push esbarraria no check obrigatório e pediria um token que passa por cima da proteção (*inferido*); dois merges seguidos disputam o mesmo push; o `.msi` do merge sairia com o número antigo.
- **Última tag mais a contagem de merges** (`git describe`). Contras: o número deixa de dizer se entrou funcionalidade.
- **Base mais o tipo de cada merge, calculado no build:** escolhida. O mesmo commit dá o mesmo número em qualquer máquina, nenhum PR mexe no número, e o número continua dizendo o tamanho da mudança.

### CHANGELOG

- **Uma seção "Não lançado" única.** Contras: dois PRs que acrescentam uma linha no mesmo `### Correções` ainda conflitam, e as entradas perdem o número, então o gerenciador não sabe o que é mais novo que a versão instalada.
- **A mesma seção com `merge=union` no `.gitattributes`.** Contras: no GitHub não vale, segundo os relatos ([discussão #9288](https://github.com/orgs/community/discussions/9288), *não confirmado*).
- **Um arquivo por PR em `changelog.d/`, juntado na publicação:** escolhida. Arquivos novos com nomes diferentes não conflitam, e o merge que acrescentou o arquivo dá a versão dele.

## Decisão

### O número

**O número é calculado no build** (`src/backend/cmd/versao`, em Go, porque roda no Linux, no Windows sem Python e na CI). Nenhum PR mexe nele, salvo a quebra de verdade.

1. **A base** é a `<VersaoBase>` do `Directory.Build.props`, no último commit da linha principal do `develop` que mudou o **valor** dela (mexer só no comentário não recomeça a conta).
2. **Cada merge depois dela**, na ordem, sobe pelo tipo do título (no corpo do merge commit; num squash, no assunto, que termina em `(#N)`). Commit direto, como o `chore: versão X.Y.Z` da publicação, não sobe.

   | Tipo | Sobe | Exemplo |
   |---|---|---|
   | `feat` (inclusive `feat(banco)!` que só acrescenta tabela ou coluna) | o número do meio, zerando o último | 2.2.0 → 2.3.0 |
   | `fix`, `docs`, `build`, `ci`, `refactor`, `perf`, `test`, `chore`, `style`, ou título fora do padrão | o último | 2.2.0 → 2.2.1 |
   | Quebra de verdade (o usuário precisa fazer algo à mão, ou não dá para voltar à versão anterior) | o PR muda a `<VersaoBase>` para `X+1.0.0`, **depois de perguntar ao usuário** | 2.2.0 → 3.0.0 |

   O `!` do `feat(banco)!` marca esquema novo, mas não sobe o primeiro número: o esquema só acrescenta ([0003](0003-esquema-por-scripts-sql-idempotentes.md)), e a versão anterior continua abrindo o banco.
3. **Não sobem** os merges que trazem a `main` ou uma `release/*` de volta: o conteúdo já foi contado.
4. **O rótulo** é `X.Y.Z-dev.<execução>` fora da tag e `X.Y.Z` na tag. Na tag, o número conferido é o do commit da release (o segundo pai do merge na `main`).
5. **Sem o histórico do git** (cópia `.zip`, clone raso, sem `git`), o número é a base com o sufixo `-sem-git`.

### O CHANGELOG

**A entrada vai num arquivo próprio em `changelog.d/`**, obrigatório em `feat` e `fix` (o que muda para quem usa); as outras PRs entram nas notas pelo título. Na publicação, o mesmo programa junta a pasta numa seção por versão publicada do `CHANGELOG.md`.

## Consequências

- **Positivas:**
  - acaba o conflito de versão e de CHANGELOG entre PRs paralelos, inclusive no botão de merge do GitHub;
  - o PR do Dependabot ganha número como qualquer outro (o `build(deps)` sobe o último);
  - sai o check "versão subiu" e os scripts dele, trocados por um programa com teste; em cada PR, só o título no tipo certo e, em `feat` e `fix`, um arquivo em `changelog.d/`;
  - o gerenciador continua com uma versão por merge, e as notas mantêm o formato.
- **Negativas:**
  - **o número depende do histórico do git:** todo build precisa do clone inteiro (`fetch-depth: 0` na CI) e do `git` instalado; a cópia `.zip` sai com a base e o `-sem-git`. Reescrever a linha principal do `develop` (um force push) muda os números;
  - **o título do PR decide o número, sem conferência:** um `fix` que era `feat` sai com o número errado; trocar o título antes do merge resolve, depois só a base;
  - **o formato do merge commit vira contrato:** se o repositório trocar a mensagem padrão do merge, ou passar a usar só squash, o cálculo precisa acompanhar. O teste cobre os dois formatos de hoje;
  - **o PR não sabe o número que vai ganhar**, e a entrada em `changelog.d/` não tem número até o merge;
  - **o `CHANGELOG.md` do `develop` não mostra o que ainda não saiu:** isso fica em `changelog.d/` e nas notas do pré-lançamento "desenvolvimento";
  - **uma seção por versão publicada** (*inferido*): quem estava numa versão de desenvolvimento e instala a publicada vê, no "O que mudou", também o que já tinha;
  - o `go run` do cálculo soma alguns segundos aos scripts de instalação (*inferido*).
- **Na prática:** no PR, o título no tipo certo e, em `feat` e `fix`, um arquivo em `changelog.d/`; não mexer no `Directory.Build.props`, salvo a quebra de verdade. A versão de um commit: `go run ./cmd/versao` em `src/backend` (`-ref <commit>` para outro). O passo a passo está no [`CONTRIBUINDO.md`](../../CONTRIBUINDO.md#versão-e-changelog) ("Versão e CHANGELOG" e "Publicar uma versão") e no [`changelog.d/LEIA-ME.md`](../../changelog.d/LEIA-ME.md).
