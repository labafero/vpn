# Roadmap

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
- Integração futura com FiveM e programação 24/7.

## Índice de evidências de testes

Este índice liga as capacidades planejadas aos testes automatizados existentes;
ele não duplica critérios dos PRDs nem declara uma fase concluída. A existência
de um teste indica cobertura candidata, não que ele passou no commit atual. A
prova de conclusão é a aprovação dos checks da CI no trabalho que entrega a
capacidade; fluxos externos ou de navegador também precisam das evidências
descritas em [`docs/workflows/entrega.md`](docs/workflows/entrega.md).

O mapa abaixo foi levantado por inspeção estática dos nomes e casos dos testes.
Itens em “sem evidência localizada” são lacunas do mapa de testes, não uma
afirmação de que a funcionalidade inexiste.

| Fase | Evidências automatizadas localizadas | Sem evidência automatizada localizada |
| --- | --- | --- |
| 0 — fundação | [Autenticação e autorização](packages/auth/tests/auth-callback.test.ts), [papéis e isolamento](vpn-sentry/tests/auth.test.ts), [OAuth Twitch e consentimento](vpn-sentry/tests/twitch-oauth.test.ts), [contratos OpenAPI](packages/contracts/tests/openapi.test.ts), [fronteiras do proxy](vpn-monitor/tests/sentry-proxy.test.ts), [políticas da fundação](supabase/tests/foundation.test.sql). | O levantamento não mapeou um teste dedicado para cada item da fase; os links indicam cobertura dos pilares principais. |
| 1 — monitoramento privado | [OAuth Twitch](vpn-sentry/tests/twitch-oauth.test.ts), [EventSub e sessões](vpn-sentry/tests/monitoring-service.test.ts), [persistência privada e convite de uso único](vpn-sentry/tests/monitoring-db.test.ts), [API de sessões](vpn-sentry/tests/monitoring-api.test.ts), [aceite do convite](vpn-monitor/tests/accept-invite.test.ts), [políticas SQL](supabase/tests/monitoring.test.sql). | Percurso completo em navegador com Twitch real; a rotina de entrega exige essa evidência externa para mudanças de autenticação/autorização. |
| 2 — evidências e alertas | [Ingestão de clips](vpn-sentry/tests/clip-ingestion.test.ts), [processamento](vpn-sentry/tests/clip-processing.test.ts), [detecção de frases e timestamps](vpn-sentry/tests/clip-detection.test.ts), [persistência e aprovação de evidência](vpn-sentry/tests/clip-repository.test.ts), [fluxo integrado de descoberta e processamento](vpn-sentry/integration/clip-discovery-processing.test.ts). | Notificações de eventos no painel ou Discord oficial; histórico de eventos com reconhecimento/resolução. Os testes atuais citados cobrem clips e detecções, não esse fluxo de alertas. |
| 3 — inteligência experimental | [Detecção determinística de frases](vpn-sentry/tests/clip-detection.test.ts), [regras versionadas no contrato](packages/contracts/tests/openapi.test.ts), [regras e processamento integrados](vpn-sentry/integration/clip-discovery-processing.test.ts). | Detecção de personagem caído ou perseguição por vídeo, análise temporal de regiões da tela e avaliação automatizada de precisão/falsos positivos. |
| 4 — rede e editorial | [Configuração editorial de transmissão e overlay](vpn-news/tests/editorial-browser.cjs), [isolamento de dados de overlay](supabase/tests/overlay-stocks.test.sql). | Listas persistentes de canais monitorados, vínculo de eventos/evidências a matérias, bot para Discords externos, plugins/agentes locais, integração FiveM e programação 24/7. Os testes de transmissão citados cobrem configuração editorial/overlay, não a lista de monitoramento prevista nesta fase. |

Bugfixes e melhorias transversais podem estar fora das fases: por exemplo,
[falha no cadastro com Twitch (#42)](https://github.com/labafero/vpn/issues/42)
é um bug de autenticação; [autorização Twitch em uma etapa (#43)](https://github.com/labafero/vpn/issues/43)
é uma melhoria do fluxo de conexão/consentimento. O estado dessas issues não
determina, por si só, o progresso de uma fase.
