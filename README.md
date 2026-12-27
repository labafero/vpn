# VPN Roleplay Monorepo

Monorepo do ecossistema VPN Roleplay.

## Projetos

- `vpn-site` é o portal e reúne conta, redação em /news, Monitor em /monitor, equipe em /news/equipe, administração VPN em /admin e cenas OBS.
- `vpn-sentry`: API Nitro privada, integrações e workers.
- `packages/contracts`: contrato OpenAPI compartilhado.
- `packages/database`: tipos gerados do Supabase.

## Desenvolvimento

Usar PR e CI para validar o código, construir os apps afetados e testar o banco isolado. Consultar os resultados do SHA atual e executar localmente apenas as validações necessárias. O fluxo habitual dispensa servidores locais, Docker e build local.

Para validar a interface, conferir o deployment hospedado correspondente à versão em análise. O [fluxo de publicação](docs/workflows/publicacao.md) prevê [preview por PR após a CI](docs/workflows/ambientes-pr.md) e produção em `main`.

As migrações e a configuração do Supabase permanecem em `supabase/` na raiz.

Para preparar uma máquina ou publicar com Codex, use as skills
[`vpn-environment`](.agents/skills/vpn-environment/SKILL.md) e
[`vpn-release`](.agents/skills/vpn-release/SKILL.md). O
[índice de ambiente e publicação](docs/operations/development-setup.md) aponta para os workflows.

## Fundação privada

Consulte [fundação](docs/architecture/foundation.md) para acesso, consentimento e retenção. O workspace vpn-site mantém o site institucional.

## Validar a versão integrada

Na PR, conferir **Entrega da PR**, o SHA e o domínio de Preview. O [guia de ambientes](docs/workflows/ambientes-pr.md) descreve a aprovação das migrations e a validação do Site com o Sentry.

Para conferir a conexão sem escrever no banco, use [Validar migrations sem escrita](docs/workflows/ambientes-pr.md#conferir-a-credencial-sem-aplicar-migrations). Aprove apenas a execução de simulação. A aprovação de `migrate` em **Entrega da PR** aplica SQL real.

O Supabase é compartilhado com produção. Priorizar testes de leitura e verificar a autorização antes de modificar dados, conectar integrações ou publicar conteúdo. Para o plugin nativo, consultar o [agente OBS](agent-obs/README.md).
