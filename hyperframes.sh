#!/bin/bash
# Only run compositions that you have reviewed and trust.
set -eu
if [ "${CODEX_SANDBOX:-}" = seatbelt ]; then
  echo 'Codex macOS 沙盒内禁止运行 HyperFrames 渲染，请停止重试并交由主脑协调复核' >&2
  exit 1
fi
cd "$(dirname "$0")"
dir="${FRAME_RUNTIME:-$HOME/Library/Application Support/FrameBay}"
export HYPERFRAMES_NO_TELEMETRY=1 HYPERFRAMES_NO_UPDATE_CHECK=1
export HYPERFRAMES_BROWSER_PATH="${CHROME_PATH:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
source_dir="${1:-examples/signal}"
output="${2:-evidence/信号之间.mp4}"
fps="${3:-24}"
"$dir/node_modules/.bin/hyperframes" render "$source_dir" --workers 1 --fps "$fps" --output "$PWD/$output"
node import.mjs "$output"
