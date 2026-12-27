# PRD — VPN Monitor

## Próxima versão

O painel /monitor mantém o controle de fontes pelo titular. Compartilhar uma evidência exige autorização específica por cidade e permite revogação. A [ADR 0005](../../docs/adr/0005-aplicacao-unificada.md) prevalece sobre a divisão atual descrita abaixo.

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
- O plugin OBS nativo opcional controla a interface, as cenas e a seleção de
  fontes de áudio já configuradas no OBS. Um worker local recebe essas fontes,
  mistura-as e transcreve com Whisper; não captura dispositivos do Windows
  diretamente. Ele envia ao Sentry somente as frases-gatilho correspondentes,
  suas versões e timestamps aproximados; áudio e transcrição integral ficam
  locais. Detecções recentes podem criar clips de até 60 segundos pela API de
  live da Twitch com `clips:edit`. Detecções mais antigas usam `Create Clip From
VOD`, com o ID real do vídeo resolvido pelo `stream_id` da transmissão ativa;
  esse caminho exige `channel:manage:clips` e gravação do VOD. O recorte mantém
  até 10 segundos antes da primeira detecção e 5 segundos depois da última,
  dentro do limite de 60 segundos. O Sentry usa o horário da transmissão e o
  início informado pela Twitch para associar as evidências ao clip. Se o VOD ou
  o trecho não estiver disponível, informa a falha sem agendar nova tentativa.
  A origem aparece como `Whisper local`; o Sentry não enfileira transcrição
  OpenAI para esse clip.
- O plugin lembra as fontes selecionadas e se a detecção deve iniciar com live
  e/ou gravação; essas opções começam desativadas. O estado local é protegido
  pelo Windows; **Desconectar** revoga a credencial limitada do agente. A aba
  **Gatilhos** permite listar, criar, editar e ativar/desativar frases do canal
  conectado e recarrega o agente após alterações. Cenas e coleções ainda ficam
  no perfil local do OBS. O dock separa Configuração, Áudio, Gatilhos, Atividade
  e Cenas; o modelo Whisper padrão é Base. A atividade mostra blocos recebidos,
  trechos analisados, detecções, atrasos e os últimos 100 eventos operacionais
  em memória local. Áudio e transcrição integral não entram nesse log. A fila
  limitada distingue perdas durante o carregamento do Whisper de perdas quando
  a inferência não acompanha o fluxo.
- Consolidar `/clips` nas abas Clipes, Gatilhos, Chave OpenAI e Captura agendada
  e histórico. A lista permite filtrar por estado e modo de captura e buscar por
  título no conjunto completo paginado; `/clips/gatilhos` redireciona para a aba
  correspondente.
- Quando o detalhe do clip inclui `videoId` e `vodOffset`, apresentar o player
  oficial da Twitch sem reprodução automática e permitir abrir cada evidência
  no timestamp correspondente do VOD. Sem esses dados, manter o link canônico
  do clip e os timestamps, explicando que o trecho do VOD não está disponível.
- O detalhe do clip permite retry individual para clips sem gatilhos e falhas elegíveis. Mostra o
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

O painel autenticado em `/overlays` separa Fonte VPN e Cenas do OBS. Uma única URL `/overlays/fonte#<token>` acompanha a seleção da conta. Coloque a Fonte de Navegador acima do jogo e use Ocultar para deixá-la transparente. O token é de leitura e permite consultar o feed do canal selecionado. Mantenha o link em segredo.

Em `/overlays`, a aba Cenas oferece quatro cenas animadas em loop para início, pausa, encerramento e fora do ar. A cena acompanha as dimensões da Fonte de Navegador, incluindo 1920 × 1080 e 2560 × 1080.

O dono do canal pode escolher quatro estilos inspiradas no Overlay Deck,
com prévias e fontes de navegador de 1920 × 1080 para uma captura de
2560 × 1080 ajustada à largura da live. Cinema usa duas faixas fixas de 135 px
e Tarja inferior uma faixa fixa de 270 px.
Handcam combina a moldura de câmera no canto inferior direito com o painel de
sinal no topo e as notícias e o último clipe no rodapé. Handcam GIF mantém a
composição e substitui a moldura por um GIF pseudo-aleatório do Openverse,
restringido a licenças CC0, domínio público e CC BY; o overlay mostra título,
autoria, fonte e licença. Cinema distribui os painéis nas duas faixas. Tarja
inferior concentra os dados no rodapé. Os quatro estilos mostram o relógio e o nome
do personagem da cidade configurada na transmissão. Sem personagem, o nome fica
oculto. O login da Twitch aparece apenas à direita de “Último clipe”, quando
há clipe. O painel mantém a detecção disponível. As manchetes recentes entram
em rotação com os badges VPN News e cidade, nessa ordem,
independentemente da cidade do canal. O endereço
público do VPN News fica visível junto às manchetes. A opção Mostrar painel de dados abre,
na mesma fonte, o painel de canal, consentimentos, gatilhos, sessões, clipes e
detecções.

O dono cria, substitui ou revoga o token em Overlays, sem depender da Twitch. Na aba Monitor, escolhe ou desvincula o canal que fornece os dados sem trocar a URL. Reconectar a Twitch exige selecionar novamente o canal. A aba News exige acesso editorial. As fontes anteriores com UUID ou chave de canal devem ser atualizadas uma vez no OBS.

Para controlar o OBS pelo celular, habilite **Permitir troca de cenas pelo VPN** no plugin pareado. O painel Cenas do OBS exibe até 200 cenas da coleção atual e informa a cena ativa conforme a confirmação do OBS. A troca de coleção desliga o controle. A troca real de cena independe da seleção da Fonte VPN e não inicia gravação ou transmissão.

## Frases padrão

Em `/admin/frases`, o administrador VPN cadastra, edita, ativa, desativa e exclui
gatilhos globais. A lista inicial substitui uma única vez a configuração anterior.
Canais novos recebem os padrões vigentes. Depois disso, a sincronização preserva
as frases pessoais e as cópias editadas pelo dono. Uma escolha local de ativação
prevalece mesmo quando o padrão muda de nome. Se houver texto equivalente,
a frase pessoal prevalece. O Monitor e o OBS leem a configuração do canal.
