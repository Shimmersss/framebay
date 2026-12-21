#!/bin/bash
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")"
url=http://127.0.0.1:47831
if curl -sf --max-time 3 "$url/api/project" >/dev/null; then
  open "$url"
  exit 0
fi
dir="${FRAME_RUNTIME:-$HOME/Library/Application Support/FrameBay}"
if [ ! -x "$dir/node_modules/.bin/hyperframes" ] || [ ! -f data/models/vits-piper-zh_CN-chaowen-medium-int8/.ready ]; then
  bash setup.sh
fi
(for i in {1..60}; do
 if curl -sf --max-time 2 "$url/api/project" >/dev/null; then open "$url"; break; fi
 sleep .25
done) &
exec node server.mjs
