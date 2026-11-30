### Correções
- **A sincronização não para mais quando você recarrega a página** (#854). Antes, recarregar ou fechar a aba no meio da sincronização com o banco a cancelava e o trabalho se perdia. Agora ela termina sozinha, e a barra de cima mostra "Sincronizando…" ao reabrir. Uma sincronização que passe de 30 minutos é interrompida.
  - Técnico: a rodada da rota segue o contexto do serviço, não o da requisição, com tempo máximo de 30 minutos.
