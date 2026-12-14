#!/usr/bin/env bash
set -euo pipefail

agent_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
if ! command -v uv >/dev/null; then
  echo 'Instale o uv no Linux para compilar o agente OBS.' >&2
  exit 1
fi

mkdir -p -- "$agent_dir/dist"
stage=$(mktemp -d "$agent_dir/dist/.build.XXXXXXXX")
trap 'rm -r -- "$stage"' EXIT
cp -R -- "$agent_dir/pyproject.toml" "$agent_dir/src" "$stage/"
uv build --wheel --python 3.12 --no-create-gitignore --out-dir "$stage" "$stage"

wheel=("$stage"/*.whl)
cp -- "${wheel[0]}" "$agent_dir/dist/"
printf 'Agente auxiliar do OBS empacotado em %s/dist/%s\n' "$agent_dir" "${wheel[0]##*/}"

