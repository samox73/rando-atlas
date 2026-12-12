#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source "$HOME/.cargo/env"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/.cache/rando-atlas-target}"
cargo xwin build -p rando-atlas --release --features custom-protocol --target x86_64-pc-windows-msvc
mkdir -p artifacts
cp "$CARGO_TARGET_DIR/x86_64-pc-windows-msvc/release/rando-atlas.exe" artifacts/Rando-Atlas.exe
