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

## Requisitos

- Windows 11 x64, OBS Studio 33.0+ x64 e Python 3.11
- Visual Studio Build Tools 2022 com **Desktop development with C++**, Windows
  SDK 10.0.20348+ e CMake 3.28–3.30 para compilar o plugin
- WSL, uv e pnpm para gerar o worker auxiliar

## Gerar os artefatos

Na raiz do monorepo, gere o worker Python e depois compile o plugin para Windows:

```bash
pnpm build:agent-obs
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(wslpath -w agent-obs/obs-plugin/build-windows.ps1)"
```

O build nativo usa o CMake oficial do OBS e baixa versões fixadas de libobs,
obs-frontend-api e Qt; não requer instalar o SDK do OBS nem Qt manualmente. O
script copia o worker quando o wheel já existe. Fonte temporária, SDK, cache,
build, wheel e pacote ficam em C:\vpn-tooling\vpn-obs-plugin.

## Instalar no OBS para Windows

Feche o OBS e execute o comando abaixo em PowerShell elevado:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'C:\vpn-tooling\vpn-obs-plugin\source\install.ps1' -PluginDll 'C:\vpn-tooling\vpn-obs-plugin\package\vpn-obs-plugin\vpn-obs-plugin.dll' -AgentWheel 'C:\vpn-tooling\vpn-obs-plugin\vpn_agent_obs-0.1.12-py3-none-any.whl'
```

O instalador cria o ambiente local em
`%LOCALAPPDATA%\vpn-agent-obs\.venv` e instala o plugin em
`%ProgramData%\obs-studio\plugins\vpn-obs-plugin`, o local global usado por
instalações Windows normais do OBS 33. Reinicie o OBS após instalar. Se o OBS
for iniciado em modo portátil, seu plugin deve ser instalado na pasta
`plugins` da raiz daquela instalação, usando `-PluginDirectory`.

## Usar

1. Abra Exibir → Painéis → VPN. Em Configuração, conecte a conta e escolha o
   modelo do Whisper. O padrão é Base; Small pode exigir mais CPU e Tiny pode
   reduzir a precisão.
2. Confirme a conta e o canal Twitch no navegador.
3. Em Áudio, confira as fontes que o plugin carrega ao iniciar o OBS; use
   Atualizar fontes após adicionar novas fontes. Inicie a detecção para ver
   blocos recebidos e nível de pico.
4. Em Cenas, adicione os overlays predefinidos de Monitor ou News sem copiar URLs.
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
