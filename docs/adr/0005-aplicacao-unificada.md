# ADR 0005 — Uma aplicação web por jornal

Aceita. Substitui a [ADR 0001](0001-product-surfaces.md) quanto à divisão dos aplicativos. Os limites de autorização continuam válidos.

O Site serve o portal por SSR e mantém a sessão ao trocar de painel pelo roteador Nuxt. Uma operação central atende várias cidades. Outro jornal recebe um fork com domínio, banco e credenciais próprios. O custo de um build web compartilhado é aceito para eliminar a troca de documento e a duplicação de login.

## Inventário de migração

Cada prefixo inclui seus descendentes e parâmetros dinâmicos.

| Origem                                                                                  | Destino no Site                      | Acesso                                                      |
| --------------------------------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------- |
| Site / institucional                                                                    | substituído pelo índice do News em / | público, somente publicações                                |
| News /[cidade]                                                                          | /cidades/[cidade]                    | público                                                     |
| News /redacao incluindo base, cidades, valores e edição                                 | /news com os mesmos sufixos          | equipe conforme atribuição                                  |
| News /overlay                                                                           | /overlays/fonte                      | fonte OBS com token da conta e acesso editorial             |
| Monitor /, /clips, /conexao, /sessoes, /convites/aceitar, /agente/conectar              | prefixar /monitor                    | sessão e autorização do recurso, preservar convite no login |
| News /redacao/transmissao                                                               | /transmissao                         | título e cidade, acesso editorial                           |
| Monitor /overlays                                                                       | /overlays                            | configuração privada                                        |
| Monitor /overlays/fonte                                                                 | /overlays/fonte                      | fonte OBS com token da conta e canal selecionado            |
| Login e callback duplicados                                                             | /entrar e /auth/callback do Site     | destino local validado                                      |
| Site cadastro, termos, privacidade e /api/auth/return-target                            | manter caminhos                      | público                                                     |
| Monitor /api/agent/config, /api/overlays/feed e /api/sentry/\*\*                        | manter caminhos no servidor do Site  | validar token e escopo no servidor                          |
| Sentry /, /api/v1/** inclusive callback Twitch, /api/internal/** e /api/eventsub/twitch | manter no Sentry                     | preservar contratos, assinaturas e segredos                 |

## Novos limites

O proprietário é designado explicitamente no banco. Em /news/equipe delega funções por cidade. A árvore /admin é exclusiva de `vpn_admin`. O cidadão controla suas fontes. Um repórter prepara pautas e o editor revisa antes de publicar. A autorização para monitorar não autoriza compartilhar com a redação. A contribuição em /news/pautas precisa de escopo e revogação próprios. O portal nunca consulta evidências privadas. Testar acesso direto à API entre cidades e após revogação.

Na troca de domínio atualizar origens, callbacks e fontes OBS. Validar em preview antes de desligar os aplicativos antigos.
