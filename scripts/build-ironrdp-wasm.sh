#!/usr/bin/env bash
# Construye IronRDP WASM (EGFX + WebCodecs passthrough) y lo copia a vendor/.
# Equivalente Linux de scripts/build-ironrdp-wasm.ps1
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
IRONRDP_SRC="${IRONRDP_SRC:-$(dirname "$ROOT")/IronRDP}"
COMMIT="${IRONRDP_COMMIT:-38b074e4befeed6dd25a67decf3558bb9e7762f9}"
PKG_VERSION="${IRONRDP_PKG_VERSION:-0.7.0-nodeterm-egfx.60}"

export PATH="${HOME}/.cargo/bin:${PATH}"

echo "[ironrdp-wasm] Fuente: $IRONRDP_SRC"

if [[ ! -d "$IRONRDP_SRC/.git" ]]; then
  git clone --depth 1 https://github.com/Devolutions/IronRDP.git "$IRONRDP_SRC"
fi

cd "$IRONRDP_SRC"
git fetch --depth 1 origin "$COMMIT" 2>/dev/null || true
if ! git checkout --force "$COMMIT" 2>/dev/null; then
  echo "[ironrdp-wasm] WARN: no se pudo fijar commit $COMMIT; se usa HEAD actual" >&2
fi
# Árbol limpio antes de aplicar patches (re-builds).
git reset --hard HEAD
git clean -fdx -e target -e '**/node_modules' >/dev/null 2>&1 || git clean -fd >/dev/null

PATCH_DIR="$ROOT/src/vendor/ironrdp/patches"
if [[ -d "$PATCH_DIR" ]]; then
  shopt -s nullglob
  for patch in "$PATCH_DIR"/*.patch; do
    echo "[ironrdp-wasm] Aplicando $(basename "$patch")"
    git apply --reject --whitespace=nowarn "$patch"
  done
  shopt -u nullglob
fi

export CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS='--cfg getrandom_backend="wasm_js" -C target-feature=+simd128'
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-4}"

echo "[ironrdp-wasm] wasm-pack build..."
cd "$IRONRDP_SRC/crates/ironrdp-web"
wasm-pack build --release --target web --out-dir pkg

echo "[ironrdp-wasm] npm build iron-remote-desktop-rdp..."
cd "$IRONRDP_SRC/web-client/iron-remote-desktop-rdp"
if [[ ! -d node_modules ]]; then
  npm install
fi
npm run build-alone

DST="$ROOT/src/vendor/ironrdp/wasm"
mkdir -p "$DST"
cp -a "$IRONRDP_SRC/web-client/iron-remote-desktop-rdp/dist/." "$DST/"

node -e "
const fs = require('fs');
const path = require('path');
const pkgPath = path.join(process.argv[1], 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.name = '@devolutions/iron-remote-desktop-rdp';
pkg.version = process.argv[2];
pkg.description = 'NodeTerm vendor IronRDP ${COMMIT} + EGFX V10.7 (sin thin-client) + Soft-Sync + ACK eager + blits contiguos + rdpsnd (sin AUDIO_PLAYBACK_DVC en EGFX) + Progressive flush_partial 64/32ms + yield-after-blit';
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
" "$DST" "$PKG_VERSION"

echo "[ironrdp-wasm] Extrayendo WASM embebido..."
node "$ROOT/scripts/extract-ironrdp-wasm.js" "$DST"

echo "[ironrdp-wasm] Listo en $DST ($PKG_VERSION)"
