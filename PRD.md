# PRD — VPN: plataforma de produção para roleplay

## Próxima versão

A VPN se apresenta como VPN TV: uma produtora e emissora independente de roleplay. A plataforma reúne capacidades de News, Monitor e Sentry para apoiar sua programação; News e Monitor compartilham a aplicação e a sessão. A [ADR 0005](docs/adr/0005-aplicacao-unificada.md) define a aplicação unificada; a [ADR 0006](docs/adr/0006-marca-tv-e-plataforma-modular.md) registra a relação entre a programação e as capacidades técnicas.

## Visão geral

VPN significa **Video Productions News**. A VPN é uma iniciativa independente
de produção e distribuição de conteúdo de roleplay. Seu formato de TV reúne
jornalismo, entrevistas, reportagens investigativas, cortes, produções
audiovisuais, entretenimento e eventos. O jornalismo investigativo é uma
vocação fundadora e integra a programação junto às demais formas de produção.

A plataforma tecnológica existe para apoiar a programação e a jornada de quem
produz RP. Ela reúne capacidades de News, Monitor e Sentry. News apoia a
publicação e a redação; Monitor acompanha transmissões autorizadas, detecta
sinais de interesse e distribui alertas controlados; Sentry integra provedores
e processa tarefas privadas. Eventos e evidências podem apoiar produções e
fluxos editoriais, sempre com revisão humana.

O portal da VPN TV apresenta e organiza a programação. Pode incluir mídia
hospedada em plataformas externas, sem exigir infraestrutura própria para
hospedar ou retransmitir sinal audiovisual.

## Arquitetura do monorepo

Este documento mantém a visão geral do ecossistema. Requisitos específicos ficam
nos [PRDs de News, Monitor e Sentry](docs/product/README.md); decisões
transversais aceitas ficam em [ADRs](docs/adr/).

O monorepo contém aplicações de deploy e pacotes compartilhados. O Site reúne
as superfícies públicas e autenticadas em módulos Nuxt; o Sentry mantém o
backend privado. Os projetos compartilham contratos e tipos:

| Projeto/módulo        | Responsabilidade                                                         | Superfície                            |
| --------------------- | ------------------------------------------------------------------------ | ------------------------------------- |
| `vpn-site`            | Portal público da VPN TV, autenticação central e aplicação web unificada | Pública e autenticada                |
| News                  | Matérias, programas, episódios, redação e overlays                        | Pública e editorial, em layer do Site |
| Monitor               | Sessões monitoradas, convites, eventos e alertas                          | Privada, em layer do Site            |
| `vpn-sentry`          | Backend privado, integrações com provedores e workers                     | Privada, API e execução assíncrona   |
| `packages/contracts`  | Contratos REST/OpenAPI compartilhados                                     | Compartilhada                        |
| `packages/database`   | Tipos gerados para o banco de dados                                       | Compartilhada                        |

As migrações, políticas e configuração do Supabase permanecem em `supabase/`
na raiz. Na aplicação unificada, News e Monitor são capacidades organizadas em
Nuxt Layers. O portal do Site apresenta a programação da VPN TV e usa as
capacidades editoriais de News; `vpn-sentry` concentra operações que não devem
ser executadas diretamente no navegador, como OAuth, integrações e workers.
`vpn-news` e `vpn-monitor` são nomes técnicos das capacidades News e Monitor
em contratos e documentação do repositório.

As superfícies devem depender de `packages/contracts` para formatos de API,
erros, eventos e estados compartilhados. Tipos de banco gerados não devem ser
editados manualmente.

## Problema

A produção de conteúdo de roleplay acontece em vários formatos e plataformas.
A VPN reúne esses formatos numa programação pública e oferece ferramentas para
apoiar a criação, o jornalismo independente e o monitoramento autorizado.

## Objetivos

- Apresentar a programação e as produções da VPN TV em um portal público.
- Apoiar jornalismo, entretenimento e diferentes vocações de produção no RP
  dentro de uma programação independente.
- Centralizar o monitoramento privado de lives autorizadas.
- Permitir que cada streamer controle quem pode acompanhar sua transmissão.
- Detectar sinais de possível risco usando áudio e vídeo.
- Distribuir notificações dentro da VPN e no Discord.
- Associar eventos, clips e evidências a fluxos editoriais revisados.
- Definir contratos extensíveis para provedores, agentes locais e canais de
  notificação autorizados.

## Limites e não objetivos

- Substituir Twitch, Kick ou YouTube como plataforma de transmissão.
- Receber ou retransmitir o sinal de vídeo como um servidor de streaming próprio.
- Hospedar ou retransmitir uma infraestrutura própria de streaming ao vivo.
- Publicar automaticamente matérias sem revisão.
- Enviar alertas para autoridades reais fora do contexto de roleplay.
- Interpretar a barra de vida com precisão garantida.
- Enviar notificações dentro do jogo.
- Tratar a programação da VPN TV como módulo técnico independente do portal
  público e das capacidades editoriais.
- Presumir que a distribuição white-label implica uma operação multi-tenant
  compartilhando dados entre organizações. O modelo atual segue instalações
  isoladas; eventual SaaS multi-tenant exige decisão própria.

## Públicos

| Público             | Necessidade                                                            |
| ------------------- | ---------------------------------------------------------------------- |
| Streamer            | Conectar sua conta Twitch, autorizar monitoramento e controlar acessos |
| Dono da transmissão | Receber alertas e gerenciar sua lista de transmissão                   |
| Administrador VPN   | Monitorar sinais autorizados e receber todos os alertas                |
| Contato autorizado  | Receber avisos de transmissão e possíveis riscos                       |
| Redação             | Revisar eventos, clips e evidências para criar conteúdo                |
| Comunidade FiveM    | Receber notificações autorizadas por Discord                           |

## Privacidade e modelo de acesso

Toda transmissão é privada por padrão. O dono da transmissão e o administrador
VPN têm acesso conforme suas permissões; outras pessoas precisam de convite.

O dono pode criar convites com:

- validade definida;
- escopo limitado;
- possibilidade de revogação;
- acesso a uma transmissão ou sessão específica.

O acesso é concedido por sessão e por convite revogável. O produto não mantém
uma lista persistente de destinatários VPN ou Discord por canal.

Nenhuma transmissão será indexada publicamente ou exibida no portal público sem
autorização explícita.

## Escopo do produto

### Conta e Twitch

- Cadastro e autenticação de usuário na VPN.
- OAuth com Twitch.
- Identificação do canal autorizado.
- Ativação e desativação do monitoramento pelo dono.
- Estado do canal: offline, online, indisponível ou autorização expirada.

### Central privada

- Lista de transmissões autorizadas.
- Visão da transmissão e do streamer monitorado.
- Histórico de sessões monitoradas.
- Eventos detectados e seu estado de processamento.
- Evidências associadas, como clip, timestamp, trecho de áudio ou frame.
- Acesso administrativo completo para o operador VPN.

### Alertas

Os alertas devem ser enviados imediatamente para o administrador VPN, dono da
transmissão e destinatários autorizados.

O alerta deve ser tratado como **possível risco**, nunca como diagnóstico ou
certeza. Deve incluir, quando disponível:

- tipo do sinal detectado;
- horário;
- transmissão e streamer;
- nível de confiança;
- evidência ou referência ao clip;
- estado: novo, reconhecido, em análise, resolvido ou falso positivo.

### Sinais considerados

- Personagem caído.
- Perseguição.
- Frases-chave cadastradas pelo streamer.
- Variação significativa na barra de vida observada no vídeo.
- Combinações relevantes entre sinais de áudio e vídeo.

### Notificações

Os canais de notificação são o painel VPN e o servidor Discord oficial, com um
canal privado por streamer.

O modelo de expansão é:

```text
VPN → Discord oficial da VPN → bot em Discords externos → mensagem in-game
```

Bots para Discords externos e integração com FiveM estão fora do escopo. Os
contratos de eventos não concedem acesso a esses destinos.

## Estratégia de inteligência

O produto VPN Monitor tem como núcleo detectar frases-gatilho e apresentar
ocorrências com timestamp para revisão humana. O Sentry transcreve clips pela
OpenAI: usa primeiro a chave central e, se ela não estiver configurada, a chave
individual do dono. Captions nativas da Twitch não são uma fonte de texto para
detecção automática. Em um retry manual individual, o Sentry tenta captions do
VOD associado primeiro e usa OpenAI quando VOD ou captions não estão disponíveis.
O texto integral é transitório e não é persistido; falhas de quota OpenAI são
registradas de forma estruturada para orientar a correção.

O processamento usa regras simples e determinísticas:

- processamento periódico de frames;
- regiões configuráveis da tela;
- comparação temporal entre frames;
- detecção baseada em mudanças, não em interpretação completa de cada frame;
- transcrição ou busca de frases-chave;
- combinação de sinais com limiar de confiança.

A visão computacional é experimental. Detecções podem criar alertas, mas não
executam ações irreversíveis automaticamente.

Clips autorizados da Twitch são uma fonte de evidência. Cada detecção mantém a
referência temporal e a origem necessárias para revisão.

## Uso editorial de eventos

Eventos e evidências apoiam fluxos editoriais, como:

- rascunhos de matérias;
- clips temáticos;
- compilados por cidade ou servidor;
- entrevistas e documentários;
- boletins, programas gravados e episódios;
- programação ao vivo em formato jornalístico ou de entretenimento, quando
  houver produção e operação definidas.

A IA sugere eventos, evidências e rascunhos. A publicação final sempre exige
revisão editorial humana.

News apresenta matérias, programas, episódios e produções com texto, imagem e
vídeo, incluindo páginas dedicadas por cidade/servidor. A VPN TV é a identidade
pública que organiza essa programação. Monitor é a superfície privada de
monitoramento, integrada ao backend e aos workers de `vpn-sentry` por meio dos
contratos compartilhados.

## Entidades

- `users`: contas VPN e papéis administrativos.
- `provider_connections`: OAuth e identidade do provedor, sem armazenar tokens
  em texto exposto.
- `channels`: canais monitoráveis e provedor de origem.
- `monitoring_sessions`: períodos em que um canal esteve sendo acompanhado.
- `access_invites`: convites, escopos, expiração e revogação.
- `notification_recipients`: usuários VPN e contatos Discord autorizados.
- `monitoring_events`: sinais detectados, confiança, estado e timestamps.
- `evidence`: clips, frames, áudio, transcrições e referências temporais.
- `notification_deliveries`: tentativas e resultados por canal.
- `editorial_items`: vínculo entre eventos/evidências e matérias.

## Segurança e confiança

- OAuth deve usar escopos mínimos e permitir revogação.
- Tokens de provedores não podem aparecer em URLs, logs ou payloads públicos.
- RLS deve separar proprietário, administrador, convidado e público.
- Convites devem expirar e ser revogáveis.
- Toda detecção precisa registrar origem, versão da regra/modelo e confiança.
- Alertas devem deixar explícito que são possibilidades, com caminho para
  reconhecer, resolver ou marcar falso positivo.
- Evidências têm política explícita de retenção e exclusão.
- A VPN deve deixar claro que o monitoramento é autorizado pelo proprietário.
- `vpn-monitor` não deve conter segredos de provedores ou lógica de workers.
- `vpn-sentry` deve validar autorização e escopos antes de acessar provedores.
- APIs entre superfícies devem seguir os contratos publicados em
  `packages/contracts`.

## Critérios de sucesso

- Um usuário consegue conectar e revogar sua Twitch.
- Uma sessão monitorada permanece privada e acessível apenas aos autorizados.
- Um convite expirado não concede acesso.
- Uma sessão online gera estado correto na central.
- Um alerta chega ao painel e ao canal Discord correspondente.
- O alerta contém evidência e confiança quando disponíveis.
- O usuário consegue reconhecer e resolver um alerta.
- Nenhum token ou conteúdo privado aparece em logs ou superfícies públicas.
- O portal da VPN TV apresenta conteúdos publicados sem expor rascunhos,
  evidências privadas ou credenciais.
- O fluxo editorial de matérias, imagens, vídeos e páginas por cidade continua
  funcionando dentro da programação pública.
- Os consumidores usam os contratos compartilhados sem divergência de payload.

## Garantia de distribuição como fork

O VPN ainda é um protótipo, previsto para ser distribuído como fork deste
repositório. Ele só estará pronto para essa distribuição depois de uma
instalação limpa verificável: partindo de um fork GitHub novo, sem arquivos
locais, credenciais ou projetos de serviço do mantenedor, uma pessoa deve
conseguir seguir a documentação versionada, configurar suas próprias
dependências e segredos, aplicar todas as migrations em um projeto Supabase
novo, publicar os quatro aplicativos em seus próprios projetos Vercel e
completar uma verificação mínima de autenticação e operação entre as
superfícies.

O procedimento e os pré-requisitos ficam em
[`docs/operations/development-setup.md`](docs/operations/development-setup.md).
Repetir a verificação completa quando mudar a preparação inicial, variáveis
obrigatórias, migrations, autenticação ou configuração de publicação; mudanças
comuns continuam cobertas pelos checks de CI e testes da alteração.

## Fundação detalhada

Regras de acesso, consentimento e retenção: [fundação](docs/architecture/foundation.md).
Vincular uma conta Twitch não habilita coleta; o monitoramento exige consentimento
separado do dono.
