### Correções
- **Histórico de sincronização legível quando a Pluggy cai** (#849). Se a Pluggy estiver fora do ar, o histórico mostra "A Pluggy está fora do ar ou instável (HTTP 502). Tente de novo mais tarde." em vez da página de erro dela. E recarregar a página no meio de uma sincronização não deixa mais uma linha "sem fim" no histórico: ela fecha como interrompida.
  - Técnico: `erroDeStatus` não põe o corpo em 5xx nem fora de JSON; `sincronizarConexao` fecha o `SincronizacaoLog` aberto por cancelamento ou pânico.
