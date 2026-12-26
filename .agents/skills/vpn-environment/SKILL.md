---
name: vpn-environment
description: Use quando preparar o VPN, retomar após login, verificar acessos hospedados, validar SUPABASE_DB_URL e o fluxo de aprovação sem escrita ou diagnosticar validações locais, ou quando compilar, iniciar e depurar uma integração local existente, incluindo ferramentas Windows executadas a partir do WSL.
---

# Preparar o ambiente VPN

Ler [preparação do ambiente](../../../docs/workflows/preparar-ambiente.md) e executar apenas as etapas ainda pendentes. Recuperar evidências e autorizações existentes antes de reinstalar ferramentas ou pedir login.

Priorizar GitHub, CI, Vercel e Supabase hospedado. Ao retomar após login, conferir as sessões, o acesso ao repositório e os destinos de Site e Sentry. Informar o que foi verificado e o que depende de credenciais privadas.

Restringir a execução local às validações necessárias ao pedido. Preparar acessos dispensa instalar dependências dos apps, criar `.env`, iniciar servidores, fazer builds, instalar Docker ou subir Supabase local. Executar aplicativos ou compilar artefatos locais somente com pedido explícito. Para integrações nativas solicitadas, seguir a seção específica abaixo.

Descobrir versões em `.nvmrc`, `package.json`, CI e [registro de ambientes](../../../docs/operations/environments.md). Revalidar conta/projeto usando CLI/API/MCP e conferir caminhos Linux no WSL. Vínculo ou login histórico não prova o estado desta máquina.

Para Supabase, usar também a skill disponível `supabase`; não aplicar migrations para testar acesso. Segredos ficam fora do Git e do chat; login humano ocorre pelo fluxo oficial, com código inserido no terminal que o iniciou.

Conferir os ambientes e nomes dos secrets conforme [CI, migrations e produção](../../../docs/workflows/ambientes-pr.md). A CI testa SQL isoladamente. Apenas `migrate` de `entrega.yml` escreve no projeto compartilhado após revisão humana. Não usar a CLI para contornar aprovação ausente.

Para validar `SUPABASE_DB_URL` sem escrita, seguir a [simulação manual](../../../docs/workflows/ambientes-pr.md#conferir-a-credencial-sem-aplicar-migrations). Checar execução existente e data de rotação antes de iniciar outra. Usar `validar-migrations.yml` em `main`, enviar o link ao revisor e acompanhar até a conclusão. Nunca aprovar pelo usuário. Relatar separadamente cadastro, aprovação, conexão, pendências e comparação do histórico. A simulação não testa escrita.

## Build e depuração de integrações locais

Use este fluxo quando a tarefa for compilar, instalar, iniciar ou depurar uma integração já existente, sem solicitar uma mudança de produto. Siga primeiro o README e os scripts do próprio componente; essa tarefa operacional não exige por si só PRD/ADR, planejamento de implementação ou pesquisa ampla da stack. Use `vpn-implement` se a causa exigir alteração de código ou configuração do produto.

Para integrações Windows/WSL, confirme qual shell executa cada etapa e use os scripts Windows documentados pelo projeto. No plugin OBS, consulte `agent-obs/README.md`, `agent-obs/obs-plugin/README.md`, `build-windows.ps1` e `install.ps1`; não substitua o fluxo de build fixado pelo projeto por comandos montados à mão.

O plugin OBS é uma exceção ao caminho Vercel: é um módulo nativo Windows e o deploy das aplicações Nuxt não compila nem instala seu DLL. Faça build local desse artefato somente quando solicitado ou necessário para executá-lo no OBS; não use isso como justificativa para fazer builds locais de produção das aplicações web.

Separe os três sentidos de “debug”: configuração CMake `Debug` compila símbolos de depuração; opções de inicialização do OBS aumentam os logs do aplicativo; variáveis do plugin podem ativar diagnósticos específicos. Não presuma que um deles habilita os outros. Use opções aceitas pela versão instalada e pelos scripts do projeto. Prévia de transcrição é conteúdo sensível: mantenha-a somente na interface local quando necessária à investigação, sem gravá-la ou enviá-la nos logs.

Antes de fechar, substituir ou reiniciar um aplicativo Windows, consulte os processos no Windows, não apenas no WSL, e verifique se há gravação ou transmissão ativa. Não interrompa uma sessão ativa sem autorização explícita. Confira se a instalação é normal ou portátil antes de escolher o diretório do plugin; preserve a configuração existente. Após iniciar, confirme no log do aplicativo que a versão esperada do plugin carregou. Relate build concluído e plugin carregado como evidências distintas.

Entregar evidências por ferramenta/serviço, checks executados e pendências concretas. Atualizar o registro operacional, sem guardar tokens ou URLs OAuth. Para publicar ou acompanhar um deploy, usar `vpn-release`.
