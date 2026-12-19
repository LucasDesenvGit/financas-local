### Funcionalidades
- **Notícias em cards** (#958). Cada notícia vira um card com a imagem, o título e um resumo curto; clicar no card abre a notícia no site dela. O TabNews não tem imagem, só o resumo. As imagens não ficam guardadas no computador: o site as busca quando a tela abre.
  - Técnico: colunas `Noticia.Resumo` e `Noticia.Imagem`; rota `GET /api/noticias/imagens/{chave}`; saídas novas `s2-g1.glbimg.com` e `ichef.bbci.co.uk` (ADR 0067).
