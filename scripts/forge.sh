#!/usr/bin/env bash
set -euo pipefail
NODE_FORGE_BIN="${NODE_FORGE_BIN:-$HOME/.local/node-forge/bin}"
if [ -d "$NODE_FORGE_BIN" ]; then
  export PATH="$NODE_FORGE_BIN:$PATH"
fi
exec npx --no-install forge "$@"
