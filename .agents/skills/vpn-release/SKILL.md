---
name: vpn-release
description: Use para deploy Vercel do monorepo VPN, preview vinculado a PR, publicação em produção, acompanhamento de build/deployment, status de uma entrega ou validação da interface publicada no navegador.
---

# Publicar e acompanhar VPN

Seguir [publicação](../../../docs/workflows/publicacao.md), escolhendo apenas o modo solicitado: preview em PR, produção direcionada ou acompanhamento de um deployment existente. Recuperar destino, SHA e autorizações existentes; não recriar um deploy só para acompanhar seu status.

Pré-requisitos ausentes pertencem a `vpn-environment`. Conta/projetos vêm de [ambientes](../../../docs/operations/environments.md), revalidados na plataforma. As regras gerais de entrega continuam em [entrega](../../../docs/workflows/entrega.md).

Antes de publicar Preview, seguir [Production e Preview](../../../docs/workflows/ambientes-pr.md). Confirmar a PR aberta, SHA, alias protegido e Sentry da própria PR. O Supabase `VPN_RP` é compartilhado com Production. Não exigir outro banco. Bloquear o preview se ele usar o Sentry de produção ou expuser credenciais privilegiadas. Não executar escritas ou migrations sem autorização específica.

Acompanhar `entrega.yml` pelo número e SHA no resumo de `plan`. Na entrega automática, apenas `migrate` exige revisão humana. Enviar o link da execução e informar se a aprovação aplica SQL real. Nunca aprovar pelo usuário. Aguardar `migrate` concluído ou pulado e conferir os IDs dos dois deployments. Não duplicar o preview. Aprovação de migration não autoriza merge.

Para validar aprovação sem escrita, seguir o [dry run de vpn-environment](../../../docs/workflows/ambientes-pr.md#conferir-a-credencial-sem-aplicar-migrations). A autorização vale para uma execução. Não substituir uma simulação por `migrate`.

Distinguir o deployment Git cancelado do Preview criado pelo Actions. Ao fechar a PR, conferir `fechar-preview.yml` e a remoção do alias. Em caso de `startup_failure`, conferir a política de `pull_request_target` restrita a esse arquivo.

Acompanhar estado real até READY ou falha, sem confiar em mensagens otimistas de `--no-wait`. O helper read-only [deployment_status.py](scripts/deployment_status.py) confere identidade, commit, target e alias; READY da plataforma ainda exige prova de UI. Consultar `python3 scripts/deployment_status.py --help` a partir desta skill, ou usar seu caminho completo.

Para abrir/validar a interface ou atender um pedido de ver o browser, ler [navegador](references/browser.md). Registrar evidências e limites por destino. Não apresentar produção como concluída antes de verificar o domínio oficial.
