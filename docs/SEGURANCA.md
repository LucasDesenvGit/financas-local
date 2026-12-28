# Segurança

O resumo está no [README](../README.md#segurança). Aqui fica o detalhe: o que sai para a internet, as recomendações e como o site se protege. De quem ele se protege e o que fica de fora: [modelo de ameaças](MODELO-DE-AMEACAS.md). Achou uma falha? Veja o [SECURITY.md](../SECURITY.md).

**Seus dados ficam no seu computador**, na pasta `dados`: em `C:\ProgramData\FinancasLocal\dados` na instalação pelo `.msi` (só o sistema e os administradores acessam), ou na pasta `dados` do projeto na instalação pelos scripts (no Linux, só a sua conta). O site só responde no próprio computador, por HTTPS, e pede usuário e senha. A exceção é o **acesso pelo celular** (Configurações › Segurança), desligado por padrão: ligado, o site responde também para os aparelhos da sua rede de casa, e a senha passa a ser a proteção contra quem estiver nela ([ADR 0061](adr/0061-acesso-pelo-celular-na-rede-local.md)).

## O que sai para a internet

Sempre por HTTPS, com o mínimo de dados; quantidades, valores e dados pessoais não saem.

| Para onde | Para quê | O que vai |
|---|---|---|
| `api.pluggy.ai` | Open Finance (extratos, saldos, investimentos) | as credenciais da Pluggy que você informou |
| `api.bcb.gov.br` | taxa Selic | só datas |
| `olinda.bcb.gov.br` | cotação PTAX de moedas estrangeiras | só o código da moeda e datas |
| `query1.finance.yahoo.com` | cotações e proventos de ações e FIIs (fonte gratuita e não oficial, [ADR 0072](adr/0072-cotacoes-de-acoes-e-fiis-so-pelo-yahoo-sem-a-brapi.md)) | o código do ativo e o período pedido (a faixa do histórico e as datas das operações). Com um aviso de FII ligado, o site também busca sozinho as cotações dos FIIs vigiados, 2 minutos depois de subir e de 4 em 4 horas. O pedido leva um `User-Agent` de navegador porque o Yahoo recusa clientes sem identificação de navegador (*inferido*); os outros destinos não recebem esse |
| `g1.globo.com` / `feeds.bbci.co.uk` / `www.tabnews.com.br` | só com o módulo **Notícias** ligado (vem desligado): as notícias do dia, a cada 45 minutos ([ADR 0067](adr/0067-noticias-g1-bbc-e-tabnews-so-com-o-modulo-ligado.md)) | só o pedido do feed (e, no TabNews, do texto do post novo, para o resumo), sem nada seu |
| `s2-g1.glbimg.com` / `ichef.bbci.co.uk` | só com o módulo **Notícias** ligado: a imagem do card, quando a tela pede; o site a repassa sem guardar (#958) | só o pedido da imagem, sem nada seu |
| `api.binance.com` | cotação de criptomoedas em reais, a cada 30 minutos ([ADR 0073](adr/0073-cotacao-de-criptomoedas-pela-binance.md)) | só os pares fixos (BTCBRL, ETHBRL, SOLBRL, USDTBRL) |
| `api.github.com` / `github.com` | só o **Gerenciador** do Windows, para achar e baixar a versão nova, conferindo o SHA256 ([ADR 0052](adr/0052-gerenciador-em-go-com-bandeja-e-pagina-local.md)) | só o pedido da página de versões. O gerenciador do Linux não acessa a internet (só na instalação de desenvolvimento, pelo `git`, quando se clica em "Atualizar para a última do develop"; [ADR 0040](adr/0040-atualizar-pelo-develop-so-na-instalacao-de-desenvolvimento.md)) |

## Recomendações

- Ative a criptografia do disco (**BitLocker** no Windows, **LUKS** no Linux): o banco e as cópias não são criptografados, e quem levar o computador ou o disco lê tudo.
- Não instale numa pasta sincronizada com a nuvem (OneDrive, Dropbox, Google Drive, iCloud): o banco e as cópias da pasta `dados` iriam sem criptografia para lá, e a sincronização pode estragar o banco aberto.
- O gerenciador avisa, em **Mais opções**, quando tem certeza de que o disco da pasta `dados` está sem criptografia ou de que ela está numa pasta da nuvem (#68). Ele só avisa: não recusa nada.
- De vez em quando, salve uma cópia do banco pelo gerenciador (**Mais opções**) num pendrive ou disco externo.
- Vai ligar o **acesso pelo celular**? Use uma senha forte (quem está no seu Wi-Fi chega à tela de entrar), ligue só na rede de casa e reserve o IP do computador no roteador.

## Detalhes técnicos

- **Sem exposição na rede, a não ser pelo acesso pelo celular.** O próprio executável do site (em Go, sem IIS nem proxy reverso) responde em `127.0.0.1`, via HTTPS: um endereço do site que não seja de loopback é recusado ao iniciar (`config.ConferirSoLocal`). O SQLite é só um arquivo local: não tem porta nem listener de rede.
- **Acesso pelo celular** ([ADR 0061](adr/0061-acesso-pelo-celular-na-rede-local.md), `internal/plataforma/celular`), desligado por padrão e ligado só com login, em Configurações › Segurança:
  - abre um segundo servidor só no IP escolhido, que tem de ser um IPv4 privado (RFC 1918) deste computador, com o mesmo login, CSRF e cabeçalhos, e só esse IP nos hosts permitidos;
  - o certificado é de uma autoridade local (`dados/chaves/celular-autoridade.*`), com restrição de nomes: só assina IPs de rede de casa, nunca um nome de site. O certificado do computador não muda;
  - no Windows, a regra do firewall vale só no perfil Particular e só para a sub-rede local (`remoteip=localsubnet`); no Linux o site não mexe no firewall e mostra o comando;
  - a única rota sem login é a da autoridade (`GET /api/celular/autoridade`, só o certificado público, só com o acesso ligado);
  - ligar e desligar entram na auditoria, com o IP de quem fez.
- **Serviço do Linux isolado (#68).** A unidade do systemd do usuário roda com `NoNewPrivileges`, `PrivateTmp`, `ProtectSystem=strict`, `ProtectHome=read-only`, `ProtectKernelTunables`, `ProtectControlGroups` e `RestrictSUIDSGID`, e só grava em `dados/` (`ReadWritePaths`). A cópia e a restauração do banco são do gerenciador e do `4-backup.sh`, fora do serviço.
- **Build sem scripts de pacote (#68).** O `npm ci` dos scripts de instalação roda com `--ignore-scripts`: nenhum pacote executa código de instalação, que no Windows seria como Administrador. O `npm run build` ainda roda elevado no Windows (risco que fica: um pacote comprometido executa ao compilar; o `.msi` não tem isso).
- **Sem senhas em arquivos.** O SQLite não tem login de banco: o acesso é a permissão do sistema operacional sobre a pasta `dados`, que só a conta do serviço (Serviço do Windows ou systemd) e os administradores leem.
- **Client Secret da Pluggy criptografado** no banco com AES-256-GCM (`internal/plataforma/segredos`, prefixo `v2:`). A chave fica em `dados\chaves\segredos.chave`: no Windows, protegida pelo DPAPI; no Linux, pela permissão do arquivo (0600). A API nunca devolve o secret.
- **Login:** senha com hash PBKDF2-SHA512 (no formato do ASP.NET Identity, para as senhas de antes continuarem valendo), bloqueio depois de errar a senha (padrão: 15 min após 5 erros, ajustável em **Configurações › Parametrização**, de 3 a 20 tentativas e de 1 a 1.440 minutos; mudar esses parâmetros, ou o tempo de guarda do histórico de acessos, pede a senha atual), limite de 5 tentativas por minuto por IP (cada aparelho da rede tem o seu) e tempo de resposta igual para usuário inexistente.
- **Primeiro acesso:** o usuário só se cria com um link de 10 minutos, que leva um token derivado do segredo do gerenciador (`dados/chaves/gerenciador-celular.chave`). Quem não lê essa pasta não o gera: outro programa do computador não cria o usuário antes de você ([ADR 0075](adr/0075-configuracao-inicial-so-com-o-segredo-do-gerenciador.md)).
- **Sessão:** cookie `__Host-` HttpOnly + Secure + SameSite=Strict, que expira em 2 h sem uso e, mesmo em uso, 12 h depois do login. Trocar a senha derruba as outras sessões, e "Sair" derruba todas (computador e celular), para um cookie copiado não valer depois.
- **CSRF:** token antifalsificação validado em todo POST, PUT, PATCH e DELETE.
- **Cabeçalhos:** CSP restritiva (sem scripts de terceiros nem script inline; nada é carregado da internet), X-Frame-Options, nosniff, Referrer-Policy e `no-store` nas respostas da API.
- **Validação de host:** só `localhost`/`127.0.0.1` (e, no servidor do acesso pelo celular, só o IP escolhido), contra DNS rebinding.
- **Auditoria** em Configurações › Segurança: logins, falhas, bloqueios e saídas, trocas de senha, parâmetros, credenciais da Pluggy, conexões adicionadas e removidas, alterações em lote nas transações (categoria, renomear, regras de descrição), conferências de investimentos e trocos automáticos, o acesso pelo celular ligado e desligado, e o desfazer de cada um.
- **Erros do sistema** gravados sem dados sensíveis: query strings, tokens, senhas, CPF e valores em R$ viram `[removido]` antes de gravar ([ADR 0022](adr/0022-erros-do-sistema-gravados-no-banco.md)).
- Consultas ao banco somente parametrizadas (com `?`), sem SQL montado a partir de texto do usuário.
- **Dados de pagamento do Open Finance:** do Pix ou da TED, o nome e o CPF/CNPJ do outro lado não são gravados em campo próprio: fica o meio e se quem pagou e quem recebeu são a mesma pessoa ([ADR 0025](adr/0025-tipo-de-lancamento-pelo-open-finance-e-descricao.md)). A descrição, porém, é guardada como o banco manda e costuma trazer o nome ("PIX ENVIADO FULANO"); veja [Dados pessoais](DADOS-PESSOAIS.md#dados-bancários-da-pluggy).
