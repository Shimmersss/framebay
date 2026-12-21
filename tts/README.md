# 本地旁白适配器

工作站使用 NAS 的 `data/tts/venv/bin/python3` 执行本目录的 `synthesize.py`。文案从 stdin 传入，编码为 UTF-8，长度为 1–300 字。`--output` 指向父目录已存在的新绝对 WAV 路径。每次进程只加载一个引擎。成功时输出单声道 PCM16 WAV，并记录引擎版本、加载与合成耗时、MLX 峰值内存和成品的时长、字节数及 RMS。速度范围为 0.75–1.5，非 1 倍速统一使用 FFmpeg `atempo` 保持音高。

| 音色 ID | 模型与运行时 | 风格 |
| --- | --- | --- |
| `qwen3_narrator` | Qwen3-TTS 12Hz 0.6B CustomVoice 4-bit，`mlx-audio` 0.6.12，预设中文音色 Vivian | `neutral`。0.6B 在运行时忽略指令，CLI 会拒绝 `warm`。 |
| `indextts_narrator` | IndexTTS 2.0 Standard，GPT 8-bit，`solar2ain/mlx-indextts` 0.2.0 源码 API。语音生成走 MLX，参考音频编码走 PyTorch CPU。 | `neutral` 使用参考音频本身的风格。`warm` 需独立试听验收，当前 CLI 会拒绝。 |

此次环境和权重部署被沙盒审批阻断，以上两条路径已查阅源码，真实合成待验证。相关上游资料见 [Qwen 模型](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-4bit)、[MLX-Audio 0.6.12 的 Qwen 实现](https://github.com/Blaizzy/mlx-audio/blob/v0.6.12/mlx_audio/tts/models/qwen3_tts/qwen3_tts.py#L2023)、[IndexTTS 2.0 8-bit 转换记录](https://huggingface.co/vanch007/mlx-indextts2-standard-8bit)、[IndexTTS 2.0 Python 实现](https://github.com/solar2ain/mlx-indextts/blob/main/mlx_indextts/generate_v2.py)。

## NAS 上的环境与权重

在具备 NAS 写权限、联网下载和 Metal 的正常 macOS 会话中准备。使用既有 ARM64 Python 3.12、`uv` 和 FFmpeg。预计 NAS 占用 8–12 GB，包含模型、辅助权重、venv 与下载缓存。开工前用 `df -h <NAS>` 核对余量，保留整个 `data/tts/` 和本轮试听目录。

```sh
set -e
NAS='<项目目录>'
TTS="$NAS/data/tts"
SAMPLES="$NAS/data/tts-audition-cd015a1dad"
df -h <NAS>
mkdir -p "$TTS" "$TTS/cache/tmp" "$TTS/models" "$SAMPLES"
export UV_CACHE_DIR="$TTS/cache/uv"
export TMPDIR="$TTS/cache/tmp"
export HF_HOME="$TTS/cache/huggingface"
export HF_HUB_CACHE="$HF_HOME/hub"
export HF_XET_CACHE="$HF_HOME/xet"
export XDG_CACHE_HOME="$TTS/cache"
export UV_PYTHON_DOWNLOADS=never
test -x "$TTS/venv/bin/python3" || uv venv --python 3.12 "$TTS/venv"
uv pip install --python "$TTS/venv/bin/python3" --link-mode copy --index-url https://pypi.org/simple \
  'mlx-audio==0.6.12' 'mlx-indextts[v2] @ git+https://github.com/solar2ain/mlx-indextts.git'
uv pip freeze --python "$TTS/venv/bin/python3" > "$SAMPLES/installed.txt"

HF="$TTS/venv/bin/hf"
"$HF" download mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-4bit \
  --revision 08c72cad5e2fd0f41730c8bd1f28149585e46361 \
  --local-dir "$TTS/models/Qwen3-TTS-12Hz-0.6B-CustomVoice-4bit"
"$HF" download vanch007/mlx-indextts2-standard-8bit \
  --local-dir "$TTS/models/mlx-indextts2-standard-8bit"
ASSETS="$TTS/cache/index-assets"
"$HF" download facebook/w2v-bert-2.0 config.json preprocessor_config.json model.safetensors \
  --local-dir "$ASSETS/facebook/w2v-bert-2.0"
"$HF" download amphion/MaskGCT semantic_codec/model.safetensors \
  --local-dir "$ASSETS/amphion/MaskGCT"
"$HF" download funasr/campplus campplus_cn_common.bin \
  --local-dir "$ASSETS/funasr/campplus"
```

IndexTTS 的参考音频固定为 `data/tts/indextts_reference.wav`。可用本任务工作树 `data/tts-audition-cd015a1dad/indextts_reference.wav` 内的自生成 Piper 超文 WAV，参考句与验收句不同。保留原合成文件及来源。其他可接受来源为获授权的公开样例。

## 顺序验收

以执行命令的仓库根目录为起点。两个引擎逐一运行并分别保留日志。每轮使用同一句文案。

```sh
TEXT='雨停了。先听一听，屋檐还在滴水。别急——等那盏灯亮起来，我们就出发。'
for voice in qwen3_narrator indextts_narrator; do
  audio="$SAMPLES/$voice-neutral.wav"
  printf '%s\n' "$TEXT" | "$TTS/venv/bin/python3" -B tts/synthesize.py \
    --voice "$voice" --style neutral --speed 1 --output "$audio" \
    > "$SAMPLES/$voice-neutral.log" 2>&1 || continue
  ffprobe -v error -show_entries stream=codec_name,sample_rate,channels:format=duration,size \
    -of default=nw=1 "$audio"
  ffmpeg -hide_banner -nostdin -i "$audio" -af astats -f null - 2>&1 | grep -E 'RMS level|Peak level'
done
```

检查每个 WAV 的大小、时长和音频信号，并逐字试听。仅在相应引擎实际合成成功后创建 `data/tts/qwen3_narrator.ready` 或 `data/tts/indextts_narrator.ready`。就绪还要求 `data/tts/venv/bin/python3` 可执行。
