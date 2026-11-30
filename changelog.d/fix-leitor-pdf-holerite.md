### Correções
- **Leitura do holerite em PDF** (#837). Passam a abrir PDFs de portais de RH que eram recusados (com linha em branco antes do começo, ou bytes sobrando no fim), e o valor de um holerite com fonte do Chrome ou do Word não cai mais na coluna errada. PDF com proteção de 256 bits ganha uma mensagem que explica o que fazer.
  - Técnico: o leitor corta o que vem antes do `%PDF-` e depois do último `%%EOF` (até 1024 bytes), e lê as larguras do `/W` das fontes Type0.
