# Roadmap

## Próxima versão

A próxima entrega segue as onze etapas do [plano](docs/superpowers/plans/vpn-unificada.md), com validação conjunta em next-release antes da produção. A [ADR 0005](docs/adr/0005-aplicacao-unificada.md) prevalece sobre a divisão atual descrita abaixo.

As fases organizam a evolução do produto. Os PRDs por app, as ADRs aceitas e
[`docs/architecture/foundation.md`](docs/architecture/foundation.md) definem os
requisitos e decisões vigentes.

## Fases

### Fase 0 — fundação

- Atualizar o modelo de produto e dados.
- Definir autenticação, papéis, consentimento e retenção.
- Validar a integração OAuth Twitch.
- Consolidar contratos REST/OpenAPI em `packages/contracts`.
- Definir as fronteiras entre `vpn-monitor`, `vpn-sentry` e `vpn-news`.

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

- Listas de transmissão persistentes.
- Bot para Discords externos.
- Vínculo entre eventos, evidências e matérias do `vpn-news`.
- Plugins/agentes locais para telemetria adicional.
- Plugin Windows para OBS: vincular conta VPN, adicionar cenas predefinidas dos
  overlays do Monitor e da News e detectar gatilhos a partir das fontes de áudio
  selecionadas no OBS.
- Integração futura com FiveM e programação 24/7.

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
