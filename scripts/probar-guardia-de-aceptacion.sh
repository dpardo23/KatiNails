#!/usr/bin/env bash
# Prueba la guardia de aceptación: cada caso crea una rama en un repositorio temporal y espera OK (0) o FALLA (1).
# Uso: scripts/probar-guardia-de-aceptacion.sh scripts/guardia-de-aceptacion.mjs
set -uo pipefail
G="$(realpath "$1")"; R="$(mktemp -d)"; cd "$R" || exit 2
git init -q -b main; git config user.email t@t; git config user.name t; git config commit.gpgsign false
mkdir -p apps/api/acceptance/support apps/api/src .github
echo 'export const x = 1;' > apps/api/acceptance/support/api.ts
printf "import { test } from 'vitest';\ntest.fails('T-01 · a', () => {});\n" > apps/api/acceptance/T-01.acceptance.ts
echo 'a' > apps/api/src/app.ts; echo 'on: push' > .github/ci.yml
echo '{"scripts":{"test:acceptance":"vitest run"},"dependencies":{}}' > apps/api/package.json
echo '{"tasks":{}}' > turbo.json
git add -A; git commit -qm base
fallas=0
caso() { # nombre rama esperado cambio [origen de la rama; sin él, este repositorio] [base; sin ella, main]
  local nombre="$1" rama="$2" esperado="$3" cambio="$4" origen="${5-yo/repo}" base="${6-main}"
  git switch -q main; git switch -q -C "$rama"; eval "$cambio"; git add -A; git commit -qm x --allow-empty
  BASE="$base" HEAD=HEAD RAMA="$rama" ORIGEN="$origen" REPO=yo/repo node "$G" >/dev/null 2>&1; rc=$?
  if [ "$rc" = "$esperado" ]; then echo "ok    $nombre"; else echo "MAL   $nombre (rc=$rc, esperado $esperado)"; fallas=$((fallas+1)); fi
}
caso "test/: prueba nueva con .fails"        test/T-02-a 0 "printf \"import { test } from 'vitest';\ntest.fails('T-02 · b', () => {});\n\" > apps/api/acceptance/T-02.acceptance.ts"
caso "test/: prueba nueva sin .fails"        test/T-02-b 1 "printf \"import { test } from 'vitest';\ntest('T-02 · b', () => {});\n\" > apps/api/acceptance/T-02.acceptance.ts"
caso "test/: ya pasa, con su motivo"         test/T-02-e 0 "printf \"// Ya pasa: lo hace Supabase Auth.\ntest('T-02 · b', () => {});\n\" > apps/api/acceptance/T-02.acceptance.ts"
caso "test/: ya pasa, sin motivo"            test/T-02-f 1 "printf \"// Ya pasa:\ntest('T-02 · b', () => {});\n\" > apps/api/acceptance/T-02.acceptance.ts"
caso "test/: el motivo vale para una sola"   test/T-02-g 1 "printf \"// Ya pasa: lo hace Supabase Auth.\ntest('T-02 · b', () => {});\ntest('T-02 · c', () => {});\n\" > apps/api/acceptance/T-02.acceptance.ts"
caso "test/: omitida, con motivo"            test/T-02-h 1 "printf \"// Ya pasa: lo hace Supabase Auth.\ntest.skip('T-02 · b', () => {});\n\" > apps/api/acceptance/T-02.acceptance.ts"
caso "test/: toca código de la app"         test/T-02-c 1 "echo b > apps/api/src/app.ts"
caso "feature: solo quita .fails"            tech/T-01-a 0 "sed -i 's/test.fails(/test(/' apps/api/acceptance/T-01.acceptance.ts; echo b > apps/api/src/app.ts"
caso "feature: quita .fails y cambia algo"   tech/T-01-b 1 "sed -i 's/test.fails(.T-01 · a./test(\"T-01 · otra\"/' apps/api/acceptance/T-01.acceptance.ts"
caso "tech/: deja .fails en su prueba"       tech/T-01-i 1 "echo b > apps/api/src/app.ts"
caso "tech/: quita .fails a medias"          tech/T-01-j 1 "printf \"import { test } from 'vitest';\ntest('T-01 · a', () => {});\ntest.fails('T-01 · b', () => {});\n\" > apps/api/acceptance/T-01.acceptance.ts"
caso "feature: agrega prueba de aceptación"  feature/HU-RES-001-a 1 "cp apps/api/acceptance/T-01.acceptance.ts apps/api/acceptance/T-03.acceptance.ts"
caso "feature: borra prueba de aceptación"   fix/BUG-1-a 1 "rm apps/api/acceptance/T-01.acceptance.ts"
caso "feature: toca el soporte"              tech/T-09-c 1 "echo 'export const x = 2;' > apps/api/acceptance/support/api.ts"
caso "feature: toca los workflows"           tech/T-09-d 1 "echo 'on: pull_request' > .github/ci.yml"
caso "feature: vacía test:acceptance"       tech/T-09-e 1 "echo '{\"scripts\":{\"test:acceptance\":\"true\"},\"dependencies\":{}}' > apps/api/package.json"
caso "feature: suma una dependencia"         tech/T-09-f 0 "echo '{\"scripts\":{\"test:acceptance\":\"vitest run\"},\"dependencies\":{\"x\":\"1\"}}' > apps/api/package.json"
caso "feature: toca turbo.json"              tech/T-09-g 1 "echo '{\"tasks\":{\"x\":{}}}' > turbo.json"
caso "feature: toca la propia guardia"       tech/T-09-h 1 "mkdir -p scripts; echo x > scripts/guardia-de-aceptacion.mjs"
caso "ci/: cambia test:acceptance"           ci/c 0 "echo '{\"scripts\":{\"test:acceptance\":\"vitest\"},\"dependencies\":{}}' > apps/api/package.json"
caso "ci/: cambia el soporte"                ci/a 0 "echo 'export const x = 2;' > apps/api/acceptance/support/api.ts"
caso "ci/: cambia una prueba"                ci/b 1 "sed -i 's/· a/· z/' apps/api/acceptance/T-01.acceptance.ts"
caso "docs/: cambia una prueba"              docs/a 1 "sed -i 's/· a/· z/' apps/api/acceptance/T-01.acceptance.ts"
caso "hotfix/: sin restricciones"            hotfix/BUG-2-a 0 "sed -i 's/· a/· z/' apps/api/acceptance/T-01.acceptance.ts"
caso "hotfix/ de un fork: cambia una prueba"  hotfix/BUG-2-b 1 "sed -i 's/· a/· z/' apps/api/acceptance/T-01.acceptance.ts" otro/repo
caso "develop: sin restricciones"            develop 0 "sed -i 's/· a/· z/' apps/api/acceptance/T-01.acceptance.ts"
caso "develop de un fork: cambia una prueba" develop 1 "sed -i 's/· a/· z/' apps/api/acceptance/T-01.acceptance.ts" otro/repo
caso "develop de un fork: toca el soporte"   develop 1 "echo 'export const x = 2;' > apps/api/acceptance/support/api.ts" otro/repo
caso "develop sin origen: cambia una prueba" develop 1 "sed -i 's/· a/· z/' apps/api/acceptance/T-01.acceptance.ts" ""
caso "develop de un fork: toca la guardia"    develop 1 "mkdir -p scripts; echo x > scripts/guardia-de-aceptacion.mjs" otro/repo
caso "ci/ de un fork: cambia el soporte"     ci/d 1 "echo 'export const x = 2;' > apps/api/acceptance/support/api.ts" otro/repo
caso "test/ de un fork: agrega una prueba"   test/T-02-d 1 "printf \"test.fails('T-02 · b', () => {});\n\" > apps/api/acceptance/T-02.acceptance.ts" otro/repo
caso "docs/ de un fork: otra cosa"           docs/b 0 "echo b > apps/api/src/app.ts" otro/repo
caso "docs/: prueba con tilde en el nombre"  docs/c 1 "echo x > 'apps/api/acceptance/T-01-cotización.acceptance.ts'"
caso "tech/: .fails con tilde en el nombre"  tech/T-05-a 1 "git switch -qc base-tilde main; printf \"test.fails('T-05 · a', () => {});\n\" > 'apps/api/acceptance/T-05-año.acceptance.ts'; git add -A; git commit -qm b; git switch -q tech/T-05-a; git reset -q --keep base-tilde; echo b > apps/api/src/app.ts" "yo/repo" base-tilde
echo "fallas: $fallas"; rm -rf "$R"; exit "$fallas"
