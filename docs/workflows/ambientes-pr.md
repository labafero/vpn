# Production e Preview

| Ambiente | Gatilho | Site | API e banco |
| --- | --- | --- | --- |
| Production | Push ou merge em `main` | `https://vpn.labafero.com` | Sentry de produção e Supabase `VPN_RP` |
| Preview | PR interna para `main` com CI verde | `https://vpn-pr-<número>.labafero.com` | Sentry do mesmo SHA e Supabase `VPN_RP` |

## Qual execução acompanhar

| Objetivo | Execução no GitHub Actions | Aprovação humana |
| --- | --- | --- |
| Validar o código e testar SQL isolado quando selecionado | [ci](https://github.com/labafero/vpn/actions/workflows/ci.yml) | Nenhuma para PR interna |
| Publicar Preview sem migrations novas | [Entrega da PR](https://github.com/labafero/vpn/actions/workflows/entrega.yml) | Nenhuma. `migrate` fica `skipped` |
| Aplicar migrations novas antes do Preview | **Entrega da PR** → `migrate` | Aprovar autoriza escrita real em `VPN_RP` |
| Testar a conexão e a revisão sem aplicar SQL | [Validar migrations sem escrita](https://github.com/labafero/vpn/actions/workflows/validar-migrations.yml) | Aprovar libera somente a simulação |
| Retirar o domínio ao fechar ou integrar a PR | [Remover alias da PR](https://github.com/labafero/vpn/actions/workflows/fechar-preview.yml) | Nenhuma |

As duas execuções de banco usam o mesmo ambiente `supabase-production`. Antes de aprovar, conferir **nome do workflow, job e SHA**. A simulação manual é opcional e independente do pipeline de entrega.

## Caminho da PR

1. Abrir, reabrir ou atualizar uma PR executa [ci](../../.github/workflows/ci.yml). Quando selecionados pela CI, os testes SQL rodam em uma instância descartável no GitHub. Forks ficam sem acesso aos jobs de entrega.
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

## Configuração dos ambientes

- Os workflows precisam estar em `main`. Os dois [GitHub Environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) aceitam somente a branch `main`, onde rodam os workflows privilegiados. O código da PR não é executado no runner privilegiado. Não carregar artefatos ou caches produzidos pela PR.
- `supabase-production` exige revisão de `anilsonlopes`, que pode revisar manualmente a própria execução. O bypass administrativo está desativado. Guardar exclusivamente nesse ambiente o secret `SUPABASE_DB_URL` com URI Postgres de `VPN_RP`, senha codificada para URL e TLS. Preferir Session Pooler na porta 5432 para runners IPv4.
- `pr-preview` dispensa aprovação. Definir nele o secret `VERCEL_TOKEN` da equipe e conferir as variáveis públicas do repositório `NUXT_PUBLIC_SUPABASE_URL` e `NUXT_PUBLIC_SUPABASE_KEY`. Não reutilizar sessões pessoais do terminal.
- Na Vercel, manter produção em `main`, Preview protegido e o segredo do proxy `NUXT_SENTRY_PROTECTION_BYPASS_SECRET` somente no servidor do Site em Preview. Conferir credenciais de Preview do Sentry, origens e URLs de retorno antes de testar. Preservar credenciais privadas fora do navegador. Não disparar workers ou integrações reais como teste.
- A política de eventos do repositório permite `pull_request_target` especificamente para `.github/workflows/fechar-preview.yml`. Manter o checkout da branch base. Se a limpeza falhar antes de iniciar o job, conferir o caminho e a permissão da política antes de tentar novamente. Nunca executar código da PR com o token de limpeza.

## Conferir a credencial sem aplicar migrations

Usar o [workflow manual](../../.github/workflows/validar-migrations.yml) para verificar o secret após configuração ou rotação, ou quando solicitado. Não criar PR com migration fictícia. O teste considera apenas as versões em `main`.

1. Conferir se já existe uma execução em andamento. Em **Actions → Validar migrations sem escrita → Run workflow**, selecionar `main`. Pela CLI, executar apenas quando for necessário iniciar uma nova simulação.

   ```bash
   gh run list --workflow validar-migrations.yml --limit 5
   gh workflow run validar-migrations.yml --ref main
   ```

2. Enviar ao revisor o link retornado. Em `waiting`, confirmar o job **Simular migrations de VPN_RP sem aplicar SQL** e selecionar **Review deployments → supabase-production → Approve and deploy**. O agente acompanha a mesma execução sem aprová-la pelo usuário.

   ```bash
   gh run watch <id> --exit-status
   gh run view <id> --json status,conclusion,url,headSha
   ```

3. Conferir a saída de [dry_run.py](../../scripts/ci/dry_run.py). O script verifica a URI, consulta o histórico, executa `supabase db push --dry-run --skip-vault` e compara as versões novamente. Registrar quantidade de versões locais, pendências e resultado da comparação. Histórico inalterado pode coexistir com pendências.
4. Se a URI for rejeitada antes da conexão, conferir o ambiente, a data de atualização do secret e o formato aceito por [check_url](../../scripts/ci/delivery.py). Para o Session Pooler de `VPN_RP`, usar host `aws-1-us-east-2.pooler.supabase.com`, porta `5432`, usuário `postgres.<ref>`, banco `postgres`, senha codificada para URL e `sslmode=require`. Nunca registrar a URI nem pedir a senha pelo chat. Após corrigir o secret, iniciar nova execução e obter nova aprovação.

O sucesso comprova o acesso do job ao secret, a conexão e a leitura do histórico. A permissão de escrita e a aplicação de uma migration nova só podem ser verificadas numa entrega real autorizada.

## Evidências de implantação

- A [PR #73](https://github.com/labafero/vpn/pull/73) instalou o fluxo. A [PR temporária #74](https://github.com/labafero/vpn/pull/74) validou o [Preview sem migrations](https://github.com/labafero/vpn/actions/runs/51978502066) e a [remoção do alias](https://github.com/labafero/vpn/actions/runs/51979086300). O domínio temporário foi removido.
- A [PR #75](https://github.com/labafero/vpn/pull/75) adicionou a simulação. O [dry run aprovado](https://github.com/labafero/vpn/actions/runs/51999528167) encontrou 42 versões locais, nenhuma pendência e histórico inalterado. Esses números pertencem àquela execução. Consultar o histórico atual a cada entrega.
