### Funcionalidades
- **Painel: destaque em "Patrimônio financeiro"** (#883). O card principal soma contas e investimentos e desconta só os cartões. Financiamentos e empréstimos, que são dívidas de anos, ficam fora dele. Quando você tem algum contrato, o "Patrimônio líquido" aparece num card ao lado, já descontando o saldo devedor.
  - Técnico: `GET /api/painel` ganha `patrimonioFinanceiro`; `patrimonioSemRendaVariavel` passa a partir dele (ADR 0014).
