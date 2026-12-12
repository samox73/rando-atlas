#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source "$HOME/.cargo/env"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/.cache/rando-atlas-target}"
mkdir -p .preview
cargo run -p rando-log -- '../Pokemon - HeartGold Version (USA) - full rando.nds.log' .preview/run.json
