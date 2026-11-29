# 0070. Versão calculada no build, CHANGELOG por arquivo e atualização pelo gerenciador

- **Status:** Aceita
- **Data:** 2026-11-16 (issue #721; a atualização pelo develop é da #154, e a escolha das versões de desenvolvimento, da #420)
- **Relacionadas:** [0029](0029-instalador-msi-com-wix-gerado-pela-ci.md) (o `.msi` na CI); [0050](0050-msi-gerado-no-merge-e-nao-no-pr.md) (o `.msi` só no merge e na tag); [0052](0052-gerenciador-em-go-com-bandeja-e-pagina-local.md) (gerenciador em Go, atualização pelo GitHub Releases com SHA-256); [0011](0011-ferramentas-de-instalacao-portateis-sem-python.md) (sem Python na instalação); [0003](0003-esquema-por-scripts-sql-idempotentes.md) (o esquema só acrescenta); [0032](0032-componentes-padrao-de-ui.md) (interruptor para o que vale na hora)

## Contexto

Cada merge no `develop` gera uma versão de desenvolvimento com `.msi` próprio, e o gerenciador oferece a versão nova a quem tem o site instalado. Por isso:

- **o número precisa subir a cada merge** e dizer o tamanho da mudança: o gerenciador só oferece versão maior que a que roda;
- **cada entrada do CHANGELOG precisa ficar sob a versão em que entrou:** o `notas.sh` monta as notas dos Releases, e o "O que mudou" do gerenciador mostra as seções `### X.Y.Z — ` mais novas que a versão instalada;
- **número e CHANGELOG gravados pelo próprio PR conflitam:** todos os PRs mexem nas mesmas linhas, e com vários PRs abertos cada merge deixava os outros em conflito;
- **os merges guardam o tipo:** todo PR entra por merge commit, com o título (`feat(web): …`) no corpo, então o git sozinho diz o tipo de cada merge.

Quem desenvolve testa o `develop` instalado, pelo `.msi` de desenvolvimento ou num clone, e não deve precisar de terminal para atualizar; mas código não lançado não deve chegar a quem não pediu (no Windows, o site roda como serviço com privilégio).

## Alternativas consideradas

### Número da versão

- **O PR sobe o número no `Directory.Build.props`.** Prós: o número aparece no PR. Contras: o conflito a cada merge.
- **Um job do `develop` grava a versão depois do merge.** Contras: o push com o `GITHUB_TOKEN` esbarraria no check obrigatório e pediria um token que passa por cima da proteção (*inferido*); dois merges seguidos disputam o mesmo push.
- **Última tag mais a contagem de merges.** Contras: o número deixa de dizer se entrou funcionalidade.
- **Base mais o tipo de cada merge, calculado no build:** escolhida. O mesmo commit dá o mesmo número em qualquer máquina, e nenhum PR mexe no número.

### CHANGELOG

- **Uma seção "Não lançado" única**, com ou sem `merge=union`. Contras: dois PRs que acrescentam uma linha no mesmo lugar ainda conflitam (o `merge=union` não vale no GitHub, segundo os relatos, *não confirmado*), e as entradas perdem o número.
- **Um arquivo por PR em `changelog.d/`, juntado na publicação:** escolhida. Arquivos novos com nomes diferentes não conflitam, e o merge que acrescentou o arquivo dá a versão dele.

### Atualização pelo gerenciador

- **Só o download manual do `.msi` e o terminal.** Contras: quem desenvolve sai do gerenciador a cada merge.
- **Versões de desenvolvimento ligadas para todos.** Contras: leva código não lançado a quem não pediu.
- **Desenvolvimento por escolha (desligado por padrão) no `.msi`, e "Atualizar para a última do develop" só no clone do `develop`:** escolhida.

## Decisão

### O número

**O número é calculado no build** (`src/backend/cmd/versao`, em Go, porque roda no Linux, no Windows sem Python e na CI):

1. **A base** é a `<VersaoBase>` do `Directory.Build.props`, no último commit da linha principal do `develop` que mudou o **valor** dela.
2. **Cada merge depois dela**, na ordem, sobe pelo tipo do título (no corpo do merge commit; num squash, no assunto, que termina em `(#N)`). Commit direto, como o `chore: versão X.Y.Z` da publicação, não sobe.

   | Tipo | Sobe | Exemplo |
   |---|---|---|
   | `feat` (inclusive `feat(banco)!` que só acrescenta tabela ou coluna) | o número do meio, zerando o último | 2.2.0 → 2.3.0 |
   | `fix`, `docs`, `build`, `ci`, `refactor`, `perf`, `test`, `chore`, `style`, ou título fora do padrão | o último | 2.2.0 → 2.2.1 |
   | Quebra de verdade (o usuário precisa fazer algo à mão, ou não dá para voltar à versão anterior) | o PR muda a `<VersaoBase>` para `X+1.0.0`, **depois de perguntar ao usuário** | 2.2.0 → 3.0.0 |

   O `!` do `feat(banco)!` marca esquema novo, mas não sobe o primeiro número: o esquema só acrescenta (0003), e a versão anterior continua abrindo o banco.
3. **Não sobem** os merges que trazem a `main` ou uma `release/*` de volta: o conteúdo já foi contado.
4. **O rótulo** é `X.Y.Z-dev.<execução>` fora da tag e `X.Y.Z` na tag. Na tag, o número conferido é o do commit da release (o segundo pai do merge na `main`).
5. **Sem o histórico do git** (cópia `.zip`, clone raso, sem `git`), o número é a base com o sufixo `-sem-git`.

### O CHANGELOG

**A entrada vai num arquivo próprio em `changelog.d/`**, obrigatório em `feat` e `fix` (o que muda para quem usa); as outras PRs entram nas notas pelo título. Na publicação, o mesmo programa junta a pasta numa seção por versão publicada do `CHANGELOG.md`.

### A atualização pelo gerenciador

| Instalação | O que "Procurar versão nova" faz |
|---|---|
| `.msi`, interruptor "Receber versões de desenvolvimento" ligado | procura no pré-lançamento "desenvolvimento" (`releases/tags/desenvolvimento`) |
| `.msi`, interruptor desligado | procura só no Release mais recente (`releases/latest`) |
| `.msi`, sem escolha gravada | o tipo da versão que está rodando |
| Scripts, num clone na branch `develop` | não procura; oferece **"Atualizar para a última do develop"** |
| Scripts, fora do `develop` ou sem git | não procura; só o comando para atualizar à mão |

- **No `.msi`:** a versão nova tem de ser maior que a que roda (`X.Y.Z`, depois o número da execução), e o instalador só abre se o SHA-256 bater com o `SHA256SUMS.txt` da mesma versão (0052). O interruptor fica em **Mais opções**, com um ⓘ que explica o que são as versões de desenvolvimento e o que acontece ao desligar; a escolha fica no registro do usuário (`HKCU\Software\FinancasLocal\Gerenciador`, `ReceberDesenvolvimento`). É interruptor, e não caixa de marcar, porque vale na próxima procura (0032).
- **No clone:** a instalação é de desenvolvimento quando a pasta tem `.git` e a branch é `develop`. O botão roda `scripts/geral/atualizar.sh` (Linux) ou `scripts/windows/atualizar-windows.ps1` (Windows); a lógica fica nos scripts, que a CI testa e que servem no terminal. Eles:
  - recusam, sem mexer em nada, quando a pasta não é clone, o git não existe, a branch não é `develop`, há alterações locais ou commits locais fora do `develop` do GitHub;
  - só avançam (`git fetch` + `git merge --ff-only`), nunca descartam;
  - saem com 0 (atualizado), 10 (já estava na última), 2 (recusado, com o motivo) ou 1 (erro).
- **No Windows**, o git roda como o usuário (`-SoCodigo`); só a reinstalação pede o UAC, com o gerenciador reaberto com o argumento fixo `--instalar-pelos-scripts`, que calcula a pasta sozinho e não roda o git. **No Linux**, o serviço é do usuário e nada pede senha.
- **O "O que mudou"** do develop vem do próprio clone (`go run ./cmd/versao`); no fim, "Atualizar o gerenciador e reabrir" fecha a janela, roda o `instalar-gerenciador.*` e abre de novo.

## Consequências

- **Positivas:**
  - sem conflito de versão nem de CHANGELOG entre PRs paralelos, inclusive no botão de merge do GitHub; o PR do Dependabot ganha número como qualquer outro;
  - quem testa recebe as versões de desenvolvimento pelo gerenciador, ou atualiza o clone com um clique; quem não pediu não recebe código não lançado.
- **Negativas:**
  - **O número depende do histórico do git:** todo build precisa do clone inteiro (`fetch-depth: 0` na CI) e do `git`. Reescrever a linha principal do `develop` (force push) muda os números. O `go run` do cálculo soma alguns segundos aos scripts (*inferido*).
  - **O título do PR decide o número, sem conferência:** um `fix` que era `feat` sai com o número errado; depois do merge, só a base conserta.
  - **O formato do merge commit vira contrato:** se a mensagem padrão do merge mudar, o cálculo acompanha; o teste cobre os dois formatos de hoje.
  - **O PR não sabe o número que vai ganhar**, e o `CHANGELOG.md` do `develop` não mostra o que ainda não saiu (fica em `changelog.d/` e nas notas do pré-lançamento "desenvolvimento").
  - **Uma seção por versão publicada** (*inferido*): quem estava numa versão de desenvolvimento e instala a publicada vê, no "O que mudou", também o que já tinha.
  - **Quem liga as versões de desenvolvimento recebe código menos testado** (passou nos testes de instalação da CI, 0029, mas não virou versão publicada). Voltar não é imediato: quem está na `2.45.0-dev.5` e desliga só recebe uma publicada maior que a `2.45.0`, porque o Windows não instala `.msi` mais velho por cima. O ⓘ diz as duas coisas.
  - **O clone recebe o `develop` como está no GitHub**, sem o teste do `.msi` que roda depois do merge; aceito por ser só para quem desenvolve.
  - **Mais uma ação com administrador no Windows** (`--instalar-pelos-scripts`), com argumento fixo e pasta calculada pelo gerenciador.
- **Na prática:**
  - não mexer no `Directory.Build.props`, salvo a quebra de verdade; passo a passo no [`CONTRIBUINDO.md`](../../CONTRIBUINDO.md#versão-e-changelog) ("Versão e CHANGELOG" e "Publicar uma versão") e no [`changelog.d/LEIA-ME.md`](../../changelog.d/LEIA-ME.md);
  - `src/gerenciador-go/versao_nova.go` decide onde procurar pela preferência (`preferencias.ReceberDesenvolvimento`); `src/gerenciador-go/develop.go` e `internal/desenvolvimento` cuidam do clone; nenhum domínio novo além de `api.github.com` e `github.com`;
  - os workflows "Teste de instalação no Linux/Windows" rodam o `atualizar.*` no checkout da CI: no PR (fora do `develop`) ele tem de recusar com 2; no push do `develop`, dizer 10; nos dois casos, sem mudar o commit nem os arquivos.
