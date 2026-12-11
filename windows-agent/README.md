# Agente local de transcrição VPN (protótipo Windows)

Este agente captura o áudio de saída do Windows por loopback, transcreve em
partes localmente com faster-whisper e identifica frases-gatilho localmente.
Áudio e texto reconhecido não são enviados à VPN.

## Requisitos

- Windows 11
- Dispositivo de saída de áudio ativo em modo compartilhado
- Modelo Whisper baixado uma vez pelo faster-whisper

O pacote Windows inclui o runtime e as bibliotecas do agente; Python não precisa
estar instalado para abrir o aplicativo. O modelo Whisper é baixado no primeiro
uso e permanece no cache local do usuário.

## Build e instalação pelo WSL

Na raiz do monorepo, com pnpm no WSL e Python 3.11 com o launcher `py.exe` no
Windows:

```bash
pnpm run:agent-windows
```

O comando compila o pacote Windows com PyInstaller, instala a pasta em
`%LOCALAPPDATA%\vpn-agent\app`, atualiza **VPN Agent** no menu Iniciar e abre a
interface sem prender o terminal do WSL. Feche o agente antes de instalar uma
nova build. O ambiente e os arquivos temporários de build ficam em
`%LOCALAPPDATA%\vpn-agent-build`.

Para apenas compilar e instalar sem abrir a interface:

```bash
pnpm build:agent-windows
```

O build deve ser executado no Windows, porque o PyInstaller inclui o runtime e
as bibliotecas da plataforma de build. Pelo WSL, o script chama o PowerShell e
o Python do Windows. Também é possível compilar no Windows diretamente:

```powershell
.\windows-agent\build.ps1 -Install
```

Tags `vpn-agent-v*` geram um pacote `vpn-agent-windows-x64.zip` e o anexam à
GitHub Release correspondente. Para lançar uma versão, crie e publique a tag
no repositório.

Para usar o pacote de uma release, extraia o ZIP e abra `vpn-agent-ui.exe` na
pasta extraída. O `pnpm run:agent-windows` instala a build local no menu
Iniciar automaticamente.

## Instalação a partir do código-fonte no Windows

Este caminho é destinado ao desenvolvimento do agente, não é necessário para
usar a distribuição compilada.

```powershell
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -e .
python -m vpn_agent
```

O aplicativo abre uma tela local para escolher a saída de áudio do jogo, o
microfone e o modelo Whisper. O botão de conexão abre o Monitor autenticado no
navegador; lá você escolhe o canal e autoriza o pareamento. Não é necessário
copiar token, UUID de canal ou URL do Sentry no PowerShell. O agente guarda as
escolhas de áudio e modelo para a próxima abertura. Se você marcar **Lembrar
conexão VPN neste Windows**, a sessão será protegida pelo Windows (DPAPI) para
a sua conta. **Desconectar VPN** remove a sessão local salva. Sem essa opção,
os tokens ficam em memória enquanto o agente está aberto.

Você também pode marcar **Lembrar esta autorização neste Windows**. Desmarcar
a autorização interrompe a captura e revoga a autorização local. Mesmo com a
autorização lembrada, clique em **Iniciar monitoramento** para começar a
captura. A autorização de clips continua sendo verificada no Monitor.

Na aba **Monitoramento**, marque **Somente detectar** para testar as frases do
canal pareado sem solicitar clips à Twitch. Abra **Detecções** para revisar os
gatilhos, o resultado de cada solicitação e o tamanho do respectivo trecho WAV.
Escolha em **Ouvir em** os fones ou uma saída física fora da captura para
reproduzir trechos sem interromper o monitoramento. A janela conserva até
20 detecções e 2 MiB de áudio em memória.
Os trechos mais antigos dão lugar aos novos quando o limite é atingido. Ao
fechar o agente, todos os trechos são descartados.

Para criar clips, publique primeiro o Sentry com suporte ao horário de captura.
O agente envia o fim do bloco em UTC, além dos tempos das frases dentro do
bloco. O Sentry usa esses dados para pedir um recorte no VOD da live. Quando a
Twitch ainda não disponibilizou o trecho, a detecção continua disponível no
histórico local e nenhum clip é solicitado.

O áudio da saída e do microfone é capturado por leitores independentes e
misturado localmente em memória. O Whisper roda em um processo local separado da
captura e recebe os blocos por um pipe. Se uma fila de áudio encher,
o agente descarta o bloco mais antigo e registra um aviso.
Se o áudio do microfone já estiver dentro de uma saída virtual do Voicemeeter,
selecione essa saída e desative a segunda fonte conforme a tela permitir. Áudio
e transcrição integral não são enviados à VPN. Clips só são criados com
consentimento ativo e conexão Twitch autorizada.

Para diagnóstico a partir do código-fonte, `python -m vpn_agent --list-devices`
lista saídas loopback e entradas de microfone separadamente. Na distribuição,
use `vpn-agent-capture.exe --list-devices` dentro da pasta `app`.

## O que dá para testar com a PR aberta

O teste local de áudio e Whisper pode ser feito sem conectar à VPN. Depois da
instalação, liste os dispositivos e rode uma frase de teste:

```powershell
python -m vpn_agent --list-devices
python -m vpn_agent --device "NOME DA SAÍDA" --phrase "QAP central"
```

Esse modo confirma a captura e o reconhecimento local, mas não cria clips. Para
testar login, pareamento, criação de clip na Twitch e evidência no Monitor, a
rota nova do Monitor e a API nova do Sentry precisam estar publicadas junto com
a migration do banco. O repositório cancela automaticamente previews Vercel de
PR; clonar esta branch, por si só, não publica esses componentes. Quando a tela
de pareamento estiver disponível, o navegador poderá solicitar permissão para
conectar ao agente local em `127.0.0.1`; permita esse acesso para concluir o
pareamento.
