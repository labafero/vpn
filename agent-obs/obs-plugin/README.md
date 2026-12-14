# Plugin VPN para OBS (Windows)

O plugin C++ nativo cria o dock, configura cenas com Browser Sources e captura
somente as fontes escolhidas no OBS. Um worker Python auxiliar mantém
pareamento, sessão DPAPI, faster-whisper local e chamadas autenticadas ao
Sentry. O worker não oferece uma UI própria nem captura dispositivos Windows.

## Compilar e instalar

Siga os [requisitos e instruções do agente](../README.md#compilar-o-instalador).
O comando `pnpm build:obs` gera o wheel e executa `build-windows.ps1`. Mantenha
as versões em `buildspec.json` e `../pyproject.toml` iguais. O CMake prepara
libobs, obs-frontend-api e Qt com as dependências fixadas no buildspec.

O script `package-windows.ps1` verifica o SHA-256 do Python embarcável 3.11.9,
instala o wheel em um diretório temporário com as versões de
`windows-constraints.txt`, testa a importação do agente e do Whisper e compila
`setup.iss` com Inno Setup 6.7.3. A instalação não executa pip.

O instalador consulta `HKLM\SOFTWARE\OBS Studio` e permite corrigir a pasta.
A instalação normal usa `%ProgramData%\obs-studio\plugins\vpn-obs-plugin`.
No modo portátil, usa `plugins\vpn-obs-plugin` na raiz escolhida. Inicie o
OBS com `--portable` ou use `portable_mode.txt` nesse caso. A DLL localiza
`runtime\python.exe` ao lado dela para todas as operações do agente.

## Funcionamento

As cenas Monitor usam a chave de leitura do feed do canal. As cenas News usam
o identificador público da conta para buscar a configuração editorial. Cenas e
coleções permanecem locais nesta versão; sua sincronização futura está no
roadmap do produto.

Na aba **Gatilhos**, as frases do canal conectado podem ser criadas, editadas e
ativadas ou desativadas. O worker faz as chamadas autenticadas ao Sentry e
recarrega a sessão local após cada operação.
