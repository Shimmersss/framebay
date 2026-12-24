# FrameBay · 本地视频剪辑工作站

在 macOS 上把文案变成分镜，给每个镜头配音，再导出带字幕的 MP4。支持普通时间线、逐句弹出的贴图对话，以及上方演示、下方对话的竖屏教学模板。

[快速开始](#快速开始) · [竖屏教学](docs/teaching.md) · [双人教学](#双人教学模板) · [音色部署](tts/README.md) · [HTTP API](API.md) · [MCP](mcp/README.md) · [隐私与发布](PRIVACY.md)

![工作站界面](evidence/desktop.png)

- **文案成片**：粘贴文案，自动拆成镜头，也可同步生成旁白
- **时间线剪辑**：标题、字幕、画面效果、视频原声、旁白和循环配乐
- **本地中文配音**：Piper、Qwen3-TTS、IndexTTS 2.0，可选装曼波中文解说、7 款原创二次元、53 个原神 VITS 预设及 2 个原神 Spark-TTS 预设
- **贴图与字幕**：按镜头切换左右角色和消息气泡，支持导出 SRT、WebVTT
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
| [PRIVACY.md](PRIVACY.md) | 本地数据、分享边界和提交前检查 |
| [WORKLOG.md](WORKLOG.md) | 版本改动与验证摘要 |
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

## 快速开始

| 想先试什么 | 需要准备什么 |
| --- | --- |
| 「信号之间」动效模板 | 基础安装即可。三个镜头不依赖用户素材 |
| [动态黑板、实战操作、AI 对比实验](docs/teaching.md) | 基础安装即可预览，可另选本机音色或导入录屏 |
| 贴图对话 | 可直接输入台词，以首字代替贴图。需要配音时可用 Piper |
| 双人教学自动配音 | 另备有权使用的立绘和两套 Spark-TTS 角色权重，见[素材配置](docs/duo-lesson.md) |
| 声音克隆 | 另备 Qwen3 Base、本地推理环境和授权参考音频 |

### 安装与启动

仓库不含 `data/`，里面的模型、素材、工程和成片需自行准备或备份。先安装 Node.js ≥ 22.19.0、Python 3、FFmpeg（libx264、AAC）和 Google Chrome，再执行下列命令。已有仓库可跳过前两行。`npm run setup` 会联网安装依赖并下载两套 Piper 模型。

```sh
git clone https://github.com/Shimmersss/framebay.git
cd framebay
npm run setup
npm test
bash 启动工作站.command
```

启动后打开 [http://127.0.0.1:47831](http://127.0.0.1:47831/)。其他神经配音引擎可选，需要 Apple 芯片，模型体积较大，部署见[适配器说明](tts/README.md)。接入 MCP 客户端时，将 [mcp/mcp.json](mcp/mcp.json) 复制到客户端配置，在副本中填写实际路径。

### 第一次导出

1. 打开「代码动效模板」，选择「信号之间」。确认加载会替换并保存当前工程。已有作品请先下载工程 JSON。
2. 播放预览。要加旁白，在「AI 配音」选「超文」，点击「为全部文案生成配音」。
3. 选择清晰度与帧率，点击「导出 MP4」。完成后下载成片，或在 `data/exports/` 中查看。

安装过程需要联网。剪辑和配音在本机执行。接入 AI 客户端前，请先查看[它能读取的数据](PRIVACY.md)。

## 日常使用

浏览器和 AI 工具共用一个当前工程。**编辑会自动保存**，只想检查时请用下方的只读命令。

代码和 `data/` 可以放在 NAS 上，Node、Chrome、FFmpeg 与语音推理在本机运行。服务只绑定 `127.0.0.1:47831`，请使用上面的地址。工作树里的脚本和 MCP 也会访问这个固定端口，**切换目录无法隔离正在运行的工程**。

### 创作素材库

在左侧打开「创作素材库」，按分类、子类、名称或关键词筛选。点选可看许可和来源，双击查看原件。只想留作备选时用「仅导入」，也可直接应用到当前镜头。普通画面支持图片和视频，贴图对话和教学表情使用图片。GIF 在时间线上按帧延时循环，预览和导出需要支持 WebCodecs ImageDecoder 的浏览器。

已配置的本地素材包无需再次导入。首次配置或移动素材包后，在项目根目录运行 `python3 index-library.py "/素材包目录"`。目录中需有 UTF-8 的 `素材清单.csv`，包括分类、类型（静图、动图或视频）、相对路径、原始链接、许可说明和 SHA256 列，可选关键词。按「分类目录/子分类/文件」组织。脚本核对文件并写入仅本机使用的 `data/library.json`。只复制选用的素材，原盘断开后已导入的文件仍可用。索引、素材和个人工程不要提交。

在竖屏教学镜头选「表情随字幕切换」，选中一句后点「选择表情」。后续句子默认延续之前的表情。用「取消切换」移除该句的切换点。部分本机样片附有独立的无声黑板画面，改字幕和表情会保留演示。需要重做图示时点「换回可编辑图示」。

### 贴图对话

在「镜头 → 画面布局」选「贴图对话 · 左侧」或「右侧」。每句占一个镜头，填写角色名和台词，从已导入的图片里选贴图，建议用透明 PNG。未选图片时显示角色首字。点「添加对方回复」切换方向，沿用本段对方最近的名字和图片。播放与导出时，气泡和本句贴图按镜头开始时间在 0.25 秒内一起弹出。竖屏保留最近三条，横屏和方形保留两条，满屏上推。插入普通镜头即可分段。编辑时停在镜头起点会直接显示展开后的内容。

台词默认同步到旁白，可在「AI 配音」单独改写读法。按角色逐镜选择音色生成，批量配音仍使用同一个音色。台词同步修改时会解除旧配音，素材库保留原音频。升级后须在正常 Mac 会话重新加载工作站后端再编辑，以免旧服务忽略新字段。

时间线「字幕」可切换对话底部字幕，并用 [Subtitle.js](https://github.com/gsantiago/subtitle.js) 下载 SRT 或 WebVTT。对话取旁白，普通镜头取字幕，首选为空时取另一项。按镜头和配音时长对齐，长句内部按字数分配时间，不识别未转写的音轨。从旧版本升级时，先运行 `npm run setup` 更新本机运行库，再重新加载服务。

### 离线测试与服务检查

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
| `~/Library/Application Support/FrameBay` | 本机运行目录，可用 `FRAME_RUNTIME` 指定。按 [package.json](package.json) 加载 HyperFrames 0.10.58、puppeteer-core 25.10.0、sherpa-onnx-node 2.0.4、Lucide 0.468.0、subtitle 4.2.2。 |
| 项目下的 `data/models/` | 两套 Piper 中文模型，目录名为 `vits-piper-zh_CN-<音色>-medium-int8`，含 ONNX、词典、规则及 `MODEL_CARD`。 |
| 同一项目下的 `data/` | `project.json` 保存当前工程，缺省显示内置示例。`assets/` 存放导入文件、配音 WAV 和素材元数据，`exports/` 存放按任务 ID 命名的 MP4。整个目录不提交。 |

优先复用现有环境。确需补齐时，在主目录执行 `npm run setup` 会在本机运行目录执行 npm 安装，回写根目录锁文件，并从 [sherpa-onnx 模型发布页](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) 下载缺少就绪标记的模型。系统程序需预先具备。预计超过 1 GB 时先查空间并规划清理，清理须经明确确认。

## 本地配音与就绪检查

单镜、全部文案和「文案成片 → 同步生成旁白」共用音色设置。先选「常用配音」「热门配音」「原创二次元」或「原神角色」，再选音色。原神角色支持按名字筛选。选中预设后可播放本地样音，试听不会合成、添加素材或改动工程。下方显示引擎版本，未就绪的选项不能生成配音，展开「查看未就绪原因」可检查缺少的文件或标记。部署后点「刷新音色状态」。AI 通过 `GET /api/voices` 或 MCP `list_voices` 查询同一目录。

| 音色 | 用法 |
| --- | --- |
| 热门配音（`mambo_zh`） | 曼波中文解说，独立 GPT-SoVITS v2 环境。声音商用授权未确认。 |
| 原创二次元（`original_01` 至 `original_07`） | 樱桃、白露、星璃、月见、初雪、铃音、夜岚。由 Qwen3 Base 读取本地固定样音与转写。 |
| 原神角色（`spark_paimon`、`spark_furina`） | Spark-TTS 独立中文权重。角色声音商用授权未确认。 |
| 原神角色（`genshin_00` 至 `genshin_52`） | GenshinVoice VITS，按角色直接生成。角色声音商用授权未确认。 |
| Piper 超文（默认 `chaowen`）、小雅（`xiao_ya`） | 自然风格，沿用旧工程和配音。 |
| Qwen3 1.7B CustomVoice 8-bit（`qwen3_narrator`） | 固定中文女声 Serena，选自然、温暖或有张力。0.6B 已移出目录，不会回退。 |
| Qwen3 1.7B Base 8-bit（`qwen3_clone`） | 选择参考音频并填写原声的逐字转写，使用自然风格。 |
| IndexTTS 2.0 Standard GPT 8-bit（`indextts_narrator`） | 默认使用本地自生成 Piper 超文，也可选择参考音频。无需转写，支持三种风格。 |

**仅使用本地自生成、本人自有或明确获授权的声音。** 从「导入」添加 3–15 秒的清晰人声，在「参考音频」中选取并试听，时长不符的音频不可选。更换参考后重新填写转写。生成后可在「配音轨」试听，成功的配音自动挂载并保存，失败不替换原配音。服务仅在本机处理素材和文案。Qwen 模型采用 [Apache-2.0](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)，IndexTTS 受 [bilibili 模型许可](https://github.com/index-tts/index-tts/blob/main/LICENSE)约束，商用需复核。模型许可不代替声音授权。

各类固定预设只需选音色、填文案、调语速，无需再提供参考音频或转写。仓库不包含模型和预设样音，安装脚本只准备 Piper。神经引擎的权重、就绪标记及验收方法见[适配器说明](tts/README.md)。一次只处理一条配音。Piper 子进程限时 90 秒，神经引擎每条默认 900 秒，含首次加载，可用 `FRAMEBAY_TTS_TIMEOUT_SECONDS` 配置。

神经引擎加载后常驻，同一模型连续配音直接复用，GenshinVoice 预设共享 VITS，Spark-TTS 在切换角色时更换权重，原创音色和自选音色克隆共享 Base。空闲 180 秒（`FRAMEBAY_TTS_IDLE_SECONDS`，0–99999 的整数）、切换到另一模型、合成失败或提交渲染时释放。首次加载包含运行库和权重读取。NAS 上可能超过 5 分钟。Qwen3、GenshinVoice、IndexTTS 和 Piper 均可选用[本机 SSD 副本](tts/README.md#本机-ssd-副本)，后续耗时随文案长度变化。Qwen3 与 IndexTTS 的新配音统一到约 −19 LUFS，接近超文，峰值限制在 −1.5 dBFS。Piper 和已有素材不变。

可在项目根目录用已下载的 Piper 模型做离线回归。以下命令通过生产 HTTP 处理器生成两条真实配音，WAV 和元数据保留在本工作树的 `data/verify-voice-*/data/assets/`，不监听端口，不写当前工程。

```sh
FRAMEBAY_VERIFY_PIPER="$PWD/data/models" node --test tests/voice-api.mjs
```

## 双人教学模板

> 仓库提供模板代码和示例台词。立绘、原稿、配音和模型由使用者在本机准备。首次使用请看[素材配置与排错](docs/duo-lesson.md)。只有本机登记了完整原稿音轨，才会显示「第一期原稿」。

1. 打开「代码动效模板」，选择「双人教学 · 派蒙与芙宁娜」。选择「第一期原稿」可以复用已验收的配音和专门绘制的小车、曲线与提示卡。新一集点击「清空重写」后粘贴文案，标题选填。
2. 每行一句，默认从派蒙开始交替。纯文本只有一行时也可以按句号、问号或叹号分句。需要连续说话时写角色名，或用 A、B 代替。竖线后是可选板书，只显示，不念出。长句会拆成同一人的多条消息。

   ```text
   派蒙：复习时，怎么知道自己真的学会了？
   芙宁娜：先把书合起来，用自己的话讲一遍。
   派蒙：那我怎么让人工智能帮我检查呢？
   芙宁娜：把讲义发给它，让它找出遗漏，再出一道练习题。｜发讲义 → 找遗漏 → 做练习
   ```

3. 点「生成并导出 MP4」即可按 9:16、1080p、30 帧生成。也可选择「留在时间线预览和编辑」。生成完成会替换并自动保存当前工程，可撤销。停止后不改工程，正在合成的单句会先完成。重试时会复用相同角色、相同文字的自然语速音频。
4. 时间线上可修改板书和台词，在「AI 配音」中重新生成单句，或点「修改全片文案与配音」。新文案通过本地排版规则生成提问、举例、步骤和重点卡片，不会为任意题目绘制专属动画。原稿的配乐与提示音有固定节奏，只在完整原稿中自动使用。新稿可在「混音」里选配乐。

每份文案最多 4800 字，拆分后最多 60 条，每条最多 26 个字符，工程不超过 10 分钟。生成新稿需要本机素材库中的双人立绘和 Spark-TTS 的 `spark_paimon`、`spark_furina` 预设。模型缺失时不会自动换音色。迁移时请备份 `data/assets/` 中的媒体及配套 JSON，另行准备模型。静态角色素材和声音的商业使用授权需另行确认。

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

## 演示样片与验证记录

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

## 格式与限制

- 一个当前工程，按镜头顺序剪辑。带配音的镜头需先解除配音再分割。每段 0.5–60 秒，1–60 镜，总计不超过 600 秒。分镜输入最多 4800 字，每句最多 200 字，单镜标题 80 字、字幕 200 字、旁白 300 字。
- 图片支持 JPG、PNG、WebP、GIF，音频支持 MP3、WAV、M4A、AAC、OGG。视频支持 MP4、MOV、WebM 容器，服务检查 H.264、VP8、VP9、AV1 编码，预览和渲染还依赖 Chrome 解码。单文件上限 2 GiB。
- 预览上方可选导出清晰度 720p、1080p、4K（画面短边 720、1080、2160 像素）和帧率 24、30、60，随工程保存，默认 1080p 30 帧，旧工程同样按默认导出。成片为 H.264、BT.709 有限范围。代码动画和文字按目标尺寸重绘，导入的图片和视频受原始分辨率与帧率限制。预览固定 720p。Chrome 逐帧绘制，FFmpeg 混合视频原声、旁白和循环配乐。配音一次一个请求，渲染串行，运行中和排队合计最多 4 个。任务状态只在内存中，重启后需到 `data/exports/` 查找已有文件。

## 项目与第三方资源

本仓库尚未指定项目许可证。第三方依赖、模型、角色形象和声音各有使用条件。音色目录只提供预设标识和配置，仓库没有附带角色立绘、角色录音、模型权重或个人工程。

### 依赖与选型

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
