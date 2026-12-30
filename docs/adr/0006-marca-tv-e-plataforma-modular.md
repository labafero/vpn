# ADR-0006 — VPN TV e capacidades da plataforma

- **Estado:** Aceita
- **Data:** 2026-12-30
- **Contexto:** Definição da relação entre a programação pública da VPN e os módulos técnicos durante a consolidação da aplicação unificada, conforme a [ADR 0005](0005-aplicacao-unificada.md).

## Contexto

VPN significa **Video Productions News** e é uma iniciativa independente de
produção de conteúdo de roleplay. Seu formato de TV comporta jornalismo,
entretenimento e produções audiovisuais. O jornalismo investigativo está na
origem da iniciativa e convive com outras formas de produção na programação.

A ferramenta de detecção de frases-gatilho foi criada para apoiar o trabalho
jornalístico e integra a plataforma como capacidade técnica. O mesmo princípio
orienta News, Monitor e Sentry: ferramentas distintas apoiam a programação e
quem produz, enquanto o público encontra o conteúdo no portal.

A consolidação técnica em curso coloca News e Monitor como Nuxt Layers em
`vpn-site` e mantém Sentry como backend privado. A programação pública precisa
compartilhar a aplicação e o portal com as capacidades editoriais.

## Decisão

- A VPN se apresenta ao público como **VPN TV**, produtora e emissora
  independente de roleplay. Sua programação reúne jornalismo, entrevistas,
  reportagens, cortes, produções, entretenimento e eventos.
- O jornalismo investigativo é uma vocação fundadora da VPN e permanece parte
  da programação junto às outras produções.
- O portal público da VPN TV pertence ao `vpn-site` e apresenta conteúdo
  editorial e mídia hospedada em plataformas externas. A decisão não cria uma
  infraestrutura própria de streaming.
- News, Monitor e Sentry são capacidades técnicas distintas que apoiam a
  programação e a produção. News e Monitor podem ser organizados como layers na
  aplicação unificada; Sentry continua backend privado.
- O Site é o portal público da VPN TV. VPN TV não é um módulo técnico.
- A direção de distribuição é uma plataforma SaaS white-label. A etapa atual
  mantém instalações isoladas por operação; uma arquitetura multi-tenant com
  dados compartilhados entre organizações exige decisão própria de produto,
  isolamento e operação.
- O portal pode incluir premiações e votação como formatos da programação.
  Regras de elegibilidade, privacidade, moderação e integridade dos votos devem
  ser definidas antes de implementar cada formato.

## Consequências

- O PRD geral descreve a VPN como iniciativa de produção e plataforma técnica;
  o PRD de News descreve a publicação editorial que alimenta a VPN TV.
- O roadmap contempla formatos de programação sem exigir uma nova aplicação
  técnica para cada um.
- A aplicação unificada em curso continua como base técnica. News, Monitor e
  Sentry apoiam a operação sob a experiência pública da VPN TV.
- SEO, navegação e publicação devem preservar a separação entre conteúdo
  publicado e rascunhos, fontes ou evidências privadas.
