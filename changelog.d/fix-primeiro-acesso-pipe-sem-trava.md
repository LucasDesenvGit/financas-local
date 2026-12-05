### Correções
- **“Abrir o site” não fica mais preso no Windows** (#882). Se o pedido do link do primeiro acesso não dava certo e outro programa ocupava o canal, o botão abria só a página comum até fechar o gerenciador. Agora ele desiste em poucos segundos e tenta de novo no próximo clique.
  - Técnico: o pipe do `--primeiro-acesso` passa a usar I/O overlapped, cancelável com `CancelIoEx`.
