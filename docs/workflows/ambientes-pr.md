# CI, migrations e produção

As PRs executam a CI e testam SQL em banco isolado. Site e Sentry só são publicados pela integração Git da Vercel a partir de `main`. As PRs não recebem deployment nem domínio próprio.

Após a CI verde de uma PR interna para `main`, [Entrega da PR](../../.github/workflows/entrega.yml) usa o código da branch padrão. O job `plan` confere o SHA atual da PR e compara as migrations com `main`. Sem novas migrations, `migrate` é pulado. Com novas migrations, revisar o SQL antes do merge. A aprovação de banco e a autorização de merge são independentes.

## Proteção de main

A regra de `main` exige PR atualizada com a base e dois resultados do GitHub Actions no SHA da PR. O job `ci` consolida os testes. O status `vpn/migrations` começa pendente e só passa se o plano confirmar ausência de migrations novas ou se `migrate` terminar com sucesso após conferir o histórico remoto. Uma aprovação sozinha não libera o merge. Se a base mudar, atualizar a branch e aguardar a nova CI.

O workflow `workflow_run` executa na revisão de `main`. Por isso, `plan` e `report` publicam o status explicitamente em `workflow_run.head_sha`. Apenas esses jobs recebem `statuses: write`. Somente `migrate` recebe a credencial do banco. Se o resultado faltar, verificar a execução de **Entrega da PR** correspondente ao SHA e corrigir a causa antes de repetir a execução.

## Aprovação das migrations

Site e Sentry usam o banco de produção `VPN_RP`. A escrita afeta produção antes do merge. Fechar a PR ou reverter o código não desfaz o SQL.

1. Em **Actions → Entrega da PR**, conferir o resumo de `plan`, número da PR, SHA e links dos arquivos SQL. Revisar impacto nos dados, permissões, compatibilidade com a produção em execução e recuperação. Adiar remoções incompatíveis para uma entrega posterior.
2. Na execução correspondente, selecionar **Review deployments → supabase-production → Approve and deploy** ou rejeitar. A [aprovação do GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments) libera a credencial só para esse job. Não aprovar automaticamente pelo agente, nem substituir a revisão por execução direta da CLI.
3. Depois da aprovação, o job revalida a PR e o destino. Compara o histórico remoto, recusa pendências fora da PR, executa [db push](https://supabase.com/docs/reference/cli/supabase-db-push) primeiro em dry run e depois sem seed nem atualização do Vault. Confere o histórico final. O job usa apenas os arquivos SQL da árvore revisada em diretório temporário.
4. Cada nova execução com SQL novo em relação a `main` pede revisão novamente. Versões já aplicadas não são executadas outra vez. Nunca editar SQL já aplicado, mesmo antes do merge. Corrigir com nova versão. Se uma PR com migration aplicada for encerrada sem merge, reconciliar o histórico antes da próxima entrega de banco. Não usar reset ou repair automático.

## Configuração dos ambientes

- Os workflows precisam estar em `main`. O [ambiente do GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) aceita somente a branch `main`, onde rodam os workflows privilegiados. O código da PR não é executado no runner privilegiado. Não carregar artefatos ou caches produzidos pela PR.
- `supabase-production` exige revisão de `anilsonlopes`, que pode revisar manualmente a própria execução. O bypass administrativo está desativado. Guardar exclusivamente nesse ambiente o secret `SUPABASE_DB_URL` com URI Postgres de `VPN_RP`, senha codificada para URL e TLS. Preferir Session Pooler na porta 5432 para runners IPv4.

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
