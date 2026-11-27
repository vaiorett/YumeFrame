#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ ! -f "${SCRIPT_DIR}/out/main/index.js" ]; then
  if [ -s "$HOME/.nvm/nvm.sh" ]; then
    # shellcheck disable=SC1091
    . "$HOME/.nvm/nvm.sh"
  fi
  (cd "${SCRIPT_DIR}" && npm run build)
fi

ELECTRON_BIN="${SCRIPT_DIR}/node_modules/electron/dist/electron"
if [ -x "${ELECTRON_BIN}" ]; then
  exec "${ELECTRON_BIN}" "${SCRIPT_DIR}/out/main/index.js" "$@"
fi

if [ -s "$HOME/.nvm/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "$HOME/.nvm/nvm.sh"
fi
exec "${SCRIPT_DIR}/node_modules/.bin/electron" "${SCRIPT_DIR}/out/main/index.js" "$@"
