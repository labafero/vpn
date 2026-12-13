# Plugin VPN para OBS (Windows)

O plugin C++ nativo cria o dock, configura cenas com Browser Sources e captura
somente as fontes escolhidas no OBS. Um worker Python auxiliar mantém
pareamento, sessão DPAPI, faster-whisper local e chamadas autenticadas ao
Sentry. O worker não oferece uma UI própria nem captura dispositivos Windows.

## Compilar no Windows a partir do WSL

São necessários Visual Studio Build Tools 2022 com o workload Desktop
development with C++, Windows SDK 10.0.20348 ou posterior e CMake 3.28–3.30.
Não é preciso instalar o SDK do OBS nem Qt: o CMake baixa as dependências
fixadas em buildspec.json e prepara libobs, obs-frontend-api e Qt conforme o
template oficial do OBS.

Com o checkout aberto no WSL, gere o worker e compile o plugin:

```bash
pnpm build:agent-obs
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(wslpath -w agent-obs/obs-plugin/build-windows.ps1)"
```

O script copia apenas esta pasta do plugin para o Windows e deixa SDK, cache,
build, wheel e pacote em C:\vpn-tooling\vpn-obs-plugin. O DLL fica em
C:\vpn-tooling\vpn-obs-plugin\package\vpn-obs-plugin.

Para instalar no OBS em modo normal, feche o OBS e execute em PowerShell elevado:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'C:\vpn-tooling\vpn-obs-plugin\source\install.ps1' -PluginDll 'C:\vpn-tooling\vpn-obs-plugin\package\vpn-obs-plugin\vpn-obs-plugin.dll' -AgentWheel 'C:\vpn-tooling\vpn-obs-plugin\vpn_agent_obs-0.1.12-py3-none-any.whl'
```

O instalador usa `%ProgramData%\obs-studio\plugins`, com o DLL diretamente
dentro da pasta do plugin e os idiomas em `data`. Em modo portátil do OBS 33,
use como `-PluginDirectory` a pasta `plugins` na raiz da instalação, por
exemplo `F:\Downloads\OBS-Studio-33.0.3-Windows-x64\plugins`; esse modo exige
`portable_mode.txt` na raiz ou iniciar `obs64.exe` com `--portable`.

As cenas Monitor usam a chave de leitura do feed do canal. As cenas News usam
o identificador público da conta para buscar a configuração editorial. Cenas e
coleções permanecem locais nesta versão; sua sincronização futura está no
roadmap do produto.

Na aba **Gatilhos**, as frases do canal conectado podem ser criadas, editadas e
ativadas ou desativadas. O worker faz as chamadas autenticadas ao Sentry e
recarrega a sessão local após cada operação.
