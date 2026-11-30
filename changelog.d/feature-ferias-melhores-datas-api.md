### Funcionalidades
- **Melhores datas para as férias, nos bastidores** (#850). O site passa a conhecer os feriados nacionais, os móveis (Carnaval, Sexta-feira Santa e Corpus Christi) e os da sua cidade, e a calcular as datas de férias que dão a maior folga seguida, na semana de segunda a sexta ou de segunda a sábado. A tela vem a seguir (#851).
  - Técnico: `GET /api/trabalho/feriados?ano=`, CRUD em `/api/trabalho/feriados/locais`, `GET /api/trabalho/empregos/{id}/ferias/recomendacoes?dias=`; tabela `FeriadoLocal`, coluna `Emprego.SemanaDeTrabalho` (5 ou 6, no PUT do emprego).
