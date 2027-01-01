#!/usr/bin/env bash
# Cross-compiles the Windows release from Linux. On Windows, use `npm run tauri build` instead.
# Needs: a Rust toolchain with a Windows std (or -Zbuild-std), mingw-w64, makensis.
set -euo pipefail
cd "$(dirname "$0")/.."
T=x86_64-pc-windows-gnu
CARGO_BIN=${CARGO:-cargo}
[ "${1:-}" = "--skip-frontend" ] || npm run build
node scripts/notices.mjs
(cd src-tauri && $CARGO_BIN build --release ${BUILD_STD:+-Zbuild-std=std,panic_unwind} --target $T --features tauri/custom-protocol)
OUT=release/windows; rm -rf release; mkdir -p $OUT
cp src-tauri/target/$T/release/tessera.exe $OUT/Tessera.exe
if [ "$T" = x86_64-pc-windows-gnu ]; then cp "$(find ~/.cargo/registry/src -path '*webview2-com-sys*/x64/WebView2Loader.dll' | sort | tail -1)" $OUT/; fi
makensis -V2 -DVERSION="$(node -p "require('./package.json').version")" scripts/installer.nsi
ls -la release release/windows
