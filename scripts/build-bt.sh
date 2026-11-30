#!/usr/bin/env bash
set -euo pipefail
. "$(dirname -- "${BASH_SOURCE[0]}")/lib/lifecycle.sh"
mrs_init
exec 8>"$MRS_ROOT/run/build.lock"
flock -x -w 60 8 || mrs_die 'Another build is running.'
go_bin="${GO_BIN:-$(command -v go || true)}"; node_bin="${NODE_BIN:-$(command -v node || true)}"
[[ -x "$go_bin" && -x "$node_bin" ]] || mrs_die 'Configure GO_BIN and NODE_BIN to preinstalled binaries.'
export PATH="$(dirname -- "$node_bin"):$(dirname -- "$go_bin"):$PATH"
export GOTOOLCHAIN=local
go_version="$("$go_bin" version)"; node_version="$("$node_bin" --version)"
[[ "$go_version" == 'go version go1.26.8 '* ]] || mrs_die 'This deployment targets Go 1.26.8; configure GO_BIN.'
[[ "$node_version" == v22.22.1 ]] || mrs_die 'This deployment targets Node 22.22.1; configure NODE_BIN.'
command -v npm >/dev/null || mrs_die 'npm must be included with the preinstalled Node toolchain.'
[[ -z "$(git status --porcelain --untracked-files=normal)" ]] || mrs_die 'Commit or preserve local source changes before a release build.'
export GOMODCACHE="$MRS_ROOT/.cache/go-mod" GOCACHE="$MRS_ROOT/.cache/go-build" GOPATH="$MRS_ROOT/.cache/gopath" npm_config_cache="$MRS_ROOT/.cache/npm"
mkdir -p "$GOMODCACHE" "$GOCACHE" "$GOPATH" "$npm_config_cache"
revision="$(git rev-parse HEAD)"
release_id="$(date -u +%Y%m%dT%H%M%SZ)-${revision:0:12}-$$"
candidate="$MRS_ROOT/releases/$release_id"
mkdir -p "$candidate/bin" "$candidate/web" "$candidate/rules" "$candidate/examples" "$candidate/schemas"
# Dependency downloads occur only here, never in start.sh or the running service.
npm ci --no-audit --no-fund
npm run build
npm run build:admin
(cd backend; "$go_bin" mod download; "$go_bin" mod verify; CGO_ENABLED=0 "$go_bin" build -buildvcs=false -mod=readonly -trimpath -ldflags='-s -w' -o "$candidate/bin/mingrensha" ./cmd/server)
cp -a dist/. "$candidate/web/"
"$node_bin" scripts/stage-character-packages.mjs "$candidate/character-packages"
(cd backend && CGO_ENABLED=0 "$go_bin" build -buildvcs=false -mod=readonly -trimpath -ldflags='-s -w' -o "$candidate/bin/packctl" ./cmd/packctl)
cp content/base/standard.json "$candidate/rules/standard.json"
cp docs/角色包框架与资源更新.md "$candidate/"
cp docs/角色包规则接口-v2.md docs/正式角色包管理与恢复.md "$candidate/"
cp docs/schemas/character-package-v2.schema.json "$candidate/schemas/"
cp examples/*.mrs-character.zip "$candidate/examples/"
chmod 755 "$candidate/bin/mingrensha" "$candidate/bin/packctl"
chmod 755 "$MRS_ROOT/releases" "$candidate" "$candidate/bin"
find "$candidate/web" -type d -exec chmod 755 {} +
find "$candidate/web" -type f -exec chmod 644 {} +
"$node_bin" scripts/check-static-build.mjs "$candidate/web"
"$node_bin" -e 'const fs=require("fs");const [p,commit,go,node]=process.argv.slice(1);const pkg=JSON.parse(fs.readFileSync("package.json","utf8"));fs.writeFileSync(p+"/release.json",JSON.stringify({version:pkg.releaseVersion??pkg.version,commit,go,node,builtAt:new Date().toISOString(),schema:fs.readdirSync("backend/migrations").filter(name=>/^\d+_.*\.sql$/.test(name)).length,localEngine:"local-go-wasm-v1",localAssets:JSON.parse(fs.readFileSync("output/local-engine/assets.json","utf8")),multiplayer:"salon-v4",compatibleEngines:["identity5-basic-v1","identity5-skills-v2","identity5-packages-v3","salon-v4"]},null,2)+"\n");' "$candidate" "$revision" "$go_version" "$node_version"
printf '%s\n' "$release_id" > "$MRS_ROOT/run/candidate.pending"
mv -f -- "$MRS_ROOT/run/candidate.pending" "$MRS_ROOT/run/candidate"
printf 'Built candidate %s. Current service is unchanged.\n' "$release_id"
