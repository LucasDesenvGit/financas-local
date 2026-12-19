### Funcionalidades
- **Informar a 2ª parcela do 13º que veio** (#941). Em Trabalho › 13º salário, um formulário novo guarda a data e o valor da 2ª parcela. Ele toma o lugar do calculado, e o total passa a mostrar o que veio. A calculada continua logo abaixo, para comparar. O PDF da 2ª parcela também preenche esse campo.
  - Técnico: colunas `SegundaParcelaEm` e `SegundaParcelaValor` na `DecimoTerceiro`; rota `PUT .../decimo-terceiro/{ano}/segunda`.
