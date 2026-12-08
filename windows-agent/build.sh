#!/usr/bin/env bash
set -euo pipefail

agent_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
if ! command -v uv >/dev/null; then
  echo 'Instale o uv no Linux para compilar o agente.' >&2
  exit 1
fi

if [[ ${1:-} == --run ]] && ! (command -v wslpath && command -v powershell.exe) >/dev/null; then
  echo 'Execute run:agent-windows no WSL com a interoperabilidade do Windows habilitada.' >&2
  exit 1
fi

mkdir -p -- "$agent_dir/dist"
stage=$(mktemp -d "$agent_dir/dist/.build.XXXXXXXX")
trap 'rm -r -- "$stage"' EXIT
mkdir -- "$stage/source"
cp -R -- "$agent_dir/pyproject.toml" "$agent_dir/src" "$stage/source/"
uv build --wheel --python 3.12 --no-create-gitignore --out-dir "$stage" "$stage/source"

wheel=("$stage"/*.whl)
cp -- "${wheel[0]}" "$agent_dir/dist/"
printf 'Pacote gerado em %s/dist/%s\n' "$agent_dir" "${wheel[0]##*/}"

if [[ ${1:-} == --run ]]; then
  VPN_AGENT_WHEEL=$(wslpath -w "${wheel[0]}")
  export VPN_AGENT_WHEEL
  export WSLENV="${WSLENV:+$WSLENV:}VPN_AGENT_WHEEL"
  powershell.exe -NoProfile -NonInteractive -Command '
    $ErrorActionPreference = "Stop"
    $agentHome = Join-Path $env:LOCALAPPDATA "vpn-agent"
    New-Item -ItemType Directory -Path $agentHome -Force | Out-Null
    Set-Location -LiteralPath $agentHome

    $venv = Join-Path $agentHome ".venv"
    $python = Join-Path $venv "Scripts\python.exe"
    if (!(Test-Path -LiteralPath $python)) {
      & py.exe -3.11 -m venv $venv
      if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }

    $wheel = Join-Path $agentHome ([IO.Path]::GetFileName($env:VPN_AGENT_WHEEL))
    Copy-Item -LiteralPath $env:VPN_AGENT_WHEEL -Destination $wheel -Force
    & $python -m pip install $wheel
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & $python -m pip install --force-reinstall --no-deps $wheel
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & $python -m vpn_agent
    exit $LASTEXITCODE
  '
fi
