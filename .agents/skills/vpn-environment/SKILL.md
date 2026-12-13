---
name: vpn-environment
description: Use quando preparar ou diagnosticar o ambiente local do VPN, ou quando compilar, iniciar e depurar uma integração local existente, incluindo ferramentas Windows executadas a partir do WSL.
---

# Preparar o ambiente VPN

Ler [preparação do ambiente](../../../docs/workflows/preparar-ambiente.md) e executar apenas as etapas ainda pendentes. Recuperar evidências e autorizações existentes antes de reinstalar ferramentas ou pedir login.

O resultado esperado é desenvolvimento local com acesso verificado aos serviços hospedados. Build local completo das aplicações Nuxt não é o caminho padrão de entrega; para código que roda na Vercel, prefira PR, CI e o deploy automático após merge em `main`. Subir aplicativos, instalar Docker ou iniciar uma stack Supabase local só quando o objetivo exigir; isso não é requisito automático do setup.

Descobrir versões em `.nvmrc`, `package.json`, CI e [registro de ambientes](../../../docs/operations/environments.md). Revalidar conta/projeto usando CLI/API/MCP e conferir caminhos Linux no WSL. Vínculo ou login histórico não prova o estado desta máquina.

Para Supabase, usar também a skill disponível `supabase`; não aplicar migrations para testar acesso. Segredos ficam fora do Git e do chat; login humano ocorre pelo fluxo oficial, com código inserido no terminal que o iniciou.

Quando uma mudança exigir banco, trate o Supabase hospedado revalidado como destino de entrega; uma migration local ou um build da Vercel não altera o banco remoto. Verifique se há job de CI dedicado a migrations remotas e use-o se estiver configurado. Neste repositório, `.github/workflows/ci.yml` inicia uma stack Supabase isolada para testes e não aplica migrations no projeto hospedado; não confunda esse job com deploy do banco. Se não houver job remoto, use `supabase` para revisar e aplicar a migration no destino remoto e verificar o estado depois. Preserve a autorização específica para escrita no banco; merge de PR, por si só, não autoriza uma migration.

## Build e depuração de integrações locais

Use este fluxo quando a tarefa for compilar, instalar, iniciar ou depurar uma integração já existente, sem solicitar uma mudança de produto. Siga primeiro o README e os scripts do próprio componente; essa tarefa operacional não exige por si só PRD/ADR, planejamento de implementação ou pesquisa ampla da stack. Use `vpn-implement` se a causa exigir alteração de código ou configuração do produto.

Para integrações Windows/WSL, confirme qual shell executa cada etapa e use os scripts Windows documentados pelo projeto. No plugin OBS, consulte `agent-obs/README.md`, `agent-obs/obs-plugin/README.md`, `build-windows.ps1` e `install.ps1`; não substitua o fluxo de build fixado pelo projeto por comandos montados à mão.

O plugin OBS é uma exceção ao caminho Vercel: é um módulo nativo Windows e o deploy das aplicações Nuxt não compila nem instala seu DLL. Faça build local desse artefato somente quando solicitado ou necessário para executá-lo no OBS; não use isso como justificativa para fazer builds locais de produção das aplicações web.

Separe os três sentidos de “debug”: configuração CMake `Debug` compila símbolos de depuração; opções de inicialização do OBS aumentam os logs do aplicativo; variáveis do plugin podem ativar diagnósticos específicos. Não presuma que um deles habilita os outros. Use opções aceitas pela versão instalada e pelos scripts do projeto. Prévia de transcrição é conteúdo sensível: mantenha-a somente na interface local quando necessária à investigação, sem gravá-la ou enviá-la nos logs.

Antes de fechar, substituir ou reiniciar um aplicativo Windows, consulte os processos no Windows, não apenas no WSL, e verifique se há gravação ou transmissão ativa. Não interrompa uma sessão ativa sem autorização explícita. Confira se a instalação é normal ou portátil antes de escolher o diretório do plugin; preserve a configuração existente. Após iniciar, confirme no log do aplicativo que a versão esperada do plugin carregou. Relate build concluído e plugin carregado como evidências distintas.

Entregar evidências por ferramenta/serviço, checks executados e pendências concretas. Atualizar o registro operacional, sem guardar tokens ou URLs OAuth. Para publicar ou acompanhar um deploy, usar `vpn-release`.
