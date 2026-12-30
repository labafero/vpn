# PRD — VPN News

## Próxima versão

News passa a designar somente o painel /news. A leitura pública fica no portal do Site. Rascunhos e fontes são privados até a revisão. Publicar a matéria não libera a fonte. A [ADR 0005](../../docs/adr/0005-aplicacao-unificada.md) prevalece sobre a divisão atual descrita abaixo.

## Resumo

News é a capacidade editorial da plataforma VPN. Ela publica conteúdo de
roleplay para leitores e oferece à equipe ferramentas para preparar matérias,
programas, episódios, valores e configurações editoriais. A publicação é
revisada por uma pessoa; a capacidade também fornece overlays autocontidos para
OBS.

A VPN é apresentada ao público como VPN TV, produtora e emissora independente
de RP. Sua programação reúne jornalismo, entrevistas, cortes, entretenimento,
programas, episódios e outras produções.
News fornece as capacidades editoriais para publicar e organizar esse conteúdo
no portal do Site. Jornalismo investigativo, vocação fundadora da VPN, integra
a programação junto aos demais formatos. A VPN TV é a experiência pública do
portal; News continua sendo a capacidade editorial que a sustenta.

O catálogo e as páginas podem apresentar vídeos hospedados em plataformas
externas. Hospedagem ou retransmissão própria de sinal ao vivo não faz parte do
escopo atual.

## Usuários e necessidades

- **Leitor:** encontrar notícias e destaques da VPN e de sua cidade.
- **Redator/editor:** criar, revisar e manter matérias, cidades e valores.
- **Streamer/editor de transmissão:** configurar overlays sem expor ferramentas
  administrativas ao público.

## Escopo

- Portal público da VPN TV com programação editorial, destaques e páginas por
  cidade.
- Conteúdo de jornalismo, programas, episódios, produções e eventos publicado
  pela equipe editorial.
- Redação autenticada para listar, criar e editar posts, administrar cidades,
  valores e configurações de transmissão.
- Ferramentas editoriais de valores de mercado com histórico por série e
  visualização de stocks em overlay, quando houver cotação aplicável.
- Overlays de OBS com rotas simples, leves e independentes do dashboard.
- A equipe editorial configura título e cidade em `/transmissao`. O menu Overlays (`/overlays`) permite ativar os overlays do News na Fonte VPN sem alterar o endereço no OBS.
- A Fonte VPN pode ser adicionada pelo plugin à cena atual do OBS.
- Identidade visual por cidade baseada em `city_config.cor_primaria` e no mapa
  estático de cores do app.

## Histórias e critérios de aceite

- Como leitor, quero encontrar destaques e notícias por cidade para acompanhar
  o conteúdo da minha comunidade; páginas públicas mostram apenas conteúdo
  publicado e respeitam a configuração visual da cidade.
- Como redator, quero criar e editar matérias para preparar conteúdo editorial;
  páginas de redação exigem sessão autorizada e falhas de gravação preservam o
  trabalho não salvo sempre que possível.
- Como editor, quero manter cidades, valores e transmissão sem alterar código;
  cada operação valida entradas e informa sucesso ou erro em pt-BR.
- Como visitante ou espectador do OBS, quero ler matérias e valores autorizados;
  os dados públicos não incluem credenciais nem metadados privados de sessão.
- Como streamer, quero usar uma Browser Source em OBS; overlays não dependem de
  navegação, sidebar ou interação para exibir seu estado.
- A publicação final de matérias sempre requer ação humana; detecções do Monitor
  não viram notícia automaticamente.

## Não objetivos

- Monitorar transmissões, executar OAuth de provedores ou processar mídia.
- Publicar conteúdo gerado por IA sem revisão editorial.
- Hospedar ou retransmitir sinal audiovisual ao vivo.
- Criar um app técnico separado para a VPN TV; o portal público e as
  capacidades editoriais atendem à programação.
- Expor dados privados de sessões, clips ou evidências no portal público.

## Integrações e limites

- Supabase fornece dados editoriais e autenticação conforme as políticas do
  repositório.
- Contratos compartilhados ficam em `packages/contracts`; tipos de banco são
  gerados em `packages/database`.
- O Sentry não é chamado diretamente pelo navegador do News para operações
  privadas; o Monitor consome sua API autenticada.

## Resultado esperado

Leitor consegue navegar pelas notícias públicas; redação autorizada mantém o
conteúdo sem expor ferramentas administrativas; overlays funcionam em Chromium
do OBS sem degradar a transmissão.

## Fora do escopo

Integração automática de eventos, clips ou alertas do Monitor com matérias.
Qualquer ligação editorial exige um fluxo explícito de revisão humana.
