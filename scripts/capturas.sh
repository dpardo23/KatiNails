#!/usr/bin/env bash
# Compara cada pantalla de la app con su imagen de referencia, dentro de la imagen oficial de Playwright:
# así las letras y el dibujo son iguales en cualquier computadora y en el CI.
# Uso: scripts/capturas.sh                       compara (antes hay que correr `build`)
#      scripts/capturas.sh --update-snapshots    guarda las imágenes nuevas de un cambio hecho a propósito
set -euo pipefail

# La misma versión que `@playwright/test` en pnpm-workspace.yaml.
version=1.65.2
huella=sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5

raiz=$(cd "$(dirname "$0")/.." && pwd)
if ! grep -F "'@playwright/test': $version" "$raiz/pnpm-workspace.yaml" >/dev/null; then
  echo "La versión de Playwright cambió: actualiza la versión y la huella en scripts/capturas.sh." >&2
  exit 1
fi

docker run --rm --init --shm-size 1g --user "$(id -u):$(id -g)" \
  --env HOME=/tmp --env CI="${CI:-}" --volume "$raiz:$raiz" --workdir "$raiz/apps/app" \
  "mcr.microsoft.com/playwright:v$version-noble@$huella" \
  node node_modules/@playwright/test/cli.js test --config playwright.visual.config.ts "$@"
