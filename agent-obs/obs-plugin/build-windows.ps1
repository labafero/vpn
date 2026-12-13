param(
  [string]$OutputDirectory = 'C:\vpn-tooling\vpn-obs-plugin',
  [ValidateSet('Debug', 'RelWithDebInfo', 'Release')][string]$Configuration = 'RelWithDebInfo',
  [ValidateRange(1, 32)][int]$Parallel = 4
)

$ErrorActionPreference = 'Stop'

$sourceDirectory = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$stagedSource = Join-Path $OutputDirectory 'source'
$buildDirectory = Join-Path $stagedSource 'build_x64'
$packageDirectory = Join-Path $OutputDirectory 'package'
$bundledCmake = 'C:\vpn-tooling\cmake-3.30.5-windows-x86_64\bin\cmake.exe'

if (Test-Path -LiteralPath $bundledCmake) {
  $cmake = $bundledCmake
} else {
  $cmakeCommand = Get-Command cmake -ErrorAction SilentlyContinue
  if (!$cmakeCommand) {
    throw 'CMake não encontrado. Instale CMake 3.28 até 3.30 ou coloque cmake.exe no PATH.'
  }
  $cmake = $cmakeCommand.Source
}

$cmakeVersionText = (& $cmake --version | Select-Object -First 1)
if ($cmakeVersionText -notmatch 'version (\d+\.\d+\.\d+)') {
  throw "Não foi possível identificar a versão do CMake: $cmakeVersionText"
}
$cmakeVersion = [version]$Matches[1]
if ($cmakeVersion -lt [version]'3.28.0' -or $cmakeVersion -ge [version]'3.31.0') {
  throw "Este plugin usa o fluxo oficial do OBS compatível com CMake 3.28 a 3.30. Encontrado: $cmakeVersion"
}

New-Item -ItemType Directory -Path $stagedSource -Force | Out-Null
Get-ChildItem -LiteralPath $sourceDirectory -Force |
  Where-Object { $_.Name -notin @('.deps', 'build_x64', 'rundir', 'release') } |
  ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $stagedSource -Recurse -Force
  }

$agentDistDirectory = Join-Path $sourceDirectory '..\dist'
if (Test-Path -LiteralPath $agentDistDirectory) {
  $agentWheel = Get-ChildItem -LiteralPath $agentDistDirectory -Filter 'vpn_agent_obs-*.whl' -File |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if ($agentWheel) {
    Copy-Item -LiteralPath $agentWheel.FullName -Destination $OutputDirectory -Force
    Write-Host "Wheel do agente copiado para $OutputDirectory"
  }
}

$configureArguments = @(
  '-S', $stagedSource,
  '-B', $buildDirectory,
  '-G', 'Visual Studio 17 2022',
  '-A', 'x64',
  '-DENABLE_FRONTEND_API:BOOL=ON',
  '-DENABLE_QT:BOOL=ON',
  "-DCMAKE_INSTALL_PREFIX:PATH=$packageDirectory"
)

Write-Host "Configurando o plugin a partir de $sourceDirectory"
& $cmake @configureArguments
if ($LASTEXITCODE -ne 0) { throw "Configuração CMake falhou (código $LASTEXITCODE)." }

Write-Host "Compilando para $OutputDirectory"
& $cmake --build $buildDirectory --config $Configuration --parallel $Parallel
if ($LASTEXITCODE -ne 0) { throw "Compilação falhou (código $LASTEXITCODE)." }

& $cmake --install $buildDirectory --config $Configuration
if ($LASTEXITCODE -ne 0) { throw "Empacotamento falhou (código $LASTEXITCODE)." }

Write-Host "Plugin compilado em $packageDirectory\vpn-obs-plugin\vpn-obs-plugin.dll"
