---
name: vpn-release
description: Use para deploy Vercel do monorepo VPN, publicação em produção, acompanhamento de build/deployment, status de uma entrega ou validação da interface publicada no navegador.
---

# Publicar e acompanhar VPN

Seguir [publicação](../../../docs/workflows/publicacao.md), escolhendo apenas o modo solicitado: CI da PR, produção direcionada ou acompanhamento de um deployment existente. Recuperar destino, SHA e autorizações existentes; não recriar um deploy só para acompanhar seu status.

Pré-requisitos ausentes pertencem a `vpn-environment`. Conta/projetos vêm de [ambientes](../../../docs/operations/environments.md), revalidados na plataforma. As regras gerais de entrega continuam em [entrega](../../../docs/workflows/entrega.md).

Seguir [CI, migrations e produção](../../../docs/workflows/ambientes-pr.md). PRs não publicam Preview. Conferir o SHA da CI e o resumo de `plan` em `entrega.yml`. Somente `migrate` exige revisão humana em `supabase-production`. Enviar o link e explicar o impacto no banco real. Nunca aprovar pelo usuário. Aprovação de migration não autoriza merge. A integração Git publica produção pela `main`.

Para validar aprovação sem escrita, seguir o [dry run de vpn-environment](../../../docs/workflows/ambientes-pr.md#conferir-a-credencial-sem-aplicar-migrations). A autorização vale para uma execução. Não substituir uma simulação por `migrate`.

Acompanhar estado real até READY ou falha, sem confiar em mensagens otimistas de `--no-wait`. O helper read-only [deployment_status.py](scripts/deployment_status.py) confere identidade, commit, target e alias; READY da plataforma ainda exige prova de UI. Consultar `python3 scripts/deployment_status.py --help` a partir desta skill, ou usar seu caminho completo.

Para abrir/validar a interface ou atender um pedido de ver o browser, ler [navegador](references/browser.md). Registrar evidências e limites por destino. Não apresentar produção como concluída antes de verificar o domínio oficial.
