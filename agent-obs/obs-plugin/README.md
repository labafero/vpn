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

Adicione a Fonte VPN acima da captura do jogo. A página Overlays controla o que aparece na fonte sem trocar sua URL. Na aba Cenas do plugin, habilite a troca remota para disponibilizar nomes e IDs das cenas e a cena ativa na conta pareada. Use **Cenas do OBS** pelo celular para mudar a cena em programa. Desativar o controle ou trocar de coleção encerra a sincronização.

Na aba **Gatilhos**, as frases do canal conectado podem ser criadas, editadas e
ativadas ou desativadas. O worker faz as chamadas autenticadas ao Sentry e
recarrega a sessão local após cada operação.

## Distribuição pelo GitHub

Em Actions → OBS Windows, abra a execução de uma PR que altere o agente ou o plugin. Baixe o artefato VPN-OBS-Windows-x64 em até 14 dias. Extraia o ZIP e compare `Get-FileHash .\VPN-OBS-Setup-*.exe` com SHA256SUMS.txt antes de instalar. O instalador usa o domínio do Site, inclusive nas compilações de teste.

Depois que o workflow entrar na branch padrão, use Run workflow e escolha a branch desejada, inclusive next-release. Para publicar, envie uma tag no formato `obs-v0.1.13` com a versão de buildspec.json e pyproject.toml. Somente o push da tag cria uma GitHub Release. PRs e execuções manuais geram apenas o artefato.
