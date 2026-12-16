### Correções
- **"Reaplicar regras" não tira mais a categoria do pagamento de fatura lançado pelo site** (#923). O pagamento de fatura entre contas que nenhuma regra nem categoria do banco pega continua em "Pagamento de fatura", em vez de ficar sem categoria.
  - Técnico: `categorizacao.Resolver` deixou de excluir o lançamento com `TransferenciaGrupo` em `ehPagamentoDeFaturaNaConta`.
