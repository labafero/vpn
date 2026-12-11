# PRD — VPN Monitor

## Resumo

O Monitor é a superfície privada para o streamer conectar sua Twitch, consentir
com monitoramento e clips, acompanhar sessões e revisar possíveis ocorrências.
O valor do produto está em detectar gatilhos e apresentar evidências revisáveis;
transcrever áudio é suporte técnico, não o objetivo do produto.

## Usuários e necessidades

- **Streamer/dono do canal:** controlar conexão, consentimentos, clips e acesso.
- **Administrador VPN:** acompanhar apenas dados autorizados e revisar sinais.
- **Convidado autorizado:** acessar somente sessões e informações concedidas.

## Escopo

- Login central VPN e navegação autenticada entre superfícies.
- Conectar/desconectar Twitch; consentimento de monitoramento e consentimento
  de processamento de clips são distintos.
- Consultar sessões, estado da conexão, convites, clips e ocorrências.
- Compartilhar uma sessão específica com convite de uso único, limitado à sessão
  e ao período autorizado pelo dono.
- Submeter manualmente URL de clip do canal vinculado, com autorização
  incremental `clip_download` e apresentação clara de finalidade e consentimento.
- Ativar captura futura `clip-scheduled-v2`, separada do envio manual. A
  importação histórica exige uma autorização adicional e opcional (`clip-history-v1`);
  sem ela, consultas começam no momento da autorização futura. A tela informa
  que o histórico autorizado vai da criação do canal Twitch até o opt-in.
- Configurar frases-gatilho por canal, ativar/desativar e editar regras. A página
  de detalhe do clip apresenta metadados, origem e timestamps das evidências;
  cada detecção preserva a versão da frase usada.
- O agente Windows opcional captura o loopback do áudio do jogo e pode capturar
  também o microfone como entrada separada; as fontes são misturadas localmente.
  Ele transcreve com Whisper local e solicita clips Twitch para frases
  configuradas. Nos pedidos que incluem o horário do fim da captura, o Sentry
  solicita um recorte do VOD da transmissão atual com margens de 10 segundos
  antes da primeira detecção e 5 segundos depois da última, respeitando o início
  da transmissão. O recorte usa o horário de início da live informado pela
  Twitch e pode variar alguns segundos. Se o VOD ainda não estiver disponível
  ou não cobrir o trecho, o pedido informa a falha sem agendar nova tentativa.
  A detecção mostra origem `Whisper local` e timestamps relativos ao início
  do clip. O link aponta para o VOD selecionado, usando o início informado
  pela Twitch quando disponível. Áudio e transcrição integral ficam no agente.
- O agente lembra os dispositivos e o modelo Whisper escolhidos. Na conta
  Windows atual, o usuário pode optar por lembrar a autorização de captura
  local e a conexão VPN protegida pelo sistema. A captura começa somente após
  o usuário iniciar o monitoramento. Desmarcar a autorização interrompe a
  captura, e desconectar remove a sessão local do agente.
- Consolidar `/clips` nas abas Clipes, Gatilhos, Chave OpenAI e Captura agendada
  e histórico. A lista permite filtrar por estado e modo de captura e buscar por
  título no conjunto completo paginado; `/clips/gatilhos` redireciona para a aba
  correspondente.
- Quando o detalhe do clip inclui `videoId` e `vodOffset`, apresentar o player
  oficial da Twitch sem reprodução automática e permitir abrir cada evidência
  no timestamp correspondente do VOD. Sem esses dados, manter o link canônico
  do clip e os timestamps, explicando que o trecho do VOD não está disponível.
- O detalhe do clip permite retry individual para falhas elegíveis, mostra o
  player VOD durante a busca por captions e usa OpenAI como fallback; erros de
  quota/crédito indicam que o dono deve verificar o faturamento OpenAI.
- Após o processamento, o dono pode aprovar ou retirar a aprovação do clip como
  evidência. Clips aprovados são incluídos na sessão compartilhada quando
  pertencem ao canal da sessão e foram criados entre o início e o fim dela;
  sessões ativas usam o horário de início como limite inferior. Clips sem data
  de criação não são incluídos. A página compartilhada não indica o estado de
  aprovação.
- Configurar uma chave OpenAI por usuário;
  o sistema usa primeiro a chave central, depois a chave pessoal, e apresenta
  somente gatilhos, origem e timestamp.
- Revisar detecções candidatas por frase, origem, timestamp e estado. A revisão
  não altera nem converte uma detecção em decisão automática.

## Histórias e critérios de aceite

- Como streamer, quero saber e controlar o que está sendo monitorado; a UI
  distingue vínculo Twitch, monitoramento de live e processamento de clips.
- Como streamer, quero enviar um clip do meu canal; o Monitor mostra estado de
  recebimento, duplicata e erro sem afirmar que já foi processado.
- Como streamer, quero ativar a consulta agendada para ver clips antigos e
  futuros sem esperar uma nova criação; metadados e análise dependem de
  consentimento e autorização Twitch vigentes.
- Como streamer, quero configurar frases-gatilho e ver no detalhe do clip a
  frase, versão, origem e timestamp que sustentam cada detecção.
- Como revisor, quero abrir uma evidência no timestamp detectado; a ação leva ao
  ponto correspondente e identifica a regra que disparou.
- Como dono, quero aprovar ou retirar a aprovação de um clip processado como
  evidência; somente clips aprovados do intervalo da sessão aparecem para quem
  tem acesso compartilhado àquela sessão.
- Como dono, quero compartilhar somente uma sessão; convite vencido, revogado,
  resgatado ou associado a outra sessão não concede acesso adicional.
- O processamento envia a mídia temporariamente para transcrição OpenAI usando
  primeiro a chave central e depois a chave pessoal do dono. Sem nenhuma chave,
  não produz resultado.
- A tela atualiza estados periodicamente, permite carregar páginas de 50 clips e
  aplica estado, modo de captura e busca por título antes da paginação; a
  configuração de frases não altera detecções já armazenadas.
- Eventos são sinais candidatos, nunca vereditos sobre intenção ou infração.
- Respostas privadas não ficam em cache público e erros não expõem credenciais,
  códigos OAuth, transcrições integrais ou URLs temporárias.

## Não objetivos

- Exibir ou retransmitir uma live continuamente.
- Tratar uma detecção automática como prova de infração.
- Publicar alertas em Discord externo ou matérias automaticamente.
- Executar workers, chamar provedores ou acessar credenciais no navegador.

## Integrações e limites

- Usa a API privada do Sentry através de proxy autenticado e contratos
  `packages/contracts`.
- Sessões e autorização vêm da identidade central; o app não promove usuários
  com `user_metadata`.
- O produto atende somente o dono do canal conectado; não oferece operação
  multiusuário nem hospedagem para contas de terceiros.

## Resultado esperado

O dono controla consentimentos independentes, importa o histórico disponível,
configura frases-gatilho e inspeciona clips e evidências com origem, versão e
timestamp.

## Overlays para OBS

O dono do canal pode gerar quatro fontes de navegador inspiradas no Overlay Deck,
com prévias e fontes de navegador de 1920 × 1080 para uma captura de
2560 × 1080 ajustada à largura da live. Cinema usa duas faixas fixas de 135 px
e Tarja inferior uma faixa fixa de 270 px.
Handcam combina a moldura de câmera no canto inferior direito com o painel de
sinal no topo e as notícias e o último clipe no rodapé. Handcam GIF mantém a
composição e substitui a moldura por um GIF pseudo-aleatório do Openverse,
restringido a licenças CC0, domínio público e CC BY; o overlay mostra título,
autoria, fonte e licença. Cinema distribui os painéis nas duas faixas. Tarja
inferior concentra os dados no rodapé. As quatro fontes mostram o estado da
live, título, categoria, duração e o último clipe com a detecção disponível.
As manchetes recentes do VPN News entram em rotação com a tag da cidade,
independentemente da cidade do canal. O endereço
público do VPN News fica visível junto às manchetes. A opção `dados=1` abre,
na mesma fonte, o painel de canal, consentimentos, gatilhos, sessões, clipes e
detecções.

A emissão ocorre no Monitor autenticado. O OBS abre a URL sem login e recebe
acesso de leitura ao canal pela chave no fragmento da URL. O mesmo link pode
ser aberto e copiado pelo dono no Monitor até ser substituído ou desativado.
Após reconectar o canal à Twitch, o dono deve emitir uma nova chave. Para exibir
um link ativo gerado antes dessa mudança, o dono pode colar a URL do OBS uma
vez e continuar usando o mesmo endereço.
