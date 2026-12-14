#!/usr/bin/env bash
# Ejecutar en un checkout de build con Ubuntu 24.04 de la arquitectura destino.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
[[ "$(node -p 'process.versions.node')" == "$(cat .nvmrc)" ]]
target="${1:?Indique una ruta absoluta de salida .tar.gz}"
[[ "$target" = /* && ! -e "$target" ]]
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
cp -R src migrations docs package.json package-lock.json tsconfig.json "$stage/"
cd "$stage"
npm ci
npm run typecheck
npm run build
npm prune --omit=dev
node -e "require('argon2').hash('build-probe').catch(() => process.exit(1))"
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -cf - dist node_modules migrations docs/openapi.json package.json package-lock.json | gzip -n > "$target"
sha256sum "$target"
