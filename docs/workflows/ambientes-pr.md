# Production e Preview

| Ambiente | Gatilho | Site | API e banco |
| --- | --- | --- | --- |
| Production | Push ou merge em `main` | `https://vpn.labafero.com` | Sentry de produção e Supabase `VPN_RP` |
| Preview | PR interna para `main` com CI verde | `https://vpn-pr-<número>.labafero.com` | Sentry do mesmo SHA e Supabase `VPN_RP` |

## Caminho da PR

1. Abrir, reabrir ou atualizar uma PR executa [ci](../../.github/workflows/ci.yml). Os testes SQL rodam em uma instância descartável no GitHub. Forks ficam sem acesso aos jobs de entrega.
2. O evento [workflow_run](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run) inicia [Entrega da PR](../../.github/workflows/entrega.yml) a partir da versão em `main`. O job `plan` exige PR interna aberta do mantenedor, SHA atual e destino `main`. Compara a árvore de migrations com a de `main`. Versões repetidas, fora de ordem, removidas ou editadas bloqueiam a entrega. Se a PR não incluir as últimas migrations de `main`, atualize a branch e aguarde a nova CI.
3. Sem arquivos SQL novos em `supabase/migrations/`, o workflow pula `migrate` e segue automaticamente para `preview`. Com migrations novas, somente `migrate` aguarda a revisão descrita abaixo. Rejeição ou falha impede publicar a nova versão do preview.
4. O job `preview` envia os fontes à Vercel para build remoto do Sentry e depois do Site. O proxy usa `NUXT_SENTRY_URL` do Sentry da PR com sufixo `/api/v1`. O job confere projeto, SHA, target e READY antes de associar o [alias](https://vercel.com/docs/cli/alias). Para a PR 42, o domínio é `vpn-pr-42.labafero.com`. Confirmar TLS, proteção, retorno de Auth, cookies restritos ao host e acesso ao Sentry. READY não comprova a integração funcional.
5. Conferir o resultado de **Entrega da PR** para o SHA atual antes do merge. O workflow é separado da CI e não impõe sozinho proteção de branch. O merge em `main` dispara produção pela integração Git da Vercel. Não reaplica SQL.
6. [Remover alias da PR](../../.github/workflows/fechar-preview.yml) trata o fechamento, inclusive após merge. Remove apenas o alias correspondente ao Site e à PR. Os deployments seguem a retenção da Vercel.

## Aprovação das migrations

Production e Preview compartilham banco, Auth e Storage. A escrita afeta produção antes do merge. Fechar a PR ou reverter o código não desfaz o SQL.

1. Em **Actions → Entrega da PR**, conferir o resumo de `plan`, número da PR, SHA e links dos arquivos SQL. Revisar impacto nos dados, permissões, compatibilidade com a produção em execução e recuperação. Adiar remoções incompatíveis para uma entrega posterior.
2. Na execução correspondente, selecionar **Review deployments → supabase-production → Approve and deploy** ou rejeitar. A [aprovação do GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments) libera a credencial só para esse job. Não aprovar automaticamente pelo agente, nem substituir a revisão por execução direta da CLI.
3. Depois da aprovação, o job revalida a PR e o destino. Compara o histórico remoto, recusa pendências fora da PR, executa [db push](https://supabase.com/docs/reference/cli/supabase-db-push) primeiro em dry run e depois sem seed nem atualização do Vault. Confere o histórico final. O job usa apenas os arquivos SQL da árvore revisada em diretório temporário.
4. Cada nova execução com SQL novo em relação a `main` pede revisão novamente. Versões já aplicadas não são executadas outra vez. Nunca editar SQL já aplicado, mesmo antes do merge. Corrigir com nova versão. Se uma PR com migration aplicada for encerrada sem merge, reconciliar o histórico antes da próxima entrega de banco. Não usar reset ou repair automático.

## Configuração e ativação

- Os workflows precisam estar em `main`. Os dois [GitHub Environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) aceitam somente a branch `main`, onde rodam os workflows privilegiados. O código da PR não é executado no runner privilegiado. Não carregar artefatos ou caches produzidos pela PR.
- `supabase-production` exige revisão de `anilsonlopes`, com autoaprovação pelo próprio autor permitida. Guardar exclusivamente nesse ambiente o secret `SUPABASE_DB_URL` com URI Postgres de `VPN_RP`, senha codificada para URL e TLS. Preferir Session Pooler na porta 5432 para runners IPv4.
- `pr-preview` dispensa aprovação. Definir nele o secret `VERCEL_TOKEN` da equipe e conferir as variáveis públicas do repositório `NUXT_PUBLIC_SUPABASE_URL` e `NUXT_PUBLIC_SUPABASE_KEY`. Não reutilizar sessões pessoais do terminal.
- Na Vercel, manter produção em `main`, Preview protegido e o segredo do proxy `NUXT_SENTRY_PROTECTION_BYPASS_SECRET` somente no servidor do Site em Preview. Conferir credenciais de Preview do Sentry, origens e URLs de retorno antes de testar. Preservar credenciais privadas fora do navegador. Não disparar workers ou integrações reais como teste.
- Fazer a primeira validação com uma PR interna sem SQL. Confirmar que `migrate` foi pulado, verificar o alias e sua remoção ao fechar. Exercitar a aprovação com uma mudança de banco real revisada. Não criar migrations de teste no banco compartilhado.

## Conferir a credencial sem aplicar migrations

Em **Actions → Validar migrations sem escrita → Run workflow**, selecionar `main`. Revisar a execução pelo nome **Simular migrations de VPN_RP sem aplicar SQL** e aprovar o ambiente `supabase-production`. A aprovação vale somente para essa execução.

O [workflow manual](../../.github/workflows/validar-migrations.yml) usa a credencial protegida, consulta as versões, roda `supabase db push --dry-run --skip-vault` e compara o histórico novamente. A simulação comprova conexão e leitura do histórico. Não testa permissões de escrita nem substitui a revisão das migrations reais.
