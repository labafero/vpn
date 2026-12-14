$ErrorActionPreference = 'Stop'
$version = (Get-Content -Raw -LiteralPath "$PSScriptRoot\buildspec.json" | ConvertFrom-Json).version
$setup = Join-Path $PSScriptRoot "..\VPN-OBS-Setup-$version.exe"
if (!(Test-Path -LiteralPath $setup)) { throw 'Gere o instalador com pnpm build:obs.' }
$process = Start-Process -FilePath $setup -Wait -PassThru
exit $process.ExitCode
