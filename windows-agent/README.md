# Agente local de transcrição VPN (protótipo Windows)

Este agente captura o áudio de saída do Windows por loopback, transcreve em
partes localmente com faster-whisper e identifica frases-gatilho localmente.
Áudio e texto reconhecido não são enviados à VPN.

## Requisitos

- Windows 11, Python 3.11+
- Dispositivo de saída de áudio ativo em modo compartilhado
- Modelo Whisper baixado uma vez pelo faster-whisper

```powershell
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -e .
python -m vpn_agent --list-devices
python -m vpn_agent --device "Speakers (loopback)" --phrase "frase de teste"
```

O agente imprime detecções no terminal. Para solicitar clips ao Sentry, configure
`VPN_ACCESS_TOKEN` com um token de sessão VPN e informe `--channel-id` e
`--sentry-url`. O servidor cria e importa o clip sob o consentimento de clips
manual já vigente. O loopback captura o áudio que toca no dispositivo escolhido;
para incluir voz do microfone, ela precisa estar monitorada nesse dispositivo.
Consulte `--help` para duração de segmento, idioma e modelo.
