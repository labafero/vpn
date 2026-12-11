param(
    [switch]$Install,
    [switch]$Run,
    [switch]$NoInstall,
    [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$agentSource = $PSScriptRoot
$agentHome = Join-Path $env:LOCALAPPDATA 'vpn-agent'
$buildHome = Join-Path $env:LOCALAPPDATA 'vpn-agent-build'
$environment = Join-Path $buildHome '.venv'
$python = Join-Path $environment 'Scripts\python.exe'
$stagedSource = Join-Path $buildHome 'source'
$buildOutput = if ($OutputDirectory) { $OutputDirectory } else { Join-Path $buildHome 'dist' }
$workOutput = Join-Path $buildHome 'work'

if ($Run) {
    $Install = $true
}
if ($NoInstall) {
    $Install = $false
}

New-Item -ItemType Directory -Path $buildHome -Force | Out-Null
if (!(Test-Path -LiteralPath $python)) {
    & py.exe -3.11 -m venv $environment
    if ($LASTEXITCODE -ne 0) { throw 'Não foi possível criar o ambiente Python 3.11 de build.' }
}

& $python -m pip install --disable-pip-version-check -r (Join-Path $agentSource 'requirements-build.txt')
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível instalar as dependências de build do agente.' }

if (Test-Path -LiteralPath $stagedSource) {
    Remove-Item -LiteralPath $stagedSource -Recurse -Force
}
New-Item -ItemType Directory -Path $stagedSource -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $agentSource 'src') -Destination $stagedSource -Recurse
Copy-Item -LiteralPath (Join-Path $agentSource 'vpn-agent.spec') -Destination $stagedSource

if (Test-Path -LiteralPath $buildOutput) {
    Remove-Item -LiteralPath $buildOutput -Recurse -Force
}
New-Item -ItemType Directory -Path $buildOutput -Force | Out-Null
if (Test-Path -LiteralPath $workOutput) {
    Remove-Item -LiteralPath $workOutput -Recurse -Force
}

$spec = Join-Path $stagedSource 'vpn-agent.spec'
& $python -m PyInstaller --noconfirm --clean --distpath $buildOutput --workpath $workOutput $spec
if ($LASTEXITCODE -ne 0) { throw 'A build Windows do agente falhou.' }

$bundle = Join-Path $buildOutput 'vpn-agent'
$guiExecutable = Join-Path $bundle 'vpn-agent-ui.exe'
if (!(Test-Path -LiteralPath $guiExecutable)) {
    throw "A build terminou sem criar o executável da interface: $guiExecutable"
}

if ($Install) {
    $running = Get-Process -Name 'vpn-agent-ui', 'vpn-agent-capture', 'vpn-agent-whisper' -ErrorAction SilentlyContinue
    if ($running) {
        throw 'Feche o agente VPN antes de instalar uma nova build.'
    }

    $installed = Join-Path $agentHome 'app'
    $stagedInstall = Join-Path $agentHome 'app.new'
    $backup = Join-Path $agentHome 'app.old'
    New-Item -ItemType Directory -Path $agentHome -Force | Out-Null
    foreach ($path in @($stagedInstall, $backup)) {
        if (Test-Path -LiteralPath $path) {
            Remove-Item -LiteralPath $path -Recurse -Force
        }
    }
    Copy-Item -LiteralPath $bundle -Destination $stagedInstall -Recurse

    if (Test-Path -LiteralPath $installed) {
        Move-Item -LiteralPath $installed -Destination $backup
    }
    try {
        Move-Item -LiteralPath $stagedInstall -Destination $installed
    }
    catch {
        if (!(Test-Path -LiteralPath $installed) -and (Test-Path -LiteralPath $backup)) {
            Move-Item -LiteralPath $backup -Destination $installed
        }
        throw
    }
    if (Test-Path -LiteralPath $backup) {
        Remove-Item -LiteralPath $backup -Recurse -Force
    }

    $programs = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
    New-Item -ItemType Directory -Path $programs -Force | Out-Null
    $shortcutPath = Join-Path $programs 'VPN Agent.lnk'
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = Join-Path $installed 'vpn-agent-ui.exe'
    $shortcut.WorkingDirectory = $installed
    $shortcut.IconLocation = Join-Path $installed 'vpn-agent-ui.exe'
    $shortcut.Save()

    # Replace the earlier script launcher with a normal Windows shortcut.
    $oldScriptLauncher = Join-Path $programs 'VPN Agent.vbs'
    if (Test-Path -LiteralPath $oldScriptLauncher) {
        Remove-Item -LiteralPath $oldScriptLauncher -Force
    }
    Write-Output "Agente instalado em $installed"
    Write-Output "Atalho atualizado em $shortcutPath"

    if ($Run) {
        Start-Process -FilePath (Join-Path $installed 'vpn-agent-ui.exe') -WorkingDirectory $installed
    }
}
else {
    Write-Output "Build Windows gerada em $bundle"
}
