param(
  [Parameter(Mandatory = $true)][string]$PluginDll,
  [Parameter(Mandatory = $true)][string]$AgentWheel,
  [string]$PluginDirectory = (Join-Path $env:ProgramData 'obs-studio\plugins')
)

$ErrorActionPreference = 'Stop'

$principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Execute este instalador em um PowerShell como administrador para instalar o plugin do OBS.'
}
if (Get-Process -Name obs64 -ErrorAction SilentlyContinue) {
  throw 'Feche o OBS Studio antes de instalar ou atualizar o plugin.'
}
if (!(Test-Path -LiteralPath $PluginDll) -or !(Test-Path -LiteralPath $AgentWheel)) {
  throw 'Informe caminhos existentes para o DLL do plugin e o wheel do agente.'
}

$agentHome = Join-Path $env:LOCALAPPDATA 'vpn-agent-obs'
$venv = Join-Path $agentHome '.venv'
$python = Join-Path $venv 'Scripts\python.exe'
New-Item -ItemType Directory -Path $agentHome -Force | Out-Null
if (!(Test-Path -LiteralPath $python)) {
  & py.exe -3.11 -m venv $venv
  if ($LASTEXITCODE -ne 0) { throw 'Não foi possível criar o ambiente Python 3.11 do agente.' }
}
& $python -m pip install --upgrade $AgentWheel
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível instalar o agente local.' }

$pluginRoot = Join-Path $PluginDirectory 'vpn-obs-plugin'
$localeDir = Join-Path $pluginRoot 'data\locale'
New-Item -ItemType Directory -Path $pluginRoot -Force | Out-Null
New-Item -ItemType Directory -Path $localeDir -Force | Out-Null
Copy-Item -LiteralPath $PluginDll -Destination (Join-Path $pluginRoot 'vpn-obs-plugin.dll') -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'data\locale\en-US.ini') -Destination $localeDir -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'data\locale\pt-BR.ini') -Destination $localeDir -Force
Write-Output "Plugin VPN e agente local instalados em '$pluginRoot'. Feche e abra o OBS para carregar o plugin."
