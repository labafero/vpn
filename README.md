# VPN Roleplay Monorepo

Monorepo do ecossistema VPN Roleplay.

## Projetos

- `vpn-site` é o portal e reúne conta, redação em /news, Monitor em /monitor, equipe em /admin e cenas OBS.
- `vpn-sentry`: API Nitro privada, integrações e workers.
- `packages/contracts`: contrato OpenAPI compartilhado.
- `packages/database`: tipos gerados do Supabase.

## Desenvolvimento

```bash
pnpm install
pnpm dev:site
pnpm dev:sentry
pnpm lint
pnpm typecheck
pnpm build
```

As migrações e a configuração do Supabase permanecem em `supabase/` na raiz.

Para preparar uma máquina ou publicar com Codex, use as skills
[`vpn-environment`](.agents/skills/vpn-environment/SKILL.md) e
[`vpn-release`](.agents/skills/vpn-release/SKILL.md). O
[índice de ambiente e publicação](docs/operations/development-setup.md) aponta para os workflows.

## Fundação privada

Consulte [fundação](docs/architecture/foundation.md) para acesso, consentimento e retenção. O workspace vpn-site mantém o site institucional.

## Validar a versão integrada

As PRs 60 a 70 são encadeadas. A branch next-release reúne as etapas. O deploy de preview usa somente Site e Sentry. A branch não promove nada para produção.

1. Em banco separado aplique as migrations, configure as credenciais públicas do Site e o banco privado do Sentry. Siga [acesso editorial](docs/operations/editorial-access.md) para o proprietário.
2. Cadastre a origem do Site no Auth e no Sentry, com retorno Twitch em /api/sentry/provider-connections/twitch/callback. Configure o proxy privado do Site com NUXT_SENTRY_URL terminado em /api/v1. Não compartilhe segredos de automação com o cliente.
3. Valide /monitor/agente/conectar a partir do plugin, teste o microfone e abra uma fonte /monitor/overlays em uma cena sem dashboard. Veja [agente OBS](agent-obs/README.md).
4. Aprove um clipe, autorize uma cidade, crie uma pauta em /news/pautas e vincule a fonte. Teste a retirada do acesso. Revise e publique o texto como editor. Confira o artigo em janela anônima.
5. Mantenha os projetos hospedados anteriores até a validação. A remoção dos workspaces nesta branch não apaga os projetos remotos.
