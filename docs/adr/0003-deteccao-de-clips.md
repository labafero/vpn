# ADR-0003: Fontes para detecção em clips

- **Estado:** Aceita
- **Data:** 2026-10-31
- **Contexto de produto:** [PRD do Monitor](../product/monitor.md) e
  [PRD do Sentry](../product/sentry.md)

## Decisão

- Transcrever os clips pela API da OpenAI com a chave central do projeto. Se ela
  não estiver configurada, usar a chave pessoal do dono daquele canal. Se
  nenhuma chave estiver configurada, registrar que falta uma fonte de texto e
  não gerar detecção.
- O processamento automático continua usando a transcrição OpenAI. Em uma nova
  tentativa manual, o Sentry procura primeiro captions do VOD associado ao clip
  pelo player interativo oficial da Twitch; só quando o VOD ou as captions não
  estiverem disponíveis, envia o job à fila de transcrição OpenAI.
- Se captions disponíveis não contiverem frase-gatilho, concluir sem detecção e
  sem chamar OpenAI. A transcrição integral fica apenas em memória durante a
  análise e nunca é persistida nem incluída em logs.
- O dono pode solicitar nova tentativa individual para clips sem gatilhos, com falha
  ou fonte indisponível. Evidências e aprovações anteriores são preservadas.
  O pedido respeita consentimento vigente, usa prioridade na fila
  e não cria duplicatas de detecções.
- Logs estruturados registram etapa, resultado, código/tipo HTTP seguro, ID de
  requisição do provedor e origem da chave, sem credenciais, URL assinada,
  legenda ou mensagem bruta do provedor. Erros de crédito OpenAI ficam
  identificados como `quota_exceeded`.
- Guardar chaves OpenAI por usuário, criptografadas no schema privado, sem nunca
  retorná-las à interface. O dono pode substituir ou remover a própria chave.
- Baixar mídia para transcrição OpenAI, processá-la temporariamente e removê-la
  em sucesso ou falha. Limitar o MP4 temporário a 128 MiB. Extrair com FFmpeg
  a primeira faixa de áudio em MP3 mono de 16 kHz e 64 kbps. Enviar somente
  o áudio à OpenAI, respeitando o limite de 25 MiB. Não persistir a transcrição
  completa.
- Persistir apenas gatilhos, origem e timestamps necessários à revisão humana.
- Para uma detecção local recente, criar um clip de até 60 segundos diretamente
  da live com `clips:edit`. A janela recente reserva margem para a latência entre
  a captura OBS e a publicação da Twitch. Para detecções mais antigas, criar o
  clip a partir do VOD em gravação, com `channel:manage:clips`; localizar o ID do
  vídeo pelo `stream_id` da live, pois o ID do vídeo e o da transmissão são
  valores diferentes. Se a Twitch não estiver gravando o VOD ou ainda não tiver
  disponibilizado o trecho, retornar um erro explícito sem criar evidência
  incompleta.
- A criação de clip na Twitch é assíncrona. Consultar o ID retornado por até 60
  segundos antes de registrar falha por timeout, conforme a API oficial.
  Referências: [Clips API](https://dev.twitch.tv/docs/api/reference/clips) e
  [Videos API](https://dev.twitch.tv/docs/api/reference/videos).
- O dono configura frases-gatilho por canal; não há frases padrão. Cada job usa
  um snapshot das frases habilitadas e cada detecção preserva o ID, a versão e o
  texto daquela configuração, sem reescrever evidências após edições.
- A descoberta futura começa no consentimento `clip-scheduled-v2`. O backfill
  histórico só começa com opt-in separado `clip-history-v1`, cobre a criação do
  canal Twitch até esse opt-in, é retomável e separado da fila de análise.
- A execução é restrita ao dono do canal e aos limites configurados na Vercel. O consumo da
  chave central fica na conta do projeto; o consumo da chave pessoal fica na
  conta do usuário.

## Consequências

Clips enviados usam primeiro a chave central; o consumo é cobrado no projeto.
Quando ela não estiver configurada, a chave pessoal é usada e o consumo fica na
conta OpenAI do usuário. Sem chave, o Sentry conserva os metadados e informa que
não há fonte de transcrição. As detecções permanecem candidatas para revisão,
não conclusões sobre intenção.

Clips descobertos permanecem listados enquanto aguardam capacidade, frases ou
uma chave OpenAI. A importação não depende da criação de um novo clip. Jobs de
descoberta e análise têm agendas independentes; consentimento agendado revogado
impede consultas, download e resultados posteriores.
