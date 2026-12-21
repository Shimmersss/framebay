#!/bin/bash
set -eu -o pipefail
cd "$(dirname "$0")"
dir="${FRAME_RUNTIME:-$HOME/Library/Application Support/FrameBay}"
mkdir -p "$dir" data/models
cp package.json "$dir/"
if [ -f package-lock.json ]; then cp package-lock.json "$dir/"; fi
(cd "$dir" && npm install --no-audit --no-fund)
cp "$dir/package-lock.json" .
for voice in xiao_ya chaowen; do
 name="vits-piper-zh_CN-${voice}-medium-int8"
 if [ ! -f "data/models/$name/.ready" ]; then
 curl -fLsS "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/$name.tar.bz2" | tar xjf - -C data/models
 touch "data/models/$name/.ready"
 fi
done
