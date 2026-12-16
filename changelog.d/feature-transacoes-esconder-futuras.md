### Funcionalidades
- **Transações mostra só o que aconteceu até hoje** (#881). As parcelas do cartão que o banco já manda com data futura ficam escondidas, e a tela diz quantas são. Para ver, use "Mostrar" ou marque "Mostrar futuras" nos filtros. Quem chega por um número de outra tela continua vendo todas, para o total bater.
  - Técnico: `futuras` no filtro de `GET /api/transacoes` e do `PATCH /api/transacoes/em-lote` (padrão: até hoje) e `futurasEscondidas` na página.
