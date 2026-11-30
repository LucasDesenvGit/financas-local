### Funcionalidades
- **"Recebido na conta" conta o adiantamento** (#768). Quando o holerite lido do PDF tem o adiantamento, a tela mostra o esperado em partes, "adiantamento R$ X + saldo R$ Y", e as sugestões dizem "parece o adiantamento" ou "parece o saldo". A ordem em que os dois créditos são ligados não muda mais o resultado.
  - Técnico: `adiantamento` e `esperado` na resposta de `/api/trabalho/holerites/{id}/recebimentos`.
