# ADR-0004: Plugin OBS e captura local

- **Estado:** Aceita
- **Data:** 2026-12-12
- **Substitui parcialmente:** [ADR-0002](0002-identidade-consentimento-e-dados-privados.md)
- **Referência técnica corrente:** [fundação](../architecture/foundation.md)

## Contexto

O agente Windows capturava loopback e entrada de microfone diretamente. O
streamer já configura fontes e canais de áudio no OBS; usar essas fontes permite
integrar a detecção e os overlays VPN ao fluxo de transmissão existente.

## Decisão

- O plugin OBS nativo em C++ fornece vinculação VPN, cenas predefinidas dos
  overlays da News e do Monitor, seleção de fontes de áudio e estado da
  detecção. O login usa o pareamento autenticado existente no Monitor.
- A captura local recebe somente fontes escolhidas pelo dono no OBS. O dono
  pode iniciá-la manualmente ou habilitar início junto com live e/ou gravação;
  opções automáticas começam desmarcadas. Não há etapa de consentimento
  individual para terceiros cuja voz apareça no áudio selecionado.
- Um worker Python auxiliar mantém pareamento, sessão local via DPAPI, Whisper
  e chamadas ao Sentry. Ele recebe o áudio escolhido pelo plugin e não inclui
  interface própria ou captura direta do Windows. Áudio e transcrição integral
  não são enviados nem persistidos pela VPN. Somente gatilhos, versão da frase
  e timestamps seguem ao Sentry, que revalida consentimento de clips, conexão e
  escopo Twitch antes de solicitar clips.
- O pareamento troca o JWT temporário do navegador por uma credencial OBS
  aleatória, limitada ao canal e vinculada à sessão Supabase que autorizou a
  emissão. O Sentry guarda somente o hash, verifica a sessão ativa e restringe
  cada chamada do agente ao canal pareado. O arquivo DPAPI guarda essa credencial,
  não o refresh token do navegador; desconectar no OBS revoga a credencial.
- O dock separa configuração, fontes de áudio, frases-gatilho, atividade e cenas.
  Na aba Gatilhos, o dono lista, cria, edita e ativa/desativa frases do canal;
  o worker faz as chamadas autenticadas ao Sentry usando a sessão protegida por
  DPAPI, e recarrega o agente local após cada operação bem-sucedida. Ele mostra
  blocos recebidos, trechos analisados, contagem de detecções e os 100 eventos
  operacionais mais recentes somente em memória local. Uma fila de áudio em
  memória limitada a 300 segundos descarta blocos antigos somente quando o
  processamento excede esse limite; o painel
  distingue perdas durante o carregamento do modelo de atrasos durante a
  inferência. O log não inclui áudio nem transcrição integral. Eventos futuros
  destinados aos overlays do Monitor devem passar por triagem e excluir
  credenciais e chaves privadas.
- Chaves OBS autorizam somente leitura do feed correspondente. Cenas e coleções
  ficam no perfil local do OBS; sincronizá-las na conta VPN permanece como
  evolução futura. Uma migração do worker para C++ será considerada após medir
  benefícios de desempenho, custo de distribuição e manutenção.

## Consequências

O OBS e o SDK nativo são requisitos da integração. O worker Python permanece
isolado como processo local; os controles e a captura ficam no plugin OBS.
