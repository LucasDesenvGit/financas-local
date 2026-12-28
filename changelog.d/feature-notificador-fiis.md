### Funcionalidades
- **Aviso de oportunidade em FIIs** (#7). Dá para pedir aviso quando um FII da carteira cair um percentual abaixo do preço médio ou chegar ao preço-alvo. O aviso aparece no Painel e nas notificações, sem repetir, com histórico.
  - Técnico: rotas `/api/oportunidades`, tabela `OportunidadeFii` e coluna `Ativo.PrecoAlvo`.
