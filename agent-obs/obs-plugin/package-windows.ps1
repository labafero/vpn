param(
  [Parameter(Mandatory)][string]$OutputDirectory,
  [Parameter(Mandatory)][string]$Version,
  [Parameter(Mandatory)][string]$AgentWheel
)

$ErrorActionPreference = 'Stop'
$compiler = @(
  "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe"
  "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
  "$env:ProgramFiles\Inno Setup 6\ISCC.exe"
) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (!$compiler) { throw 'Instale o Inno Setup 6 com o idioma Português (Brasil).' }

$archive = 'python-3.11.9-embed-amd64.zip'
$zip = Join-Path $OutputDirectory $archive
if (!(Test-Path -LiteralPath $zip)) {
  Invoke-WebRequest -UseBasicParsing "https://www.python.org/ftp/python/3.11.9/$archive" -OutFile "$zip.download"
  Move-Item -LiteralPath "$zip.download" -Destination $zip
}
if ((Get-FileHash -LiteralPath $zip).Hash -ne '009D6BF7E3B2DDCA3D784FA09F90FE54336D5B60F0E0F305C37F400BF83CFD3B') {
  throw "SHA-256 incorreto para $zip."
}

$runtime = Join-Path $OutputDirectory ("runtime-" + [guid]::NewGuid())
try {
  Expand-Archive -LiteralPath $zip -DestinationPath $runtime
  Set-Content -LiteralPath "$runtime\python311._pth" -Encoding ASCII -Value @(
    'python311.zip', '.', 'Lib\site-packages', 'import site'
  )
  $python = 'py.exe'
  $pythonArgs = @('-3.11')
  if ($env:VPN_BUILD_PYTHON) {
    $python = $env:VPN_BUILD_PYTHON
    $pythonArgs = @()
  }
  & $python @pythonArgs -m pip --isolated install --disable-pip-version-check --only-binary=:all: --no-compile --no-warn-script-location --target "$runtime\Lib\site-packages" --constraint "$PSScriptRoot\windows-constraints.txt" $AgentWheel
  if ($LASTEXITCODE) { throw 'Falha ao empacotar as dependências do agente.' }
  & "$runtime\python.exe" -B -X utf8 -c "import vpn_obs_agent, av, numpy, onnxruntime; from faster_whisper import WhisperModel"
  if ($LASTEXITCODE) { throw 'O Python embarcado não carregou o agente e o Whisper.' }

  & $compiler /Qp "/DPluginVersion=$Version" "/DRuntimeDir=$runtime" "/DOutputRoot=$OutputDirectory" "$PSScriptRoot\setup.iss"
  if ($LASTEXITCODE) { throw 'Falha ao gerar o instalador do plugin VPN.' }
  Write-Host "Instalador: $OutputDirectory\VPN-OBS-Setup-$Version.exe"
} finally {
  if (Test-Path -LiteralPath $runtime) { Remove-Item -LiteralPath $runtime -Recurse -Force }
}
