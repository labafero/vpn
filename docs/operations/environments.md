# Ambientes e serviços

Contas, vínculos e estado remoto mudam; consulte Vercel e Supabase CLI antes de
operar e nunca registre valores de credenciais. O estado de deployments e o
alinhamento de migrations são transitórios: revalide-os na plataforma/CLI em vez
de confiar em observações antigas deste arquivo.

## Local

- Repositório: `/home/ank/labafero/vpn`, WSL2, Node 24.24.0 via NVM e pnpm 11.1.3.
  A CI usa Node 22.
- Vercel CLI 68.10.0, Supabase CLI 2.119.0 e GitHub CLI 2.108.0 disponíveis.
- Os dois aplicativos têm `.env.example`. Os arquivos `.env` locais usam a URL
  e a chave pública do Supabase hospedado. Site usa a porta 3000 e Sentry,
  a 3003. Os segredos do servidor ainda não estão configurados.

## GitHub Actions

O [fluxo de entrega](../workflows/ambientes-pr.md) usa o mesmo Supabase `VPN_RP` em Production e Preview. Os dois ambientes protegidos aceitam somente a branch `main`.

| Ambiente | Secret | Uso | Revisão |
| --- | --- | --- | --- |
| `pr-preview` | `VERCEL_TOKEN` | Publicar Site e Sentry e remover o alias da PR | Automático |
| `supabase-production` | `SUPABASE_DB_URL` | Simulação manual ou aplicação de migrations | `anilsonlopes`, sem bypass administrativo |

O repositório fornece `NUXT_PUBLIC_SUPABASE_URL` e `NUXT_PUBLIC_SUPABASE_KEY` como variáveis públicas. Revalidar os [ambientes](https://github.com/labafero/vpn/settings/environments) e a política de eventos específica de `fechar-preview.yml` ao diagnosticar acesso. O [histórico de validação](../workflows/ambientes-pr.md#evidências-de-implantação) registra o que foi comprovado.

## Vercel

Equipe `anilson-lopes-projects` (Quila projects); os projetos estão vinculados ao repositório
`labafero/vpn` com raiz correspondente ao aplicativo.

| Aplicativo | Projeto       | Domínio                    |
| ---------- | ------------- | -------------------------- |
| Site       | `vpn-site`    | `vpn.labafero.com`         |
| Sentry     | `vpn-sentry`  | `vpn-sentry.labafero.com`  |

Os domínios de produção usam autenticação VPN própria; a proteção dos previews
permanece ativa. A interface do Monitor exige autenticação. Deployments de
produção são direcionados por app; publicar um deles não autoriza publicar os
demais.

A configuração Git de Site e Sentry permite somente `main`. O GitHub Actions coordena os builds remotos de Preview. Conferir o deployment e o SHA conforme [publicação](../workflows/publicacao.md).

Variáveis privadas ficam somente no projeto Sentry:

- `NUXT_TWITCH_EVENTSUB_SECRET` e `NUXT_TWITCH_EVENTSUB_CALLBACK` para EventSub.
- `NUXT_TWITCH_CRON_SECRET` para validação agendada de credenciais Twitch.
- `NUXT_CLIP_WORKER_SECRET` para autenticar o worker de clips.
- `NUXT_CLIP_DEBUG` habilita eventos diagnósticos adicionais e sanitizados para
  descoberta, download e transcrição de clips (`true` para habilitar; padrão
  `false`). Falhas sempre incluem um `diagnosticCode` seguro. O modo detalhado
  registra janelas e contagens, variante de download e tamanho da mídia; nunca
  registra URLs, tokens, respostas brutas, mídia ou transcrições. Na Vercel, a
  nova variável requer outro deploy para entrar em vigor.
- `NUXT_OPENAI_API_KEY` é opcional e central. Quando configurada, é usada antes
  da chave OpenAI individual do dono; a chave individual é cifrada no schema
  `private` e não é devolvida pela API.

## Supabase

Projeto `VPN_RP`, ref `zxzigoaddoslkokbzmyc`, região `us-east-2`. Antes de
qualquer alteração, revalidar a ref vinculada e o estado das migrations com a
Supabase CLI. A CI usa uma instância isolada para testes; ela não aplica
migrations neste projeto hospedado.

A configuração registrada prevê `vpn-clip-processing` a cada minuto
(`* * * * *`), com no máximo um clip por chamada e uma análise ativa global, e
`vpn-clip-discovery` a cada 5 minutos (`*/5 * * * *`). Confirme `schedule` e
`active` antes de assumir que os jobs estão executando, usando
`SELECT jobid,jobname,schedule,active FROM cron.job` no projeto vinculado.
A URL do worker, seu segredo e o bypass de proteção Vercel ficam no Vault sob os
nomes `vpn_clip_worker_url`, `vpn_clip_worker_secret` e
`vpn_vercel_cron_bypass`. A operação para agendar a limpeza automática de
submissões vencidas está descrita em
[`schedule-clip-retention.sql`](../../supabase/operations/schedule-clip-retention.sql).
O worker de descoberta usa `/api/internal/clips/discover`; seu SQL deriva essa
rota da URL configurada para `/api/internal/clips/process` e compartilha o
segredo e o bypass existentes.

O cron de validação Twitch é separado do processamento de clips; verifique seu
estado atual antes de diagnosticar qualquer falha.

## Twitch

Para conectar um canal pelo Monitor, cadastre
`https://vpn.labafero.com/api/sentry/provider-connections/twitch/callback`
no [console da Twitch](https://dev.twitch.tv/console/apps) e use o mesmo valor em
`NUXT_TWITCH_REDIRECT_URI` no Sentry. O valor de `NUXT_MONITOR_ORIGIN` nos dois
projetos deve ser `https://vpn.labafero.com`. Confirme o retorno a
`/monitor/conexao` após autorizar e após cancelar. Um 401 sem sessão confirma
apenas a proteção da rota.

O login da conta VPN via Twitch passa pelo Supabase Auth e usa o callback do
provedor indicado pelo Supabase. O retorno ao Site usa `/auth/callback`.
Revise os Redirect URLs do Supabase após a migração e retire as entradas dos
domínios desativados e padrões que ainda os aceitem.

EventSub aponta para `https://vpn-sentry.labafero.com/api/eventsub/twitch`.
Client IDs, tokens e segredos não devem ser copiados para documentação ou
mensagens.
