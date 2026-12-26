# Integração VPN para OBS (protótipo Windows)

O OBS é dono do dock, das cenas, das fontes selecionadas e da captura de áudio.
O plugin que roda no OBS é C++ nativo. Um worker Python local separado mantém
apenas as peças que o plugin ainda reaproveita: pareamento com a conta, sessão
DPAPI, Whisper local e chamadas de criação de clips ao Sentry. No pareamento,
o Sentry emite uma credencial limitada ao canal; o worker não mantém o refresh
token do navegador.

O worker recebe áudio somente pelo pipe do plugin; não enumera dispositivos nem
captura loopback ou microfone do Windows. A UI antiga, o histórico local de
trechos de áudio e os comandos de captura direta foram removidos. Migrar Whisper
e o fluxo autenticado para C++ será avaliado se reduzir custo total ou melhorar
desempenho e manutenção.

A fila de áudio fica apenas em memória e comporta até cinco minutos. Se a
inferência ultrapassar esse limite, descarta os blocos mais antigos e informa a
duração perdida.

## Instalar no Windows

Use Windows 11 x64 e OBS Studio 33 ou superior (64 bits). Feche o OBS e
execute `VPN-OBS-Setup-0.1.13.exe`. Confirme a pasta detectada e a autorização
do Windows. Se o OBS for portátil, escolha a raiz que contém
`bin\64bit\obs64.exe` e marque o modo portátil.

Abra o OBS para carregar o plugin. O instalador inclui Python e as bibliotecas
do Whisper. Os modelos são baixados no primeiro uso de cada modelo. O agente
continua usando a sessão protegida por DPAPI do usuário. A antiga `.venv` não
é usada nem removida. Para revogar a credencial, desconecte a conta no dock
antes de desinstalar **VPN para OBS** em Aplicativos instalados do Windows.

## Compilar o instalador

Na máquina de desenvolvimento, use WSL com uv e pnpm. No Windows, instale
Python 3.11 x64 com `py.exe` e pip, Visual Studio Build Tools 2022 com
**Desktop development with C++**, Windows SDK 10.0.20348+, CMake 3.28–3.30
e Inno Setup 6 com Português (Brasil). A partir da raiz do monorepo no WSL:

```bash
pnpm build:obs
```

O build gera `C:\vpn-tooling\vpn-obs-plugin\VPN-OBS-Setup-0.1.13.exe`.
Esse é o único arquivo necessário para instalar. Veja os
[detalhes de empacotamento](obs-plugin/README.md).

## Usar

1. Abra Exibir → Painéis → VPN. Em Configuração, conecte a conta e escolha o
   modelo do Whisper. O padrão é Base; Small pode exigir mais CPU e Tiny pode
   reduzir a precisão.
2. Confirme a conta e o canal Twitch no navegador.
3. Em Áudio, confira as fontes que o plugin carrega ao iniciar o OBS; use
   Atualizar fontes após adicionar novas fontes. Inicie a detecção para ver
   blocos recebidos e nível de pico.
4. Em Cenas, adicione a Fonte VPN à cena atual. Ative **Permitir troca de cenas pelo VPN** para escolher a cena real em **Overlays → Cenas do OBS** pelo celular.
5. Em Gatilhos, crie ou edite frases e ative/desative as regras do canal. A
   alteração é salva no Sentry e o agente recarrega a configuração local.
6. Em Atividade, confira trechos analisados e detecções: zero trechos significa
   que o Whisper ainda não processou áudio; zero detecções com trechos analisados
   significa que nenhum gatilho foi localizado nesses trechos. A tela identifica
   separadamente perdas durante a inicialização e atrasos durante a inferência.
   Início automático junto com live/gravação permanece desligado por padrão.

O dock mostra quantos blocos de áudio chegam ao agente, o nível de pico e os
últimos 100 eventos operacionais da sessão em memória. Esses eventos ficam no
OBS; áudio e transcrição integral não entram no histórico.

O worker carrega as frases configuradas no canal via Sentry, executa
faster-whisper localmente e envia
ao Sentry somente gatilhos, versão das frases e timestamps. O Sentry revalida
consentimento de clips, vínculo Twitch e escopos antes da solicitação. O áudio e
a transcrição integral não são enviados nem persistidos pela VPN.

O worker mantém o VAD Silero e as frases como hotwords, usa busca por feixes no
modelo e evita o custo de alinhamento palavra por palavra em cada janela. A
renovação de sessão é serializada entre os workers de captura e edição de frases
para evitar invalidar tokens rotativos do Supabase. Um gatilho usa o intervalo
aproximado do segmento de fala; a interface mostra o atraso entre a captura e a
análise. A prévia de transcrição só aparece quando o OBS herda
`VPN_OBS_DEBUG_TRANSCRIPT=1`; por padrão, fica desativada. Quando ativa, a
última prévia fica visível até chegar outra ou a captura parar; ela não entra
no histórico nem é enviada ao Sentry.

As cenas e coleções ficam no perfil local do OBS. Sincronizá-las com a conta VPN
permanece como evolução futura no roadmap.

### Site unificado

Atualize juntos o agente e o plugin. Em Conectar, confira o domínio do jornal e a rota /monitor/agente/conectar. Em `/overlays`, crie o token da conta e selecione o canal pareado na aba Monitor. O agente apenas recupera o token existente. Atualize as fontes antigas uma vez. Use uma única URL `/overlays/fonte#<token>` e mantenha o link em segredo. Ao substituir o token, atualize a fonte. Se o banco mudar, pareie novamente e crie novas fontes. O navegador de origem do OBS precisa acessar o domínio sem uma tela de proteção da Vercel.
