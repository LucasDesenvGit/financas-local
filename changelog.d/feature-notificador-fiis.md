### Funcionalidades
- **Aviso de oportunidade em FIIs** (#7). Dá para pedir aviso quando um FII da carteira cair um percentual abaixo do preço médio ou chegar ao preço-alvo. Fica em Investimentos, na aba FIIs, e o aviso aparece no sino da barra de cima, sem repetir, com histórico.
  - Técnico: rotas `/api/oportunidades`, tabela `OportunidadeFii` e coluna `Ativo.PrecoAlvo`.
