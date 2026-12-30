# Documentação de produto

Este diretório contém requisitos duráveis por capacidade. O [PRD geral](../../PRD.md)
define a visão da VPN como plataforma e a VPN TV como sua programação pública;
os documentos abaixo definem News, Monitor e Sentry. VPN TV é uma marca e
superfície pública servida pelo Site, não um módulo técnico separado.

Consulte o [roadmap de fases](../../ROADMAP.md) para a sequência de evolução do
produto.

- [News](news.md): conteúdo editorial, programas, episódios, redação e overlays.
- [Monitor](monitor.md): experiência privada do streamer e revisão de sinais.
- [Sentry](sentry.md): API privada, integrações e processamento assíncrono.

## Fonte de verdade

- **PRDs** descrevem usuários, comportamento, limites e critérios de produto.
  Eles registram o escopo definido para uma superfície/fase, não vetos
  permanentes à evolução. O **ROADMAP** mostra capacidades previstas e sua
  sequência; um pedido alinhado a uma fase futura é antecipação/reordenação a
  planejar, não mudança do objetivo do produto.
- **ADRs** em `docs/adr/` registram decisões transversais aceitas e suas
  consequências. Uma decisão substituída recebe novo ADR; não é reescrita em
  silêncio. ADRs e fundação orientam a implementação atual, mas podem evoluir
  por decisão explícita e documentação dos novos controles.
- **`docs/architecture/foundation.md`** mantém os detalhes correntes de acesso,
  consentimento, dados e retenção.
- Planos de execução são temporários. Ao entregar uma mudança, atualizar PRD ou
  ADR conforme o tipo de fato e remover o plano concluído. Plano antigo não é
  fonte de requisitos.

Atualizar os PRDs quando mudar comportamento, público ou escopo de produto.
Não copiar neles comandos de operação, checklists de implementação, resultados
de testes ou histórico de cada PR.
