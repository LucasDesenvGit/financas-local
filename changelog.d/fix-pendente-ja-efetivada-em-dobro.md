### Correções
- **Lançamento pendente não conta em dobro com o que o banco já efetivou** (#844). Quando o banco manda a mesma entrada ou saída duas vezes, uma efetivada e outra pendente com outro código, só a efetivada fica, mesmo que o banco continue mandando a pendente nas próximas sincronizações. O saldo e a receita do mês deixam de somar duas vezes.
  - Técnico: a regra da #172 passou a valer também para a pendente da janela relida e para a que chega na mesma rodada.
