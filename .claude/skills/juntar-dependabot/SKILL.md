---
name: juntar-dependabot
description: Junta todas as PRs abertas do Dependabot num PR só, por cherry-pick, resolve os conflitos e o que a versão nova quebrar, roda os testes e abre o PR. Só roda quando a pessoa chama /juntar-dependabot.
disable-model-invocation: true
---

# Juntar as PRs do Dependabot

O Dependabot abre uma PR por pacote (`.github/dependabot.yml`), e elas conflitam entre si no `package.json`, no lock e no `go.sum`. Esta skill faz o que o #798 fez à mão: junta todas num PR só, com os ajustes. Ao ser chamada, vai até o PR aberto sem perguntar; **merge, nunca** (só com o "pode" de quem pediu).

## 1. Listar e separar

```bash
gh pr list --author app/dependabot --state open --base develop --json number,title,headRefName,files
```

- Nenhuma aberta: diga isso e pare.
- **GitHub Actions** (a PR só mexe em `.github/`) vai num PR à parte, `ci(deps): ...`: mudança só de CI não vai junto com produto (`CLAUDE.md`, "Git / commits"). As outras vão no `build(deps): ...`. Os passos abaixo valem para os dois.

## 2. Branch

Árvore com mudança não commitada: pare e avise. Senão, guarde a branch atual (para voltar no fim) e:

```bash
git fetch origin develop && git switch -c build/dependabot-AAAA-MM-DD origin/develop   # ci/dependabot-... para o das Actions
```

## 3. Cherry-pick, uma PR por vez, da menor para a maior

```bash
git fetch origin <headRefName>
gh pr view <N> --json commits --jq '.commits[].oid' | xargs git cherry-pick -x   # o -x guarda a origem
```

**Conflito** (cada PR muda só as linhas do pacote dela):
- `package.json` ou `go.mod`: fique com as linhas dos dois lados.
- `package-lock.json`: `git checkout --ours` e refaça o lock com o Node do projeto (`export PATH="$(pwd)/ferramentas/node/bin:$PATH"`; em `src/frontend`, `npm install --package-lock-only --ignore-scripts`).
- `go.sum`: as linhas dos dois lados, depois `go mod tidy` no módulo.
- `git cherry-pick --continue`.

Confira o diff do lock contra o `develop`: só os pacotes que subiram e as dependências deles. Campos sumindo em massa (`libc`, `peer`) é o npm errado: refaça.

## 4. Testes do que mudou

| Mudou | Rode |
|---|---|
| `src/backend` | `gofmt -l .`, `go vet ./...`, `go test -race ./...`, `go run golang.org/x/vuln/cmd/govulncheck@v1.9.0 ./...`, `GOOS=windows go build ./...` |
| `src/gerenciador-go` | `go test ./...`, `GOOS=windows go build ./...`; depois do push, `gh workflow run versao.yml --ref <branch>` (o `.msi`, ADR 0050) |
| `src/frontend` | `npm ci`, `npm run test:tipos`, `npm test`, `NAVEGADOR=chromium npm run test:afetados` |

**Quebrou com a versão nova:** corrija num commit próprio, `build(deps): <o que e por quê>` (como o lock sem o `chokidar` no #798). Não deu para corrigir: tire a PR da junção (`git revert` dos commits dela) e diga o motivo no PR.

## 5. PR

- Título: `build(deps): <pacotes e versões, curto> (PRs do Dependabot)`; as etiquetas da área que as PRs do bot tinham (`api`, `web`).
- Corpo, no formato do #798: uma linha por PR (`#N: pacote a → b`), os conflitos e como resolveu, os commits de ajuste, os testes que rodou com o resultado, o `.msi` se rodou, "Manual: não se aplica".
- **Sem issue e sem `changelog.d/`:** `build` não leva, e as PRs do Dependabot fecham sozinhas quando a versão chega ao `develop`.
- Em cada PR do bot, comente `Junto em #<PR>.`; não feche (se a junção não entrar, elas continuam valendo).
- Sem assinatura do Claude no commit, no PR e nos comentários.

## 6. Fim

Volte para a branch de antes e diga: o link do PR (ou dos dois), as PRs juntadas e as que ficaram de fora com o motivo, os ajustes, os testes e o que ficou para a CI.
