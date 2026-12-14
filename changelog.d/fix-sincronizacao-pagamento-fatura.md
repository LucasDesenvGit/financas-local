### Correções
- **Pagamento de fatura não aparece mais como atualizado a cada sincronização** (#920). O pagamento da fatura feito pela conta, já ligado ao crédito no cartão, voltava por um instante para a categoria sugerida pelo banco e o aviso dizia "1 atualizada(s)" em toda sincronização. Agora ele fica em "Pagamento de fatura" e só conta quando muda de verdade.
  - Técnico: o `categorizacao.Resolver` mantém a categoria de transferência do pagamento de fatura pela conta quando as regras dariam uma que não é, como o `transferencias.Reclassificar` faria no fim.
