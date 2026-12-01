### Funcionalidades
- **O recibo do adiantamento (dia 15) não vira o holerite do mês** (#866). No emprego que paga em duas vezes, o PDF sem o adiantamento descontado é tratado como o recibo do dia 15: a prévia explica e não grava. No mês sem adiantamento (admissão, férias), "Gravar mesmo assim".
  - Técnico: o confirmar do holerite em PDF recusa com 400 sem `gravarSemAdiantamento`.
