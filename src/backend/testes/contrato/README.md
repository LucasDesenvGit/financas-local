# Testes de contrato

A regressão do back-end ([ADR 0051](../../../../docs/adr/0051-testes-do-back-end-em-go-cada-regra-com-teste.md)): cada caso confere **o status, o JSON e o banco no estado esperado**. Os esperados congelam o que o site faz hoje (*characterization tests*), e um esperado só muda com o motivo escrito no PR ([Mudar um esperado](#mudar-um-esperado)).

| Pasta ou arquivo | O que tem |
|---|---|
| `casos/NN-assunto.json` | o roteiro: requisições em ordem, um arquivo por assunto |
| `esperado/NN-assunto.json` | o que o site respondeu e gravou em cada caso (*golden files*), já normalizado |
| `dados/base.sql` | o banco fictício: dados **inventados**, nunca de uma pessoa de verdade |
| `dados/pluggy/` | as respostas da Pluggy falsa (`pluggyfalsa`) |
| `rodar.sh` | monta o banco, sobe o Go como o serviço instalado, sem rede e com o relógio controlado, e roda o comparador |
| `*.go` | o gravador e o comparador (`go test ./...` roda os testes deles sem servidor) |

## Rodar

Precisa do Go e do `sqlite3`; no Linux, de preferência também do `unshare` (util-linux). Roda também no Git Bash do Windows.

```bash
src/backend/testes/contrato/rodar.sh                                   # compara com esperado/
src/backend/testes/contrato/rodar.sh --atualizar                       # grava esperado/ (confira a diferença)
CONTRATO_SOMENTE="00-auth,01-parametros" src/backend/testes/contrato/rodar.sh
```

- `PORTA=...` troca a porta (`5451`); `MANTER_PASTA=1` guarda a pasta temporária, com o banco e o log do Go (`go.log`). Para rodar sem o roteiro, siga os comandos dele.
- **Ubuntu 24.04:** o `unshare -rn` precisa de `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0` (a CI faz isso). Sem ele, o roteiro usa o proxy fechado ([O ambiente](#o-ambiente-no-contrato)).

Cada execução começa do zero: banco e processo novos. Os arquivos dependem da ordem (o `00-auth` cria o usuário e deixa a sessão `principal` logada), então o padrão é rodar tudo. Com `CONTRATO_SOMENTE`, mantenha a ordem e os arquivos de que o seu depende.

## Adicionar um caso

1. Escreva o caso no `casos/NN-assunto.json` do assunto, ou crie o arquivo com um número livre ([Numeração](#numeração-dos-arquivos-de-casos)) e as `tabelas` no topo ([Campos](#campos-de-um-caso)).
2. Grave os esperados: `rodar.sh --atualizar`.
3. Leia o `git diff` de `esperado/`: é a descrição exata do que o site faz. Confira que **só** o caso novo apareceu.
4. Rode de novo **sem** `--atualizar`, duas vezes: tem de passar as duas.

Cubra os erros também (400, 401, 404, 409, 429), não só o caminho feliz. Caso que passa uma vez e falha na outra é instável: descubra o que muda e normalize (ou mude o caso), nunca afrouxe a comparação.

## Mudar um esperado

Um esperado que já existe muda só de propósito:
- **Correção de bug** ou **mudança pedida**: o PR diz o porquê de cada esperado que mudou, e o `git diff` de `esperado/` mostra só isso.
- **Diferença que apareceu sem querer** é regressão: o código volta, e o esperado fica.

### Numeração dos arquivos de casos

O número dá a ordem dos dados: o painel lê o que as transações gravam, e não o contrário. `00` a `30` são os assuntos que já existem (veja `casos/`); funcionalidade nova entra no próximo número livre até `89`. `90-go` (diagnóstico) e `91-sair` ficam no fim: o `91-sair` troca o carimbo de segurança e derruba a sessão `principal`.

- Um arquivo pode usar o `base.sql`, a sessão `principal` e o que um arquivo de número menor **já mesclado** deixou no banco; nunca o de um assunto ainda em andamento.
- **Depois de trazer o `develop`**, rode o contrato inteiro. Se um esperado seu mudou porque entrou um arquivo de número menor, regrave e confira no `git diff` que a diferença é só essa.
- Cada arquivo deixa a sessão `principal` logada para os seguintes.

### Campos de um caso

```json
{
  "nome": "entrar com senha errada",
  "comentario": "opcional: o porquê do caso",
  "metodo": "POST",
  "caminho": "/api/auth/entrar",
  "sessao": "segundo-ip",
  "corpo": { "login": "ana.teste", "senha": "errada" }
}
```

| Campo | Para quê |
|---|---|
| `nome` | único no arquivo; liga o caso ao esperado |
| `metodo`, `caminho` | a requisição; o caminho aceita `{{variavel}}` |
| `corpo` | enviado como JSON; aceita `{{variavel}}` dentro de um texto e `"{{#variavel}}"` para número (sai sem as aspas) |
| `corpoTexto` | enviado como está, para JSON quebrado |
| `sessao` | o "navegador" (cookies próprios); vazio é `principal`, a logada |
| `novaSessao` | apaga os cookies da sessão antes (navegador recém-aberto) |
| `semCsrf` | não manda o `X-XSRF-TOKEN` (todo método que não é GET manda, como o Angular) |
| `capturar` | `{"chave": "/resultado/chave"}`: guarda um valor da resposta (JSON Pointer) para os casos seguintes |
| `normalizar` | `{"/campo": "texto" \| "numero" \| "datahora"}`: troca um campo do ambiente por um marcador, conferindo só o tipo |

No topo do arquivo, `tabelas` é **obrigatória**: as tabelas que o assunto grava ou lê, as únicas que o banco confere (`[]` se não mexe no banco). Mudança em tabela fora da lista não aparece; tabela que o caso novo passa a gravar entra nela. `ErroSistema` nunca entra: recebe avisos do log em momentos que não dependem dos casos.

`sessoes` dá a uma sessão um IP de origem (`{"segundo-ip": {"origem": "127.0.0.2"}}`). O limite de login é de 5 tentativas por minuto **por IP**: para testar login sem cair no 429, use outro IP.

## O que é comparado

Para cada caso, `esperado/` guarda:
- **status** e **Content-Type** (`application/json` ≠ `application/problem+json`);
- **cookies** criados ou apagados (nome e atributos; o valor, cifrado, vira `<valor>`);
- **corpo**: JSON comparado por valor (`json.go`), ou o texto, se não for JSON;
- **banco**: as linhas inseridas, alteradas (só as colunas que mudaram, antes e depois) e removidas nas `tabelas` do arquivo, com o tipo e o texto cru de cada coluna. É o que garante que decimal, data e GUID continuam no formato dos bancos que já existem.

No JSON, número compara pelo texto (`10.50` ≠ `10.5`), `null` ≠ ausente ≠ `[]`, número ≠ texto, a ordem de uma lista importa e a das chaves de um objeto, não. No banco, INTEGER vira número, TEXT vira texto e NULL vira `null`; REAL e BLOB aparecem como `"real:1.5"` e `"blob:0A0B"`, porque um REAL no lugar de um decimal é diferença.

## Normalizações

Só o que muda sozinho a cada execução vira marcador (`normalizar.go`). **Dinheiro, datas de negócio, ids, mensagens e contagens nunca.**

| O quê | Vira |
|---|---|
| Data e hora até 1 dia depois do início do relógio | `<relógio +N min, formato>`: `N` são os minutos desde o início (o bloqueio de login aparece como `+15 min`). Horário em outro fuso cai fora da janela e aparece cru |
| GUID | `<GUID>` (maiúsculas, no banco) ou `<guid>` (minúsculas, no JSON) |
| `versao` igual à do executável sob teste | `<versao>` |
| Caminho dentro da pasta temporária | `<dados>/...` |
| `Usuario.SenhaHash` | `<hash v3: prf 2, 100000 iterações, ...>`: só o sal é aleatório; o resto tem de ser igual, para as senhas que já existem continuarem valendo |
| Valor dos cookies e `Configuracao.Valor` cifrado | `<valor>`, `<segredo cifrado>` |

Em `GET /api/parametros/sistema`, as versões do ambiente, o `iniciadoEm` e o tamanho do banco conferem só o tipo (`normalizar`).

### Ids estáveis

Os ids do `AUTOINCREMENT` não viram marcador. No começo de cada arquivo, o próximo id de cada tabela de `TabelasComJanela` (`banco.go`) pula para `(NN+1)*1000`: um caso novo no `04-contas` não muda os ids dos arquivos seguintes. Passar de `TamanhoDaJanela` linhas numa tabela dentro de um arquivo dá erro no seguinte.

Por isso, **nenhum caso escreve à mão o id de uma linha que outro caso criou**: quem cria guarda o id (`"capturar": {"idCartao": "/id"}`) e os seguintes usam `{{idCartao}}` no caminho ou `"contaId": "{{#idCartao}}"` no corpo. O que não devolve o id ganha um caso de leitura que o captura. Ids de linhas do `base.sql` ficam fixos.

## O ambiente no contrato

- **Relógio:** o Go começa em **2026-10-15 01:00:00 UTC** (`-inicio-do-relogio`, o mesmo `-inicio` do comparador) e anda dali. Em Brasília ainda é 14/10, 22h: quem usar a data UTC como "hoje" erra, e o contrato pega.
- **Sem rede:** no Linux, num namespace só com o loopback (`unshare -rn`); sem ele, com `HTTPS_PROXY` numa porta fechada, que o `http.Client` segue e o loopback não. O `base.sql` marca o câmbio como atualizado hoje; a cripto falha e só grava o aviso no log. A sincronização automática é desligada em `01-parametros`.
- **Pluggy falsa:** em `127.0.0.1:5452`, com certificado próprio (`Pluggy__UrlBase` e `SSL_CERT_FILE`).
- **Estado inicial:** o de depois de subir, com o esquema aplicado e as rotinas de partida rodadas; o contrato só compara o que cada caso muda.

## O que fica de fora

- **Integrações pela internet** (Yahoo, Banco Central, Binance): testadas em Go, nos pacotes delas, com respostas gravadas.
- **Cabeçalhos de segurança, cache e arquivos do front-end:** testes de `internal/plataforma/servidor`.
- **O que só existe no Windows** (serviço, instalador): o teste do `.msi`.
- **Relação entre GUIDs:** todos viram o mesmo marcador, então duas transações com o mesmo `TransferenciaGrupo` são conferidas pela contagem e pelos outros campos.
