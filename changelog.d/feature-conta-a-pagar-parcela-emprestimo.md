### Funcionalidades
- **Prestação com o valor da parcela atual** (#935). Em Contas a pagar, ligue a conta da prestação a um empréstimo ou financiamento do Open Finance: o valor passa a ser a parcela atual do contrato e se atualiza sozinho a cada sincronização.
  - Técnico: coluna `ContaAgendada.EmprestimoId`; o valor é copiado de `Emprestimo.ValorParcela` ao salvar e a cada sincronização.
