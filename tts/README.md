# 本地旁白适配器

工作站使用 `data/tts/venv/bin/python3` 执行本目录的 `synthesize.py`。文案从 stdin 传入，编码为 UTF-8，长度为 1–300 字。`--output` 指向父目录已存在的新绝对 WAV 路径。每个进程只加载一个引擎。成功时输出单声道 PCM16 WAV，并记录引擎版本、加载与合成耗时、MLX 内存和成品的时长、字节数、RMS、原始响度及增益。速度范围为 0.75–1.5，非 1 倍速统一使用 FFmpeg `atempo` 保持音高。

## 常驻模式与响度

工作站以 `--voice <ID> --serve` 启动适配器，由 [voice-worker.mjs](../voice-worker.mjs) 管理。stdin 每行一个 JSON 任务 `{text,style,speed,output,referenceAudio?,referenceText?}`，写完 WAV 后 stdout 回复一行 `{"ok":true}`，模型库的其他输出转到 stderr。首个有效任务才加载模型。stdin 关闭时正常退出，任一任务失败时以非零状态退出，由下一条重新加载。同一时间只保留一个神经引擎进程，切换音色时先等旧进程结束。空闲 180 秒或提交渲染时释放，`FRAMEBAY_TTS_IDLE_SECONDS` 可调整空闲时间。常驻时 Qwen3 旁白和 IndexTTS 的 MLX 占用均约 3 GiB，IndexTTS 另有 PyTorch 辅助模型。

成品先用 FFmpeg `ebur128` 测量综合响度，再以固定增益调到 −19 LUFS，增益限于 ±20 dB，`alimiter` 将峰值限制在 −1.5 dBFS。目标取自素材库中超文配音的平均值。短于 400 毫秒无法测量的片段不调整。

`python3 -B tts/test_synthesize.py` 检查任务校验、协议拒绝路径和真实 FFmpeg 响度处理，无需模型。

| 音色 ID | 模型与运行时 | 风格 |
| --- | --- | --- |
| `qwen3_narrator` | [Qwen3 1.7B CustomVoice 8-bit](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit)，MLX Audio 0.6.12，固定 Serena 和 Chinese。 | 自然、温暖、有张力分别使用 [QWEN_INSTRUCTIONS](synthesize.py) 的完整指令。 |
| `qwen3_clone` | [Qwen3 1.7B Base 8-bit](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-Base-8bit)，MLX Audio 0.6.12，中文，必须提供参考音频和转写。 | 仅自然。使用 `generate(lang_code="Chinese", ref_audio=..., ref_text=...)`，不传 `voice` 或 `instruct`。 |
| `indextts_narrator` | [IndexTTS 2.0 Standard GPT 8-bit](https://huggingface.co/vanch007/mlx-indextts2-standard-8bit)，mlx-indextts 0.2.0。MLX 生成，PyTorch CPU 编码本地参考音频。 | 可选参考，无需转写。使用下表的 `emotion` 和 `emo_alpha`。 |

0.6B 已移出适配器和服务目录，保留已有文件和历史配音。两条 Qwen 路径只接受各自的 1.7B 8-bit 配置，缺失或加载失败即报错。模型许可见 Qwen 的 [Base 模型卡](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)和 [CustomVoice 模型卡](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice)，均为 Apache-2.0。IndexTTS 受 [bilibili 模型许可](https://github.com/index-tts/index-tts/blob/main/LICENSE)约束，商用需复核。

| 风格 ID | 中文名 | IndexTTS 权重 | emo_alpha |
| --- | --- | --- | --- |
| `neutral` | 自然 | calm 0.7 | 0.6 |
| `warm` | 温暖 | happy 0.18、calm 0.70 | 0.55 |
| `tense` | 有张力 | melancholic 0.25、calm 0.60、afraid 0.10 | 0.55 |

## 参考音频边界

仅用本地自生成、本人自有或明确获授权的样本。HTTP 和 MCP 只接收 `referenceAssetId`，主服务按 ID 查找登记在 `data/assets` 的音频文件，拒绝路径和符号链接，核对登记时长，再用本机 FFmpeg 以单声道 24 kHz PCM 解码核对采样时长。两项均须在 3–15 秒内。

内部 CLI 的 `--reference-audio` 只接收主服务解析的素材绝对路径，并再次检查当前项目的素材目录。Qwen 克隆从 stdin 接收 UTF-8 JSON 对象 `{"text":"新文案","referenceText":"音频原文"}`，每项均需 1–300 字。其他音色维持纯文本 stdin。IndexTTS 参考音频直接传给 `reference_audio`，非 WAV 先用 FFmpeg 转为进程临时 WAV，正常结束时释放。自选参考只记录素材 ID，不另建素材，不保存转写，也不将文案或素材发往外部服务。

## 加载、预热与复核

每次只顺序读取本次模型的权重。适配器在构造模型时临时接管 `mx.load` 的 safetensors 路径，按 8 MiB 块读入 `BytesIO`，逐文件求值并释放缓冲区。MLX 0.33.0 的[文件流加载实现](https://github.com/ml-explore/mlx/blob/v0.33.0/python/src/load.cpp#L174-L186)在返回前对每个数组执行求值。IndexTTS 的小型 PyTorch 检查点和 MaskGCT 也从内存加载，W2V-BERT 使用 Transformers 5.27.1 的 `disable_mmap=True` 整文件读取。预热阶段执行 `mx.eval` 和 `mx.synchronize`，IndexTTS 随后编码并缓存参考音频的条件特征。内存峰值会包含当前权重文件的临时副本。

仅 IndexTTS 在导入 MLX 前默认设置 `MLX_MAX_OPS_PER_BUFFER=10` 和 `MLX_MAX_MB_PER_BUFFER=20`，已有环境值优先。参见 MLX 0.33.0 的[变量定义](https://github.com/ml-explore/mlx/blob/v0.33.0/mlx/utils.h#L168-L176)和[Metal 提交条件](https://github.com/ml-explore/mlx/blob/v0.33.0/mlx/backend/metal/device.cpp#L560-L565)。保留 6 GiB MLX 内存指导值。仅在正常 macOS 会话中复测耗时、峰值与 GPU 超时。stderr 的 `load` 包含权重读取，`warmup` 包含预热，`reference` 为 IndexTTS 参考音频编码，`synth` 记录生成，`clip` 为单条总耗时，不含加载。服务的神经引擎子进程默认限时 900 秒，`FRAMEBAY_TTS_TIMEOUT_SECONDS` 接受 1–2147483 的十进制整数秒。

对照 `data/tts/venv/lib/python3.12/site-packages/`，升级依赖时复核以下入口。

- `mlx/include/mlx/utils.h:182–190` 读取两个缓冲区环境变量，`mlx/include/mlx/version.h:7–9` 标明版本。
- `mlx/core/__init__.pyi:3415–3435,4657` 和 `mlx/nn/layers/base.py:175–177` 定义文件流加载、求值和按路径加载模块权重。
- `mlx_audio/utils.py:184–209,480–517` 及 `mlx_audio/tts/models/qwen3_tts/qwen3_tts.py:2155–2218,2963–2975` 处理主权重、指令和语音分词器。
- `mlx_audio/tts/models/qwen3_tts/qwen3_tts.py:179–182,215–241,1185–1195,1297–1329` 和同目录 `speech_tokenizer.py:1104–1106` 确认 Base 专用参数、参考音频加载和编码器。若缺编码器，适配器直接拒绝，避免跳过带转写的克隆分支。
- `mlx_indextts/generate_v2.py:214–238,261–397,513–519,582–646,699–714,780–785,801–825` 对应 vq2emb、情绪矩阵、辅助模型、三个 MLX 模块、参考音频缓存和情绪混合。适配器覆盖该版本的私有初始化方法。
- `torch/serialization.py:1317–1331`、`safetensors/torch.py:363–387` 和 `transformers/modeling_utils.py:3967,4609–4612` 对应内存流、bytes 和关闭 mmap 的加载路径。

## 环境与权重

已有环境直接复用。以下是缺失时的部署参考，仅在具备写权限、联网下载和 Metal 的正常 macOS 会话中准备。使用既有 ARM64 Python 3.12、`uv` 和 FFmpeg。两套 Qwen3 1.7B 和 IndexTTS 主权重合计约 9 GB，另需辅助权重、venv 与缓存空间。开工前用 `df -h .` 核对余量，保留整个 `data/tts/` 和本轮试听目录。

```sh
set -e
TTS="$PWD/data/tts"
SAMPLES="$PWD/data/tts-audition-$(date +%Y%m%d-%H%M%S)"
df -h .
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
  'mlx==0.33.0' 'mlx-audio==0.6.12' 'transformers==5.27.1' \
  'mlx-indextts[v2] @ git+https://github.com/solar2ain/mlx-indextts.git@c25a3dbb0e3a2cbb6ee0bcbccb768b59098ff29a'
uv pip freeze --python "$TTS/venv/bin/python3" > "$SAMPLES/installed.txt"

HF="$TTS/venv/bin/hf"
for variant in CustomVoice Base; do
  model="Qwen3-TTS-12Hz-1.7B-$variant-8bit"
  "$HF" download "mlx-community/$model" --local-dir "$TTS/models/$model"
done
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

IndexTTS 未指定参考素材时，默认参考音频为 `data/tts/indextts_reference.wav`。沿用本地自生成的 Piper 超文 WAV，参考句与验收句不同。保留原合成文件及来源。

## 顺序验收

以执行命令的仓库根目录为起点。CLI 默认使用项目内的 `data/tts/`，可用 `FRAMEBAY_TTS_HOME` 指定其他绝对路径，无需就绪标记，可先验收再发布。使用新目录保留日志。两个引擎逐一运行并分别保留日志。每轮使用同一句文案。

```sh
TTS="${FRAMEBAY_TTS_HOME:-$PWD/data/tts}"
mkdir -p "$PWD/data"
SAMPLES="$(mktemp -d "$PWD/data/tts-audition-XXXXXXXX")" || exit 1
TEXT='雨停了。先听一听，屋檐还在滴水。别急——等那盏灯亮起来，我们就出发。'
for voice in qwen3_narrator indextts_narrator; do
  for style in neutral warm tense; do
    audio="$SAMPLES/$voice-$style.wav"
    printf '%s\n' "$TEXT" | "$TTS/venv/bin/python3" -B tts/synthesize.py \
      --voice "$voice" --style "$style" --speed 1 --output "$audio" \
      > "$SAMPLES/$voice-$style.log" 2>&1 || continue
    ffprobe -v error -show_entries stream=codec_name,sample_rate,channels:format=duration,size \
      -of default=nw=1 "$audio"
    ffmpeg -hide_banner -nostdin -i "$audio" -af astats -f null - 2>&1 | grep -E 'RMS level|Peak level'
  done
done
```

复验自选参考时，从当前项目 `data/assets` 选一条符合上述要求的音频，核对真实 ID、扩展名和逐字转写。以下命令接续上面的环境变量，使用本地 stdin，不把转写写入命令行参数。

```sh
REF="$PWD/data/assets/sample-id.wav"  # 替换为已登记的实际音频
printf '%s\n' '{"text":"雨停了。先听一听。","referenceText":"早晨的街道很安静。"}' |
  "$TTS/venv/bin/python3" -B tts/synthesize.py --voice qwen3_clone --style neutral --speed 1 \
    --reference-audio "$REF" --output "$SAMPLES/clone.wav" > "$SAMPLES/clone.log" 2>&1
printf '%s\n' "$TEXT" |
  "$TTS/venv/bin/python3" -B tts/synthesize.py --voice indextts_narrator --style warm --speed 1 \
    --reference-audio "$REF" --output "$SAMPLES/index-ref.wav" > "$SAMPLES/index-ref.log" 2>&1
```

检查每个 WAV 的大小、时长和信号，并逐字试听。仅在相应路径真实合成通过后，由部署方设置独立的 `data/tts/qwen3_narrator.ready`、`data/tts/qwen3_clone.ready` 或 `data/tts/indextts_narrator.ready`。服务要求 Python 可执行、适配器可读、[清单](catalog.json)中的对应资源齐全。Qwen 检查型号、量化配置与 Serena 或克隆编码器。如果就绪记录的 `model_revision=<40 位提交号>` 和模型目录下 `.cache/huggingface/download/model.safetensors.metadata` 首行均有版本号，两者必须一致。现有 0.6B 验收记录与 1.7B 不符时，请在验收通过后更新标记并保留原证据。CLI 验收不依赖标记。

## 本地预设音色

[预设目录](presets.json)登记稳定 ID、名称和引擎。转写和试听样本保存在 `data/tts/presets/`。权重和运行库可分布在项目 `data/` 与下述本机 SSD 目录，换机需单独恢复。仅安装可信且有权使用的资源。

- 在 `data/tts/presets/` 下按 ID 放置普通 WAV 文件，例如 `original_01.wav` 和 `genshin_00.wav`。试听只读取对应 WAV，不读取素材库或扫描其他音频。使用单声道 PCM16。不要使用符号链接。
- 「热门配音 → 录屏曼波 · 清亮快讲」使用 `qwen3_clone` 和固定采样种子。试听读取 `mambo_clear.wav`，配音使用独立的 `mambo_clear.ref.wav`（3–15 秒）和 `mambo_clear.txt`（UTF-8 逐字转写）。三份文件均保存在本地，不随仓库分发。使用前请确认声音授权。
- 原创音色使用已经验收的 `qwen3_clone`，每个 ID 需要一份 3–15 秒参考 WAV 和同名 UTF-8 逐字转写 TXT（1–300 字）。保留这两份文件即可重复配音，无需在工作站加载 VoiceDesign。
- 原神角色使用本机 `data/GenshinVoice/` 下的 [GenshinVoice](https://github.com/TimeRainStarSky/GenshinVoice) 代码、`configs/genshin.json` 和 `G_809000.pth`。仅在确认来源和使用权后安装。当前验证版本为 d8d4aaf，PyTorch 缺少 torch.jit.script 时，需在 commons.py 移除该装饰器并保留函数。复用工作站 Python、PyTorch，独立依赖安装到 `data/GenshinVoice/local-packages/`，包括 cn2an、jieba、pypinyin、pypinyin-dict、Unidecode、phonemizer 和 setuptools<81。角色编号 0–52 与模型说话者顺序一致，样音仅供试听。代码许可不代表角色声音商用授权。
- 首次更新服务代码需在正常 Mac 会话中让工作站重新加载后端。补齐本地文件后，可在「AI 配音」刷新音色状态。预设通过同一合成接口提交，服务端按 ID 选择固定参考或角色编号，不接受前端指定文件路径或说话者编号。

## 本机 SSD 副本

对于 NAS 上的工作站，可在当前 macOS 用户的 `~/Library/Application Support/FrameBay/tts-v1` 准备独立的 Python 3.12 环境 `venv`。使用与 NAS 同版本的 MLX Audio、MLX、Transformers、PyTorch 及其依赖。GenshinVoice 的独立依赖放在该目录的 `genshin-packages/`。IndexTTS 另需 mlx-indextts 和 torchaudio。Piper 沿用 Node 运行库。上述目录可以是指向扩展盘的符号链接。准备前检查磁盘空间，全套副本加运行库约 17 GiB。

1. 运行 `python3 -B tts/local_runtime.py qwen3_clone qwen3_narrator genshin indextts_narrator chaowen xiao_ya`，可按需仅传部分引擎。IndexTTS 自动包含辅助权重。可追加 `design legacy` 复制 VoiceDesign 和旧版 0.6B，不改变工作站音色列表。复制时逐文件核对 SHA-256，保留原件，已有副本不覆盖。
2. 用本机环境的 `venv/bin/python3` 运行上面的真实验收流程。Piper 直接使用校验通过的模型。仅对通过的 Python 引擎在本机 tts-v1 下写入同名验收记录，例如 `qwen3_clone.ready`。这独立于 NAS 端的模型就绪标记。
3. 下次启动配音进程时自动选择已验收的本机环境。副本来源路径、文件大小或修改时间不匹配时使用原模型。运行时不重复计算大文件哈希。NAS 仍须挂载，工程、参考音频、成品均保留在原目录。设置 `FRAMEBAY_TTS_LOCAL=0` 可禁用自动切换，设置 `FRAMEBAY_TTS_TRACE=1` 可在进程标准错误中核对权重路径。

## Spark-TTS 中文预设

`spark_paimon` 与 `spark_furina` 使用 [各自的独立权重](https://huggingface.co/wesjos/spark-tts-genshin-charactors-new)，复用同一套 BiCodec。模型卡的许可不代表角色或声线可商用。仅在有相应使用权时使用。

在上述 tts-v1 下创建 spark-zh，保留派蒙和芙宁娜原始目录名，包含各自的模型、配置及分词器。[基础模型](https://huggingface.co/wesjos/spark-tts-genshin-charactors/tree/main/Spark-TTS-0.5B/BiCodec) 的 BiCodec 目录放在同级。复用本机 MLX Audio 0.6.12 和 Transformers。检查空间及文件哈希后，用本机 venv 直接运行 `tts/synthesize.py --voice spark --serve`，按原预设协议分别验证两个 ID。两者成功后在 tts-v1 写入非空 spark.ready 验收记录，样音放在 NAS 的 data/tts/presets/ 对应 ID.wav 中。若禁用本机环境或缺少文件，应用不会改用其他角色。

## 曼波中文解说

「热门配音 → 曼波」使用 ID `mambo_zh`，引擎 `mambo`，支持自然风格和 0.75–1.5 倍速。文案直接在本地转为 32 kHz 单声道音频。独立出现的大写 AI 按两个字母读。短句可按行分隔，长文会优先按标点拆段。源代码许可不涵盖声音的商业使用授权。

本机目录为 `~/Library/Application Support/FrameBay/tts-v1/mambo`，可以跟随已有的 tts-v1 链接放在扩展盘。使用独立 Python 3.12 虚拟环境与 CPU 推理。依赖和模型不随仓库分发。迁移机器时保留以下文件并重建虚拟环境。

- `runtime/GPT-SoVITS` 使用[固定引擎版本](https://github.com/RVC-Boss/GPT-SoVITS/tree/d7c2210da8c013e81a94bfc7b811a477c99fd506)。按[中文前处理配置](https://github.com/Ebony-Vinyl/EAC-design-world/blob/main/scripts/install-mambo.py)使 chinese2.py 读取环境变量 is_g2pw，工作进程设为 False。将[中文 RoBERTa、HuBERT](https://huggingface.co/lj1995/GPT-SoVITS/tree/8f8857563c040d542de108a2c18b0425abd6c9c5)放入 GPT_SoVITS/pretrained_models。
- `gpt-model` 使用 [MamboTTS v1.2.1](https://github.com/Tsukimisaka/MamboTTS/releases/tag/v1.2.1) 中匹配的双权重、refer.wav。工作进程首次加载核对[文件摘要](mambo-files.json)。模型包变化时请重新检查来源与兼容性。
- `venv` 使用[依赖清单](https://github.com/Ebony-Vinyl/EAC-design-world/blob/main/scripts/mambo-requirements.txt)，另装 wordsegment 1.3.1 与 setuptools 80.10.2。使用 FFmpeg、FFprobe。预先将 NLTK 的 cmudict、averaged_perceptron_tagger、averaged_perceptron_tagger_eng 安装到 `nltk_data`，保留 zip 和解压目录。中英混排使用 fast-langdetect 自带词表。工作进程禁止 Python 网络连接。
- 验收时使用 `data/tts/venv/bin/python3 -B tts/synthesize.py --voice mambo --serve`，每行提交一个含 `"preset":"mambo_zh"` 的标准任务，不能带参考参数。核对两条不同文案的回复、音频和读音后，在本机 mambo 目录写入非空的 `mambo.ready`。将通过试听的样音放在工程 `data/tts/presets/mambo_zh.wav`。样音缺失时仍可配音。禁用本机模型或扩展盘离线时无法合成，不会自动切换音色。
