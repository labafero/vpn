# Fundação da VPN

Referência técnica corrente para identidade, acesso, consentimento e retenção. Decisões transversais: [ADR-0001](../adr/0001-product-surfaces.md), [ADR-0002](../adr/0002-identidade-consentimento-e-dados-privados.md), [ADR-0003](../adr/0003-deteccao-de-clips.md), [ADR-0004](../adr/0004-plugin-obs-e-captura-local.md), [ADR-0005](../adr/0005-aplicacao-unificada.md) e [ADR-0006](../adr/0006-marca-tv-e-plataforma-modular.md). VPN significa Video Productions News; a VPN TV é a marca pública da programação.

## Fronteiras

| Superfície              | Responsabilidade                                                                               | Limite                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| News (layer do Site)    | Matérias, programas, redação, cidades e overlays                                               | Publica conteúdo revisado; não expõe fontes privadas           |
| Monitor (layer do Site) | Experiência autenticada para consentimento, conexão Twitch, sessões, clips e revisão de sinais | Browser usa proxy de mesma origem, nunca o banco privado       |
| vpn-sentry              | Autorização, OAuth, persistência privada e workers                                             | Confere identidade e dono em cada operação                    |
| vpn-site                | Portal público da emissora VPN TV e autenticação central                                       | Sem acesso direto a dados privados                            |
| packages/contracts      | OpenAPI e tipos gerados de API                                                                 | Fonte de formatos compartilhados                              |
| packages/database       | Tipos Supabase gerados                                                                         | Não editar manualmente                                        |

Twitch é uma vinculação a uma conta VPN autenticada por Supabase, não um método alternativo de login. Conectar não habilita coleta: `monitoring_enabled` permanece falso até consentimento separado.

## Acesso

| Ação                            | Público/convidado | Membro             | Dono               | vpn_admin                                     |
| ------------------------------- | ----------------- | ------------------ | ------------------ | --------------------------------------------- |
| Ler notícias públicas           | Sim               | Sim                | Sim                | Sim                                           |
| Ler conexão/canal privado       | Não               | Não                | Próprios           | Todos os metadados                            |
| Conectar/desconectar Twitch     | Não               | Própria vinculação | Própria vinculação | Somente a própria                             |
| Conceder/retirar consentimento  | Não               | Próprio            | Próprio            | Somente o próprio                             |
| Ler tokens                      | Não               | Não                | Não                | Não                                           |
| Gerenciar frases padrão globais | Não               | Não                | Não                | Sim                                           |
| Alterar papel global            | Não               | Não                | Não                | Operação administrativa confiável fora da API |

`auth.users` é a identidade canônica. `public.user_roles` guarda somente `member` ou `vpn_admin`; ausência de registro significa `member`. Dono e convidado são relações, não papéis globais. Papéis de redação não concedem acesso administrativo VPN. A autorização consulta a atribuição atual; `user_metadata` e claims desatualizadas não decidem privilégios.

## Modelo físico

- `public.provider_connections`: um vínculo por usuário e identidade Twitch única; consentimento, identidade do canal e estados `connected`, `expired`, `revocation_pending`, `revoked`.
- `public.channels`: um canal por conexão, dono consistente com ela, monitoramento desabilitado.
- `private.provider_credentials`: tokens cifrados AES-256-GCM, IV/tag, versão da chave, validade, última validação e prazo de revogação. Schema fora da Data API.
- `private.oauth_transactions`: hashes de state/nonce, dono, consentimento, validade de dez minutos e consumo atômico.
- `private.clip_processing_consents`: consentimentos `clip-processing-v1` para envio manual, `clip-scheduled-v2` para captura futura e `clip-history-v1` para consulta histórica opcional. Revisões e revogações são independentes.
- `private.clip_submissions`: URL canônica, ID e metadados permitidos da Twitch, canal dono, modo de captura, estado, tentativas e lease do worker; aprovação de evidência registra horário e autor. Somente `vpn_sentry` lê ou escreve. Não armazena áudio, vídeo ou transcrição integral.
- `private.clip_detections`: frase/versionamento, origem e timestamps mínimos por submissão; somente `vpn_sentry` lê ou escreve.
- `private.clip_discovery_state`: fase backfill/incremental, janelas, cursor de página, lease e conclusão para retomada idempotente. `private.clip_trigger_phrases` guarda regras configuráveis e versões por canal. Ambas são inacessíveis aos papéis de browser.
- `private.user_provider_credentials`: chave OpenAI cifrada por usuário, usada se a chave central do Sentry não estiver configurada; somente `vpn_sentry` lê ou escreve.

RLS protege todas as tabelas públicas. Clientes autenticados podem somente ler os próprios metadados ou os permitidos ao administrador. Escritas acontecem no Sentry com papel Postgres restrito; não usar chave administrativa nas APIs públicas. Índices acompanham chaves estrangeiras e buscas do worker.

## Limites de dados

O schema privado não contém sessões de monitoramento, convites, destinatários,
eventos, evidências, entregas de notificação ou vínculos editoriais. Não conceder
acesso por associação implícita. Qualquer persistência dessas informações
precisa definir proprietário, consentimento, escopo de acesso e retenção; convites
revogados ou vencidos não autorizam leitura.

## Consentimento e OAuth

Versão `monitoring-v1`: o dono aceita vincular sua identidade Twitch para monitoramento privado autorizado. O texto informa que o vínculo não coleta áudio/vídeo, que o administrador VPN acessa metadados e que desconectar retira a autorização local. Checkbox começa desmarcado. Registrar versão e horário somente ao concluir conexão válida.

Authorization Code com escopos vazios, state aleatório de 32 bytes e nonce independente. Proxy Monitor grava cookie HttpOnly, SameSite=Lax, Secure em produção; callback passa pelo proxy com sessão VPN validada. Rejeitar ausência/expiração/reuso de state, nonce incompatível ou identidade VPN diferente. Redirect final fixo em `/conexao`; nunca aceitar destino enviado pelo cliente.

Tokens são trocados, validados e cifrados somente no Sentry. Worker valida no início e em intervalos de até uma hora; refresh serializado por conexão. Chave de cifra de 32 bytes em configuração privada, diferente de credenciais Supabase. Logs e erros não guardam tokens, códigos OAuth, URLs de callback com query nem respostas brutas Twitch.

Desconexão bloqueia uso local imediatamente. Sucesso de revogação remove credenciais; indisponibilidade gera `revocation_pending`, retentativas limitadas a 24 horas e registro operacional sanitizado. Ao terminar o prazo, apagar credenciais, registrar falha remota e orientar o dono a remover a integração no painel Twitch. Não declarar revogação remota confirmada nesse caso.

Após o prazo de revogação, `canReconnect=true` permite nova autorização com consentimento explícito. O estado anterior permanece pendente até que um novo vínculo seja concluído; o registro de falha remota é preservado. Uma autorização expirada mantém os tokens cifrados apenas para desconexão/revogação explícita; nunca para monitoramento. Isso permite ao dono desconectar e reconectar sem um bloqueio permanente.

## Retenção e exclusão

### Clips e processamento

Consentimento de clip não decorre de `monitoring-v1` ou `monitoring-v2`. O streamer autoriza separadamente o envio manual e/ou a captura agendada. Cada submissão aponta para `public.channels`; o Sentry deriva o dono por essa relação, sem confiar em um `owner_id` recebido do cliente. A chave `(channel_id, twitch_clip_id)` impede duplicatas. A ordem de fonte e os limites de execução estão no ADR-0003.

O agente local do OBS envia apenas IDs/versionamento de frases e timestamps das
detecções. Clips recentes usam a criação de clip da live e exigem a concessão
Twitch `clips:edit`; clips atrasados usam o VOD ativo e exigem
`channel:manage:clips`. A concessão é incremental e não decorre do consentimento
de processamento. Para o VOD, o Sentry resolve o ID do vídeo (`id`) pelo ID da
transmissão (`stream_id`) e nunca passa o ID da transmissão como `vod_id`.

Uma referência entra na fila durável e é transcrita pela OpenAI com a chave central do Sentry; se ela não estiver configurada, usa a chave pessoal do dono. Sem ambas, fica em `needs_openai_key` até haver uma chave. A fila é limitada a três pendências por canal e cinco globalmente; um clip é processado por vez, com até três tentativas. Não guardar MP4, áudio, transcrição ou URL temporária da Twitch. Detecções mantêm somente frase, origem e timestamps. Estados terminais mantêm metadados mínimos por 90 dias depois de `finished_at`; a rotina `private.purge_expired_clip_submissions` remove submissões vencidas em cascade. Agendamento da limpeza e do worker requer ativação operacional separada.

Somente o dono aprova clips no estado `completed`. A API de sessão retorna ao
dono, administrador ou convidado autorizado apenas os clips aprovados do mesmo
canal dentro do intervalo da sessão; clips sem `created_at` ficam excluídos.
Essa aprovação não altera a retenção de 90 dias.

### Monitoramento privado

O vínculo OAuth usa `monitoring-v1` e não ativa coleta. O dono precisa aceitar `monitoring-v2` separadamente. Enquanto a conexão estiver válida e o consentimento vigente, Sentry processa somente os eventos Twitch `stream.online` e `stream.offline`; guarda ID, título, categoria e horários. Não há player, áudio ou vídeo. A UI declara monitoramento ativo apenas quando as duas inscrições EventSub estão habilitadas e a primeira reconciliação terminou.

Sessões, hashes de convites de uso único, subscriptions e IDs deduplicados ficam em `private`, fora da Data API; somente o papel `vpn_sentry` tem acesso ao banco. Sentry autoriza dono, administrador ou convidado autenticado por sessão, revalidando concessão e sessão ativa a cada leitura. Desativar ou perder a conexão encerra sessões e revoga convites em transação; limpeza de subscriptions remotas é retentada pelo Cron.

| Categoria                          | Prazo                                                                    | Executor                    |
| ---------------------------------- | ------------------------------------------------------------------------ | --------------------------- |
| Transação OAuth                    | Até 24 horas após expiração                                              | Worker Sentry               |
| Credenciais válidas                | Enquanto conexão autorizada                                              | Sentry                      |
| Credencial de revogação pendente   | Até 24 horas após retirada                                               | Worker Sentry               |
| Consentimento e metadados          | Enquanto conta existir; no máximo 30 dias após solicitação de exclusão   | Operação de exclusão Sentry |
| Mídia/transcrição de processamento | Temporária durante o job; não persistir por padrão                       | Worker Sentry               |
| Resultados mínimos de clip         | Conforme estado; terminais por 90 dias após `finished_at`                | Sentry e rotina de retenção |
| Eventos de monitoramento           | Não persistidos; acesso e retenção devem ser definidos no ADR pertinente | Sentry                      |

Exclusão da conta é uma operação administrativa: retirar autorização, tentar
revogar todas as conexões e, quando a revogação terminar ou vencer seu prazo,
excluir a conta Supabase. Exclusão direta em `auth.users` faz cascade e remove
credenciais locais, mas não revoga Twitch; esse caminho não atende o procedimento.
Os 30 dias são teto, não obrigação de reter: cascade imediato após revogação é
permitido. Publicação editorial não prolonga automaticamente retenção de
evidências.

### Fontes OBS do Monitor e captura local

O dono autenticado no Supabase Auth emite e revoga o token de leitura das fontes em `/overlays`. O Sentry guarda o hash e uma cópia cifrada por conta em `private.account_overlay_tokens`. O agente pareado recupera o token apenas para o canal selecionado e conectado. O token não cria sessão. Ele chega ao OBS no fragmento e ao Sentry pelo cabeçalho `x-vpn-overlay-key`. A substituição ou revogação afeta todas as fontes. News exige participação editorial e as cenas funcionam sem Twitch. A fonte consulta a seleção a cada 1,5 segundo e interrompe a exibição quando o servidor recusa o token. A leitura do feed exige o canal escolhido pelo dono e o mesmo vínculo Twitch ativo. O Sentry verifica a seleção antes e depois da consulta e impede cache. As chaves antigas por canal permanecem isoladas para a versão anterior em produção e não autorizam as novas fontes.
Credenciais de provedores e operações de escrita permanecem fora desse acesso.

Com autorização explícita no dock, o agente pareado sincroniza nomes e IDs das cenas da coleção aberta, cena ativa e instância em `private.obs_scene_controls`. Somente o dono autenticado pode solicitar uma cena anunciada nessa instância. A solicitação expira em quatro segundos e o painel deixa de mostrar a lista após seis segundos sem atualização. Desativar o controle remove o estado pelo agente. Se ele encerrar abruptamente, o último registro permanece até nova sincronização ou exclusão da credencial. O token de leitura da fonte não permite consultar nem controlar cenas locais.

O plugin OBS nativo em C++ controla a interface, as cenas e as fontes de áudio.
Um worker local auxiliar recebe somente o áudio dessas fontes e mantém o
pareamento, a sessão protegida por DPAPI, o Whisper local e as chamadas ao
Sentry. Ele não oferece uma segunda interface nem captura dispositivos do
Windows. A captura inicia por ação do dono no plugin ou após habilitar seu início
automático para live/gravação. Áudio e transcrição não são enviados nem
persistidos pelo Sentry; somente gatilhos, versões e timestamps seguem o fluxo
consentido de clips.

O pareamento do agente OBS troca o JWT temporário do navegador por uma
credencial aleatória vinculada ao dono, ao canal e ao `session_id` Supabase que
autorizou a emissão. `private.obs_agent_credentials` guarda somente o hash da
credencial; o Sentry confere a sessão ativa em cada operação e permite apenas
leituras e gravações previstas para aquele canal. Reparear substitui a credencial
anterior do canal; desconectar no OBS a remove. O segredo em claro fica no
arquivo local protegido por DPAPI, sem persistir o refresh token do navegador.
