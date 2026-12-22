# 徽标揭示 · 远山大学

14 秒、1920 × 1080、60 fps。日食、雪山、海岸、晨光四个场景各引出徽标的一笔，线条逐段累积，最后填色成徽并收到校名。「远山大学」及图形均为虚构示例。背景由 WebGL2 着色器实时计算，不含外部图片。

## 从项目根目录渲染

命令只写入 `data/`，不导入素材库。运行限制同 [信号之间](../signal/README.md)。

```sh
(
  if [ "${CODEX_SANDBOX:-}" = seatbelt ]; then echo '已阻止沙盒内渲染' >&2; exit 1; fi
  export HYPERFRAMES_NO_TELEMETRY=1 HYPERFRAMES_NO_UPDATE_CHECK=1
  export HYPERFRAMES_BROWSER_PATH="${CHROME_PATH:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
  hf="${FRAME_RUNTIME:-$HOME/Library/Application Support/FrameBay}/node_modules/.bin/hyperframes"
  "$hf" render examples/crest --workers 1 --fps 60 --quality delivery --output "$PWD/data/crest.mp4" &&
  ffmpeg -nostdin -i data/crest.mp4 -i evidence/晚风.wav -map 0:v -map 1:a -c:v copy \
    -af "atrim=0:14,afade=t=in:d=0.6,afade=t=out:st=12.4:d=1.6" -c:a aac -b:a 192k -movflags +faststart data/crest-music.mp4
)
```

## 换成其他徽标

- 校名、英文名、校训、侧边文案和时间点在脚本开头的 `NAME`、`LATIN`、`MOTTO`、`COPY`、`CUTS`。
- 图形在 `shapes`，每项是一条 SVG 路径和描线起止时间。`ridge`、`river` 及太阳位置在着色器中各有一份，用来让山脊、浪线、太阳与线条重合，须两处同改。
- 字体使用 macOS 自带的宋体、行楷和 Avenir Next，经 `@font-face` 的 `local()` 引用。直接写系统字体名会被 HyperFrames 替换成黑体。行楷未安装时回退到楷体。
