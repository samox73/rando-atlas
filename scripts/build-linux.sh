#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source "$HOME/.cargo/env"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/.cache/rando-atlas-target}"
cargo build -p rando-atlas --release --features custom-protocol
mkdir -p artifacts
cp "$CARGO_TARGET_DIR/release/rando-atlas" artifacts/rando-atlas-linux
