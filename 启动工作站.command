#!/bin/bash
set -eu
if [ "${CODEX_SANDBOX:-}" = seatbelt ]; then
  echo 'Codex macOS 沙盒内禁止启动工作站或打开浏览器，请改用离线检查' >&2
  exit 1
fi
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")"
url=http://127.0.0.1:47831
label=local.framebay.studio
domain="gui/$(id -u)"
runtime="${FRAME_RUNTIME:-$HOME/Library/Application Support/FrameBay}"
logs="$HOME/Library/Logs/FrameBay"
plist="$runtime/$label.plist"

ready() {
  curl --noproxy '*' -fs --max-time 2 "$url/api/templates" | grep -q '"templates":' &&
    curl --noproxy '*' -fs --max-time 2 "$url/api/project" >/dev/null
}
show_studio() {
  echo "FrameBay 已就绪  $url"
  if [ "${1:-}" != --service-only ]; then open "$url"; fi
}

if ready; then
  show_studio "$@"
  exit 0
fi
if lsof -nP -iTCP:47831 -sTCP:LISTEN >/dev/null; then
  echo '端口 47831 正在使用，工作站接口尚未就绪。保留原进程，请检查服务版本和日志。' >&2
  exit 1
fi
if [ ! -x "$runtime/node_modules/.bin/hyperframes" ] || [ ! -f data/models/vits-piper-zh_CN-chaowen-medium-int8/.ready ]; then
  bash setup.sh
fi
# Load only into this login session. launchd owns the service independently of the caller.
if launchctl print "$domain/$label" >/dev/null 2>&1; then
  launchctl kickstart "$domain/$label"
else
  mkdir -p "$logs"
  python3 - "$plist" "$label" "$(command -v node)" "$PWD/server.mjs" "$logs" <<'PY'
import os, pathlib, plistlib, sys
target, label, node, script, logs = sys.argv[1:]
env = {k: os.environ[k] for k in ("PATH", "FRAME_RUNTIME", "CHROME_PATH") if k in os.environ}
job = dict(Label=label, ProgramArguments=[node, script], RunAtLoad=True,
           EnvironmentVariables=env, StandardOutPath=logs+"/server.log",
           StandardErrorPath=logs+"/server.err.log")
pathlib.Path(target).write_bytes(plistlib.dumps(job))
PY
  plutil -lint "$plist"
  launchctl bootstrap "$domain" "$plist"
fi
for i in {1..60}; do
  if ready; then
    show_studio "$@"
    exit 0
  fi
  sleep .25
done
echo "FrameBay 启动未就绪，请检查 $logs/server.err.log" >&2
exit 1
