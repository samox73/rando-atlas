#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
ldd artifacts/rando-atlas-linux > .preview/linux-libraries.txt
if grep -q 'not found' .preview/linux-libraries.txt; then cat .preview/linux-libraries.txt; exit 1; fi
set +e
timeout 8s xvfb-run -a env WEBKIT_DISABLE_DMABUF_RENDERER=1 artifacts/rando-atlas-linux >.preview/linux-runtime.log 2>&1
result=$?
set -e
cat .preview/linux-runtime.log
if [ "$result" -ne 124 ]; then echo "Unexpected desktop exit: $result"; exit 1; fi
echo 'PASS: Linux libraries resolved and desktop remained running under a virtual display.'
