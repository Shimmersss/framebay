# FrameBay · 视频剪辑工作站

在自己的 Mac 上，用文案生成分镜，搭配动态场景或自有素材，合成中文旁白并导出 MP4。素材、文案和配音都在本机处理，不上传。

![工作站界面](evidence/desktop.png)

- **文案成片**：粘贴文案，自动拆成镜头，也可同步生成旁白
- **时间线剪辑**：标题、字幕、画面效果、视频原声、旁白和循环配乐
- **本地中文配音**：Piper、Qwen3-TTS、IndexTTS 2.0，可选装 7 款原创二次元和 53 款原神角色音色
- **导出**：720p、1080p、4K，24、30、60 帧，画幅 16:9、9:16、1:1
- **代码动效**：用 HTML 和着色器制作片头，见[信号之间](examples/signal/README.md)和[徽标揭示](examples/crest/README.md)
- **AI 操作**：通过 [HTTP](API.md) 或 [MCP](mcp/README.md) 读写工程、配音和渲染

![徽标揭示样片，校名和徽标为虚构](evidence/crest.jpg)

## 文档

| 文件 | 内容 |
| --- | --- |
| [API.md](API.md) | HTTP 接口与工程格式 |
| [mcp/README.md](mcp/README.md) | MCP 接入与调用示例 |
| [tts/README.md](tts/README.md) | 神经配音的模型、部署和验收 |
| [WORKLOG.md](WORKLOG.md) | 每次改动和实测记录 |
| [AGENTS.md](AGENTS.md) | AI 助手在本项目中的工作规则 |

## 代码结构

| 位置 | 作用 |
| --- | --- |
| `server.mjs` | 本机 HTTP 服务、工程、素材和任务 |
| `web/` | 网页界面，以及预览和导出共用的画面绘制 |
| `render.mjs` | Chrome 逐帧绘制，FFmpeg 编码和混音 |
| `voice.mjs`、`voice-worker.mjs`、`tts/` | 配音引擎和模型常驻进程 |
| `mcp/` | MCP 服务 |
| `examples/` | HyperFrames 片头和配乐源码 |
| `tests/`、`evidence/` | 自动测试、样片和截图 |

## 在另一台 Mac 上安装

仓库不含 `data/`，里面的模型、素材、工程和成片需自行准备或备份。先安装 Node.js ≥ 22.19.0、Python 3、FFmpeg（libx264、AAC）和 Google Chrome，再在克隆目录中执行。第一条会联网安装依赖，并下载两套 Piper 模型。

```sh
npm run setup
npm test
bash 启动工作站.command
```

启动后打开 [http://127.0.0.1:47831](http://127.0.0.1:47831/)。神经配音可选，需要 Apple 芯片，模型体积较大，部署见[适配器说明](tts/README.md)。接入 MCP 客户端时，将 [mcp/mcp.json](mcp/mcp.json) 中的路径改为实际位置。

## 日常使用

浏览器和 AI 工具共用一个当前工程。**编辑会自动保存**，只想检查时请用下方的只读命令。

代码和 `data/` 可以放在 NAS 上，Node、Chrome、FFmpeg 与语音推理在本机运行。服务只绑定 `127.0.0.1:47831`，请使用上面的地址。工作树里的脚本和 MCP 也会访问这个固定端口，**切换目录无法隔离正在运行的工程**。

### 只读检查

从项目根目录运行。前三条测试无需主服务，使用本机 FFmpeg 和 ffprobe，在本工作树的 `data/verify-catalog-*`、`data/verify-mcp-catalog-*` 和 `data/verify-reference-*` 保留独立样例，不写当前工程或用户素材库。分别检查模板和配音的 HTTP 处理、分镜、媒体边界与混音计划，以及 MCP 子进程协议、请求构造与参数边界。最后一组命令需要已有服务，正常应各返回 HTTP 200，不打印工程或素材内容。

```sh
node --test tests/*.mjs
python3 -B mcp/test_server.py -v
python3 -B tts/test_synthesize.py -v
lsof -nP -iTCP:47831 -sTCP:LISTEN
for endpoint in / /api/project /api/assets /api/templates /api/voices; do
  curl --noproxy '*' -fsS --max-time 5 -o /dev/null -w "$endpoint %{http_code}\n" "http://127.0.0.1:47831$endpoint"
done
```

### 启动与环境准备（可能写入文件或联网下载）

已有服务直接打开网页即可。需要启动时，在 Finder 双击 [启动工作站.command](启动工作站.command)。若双击无法启动或文件缺少执行权限，可在终端用 Bash 直接读取脚本。服务由当前 macOS 登录会话的 launchd 独立托管，启动完成后可关闭终端。不会设置开机自启，重新登录后需要再双击启动。

```sh
bash 启动工作站.command
```

脚本先检查模板和当前工程接口，已就绪时复用现有服务。端口被占用且接口不可用时会报错，不会强停进程。首次启动检查 HyperFrames 与超文模型，缺少时调用 [setup.sh](setup.sh)。若只启动服务，不打开网页，可执行 `bash 启动工作站.command --service-only`。仅用于正常 macOS 用户会话，调度台沙盒内禁止启动。

- 查看状态可运行 `launchctl print gui/$(id -u)/local.framebay.studio`。日志在 `~/Library/Logs/FrameBay/`。
- 停止前请确认所有渲染结束且编辑已保存。运行 `launchctl bootout gui/$(id -u)/local.framebay.studio` 后可再次双击启动以加载更新。
- `npm start` 仅用于前台调试，依赖当前终端。

| 位置 | 内容 |
| --- | --- |
| Mac 系统 | Node.js ≥ 22.19.0、npm、可用的 `ffmpeg`（libx264、AAC）与 `ffprobe`、Google Chrome。默认浏览器路径为 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`，可用 `CHROME_PATH` 指定。MCP 用 Python 3 标准库。 |
| `~/Library/Application Support/FrameBay` | 本机运行目录，可用 `FRAME_RUNTIME` 指定。按 [package.json](package.json) 加载 HyperFrames 0.10.58、puppeteer-core 25.10.0、sherpa-onnx-node 2.0.4、Lucide 0.468.0。 |
| 项目下的 `data/models/` | 两套 Piper 中文模型，目录名为 `vits-piper-zh_CN-<音色>-medium-int8`，含 ONNX、词典、规则及 `MODEL_CARD`。 |
| 同一项目下的 `data/` | `project.json` 保存当前工程，缺省显示内置示例。`assets/` 存放导入文件、配音 WAV 和素材元数据，`exports/` 存放按任务 ID 命名的 MP4。整个目录不提交。 |

优先复用现有环境。确需补齐时，在主目录执行 `npm run setup` 会在本机运行目录执行 npm 安装，回写根目录锁文件，并从 [sherpa-onnx 模型发布页](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) 下载缺少就绪标记的模型。系统程序需预先具备。预计超过 1 GB 时先查空间并规划清理，清理须经明确确认。

## 本地配音与就绪检查

单镜、全部文案和「文案成片 → 同步生成旁白」共用音色设置。先选「常用配音」「原创二次元」或「原神角色」，再选音色。原神角色支持按名字筛选。选中预设后可播放本地样音，试听不会合成、添加素材或改动工程。下方显示引擎版本，未就绪的选项不能生成配音，展开「查看未就绪原因」可检查缺少的文件或标记。部署后点「刷新音色状态」。AI 通过 `GET /api/voices` 或 MCP `list_voices` 查询同一目录。

| 音色 | 用法 |
| --- | --- |
| 原创二次元（`original_01` 至 `original_07`） | 樱桃、白露、星璃、月见、初雪、铃音、夜岚。由 Qwen3 Base 读取本地固定样音与转写。 |
| 原神角色（`genshin_00` 至 `genshin_52`） | GenshinVoice VITS，按角色直接生成。角色声音商用授权未确认。 |
| Piper 超文（默认 `chaowen`）、小雅（`xiao_ya`） | 自然风格，沿用旧工程和配音。 |
| Qwen3 1.7B CustomVoice 8-bit（`qwen3_narrator`） | 固定中文女声 Serena，选自然、温暖或有张力。0.6B 已移出目录，不会回退。 |
| Qwen3 1.7B Base 8-bit（`qwen3_clone`） | 选择参考音频并填写原声的逐字转写，使用自然风格。 |
| IndexTTS 2.0 Standard GPT 8-bit（`indextts_narrator`） | 默认使用本地自生成 Piper 超文，也可选择参考音频。无需转写，支持三种风格。 |

**仅使用本地自生成、本人自有或明确获授权的声音。** 从「导入」添加 3–15 秒的清晰人声，在「参考音频」中选取并试听，时长不符的音频不可选。更换参考后重新填写转写。生成后可在「配音轨」试听，成功的配音自动挂载并保存，失败不替换原配音。服务仅在本机处理素材和文案。Qwen 模型采用 [Apache-2.0](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)，IndexTTS 受 [bilibili 模型许可](https://github.com/index-tts/index-tts/blob/main/LICENSE)约束，商用需复核。模型许可不代替声音授权。

两组预设只需选音色、填文案、调语速，无需再提供参考音频或转写。仓库不包含模型和预设样音，安装脚本只准备 Piper。神经引擎的权重、就绪标记及验收方法见[适配器说明](tts/README.md)。一次只处理一条配音。Piper 子进程限时 90 秒，神经引擎每条默认 900 秒，含首次加载，可用 `FRAMEBAY_TTS_TIMEOUT_SECONDS` 配置。

神经引擎加载后常驻，同一模型连续配音直接复用，原神角色之间共享 VITS，原创音色和自选音色克隆共享 Base。空闲 180 秒（`FRAMEBAY_TTS_IDLE_SECONDS`，0–99999 的整数）、切换到另一模型、合成失败或提交渲染时释放。实测首条约 1–5 分钟，后续每条几秒到半分钟，随文案长度变化。Qwen3 与 IndexTTS 的新配音统一到约 −19 LUFS，接近超文，峰值限制在 −1.5 dBFS。Piper 和已有素材不变。

可在项目根目录用已下载的 Piper 模型做离线回归。以下命令通过生产 HTTP 处理器生成两条真实配音，WAV 和元数据保留在本工作树的 `data/verify-voice-*/data/assets/`，不监听端口，不写当前工程。

```sh
FRAMEBAY_VERIFY_PIPER="$PWD/data/models" node --test tests/voice-api.mjs
```

## 无素材动效模板

「信号之间 · 动效模板」是可编辑的 16:9 工程，全长 11 秒。暖调烘托沙丘电台的暮色（3.5 秒），推进跟随频谱中的脉冲（3.5 秒），星环在收到回信时淡出（4 秒）。三镜均由工作站绘制，含标题、字幕和旁白文案，无需导入素材。下方的 [HyperFrames 片头](#复用-hyperframes会渲染并导入)仍可单独制作和导入。

网页和 AI 都通过 `GET /api/templates` 只读获取模板。**确认加载将替换当前工程并自动保存。** 如需保留原工程，请先下载工程 JSON。加载后可用「撤销」恢复，或编辑三镜后按下节第 3 至 5 步配音、导出。模板默认无声。

## 文案成片与配音验收（会改工程、增加素材和产物）

以下步骤只在允许改写的演示环境执行。先点左上角工程名，选择「下载工程 JSON」。备份包含文案、编辑参数和素材 ID，需另行保留素材文件。新建、打开 JSON、替换时间线及撤销均会保存到同一个工程。

1. 选好画幅，点「文案成片」，粘贴下面两行。选择「轮换场景」和「只生成分镜」，点「生成并替换时间线」。

   ```text
   日出 | 第一束光穿过云层。
   远行 | 新一天的旅程开始了。
   ```

2. 应有两个镜头，分隔符 `|` 或 `｜` 左侧为标题，右侧为字幕和旁白文案。点「撤销」核对原时间线，再点「重做」恢复两镜。拆分按换行或 `。！？!?` 进行，无需语言模型。可指定暮色沙丘、环形轨道或潮汐频谱。
3. 右侧「AI 配音」选超文（`chaowen`）或小雅（`xiao_ya`），语速 0.75–1.5，点「为全部文案生成配音」。应依次处理非空旁白，配音轨出现音频，必要时延长镜头。也可在成片时选「同步生成旁白」，或单独「生成本镜配音」。修改文案、音色或语速后需重新合成。撤销不会删除已生成的素材。
4. 可选「导入」或拖入文件。点画面素材替换当前镜头，调整视频入点、时长和原声音量。点音频素材设为全片配乐，在「混音」调节。播放核对字幕、旁白和音乐，确认显示「已保存」。
5. 点「导出 MP4」，完成后选「下载上次成片」。修改后需选「重新导出当前工程」。检查下载文件的画面和声音，或用下方的 `ffprobe` 命令替换文件名核对流信息。

## 用 AI 工具操作

项目级 [.codex/config.toml](.codex/config.toml) 注册 `video-workstation`，通过 stdio 运行 `python3 -I -B mcp/server.py`，需从项目根目录启动 Codex。其他客户端可参考 [mcp.json](mcp/mcp.json)，将其中的路径改为实际位置。仅使用可信本地客户端，工程和文案会返回给调用方。不要外传素材、脚本或凭证。

初始化、`tools/list` 无需 HTTP 服务，可按 [MCP 说明](mcp/README.md) 在工作树根目录用 `python3 -I -B mcp/server.py` 收发逐行 JSON-RPC。下表的业务调用需要主服务，参数直接放在 `params.arguments` 中。

| 工具 | 参数 | 结果与写入范围 |
| --- | --- | --- |
| `get_project` | `{}` | 只读当前工程 |
| `list_project_templates` | `{}` | 只读模板列表，取 `id` 为 `signal-study` 的 `project` 即可编辑，无需素材 |
| `list_assets` | `{}` | 只读素材 ID、类型、时长等 |
| `create_story` | `text`，可选 `style`、`ratio` | 返回分镜工程，不保存。网页的「生成并替换时间线」另有自动保存步骤 |
| `list_voices` | `{}` | 只读音色、版本、就绪原因、许可、风格和参考要求 |
| `synthesize_voice` | `text`，按音色选填 `voice`、`style`、`speed`、`referenceAssetId`、`referenceText` | 写入新音频素材，返回其 ID 和本机试听链接 |
| `save_project` | 完整工程 | **覆盖当前工程**，调用前先核对最新内容并确认允许覆盖 |
| `submit_render` | 完整工程 | 排队生成 MP4，返回任务 ID，不保存工程 |
| `get_job` | `id` | 只读状态及进度，`done` 时将相对 `url` 接到本机服务地址，`error` 时查看错误 |

工程至少含 `name`、`ratio`、`scenes`，无需再包一层 `project`。用素材 ID 填写画面 `asset` 和配乐 `music`。逐镜合成 `narration` 后，将返回的 `id` 填入 `audio`，让 `duration` 容纳配音并检查视频剩余长度。仅填文字不会发声。提交渲染后，用任务 ID 轮询 `get_job`，直到状态从 `queued` 或 `running` 变为 `done` 或 `error`。

MCP 不提供文件上传，导入请用网页或 `node import.mjs 文件路径`，两者都会写入素材库。

### MCP 全链路复测（会写入）

[tests/live.py](tests/live.py) 仅适用于原演示环境。在运行服务的同一项目根目录执行 `python3 -B tests/live.py`，需当前工程名为「远方的回声」且已有配乐，素材库已有「信号之间.mp4」和「远方的回声.mp4」。仅有仓库样片无法满足这些条件。

脚本发现 9 项工具，默认调用其中 8 项。先检查音色列表、模板内容及读取前后的工程和素材列表，再按原样片流程新增超文配音和 8 秒成片，比较前后工程，并用 ffprobe 检查 H.264、AAC 和时长。只有明确允许重写当前工程时才使用 `python3 -B tests/live.py --save-identical`，该选项还会用读取的内容执行一次 `save_project`。避免与网页编辑并行运行。

## 复用 HyperFrames（会渲染并导入）

已有片头可直接用网页导入 [信号之间.mp4](evidence/信号之间.mp4)。要从代码重新制作，先审查 [内联动画](examples/signal/index.html)，只执行可信的本地 HTML。服务运行且目标文件名未使用时，从主目录执行以下命令。

```sh
bash hyperframes.sh examples/signal data/signal-demo.mp4
```

[包装脚本](hyperframes.sh) 接受作品目录、相对输出路径和可选帧率（默认 24），禁用遥测及更新检查，以单 worker 渲染，再调用 [import.mjs](import.mjs) 上传到本机素材库。刷新网页后可选用该视频。省略输出路径会指向已收录的 `evidence/信号之间.mp4`，复测请另取文件名。[示例说明](examples/signal/README.md) 另有只渲染、不导入的 30 fps 命令。[徽标揭示](examples/crest/README.md) 是 14 秒、1080p60 的校徽片头样片。

## 既有验收证据（03edb2c）

| 证据 | 可核对内容 |
| --- | --- |
| [MCP 实测记录](evidence/mcp-live.txt) | 7 个工具名、任务完成进度 100%、8 秒 1280 × 720 H.264 共 192 帧及 AAC。记录未逐条列出调用参数。 |
| [远方的回声](evidence/远方的回声.mp4) · [镜头拼图](evidence/scenes.jpg) | 12 秒、1280 × 720、24 fps、288 帧，含 AAC 音轨。旁白由 Qwen3 自带音色 Serena 合成 |
| [信号之间](evidence/信号之间.mp4) · [片头画面](evidence/signal.jpg) | 5 秒、1280 × 720、24 fps、120 帧，无音轨 |
| [徽标揭示画面](evidence/crest.jpg) | 6 个时间点的拼图。原片 14 秒、1080p60，在本机 `data/crest-sample.mp4`，不入库 |
| [工作站界面](evidence/ui.jpg) · [旁白](evidence/voice.wav) · [配乐](evidence/晚风.wav) | 旁白同为 Serena，配乐由[代码](examples/music.mjs)生成。交接验收包括前端批量配音导出、文案成片与撤销。截图和样片用于查看结果，操作复测按上文执行。 |

只读核对仓库成片，无需启动服务。

```sh
for file in evidence/*.mp4; do
  echo "$file"
  ffprobe -v error -show_entries stream=codec_name,width,height,avg_frame_rate,duration,nb_frames -of compact "$file"
done
```

## 首版边界

- 一个当前工程，按镜头顺序剪辑。带配音的镜头需先解除配音再分割。每段 0.5–60 秒，1–60 镜，总计不超过 600 秒。分镜输入最多 4800 字，每句最多 200 字，单镜标题 80 字、字幕 200 字、旁白 300 字。
- 图片支持 JPG、PNG、WebP，音频支持 MP3、WAV、M4A、AAC、OGG。视频支持 MP4、MOV、WebM 容器，服务检查 H.264、VP8、VP9、AV1 编码，预览和渲染还依赖 Chrome 解码。单文件上限 2 GiB。
- 预览上方可选导出清晰度 720p、1080p、4K（画面短边 720、1080、2160 像素）和帧率 24、30、60，随工程保存，默认 1080p 30 帧，旧工程同样按默认导出。成片为 H.264、BT.709 有限范围。代码动画和文字按目标尺寸重绘，导入的图片和视频受原始分辨率与帧率限制。预览固定 720p。Chrome 逐帧绘制，FFmpeg 混合视频原声、旁白和循环配乐。配音一次一个请求，渲染串行，运行中和排队合计最多 4 个。任务状态只在内存中，重启后需到 `data/exports/` 查找已有文件。

## GitHub 选型与授权提示

| 官方项目 | 本版用途或调研结论 |
| --- | --- |
| [HyperFrames](https://github.com/heygen-com/hyperframes) · [Apache-2.0](https://raw.githubusercontent.com/heygen-com/hyperframes/main/LICENSE) | 复用 HTML 动效与 CLI 制作片头。常规时间线由工作站自行绘制。 |
| [Puppeteer](https://github.com/puppeteer/puppeteer) · [Apache-2.0](https://raw.githubusercontent.com/puppeteer/puppeteer/main/LICENSE) | 控制本机 Chrome 逐帧输出。界面图标见 [Lucide 许可及署名](https://lucide.dev/license)。 |
| [FFmpeg](https://github.com/FFmpeg/FFmpeg) · [官方许可说明](https://ffmpeg.org/legal.html) | 探测、混音和编码。基础许可为 LGPL 2.1 或更高，启用 GPL 组件会影响构建许可，分发前核对实际构建。 |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) · [Apache-2.0](https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/master/LICENSE) | 在本机 CPU 上合成中文。模型与训练数据另查授权。 |
| [Remotion](https://github.com/remotion-dev/remotion) · [专用许可](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md) | 调研 React 视频编排，使用资格依许可条款区分。本版未接入。 |
| [OpenCut](https://github.com/OpenCut-app/OpenCut) · [许可](https://github.com/OpenCut-app/OpenCut/blob/main/LICENSE) 和 [Editly](https://github.com/mifi/editly) · [MIT](https://github.com/mifi/editly/blob/master/LICENSE) | 分别调研浏览器剪辑与声明式命令行合成，本版未接入。 |
| [edge-tts](https://github.com/rany2/edge-tts) · [许可](https://github.com/rany2/edge-tts/blob/master/LICENSE) | 依赖在线语音服务，本版采用离线配音。 |

**音色使用前请看各模型目录的 `MODEL_CARD`。** 小雅使用的[标贝中文女声数据](https://www.data-baker.com/open_source.html)限非商用。超文的[录音数据集](https://github.com/OHF-Voice/voice-datasets)标为 CC0，随包模型卡还注明从小雅微调。商用或再分发前需分别核对模型、训练数据、声音和自有素材的授权，不能仅凭引擎许可或单个数据集的标记判断。
