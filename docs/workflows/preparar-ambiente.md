# Preparar ambiente para desenvolver e publicar

Consultar [Production e Preview](ambientes-pr.md) para o fluxo por PR. O Supabase é compartilhado. Validar por leitura e preservar a autorização específica para escritas.

Procedimento da skill [vpn-environment](../../.agents/skills/vpn-environment/SKILL.md). A política comum está em [entrega](entrega.md); conta e destinos ficam em [ambientes](../operations/environments.md). Este procedimento não autoriza deploy ou alteração de banco.

## Descobrir o que falta

Conferir branch/worktree, alterações locais, `.nvmrc`, `packageManager` da raiz, versões na CI, vínculos `.vercel/project.json`/`.vercel/repo.json`, `supabase/.temp/project-ref` e nomes de variáveis, sem imprimir valores privados.

No shell, verificar `command -v`/`type -a` e versões de Node, pnpm, Vercel, Supabase e GitHub CLI quando a tarefa envolver PR/CI. No WSL, um pnpm em `/mnt/c/...` e erro de socket não demonstram problema do projeto: carregar NVM e usar ferramentas Linux. NVM já instalado não deve ser reinstalado por falta de Node no PATH.

## Escolher a validação

1. Consultar a PR e os checks do SHA atual no GitHub. A CI executa o build dos apps afetados e os testes de banco em stack isolada. Para conferir uma interface publicada, usar [publicação](publicacao.md) e verificar o SHA do deployment.
2. Para preparar acessos, seguir diretamente para [acesso às contas](#acesso-às-contas). Usar sessões existentes por CLI, API ou MCP. Se faltar uma ferramenta, instalar apenas o necessário para a operação.
3. Executar localmente apenas validações pertinentes que ainda precisem de evidência. Não iniciar Site, Sentry, Docker ou Supabase local, nem fazer builds locais sem pedido explícito. Se faltar um preview, registrar a lacuna. Não criar deploy nem iniciar servidor por conta própria.

## Runtime e dependências para checks locais

Aplicar esta seção somente quando o check precisar do runtime ou das dependências do workspace.

Instalar NVM pelo [procedimento oficial](https://github.com/nvm-sh/nvm#installing-and-updating) apenas quando ausente. Na raiz do repositório:

```bash
source "$HOME/.nvm/nvm.sh"
nvm install
nvm use
node --version
```

Usar a versão de pnpm em `package.json` (atualmente 11.1.3). Se faltar, instalar no runtime Linux; não usar o pnpm do Windows no WSL. Definir Node 24 como padrão do usuário só se isso estiver autorizado. A `.nvmrc` seleciona Node 24 no projeto; a CI ainda pode usar outra versão e deve ser consultada.

```bash
npm install --global pnpm@11.1.3
pnpm install --frozen-lockfile
```

Instalar CLIs somente quando necessário e verificar as opções com `--help`. Versões comprovadas constam no registro de ambientes; não assumir que são a versão mais recente. Supabase tem versão fixa na CI: usar distribuição oficial compatível, não `npm install -g supabase`. Descobrir arquitetura/sistema antes de baixar um binário. Configurar o PATH para o diretório Linux escolhido.

## Acesso às contas

Consultar primeiro o estado autenticado, sem disparar login desnecessário:

```bash
vercel whoami --non-interactive
supabase projects list --agent no --output-format text
gh auth status
gh repo view labafero/vpn --json nameWithOwner,viewerPermission
```

Quando faltar sessão, iniciar o fluxo oficial. No Supabase 2.119.0, `supabase login --agent no --output-format text --no-browser` permite autenticação humana mesmo quando há detecção de agente. O usuário abre o link e insere o código no mesmo terminal. Não pedir senha, token ou código pelo chat. Se o shell do agente não for o terminal interativo do usuário, instruir a execução no terminal humano.

Se o navegador não abrir no WSL, verificar se o comando configurado em `BROWSER` existe. Um link pode ser aberto manualmente no Windows; a ausência de `wslview` não significa ausência de conta. Seguir trabalho independente enquanto o usuário autentica e conferir de novo o resultado.

Ao receber “já fiz os logins”, repetir as consultas de leitura e continuar do primeiro item pendente. Não solicitar novamente uma autenticação válida. Diferenciar sessão ausente, falta de permissão no projeto e falha de rede.

## Destinos e configuração privada

Conferir conta/equipe, projeto, root directory e ambiente na plataforma antes de vincular. Não criar projetos ou alterar configurações remotas como teste de login. `vercel link --help` e `supabase link --help` definem as opções instaladas. No monorepo, vínculos por aplicativo podem coexistir; a publicação direcionada usa a raiz do repositório, não um duplo `vpn-site/vpn-site`.

Para o VPN existente, consultar os dois projetos com `vercel project inspect <projeto> --scope <equipe>` e conferir as raízes `vpn-site` e `vpn-sentry`. News e Monitor ficam no Site. Para verificar acesso basta a consulta. Se a operação exigir vínculo local, preservar os vínculos corretos e executar `vercel link --project <projeto> --scope <equipe>` no diretório do app correspondente. Revisar o diff e os arquivos ignorados após o vínculo.

No Supabase, confirmar ref e consultar migrations com o projeto vinculado; `migration list` é evidência de alinhamento, não autorização para `db push`, `db reset` ou operação SQL. Uma leitura por CLI não comprova os fluxos Auth/Data API do aplicativo. A CI atual sobe uma instância isolada para testes SQL e não publica migrations no projeto hospedado; consultar o job `migrate` em `entrega.yml` para a entrega remota protegida.

Para conferir os secrets do Actions, consultar somente nomes e datas.

```bash
gh secret list --env pr-preview --json name,updatedAt
gh secret list --env supabase-production --json name,updatedAt
```

A presença de um nome confirma o cadastro. Para verificar o uso efetivo, consultar o último Preview com `VERCEL_TOKEN` ou a [simulação aprovada](ambientes-pr.md#conferir-a-credencial-sem-aplicar-migrations) com `SUPABASE_DB_URL`. Conferir se a execução é posterior à atualização do secret. Login local e conexão pelo runner são verificações distintas.

Para verificar alinhamento, confirmar o projeto com `supabase projects list`. Se necessário, vincular com `supabase link --project-ref <ref-confirmada>` na raiz e executar `supabase migration list --linked`. Comparar as duas colunas por versão. Divergências devem ser relatadas sem aplicar migrations.

Preservar os arquivos privados existentes. Não criar `.env` nem importar variáveis da Vercel para preparar acessos ou rodar checks comuns. Quando uma validação precisar de configuração, usar somente as variáveis necessárias e conferir os padrões do projeto antes de fixar URLs de localhost. Restringir a permissão dos arquivos `.env` a `600`. Manter sessões das CLIs em seus locais oficiais. Arquivos privados não entram no Git, logs ou deploy.

Os `.env.example` definem nomes esperados. Os comandos Nuxt atuais usam `.env` no aplicativo. `.env.local` com `VERCEL_OIDC_TOKEN`, que a Vercel pode gerar ao vincular, não substitui as variáveis da aplicação. Evitar carregar produção por padrão para lint/testes.

## Provar o preparo

Selecionar a menor validação que cubra a mudança. Para documentação, conferir links e `git diff --check`. Para código, considerar `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm contracts:check` ou testes focados, conforme o escopo. Não repetir a pipeline inteira como requisito de setup.

Se o pedido incluir validação funcional pública do Supabase, usar a chave publicável sem registrá-la. Consultar `/auth/v1/settings` e uma rota pública como `/rest/v1/posts?select=id&limit=0`. A raiz `/rest/v1/` pode exigir chave secreta. Essas leituras não comprovam login de usuário ou integrações privadas.

Distinguir instalação, sessão, vínculo e integração funcional. Não declarar sucesso de um check não executado. Erros de sandbox/DNS ou `listen EPERM` requerem o caminho de execução permitido pelo ambiente; não alterar testes ou dependências para ocultar a restrição.

Atualizar apenas fatos operacionais ainda atuais em `docs/operations/environments.md`. Checks pertencem à CI; não manter resultados de testes em documentos. Próxima ação de publicação: [workflow de publicação](publicacao.md).
