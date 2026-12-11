#!/usr/bin/env bash
set -euo pipefail

agent_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
if ! command -v powershell.exe >/dev/null || ! command -v wslpath >/dev/null; then
  echo 'Execute este comando no WSL com acesso ao PowerShell do Windows.' >&2
  exit 1
fi

script=$(wslpath -w "$agent_dir/build.ps1")
args=(-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$script" -Install)
if [[ ${1:-} == --run ]]; then
  args+=(-Run)
fi

powershell.exe "${args[@]}" || exit $?
