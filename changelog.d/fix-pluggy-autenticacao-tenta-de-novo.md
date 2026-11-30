### Correções
- **Entrar na Pluggy tenta de novo quando ela está instável** (#843). Se a Pluggy responder com erro de servidor ou pedir para esperar, a sincronização tenta autenticar mais algumas vezes antes de desistir, como já fazia ao buscar os dados. Credenciais recusadas continuam avisando na hora.
  - Técnico: `CriarSessao` reusa o laço de nova tentativa do `obter` (429 e 5xx, 4 tentativas; falha de rede, 3).
