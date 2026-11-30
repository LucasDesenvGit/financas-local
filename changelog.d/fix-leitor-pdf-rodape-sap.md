### Correções
- **Holerite em PDF lido por inteiro em mais formatos** (#864). Em holerites como os do SAP (totais com letras espaçadas, bases acima da tabela), o leitor trazia linhas falsas e deixava vazios os totais, o líquido e as bases, sem prova real. Agora lê tudo e confere.
  - Técnico: `leitor` junta letras espaçadas, lê os rótulos antes da tabela, aceita código `/314` e mede as 14 fontes padrão sem `/Widths`.
