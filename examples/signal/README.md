# 信号之间

5 秒、1280 × 720、30 fps 的静音片头。冷青与暖铜两道光带在刻度盘上交汇，手绘矢量标题逐字显现，定格后淡回深色。图形、标题和动效全部内联于 `index.html`。

## 从项目根目录渲染

使用工作站已有的 HyperFrames CLI 0.10.58、Chrome 和 FFmpeg。命令将 MP4 写入项目的 `data/`。自动化验证须由主脑协调，禁止在 macOS Codex 沙盒内启动浏览器或失败后重试。

```sh
(
  if [ "${CODEX_SANDBOX:-}" = seatbelt ]; then echo '已阻止沙盒内渲染' >&2; exit 1; fi
  export HYPERFRAMES_NO_TELEMETRY=1 HYPERFRAMES_NO_UPDATE_CHECK=1
  export HYPERFRAMES_BROWSER_PATH="${CHROME_PATH:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
  hf="${FRAME_RUNTIME:-$HOME/Library/Application Support/FrameBay}/node_modules/.bin/hyperframes"
  test -x "$HYPERFRAMES_BROWSER_PATH" &&
    test "$("$hf" --version)" = "0.10.58" &&
    "$hf" render examples/signal --fps 30 --format mp4 --output "$PWD/data/signal.mp4"
)
```

## 定位画面

直接打开 `index.html` 后，在浏览器控制台调用 `window.__timelines.signal.seek(2.5)` 可查看标题定格。时间以秒为单位，传入有限数值时限制在 0 到 5 秒内。每次定位均从目标时间重算画面，方便正向、倒退或重复检查同一时刻。
