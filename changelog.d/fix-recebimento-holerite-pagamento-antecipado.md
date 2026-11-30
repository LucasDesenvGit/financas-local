### Correções
- **Recebimento do holerite acha o pagamento antecipado** (#845). Quando o dia 15 cai no fim de semana ou feriado e a empresa paga antes, o crédito agora aparece no holerite do mês certo, e não no do mês anterior. A busca vai do dia 12 ao dia 11 do mês seguinte.
  - Técnico: janela de `recebimento.Obter` com a constante `diasDeAntecedencia`; ADR 0065.
