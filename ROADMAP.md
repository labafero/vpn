# Roadmap

## Próxima versão

A próxima entrega segue as onze etapas do [plano](docs/superpowers/plans/vpn-unificada.md), com validação conjunta em next-release antes da produção. A [ADR 0005](docs/adr/0005-aplicacao-unificada.md) prevalece sobre a divisão atual descrita abaixo.

As fases organizam a evolução do produto. Os PRDs por app, as ADRs aceitas e
[`docs/architecture/foundation.md`](docs/architecture/foundation.md) definem os
requisitos e decisões vigentes.

## Fases

A VPN (**Video Productions News**) é uma produtora e emissora independente de
roleplay, apresentada ao público como VPN TV. News, Monitor e Sentry são
capacidades técnicas que apoiam produção, publicação e operação. O Site é o
portal público da emissora. A aplicação unificada segue o plano técnico em curso.

### Fase 0 — fundação

- Atualizar o modelo de produto e dados.
- Definir autenticação, papéis, consentimento e retenção.
- Validar a integração OAuth Twitch.
- Consolidar contratos REST/OpenAPI em `packages/contracts`.
- Definir as fronteiras entre News, Monitor e Sentry dentro da aplicação
  unificada.
- Modelar a programação pública para acomodar matérias, programas, episódios,
  produções e eventos nas capacidades editoriais existentes.
- Evoluir a plataforma para distribuição SaaS white-label. A etapa atual
  mantém instalações isoladas por operação; uma arquitetura multi-tenant fica
  sujeita a decisão própria de produto, dados e isolamento.

### Fase 1 — monitoramento privado

- Conectar canal Twitch.
- Detectar sessões online.
- Criar painel privado de canais e sessões em `vpn-monitor`.
- Implementar convites temporários.
- Expor no `vpn-sentry` a API necessária para a central privada.

### Fase 2 — evidências e alertas

- Processar clips ou gravações de teste em workers do `vpn-sentry`.
- Criar eventos de possível risco.
- Entregar notificações no painel e no Discord oficial.
- Criar histórico e estados de reconhecimento/resolução.

### Fase 3 — inteligência experimental

- Frases-chave configuráveis.
- Detecção de personagem caído e perseguição.
- Análise temporal de regiões da tela.
- Avaliação de precisão e falsos positivos.

### Fase 4 — rede e editorial

- Apresentar no portal público a programação da VPN TV, com matérias,
  programas, episódios, produções e páginas por cidade.
- Apoiar jornalismo investigativo, entrevistas, entretenimento e outras
  produções da VPN por meio da programação pública e das ferramentas editoriais.
- Listas de transmissão persistentes.
- Bot para Discords externos.
- Vínculo entre eventos, evidências e matérias do `vpn-news`.
- Plugins/agentes locais para telemetria adicional.
- Plugin Windows para OBS: vincular conta VPN, adicionar cenas predefinidas dos
  overlays do Monitor e da News e detectar gatilhos a partir das fontes de áudio
  selecionadas no OBS.
- Premiação da VPN TV com indicados, votação pública e categorias da equipe,
  depois de definir elegibilidade, moderação, privacidade e regras contra
  manipulação de votos.
- Integração futura com FiveM e programação ao vivo recorrente. Operação 24/7
  depende de capacidade editorial e de distribuição próprias; não é requisito
  para lançar o portal da VPN TV.

### Próximos passos — integração OBS

- Triar eventos operacionais do agente OBS e exibir nos overlays do Monitor
  somente estados úteis e seguros. Definir retenção e visibilidade antes de
  qualquer envio; nunca incluir áudio, transcrição integral, credenciais ou
  chaves privadas.
- Persistir cenas e/ou coleções de cenas do OBS na conta VPN e permitir sua
  restauração em outra instalação. As cenas predefinidas da integração inicial
  continuam locais ao OBS.
- Reavaliar a migração do worker local para C++ depois de validar o plugin,
  usando medidas de desempenho, custo de distribuição e manutenção.
