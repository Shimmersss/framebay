# 工作记录

## 2026-12-21 · 本地 MLX 旁白适配器与 NAS 部署验证

- 任务工作树 `cd015a1dad` 基于 `17c39dd`。新增 [Python 适配器](tts/synthesize.py) 和 [环境与验收记录](tts/README.md)。保留 NAS `data/tts/venv/bin/python3`、两个音色 ID、stdin UTF-8 和绝对 WAV 输出路径的约定。采用单声道 PCM16 和 0.75–1.5 倍速，非 1 倍统一用 FFmpeg `atempo`。CLI 使用本地模型与辅助资源，不联网推理。
- Qwen 使用 [MLX Audio 0.6.12](https://github.com/Blaizzy/mlx-audio/blob/v0.6.12/mlx_audio/tts/models/qwen3_tts/qwen3_tts.py#L2023) 的 `generate_custom_voice`、Vivian 和 Chinese，[0.6B CustomVoice 4-bit 权重](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-4bit/tree/08c72cad5e2fd0f41730c8bd1f28149585e46361) 约 1.69 GB。0.6B 源码会清空 `instruct`，适配器明确拒绝 `warm`。
- Index 候选使用有公开转换和测试记录的 [IndexTTS 2.0 Standard GPT 8-bit](https://huggingface.co/vanch007/mlx-indextts2-standard-8bit)（2.97 GB），走 [mlx-indextts 源码 API](https://github.com/solar2ain/mlx-indextts/blob/main/mlx_indextts/generate_v2.py)。生成使用 MLX，参考音频编码使用 PyTorch CPU，MLX 内存指导值 6 GiB。选择 `neutral` 使用参考音频的风格。上游情绪标签没有现成本机暖调试听证据，当前拒绝 `warm`，未采用 1.x。此处两引擎 `neutral` 都只完成了源码核对和 CLI 前置检查。
- NAS 两次检查均有约 1.3 TiB 可用。估计两套主权重合计 4.66 GB，W2V-BERT 所需的 safetensors 约 2.32 GB，另计 MaskGCT、CAMPPlus、依赖和缓存，计划 8–12 GB。计划保留 NAS `data/tts/{venv,models,cache}`、IndexTTS 参考音频及 `data/tts-audition-cd015a1dad/`，未清理数据或向系统盘安装依赖。可复用本机 ARM64 Python 3.12.13 与 uv 0.11.17，候选 Python 未装 `mlx`、`mlx-audio`、`huggingface_hub`、NumPy 或 SoundFile。
- 实际沙盒调用 `curl` 到 PyPI 返回退出码 6 和 `Could not resolve host`，NAS `mkdir` 返回 `Operation not permitted`。分别申请 NAS 写入加官方站点连接检查、以及仅创建两个 NAS 目录，自动审批都在命令开始前返回 `Rejected("approval request failed")`。NAS 两个目标目录均不存在。未下载模型与依赖，未进入 Metal 推理，未创建就绪标记。以指定文案顺序调用真实 CLI，`qwen3_narrator` 和 `indextts_narrator` 均在本地模型目录检查处退出 1，日志分别为工作树 `data/tts-audition-cd015a1dad/{qwen3_narrator,indextts_narrator}-blocked.log`。因此无真实双引擎试听 WAV、合成日志、听感或性能结果。
- 用既有 `voice.mjs` 和 NAS 上的 Piper 超文模型在本工作树实合成 IndexTTS 参考句「早晨的街道很安静。窗边的水已经烧开，楼下有人推着自行车经过。」耗时 1.625 秒，退出 0，模型进程 stdout/stderr 为空。参考 WAV 绝对路径为 `~/.agent-hub/worktrees/cd015a1dad/data/tts-audition-cd015a1dad/indextts_reference.wav`。ffprobe 为 263820 字节、5.981315 秒、22.05 kHz 单声道 PCM16，129247/131888 样本非零，RMS −18.99 dBFS，峰值 −3.52 dBFS。同目录 `piper-reference.log` 保存探测结果。此文件是参考音频。FFmpeg 对该音频运行 0.75 与 1.5 倍 `atempo`，分别输出 7.958 与 3.998 秒的处理结果至空输出用于检查。
- Python 3.12 AST 与 14 条实际 CLI 前置检查通过，覆盖缺本地模型、暖调拒绝、非法变速、相对路径、无效 UTF-8、空白文案和已有输出拒绝。Node 18 项、MCP 9 项离线回归通过。未运行浏览器、工作站、HTTP/MCP 写入或渲染，未在 NAS 改工程、素材或旧配音，未提交或切换分支。

## 2026-12-21 · 初始化
核对 NAS 空目录和调度台允许根目录，创建「视频剪辑」项目。对比 HyperFrames、Remotion、OpenCut、Editly 与 edge-tts，选用本地代码动效、FFmpeg 和离线中文语音。确定 HTTP 工程协议，检查本机 FFmpeg 编码能力与 Chrome。

### 调度台 Chrome 崩溃排查与长期防护

- 复核 4 份 DiagnosticReports 中的 Chrome 159.0.8154.113 报告（macOS 27.0 ARM64）。均属 com.dispatchdesk.hub [28834]，负责进程为 node [48610]。主线程在 HIServices 的 TransformProcessType → _RegisterApplication → abort 路径上收到 SIGABRT。用户截图与最后一份报告一致，Chrome PID 4361 的父进程 4352 已退出，启动到崩溃仅 69.3 ms。下表时间为北京时间（+0800）。

| 启动时间 | 报告采集时间 | Chrome PID | 工作树 | 同时发生的临时 Puppeteer 操作 |
| --- | --- | --- | --- | --- |
| 17:28:37.9885 | 17:28:38.0904 | 75904 | 627a902d10 | 直接加载 puppeteer-core 验证片头，Target closed |
| 17:28:49.1679 | 17:28:49.2302 | 76577 | 627a902d10 | 改参数再探测版本，Target closed |
| 17:38:51.6179 | 17:38:51.6897 | 2357 | 38a403d10b | 通过 runtime.mjs 探测版本，Failed to launch |
| 17:39:36.6867 | 17:39:36.7560 | 4361 | 38a403d10b | 改用 pipe 和 dumpio 再探测，Target closed |

- 四条命令均在项目沙盒中以 headless 启动，命令时间领先进程启动 0.13–0.18 秒，均未指定用户目录。前两条曾使用 --no-sandbox 和 --single-process，后两条未用，栈相同。Puppeteer 默认创建独立临时目录，片头工作树留有 1 个、系统临时目录留有 2 个空目录，创建时间依次对应第 1、3、4 次。保留原状。两次沙盒外审批均未发起成功。
- 四次均有直接启动命令与报错相互印证，未见日常浏览器、HyperFrames CLI、Playwright 或主服务触发这四次的证据。项目 Playwright 控制台日志仅见 favicon 404，已有 evidence/mcp-live.txt 记录另一次主服务渲染成功。主服务每个任务调用一次 launch，MCP 不自动重试。ps 和系统日志查询被沙盒拒绝，审批请求失败，无法核对实时父子进程或确定 macOS 中止注册的底层原因。不能据此归因所有用户弹窗。
- AGENTS.md 禁止调度台沙盒直接或间接启动浏览器、禁用沙盒和反复重试。优先离线检查，获准后仅复用沙盒外正常 macOS 会话中已运行的工作站进行无浏览器只读检查。本次实测 CODEX_SANDBOX=seatbelt 且 CODEX_SANDBOX_NETWORK_DISABLED=1。后者仅描述网络限制，不单独作为浏览器拦截依据。CODEX_SANDBOX=seatbelt 时，runtime.mjs 在加载 puppeteer-core 前拒绝，hyperframes.sh 和片头示例在 CLI 前退出。未改正常主服务、MCP 业务接口和逐帧代码。仓库检查不能拦截自行 createRequire、外部 CLI 或直接调用已有服务，须同步执行项目规则。
- 复审后恢复正常工作站原命令 `python3 -B tests/live.py [--save-identical]`，无需新增参数。沙盒内 tests/live.py 在创建 MCP 子进程前退出，启动工作站.command 在 curl、open、安装和启动服务前退出。未改变执行位。
- 在真实 seatbelt 环境仅执行上述两个脚本及 hyperframes.sh 的原始前置检查代码。启动器、HyperFrames 脚本、联调无参数和带 --save-identical 共 4 个分支均按预期以状态 1 拒绝。对照 HEAD，启动器和联调脚本在检查之后的代码逐字一致，未运行正常启动或渲染流程。
- 当前真实 seatbelt 环境执行 node --test tests/core.mjs（4 项，含依赖加载拦截）和 python3 -B mcp/test_server.py -v（9 项离线检查）通过。审查入口顺序、参数和改动范围，执行 Node、Bash、Python 语法检查与 git diff --check。未执行浏览器 CLI、实机联调、渲染请求或服务操作。继续暂停，由主脑协调后续单次复核。

## 2026-12-21 · 成片逐帧采样修复
- 任务工作树 `38a403d10b` 基于 `03edb2c`。旧导出第二镜头切点为第 108 帧，连续五帧匹配源帧 `96、96、97、99、99`，后段只有 56 个不同源帧。旧代码将时间轴采样点直接传给 Chrome，24 fps 的采样点重合于源帧边界，容易受定位精度影响。
- 主脑复核后撤回初版 `render.mjs` 的 FFprobe 探测与参数变更。现役服务已加载原模块，随后每个导出新开页面，通过 `no-store` 的静态路由读取 `capture.js`。新版保持 `openMedia(a)`、`drawFrame(s,t)`，只在视频定位时取 24 fps 输出帧区间的中点，尾部按镜头和媒体终点收窄。Canvas 仍用原 `t` 绘制。同一时间轴上的源帧选择由浏览器决定，未对源视频假定帧率。普通帧区间比旧采样时刻晚约 20.8 ms，非对齐入点和 VFR 的采样画面可能随之变化。
- `npm test` 验证第二镜头 84 个采样时刻均落在源帧 96–179 对应区间，并覆盖非对齐入点、镜头尾部和媒体尾部。此前对旧 MP4 运行 `FRAMEBAY_VERIFY_EXPORT=路径 node --test --test-name-pattern='exported MP4' tests/video-frames.mjs`，复现五帧错配与 56/84。初版 VFR 测试衍生文件保留在任务树的忽略目录 `data/verify-frames-*`。
- 独立调查 `/root/chrome_incident` 确认，17:38:51 和 17:39:36 的两次沙盒 Puppeteer 诊断分别启动 Chrome PID `2357`、`4361`，均在 macOS 应用注册时收到 `SIGABRT` 并退出。两次之间的提权请求在审批阶段被拒绝，回环端口监听返回 `EPERM`。收到暂停指令后只做无浏览器检查。现役可热载性已按源码核对，浏览器实际定位、新成片和 A/V 输出待主脑批准后单次复核。使用隔离回环及既有视频、旁白和配乐，导出后用上述指令验收第二镜头 84 帧全量匹配，并用 FFprobe 检查 192 帧、24 fps 及 8 秒音视频。

## 本地工作站和首轮审查
- 批量配音逐镜复用工程校验，跳过超出视频尾端、单镜 60 秒或全片 600 秒限制的挂载，按镜号和标题提示原因，保留生成的音频及原配音。成功项合并为一次撤销。通过 Node 回归，并用隔离目录中的 FFmpeg 视频和超文离线模型实测混合批次。按用户要求暂停浏览器验证，本轮未做 UI 端到端测试。
- 实现本地 HTTP 服务、浏览器时间线、代码动效、中文离线配音、音轨混合、24 fps 导出、HyperFrames 和素材导入入口。依赖放在本机 FrameBay 目录，模型留在 NAS 的 data/models。
- 调度台对话 414c384ddd。Codex 主脑派发工具和视频工程师，Google Antigravity 任务 b29ad0ffb1 检查样片。采用卫星前后遮挡、山脊平滑、字重一致、标点换行、竖屏安全区和局部压暗建议。
- 验证两个音色、12 秒动效、HyperFrames 5 秒样片，Playwright 实测混音和批量配音。检查了首轮截图，修正隐藏文件控件与时间线复制画布为空的问题。已检查工程校验、媒体边界与混音对齐。
- 编辑器与时间线（任务树 `19be4ec95a`，基线 `3cf8684`）。采用 Google Antigravity 评审 `d41fd0502e` 的入口和提示建议。顶部「代码动效模板」按需读取 `GET /api/templates`，预览镜头数量、时长、画幅和概要。确认替换后自动保存，保留当前画幅，可一次撤销；AI 配音按需手动生成。素材库新增「HyperFrames 片头」小节，保留「信号之间」卡片的操作，缺素材时提示从本地导入。
- 修复评审发现的旧成片错配。导出任务保存提交时的工程快照，仅为匹配当前工程的已完成任务提供下载。模板载入、文案成片、打开 JSON 及其他编辑共用这一判断。工程切换期间继续轮询旧任务，完成后提示先前工程已导出，由用户再次点击导出提交当前工程。已有保存冲突的备份与重载指引原样传递。
- 前端离线检查使用 Node v26.0.0，测试改名为 `tests/template-ui.mjs`。`npm test` 通过 12 项，覆盖模板响应校验、三种工程替换路径的快照匹配和旧任务完成情形。JavaScript 语法、入口与弹窗文案的 HTML 检查、差异空白检查通过。本轮未启动浏览器或工作站，未调用渲染接口。
- 编辑器配音（任务树 `6d74128463`，基线 `17c39dd`）。单镜、批量及文案成片同步旁白共用音色选择和就绪状态，按 `GET /api/voices` 的目录展示引擎、音色与可选风格。旧服务返回 404 时提供超文、小雅，沿用原配音请求字段。合成请求固定使用提交时选定的音色，失败时保留原配音。沿用批量部分挂载校验和一次撤销，未挂载的生成结果可在结果提示中试听。已挂载音频的波形以素材 URL 解码，保留素材名。
- Node v26.0.0 的 `npm test` 通过 22 项。新增覆盖目录状态、请求字段、旧服务兼容及新旧素材的挂载与预览计划。统一试听文案「雨停了。先听一听，屋檐还在滴水。别急——等那盏灯亮起来，我们就出发。」用于离线回归。内存 HTTP 检查通过基线实际路由核对目录的 404、三个前端静态资源的返回类型与内容，无端口监听。JavaScript 语法与差异检查通过。本轮未访问现役服务、合成、渲染或启动浏览器，未实听或核对浏览器波形，未写入工程、素材或模型环境。
- 波形审查修正。已挂载的配音仅在 `engine` 与 `voiceId` 匹配 Piper、Qwen3 或 IndexTTS 的登记音色时读取波形音频。无这两项元数据的历史 Piper 资产仍按「小雅 · 」「超文 · 」识别。普通上传音频沿用素材标签与原录音试听。波形下载按响应长度限制为 32 MiB，旧命名碰巧匹配的大文件会在读取响应体前取消。用仓库配音 WAV 验证允许读取的路径，并检查普通上传零波形请求、2 GiB 声明长度的响应体零读取。全部 25 项 Node 测试及语法、差异检查通过，未启动浏览器或操作服务。

## 2026-12-21 · 根目录使用说明与只读复核

- 以 `03edb2c` 为基线，在独立工作树补齐根 [README](README.md)，记录 NAS 启动、本机依赖、数据位置、前端操作、项目级 MCP 配置与 7 个工具、HyperFrames、首版限制和 GitHub 选型。标明自动保存、导入、合成和导出等写入行为。仅改根 README 和本记录。
- **已有验收**包括 MCP 七工具联调、前端批量配音导出、文案成片与撤销。交接的 [MCP 记录](evidence/mcp-live.txt) 可核对工具列表和 8 秒任务结果，未记录逐项调用参数。审查 `tests/live.py` 确认默认调用 6 项，加 `--save-identical` 才会执行覆盖保存。
- **本次复核**使用 Node v26.0.0 和 Python 3.14.5，`node --test tests/*.mjs` 通过 3/3，`python3 -B mcp/test_server.py -v` 通过 9/9。比对项目 TOML 与 MCP JSON 配置一致，按配置启动 NAS 的 stdio 子进程，完成初始化并列出 7 项工具，退出码 0。未调用写入工具。
- 本次用 ffprobe 只读检查已有文件。仓库「信号之间」为 5 秒 120 帧无音轨，「远方的回声」为 12 秒 288 帧含 AAC。按记录中的任务 ID 在 NAS 核对 `data/exports/ab9b2913-d5d2-46b1-beda-0d5da7355bdf.mp4`，为 8 秒 192 帧含 AAC。三者均为 1280 × 720、24 fps、H.264。示例目录另有独立的 30 fps 命令。
- 对照本机四项依赖版本、Chrome、FFmpeg 编码器与两份随包模型卡，核对公开的上游仓库、许可证、标贝和 OHF 数据集说明。README 的 24 处本地链接均可定位，4 段 shell 命令通过 `bash -n`，工具表与源码一致。将文案示例传入实际 `story()`，得到预期的两镜标题、字幕和旁白。
- **验证限制**。本次 `lsof` 显示 NAS 主目录的 Node 进程 87209 监听 `127.0.0.1:47831`。沙盒内对首页、`/api/project`、`/api/assets` 的 GET 均返回 curl 退出码 7、HTTP 000，沙盒外只读审批请求未能发起，无法确认 HTTP 响应。未重启服务、安装环境、清理数据或重跑前端写入、配音、渲染及 `tests/live.py`。现有工程、素材和产物未改动。

## 2026-12-21 · 启动脚本执行位修复（待写入 Git 索引）

- `03edb2c` 将 `启动工作站.command` 记录为 `100644`，仓库设置为 `core.filemode=false`。仅在本工作树对该文件执行 `chmod u+x`，权限从 `0600` 变为 `0700`。README 补充终端备用入口 `bash '启动工作站.command'`。
- `test -x`、脚本和 README 四段命令的 `bash -n` 检查均通过。用 `cmp` 确认脚本与 HEAD 逐字节相同，HEAD、索引和工作树的 blob 均为 `f6e167761ac4b5659f8e5d5bb6448e594c00e40d`。未运行启动脚本或重启服务。
- `git -c core.filemode=true diff --summary` 显示工作树模式变化 `100644 => 100755`。沙盒拒绝创建 NAS 上关联工作树的 `.git/worktrees/ceabcd9d1b/index.lock`，沙盒外审批请求未能发起。`git diff --cached --summary` 为空，索引仍为 `100644`。交付前需在该工作树有索引写权限的环境执行 `git update-index --chmod=+x -- '启动工作站.command'`，再核对暂存的模式变化和 blob。

## 2026-12-21 · 防护与逐帧修复集成

- 在 `9ff42a3` 上合并基于 `03edb2c` 的两组工作树改动。Chrome 防护来自 `7df33ef8dc`（续单 `d366f1217d`），成片采样和新增的 `tests/video-frames.mjs` 来自 `38a403d10b`（续单 `fb1384d368`）。手工合并根工作记录，保留批量配音、交接和执行位记录。
- 比对 10 个非根日志文件与来源逐字节一致，核对两段新增记录与原有章节。无浏览器 `npm test` 通过 8/8，含沙盒拦截、84 个采样时刻和批量配音。MCP `python3 -B mcp/test_server.py -v` 通过 9/9。Node、Bash、Python 语法及差异空白检查通过。
- 本任务树 `dispatchdesk/7ac46eefb5` 与 NAS `main` 起点均为 `9ff42a3e083231d47bd19329e4dd7681ddd4527c`，来源树均为 `03edb2cacfea0e28feb47c7d47b61cf824e4b117`。执行 `git add` 时 NAS 的 `.git/worktrees/7ac46eefb5/index.lock` 创建失败，退出 128，`Operation not permitted`。提权请求返回 `Rejected("approval request failed")`。未暂存、提交或合入，NAS main 仍干净。集成树保留 10 项修改和未跟踪的逐帧测试。
- `lsof` 确认 Node 87209 在 NAS 项目目录监听 `127.0.0.1:47831`。GET `/capture.js` 返回 curl 7、HTTP 000，提权请求亦为 `Rejected("approval request failed")`。NAS 磁盘脚本 SHA-256 为 `9f9afb1f260436d671c2ce7ba9fa39d9e8e5362d934282306f8b611e8dcf013c`，集成树为 `f2460db5a48c9cc6e3523f738da0f3e184307818cd472a271c87aba40b06263d`。未确认现役脚本已更新，未 POST，无新任务 ID、路径或轮询结果。
- 对原 `data/exports/ab9b2913-d5d2-46b1-beda-0d5da7355bdf.mp4` 只读核验。FFprobe 显示 H.264、1280 × 720、24 fps、192 帧及 AAC，两流均 8 秒。指定 `exported MP4` 测试在此旧片上失败，108–112 帧匹配 96、96、97、99、99，共 56/84，复现旧问题。新输出尚未验证。
- 前后两次读取 NAS 文件，`data/project.json` SHA-256 均为 `8b7d80d535c411cc075fb7d1540fc839dd51da970e26dd228bbb323fe743a6b0`。11 个证据文件、20 个素材及元数据文件、3 个原导出文件的路径和内容哈希均未变。旧 8 秒样片 SHA-256 为 `dea966210d2fa15d9233e59e0d17b25ddf50c0b68c3d7b915ba9e7ee4a12321c`。
- 用户 DiagnosticReports 前后均无 FrameBay 归属的崩溃报告。两次列表均只有 `Google Chrome-2026-12-21-` 开头的 `172839.ips`、`172849.ips`、`173853.ips`、`173937.ips` 四份 Chrome 报告，均归属 `com.dispatchdesk.hub`，负责进程 node 48610。

## 2026-12-21 · 无素材动效模板的 HTTP 与 MCP 接口

- 工作树 `~/.agent-hub/worktrees/ed23a6cf1d`，基线 `3cf8684`。在 `templates.mjs` 复用 `scene` 和空素材表下的 `validate`，每次生成独立的 `signal-study`「信号之间 · 动效模板」。画幅 16:9，沙丘电台（暖调 3.5 秒）、穿过夜空（推进 3.5 秒）、回信（淡入淡出 4 秒）各有标题、字幕、旁白文案。未引用素材、配音或配乐，未引入脚本执行入口。
- `server.mjs` 新增同源只读 `GET /api/templates`，响应只来自模板定义。直接运行入口保留工作目录设置、数据目录初始化、素材扫描与回环监听，导入模块可离线检查实际 HTTP 处理器。MCP 新增无参 `list_project_templates`，复用固定的 `127.0.0.1:47831` 代理，保留原七项工具。更新 API、根 README 和 MCP README，保留既有七工具实测记录和独立 HyperFrames 入口。
- 新增 `tests/templates.mjs`，通过内存双向流让 Node HTTP 解析器和实际处理器处理请求，无端口监听。检查模板字段、独立性、24 fps 计划（84、84、96 帧）、GET 响应、Host 限制及写入方法拒绝。扩展 `mcp/test_server.py` 的工具发现、无参 schema、非法参数和 GET 路由检查。`tests/live.py` 发现 8 项，默认调用 7 项，新增模板断言与查询前后工程、素材列表比对，保留原成片流程及沙盒拦截。
- 离线复核通过。Node v26.0.0 执行 `node --test tests/*.mjs` 通过 11/11，Python 3.14.5 执行 `python3 -B mcp/test_server.py -v` 通过 9/9。将实际 GET 处理结果中的工程传入 MCP 的 PROJECT 校验通过。核对两份 README 工具表及 MCP 示例参数，Node 与 Python 语法检查、改动范围审查和 `git diff --check` 通过。
- 未运行 `tests/live.py`、启动或重启工作站、访问现役服务、启动浏览器、合成配音或提交渲染。前端加载确认、撤销及导出未实机验证。本轮未改前端、NAS 主目录、数据或证据，未安装、清理、提交或合并。

## 2026-12-21 · 工作站脱离任务进程运行
- 上轮渲染后健康检查通过，之后服务退出，原日志仅有启动记录，无法确定具体退出信号。将双击启动器改为按需加载当前 GUI 会话的 launchd 服务 local.framebay.studio，正常用户环境可用 --service-only，保留 seatbelt 拦截。无登录自启项。补充 README 中的检查和停止方式，修正 Git 执行位。
- 在 NAS 主目录验证 plist、脚本语法、实际启动及重复调用。启动命令退出后同一 PID 99413 继续监听回环端口，首页、工程、模板、素材及前端依赖均返回 200。Safari 已打开并显示「远方的回声」三镜时间线，模板入口可用。Node 14 项和 MCP 9 项测试通过，本轮未启动 Chrome 或提交新渲染。

## 2026-12-21 · Safari 时间线预览音频
- 用户反馈单独试听有声，时间线从头播放无声。核对工程三段旁白和配乐均有实际信号、HTTP 分段读取正常。旧版切镜会暂停所有媒体，在逐帧回调中重新启动独立音频元素。未取得旧版的播放拒绝日志。
- 新版在用户播放手势中启用 Web Audio，按同一时钟调度旁白及循环配乐，暂停和定位时取消旧调度。超过十分钟的配乐沿用流式播放。新增旁白及配乐电平表和静音提示。未改导出与工程数据。
- Node 测试 17 项通过，包括切镜、定位和无声场景。Safari 新标签页实播当前 12.5 秒工程，0.4、5.5、8.7 秒读到 -10、-20、-25 dB，结束电平回到底部，Safari 显示音频播放标识。系统录音超时，未验证扬声器实际听感。工程文件前后哈希一致。

## 2026-12-21 · 多引擎配音 HTTP 与 MCP 接口

- 任务树 `~/.agent-hub/worktrees/e8b9050829`，基线 `17c39dd`。新增只读 `GET /api/voices` 和 MCP `list_voices`。保留原 `POST /api/voice` 及 `synthesize_voice`，沿用 `voice` 选择 Piper 超文、小雅或 `qwen3_narrator`、`indextts_narrator`。默认超文、语速 1，范围 0.75–1.5。风格仅发布 `neutral`，预留的 `warm` 待模型确认。新 WAV 元数据附加 `engine`、`voiceId`，不迁移旧素材。
- 新音色分别检查对应的 `data/tts/<ID>.ready`、可执行的虚拟环境 Python 和可读的 `tts/synthesize.py`。固定命令参数和服务端 WAV 路径，文案只走 stdin。所有引擎共用并发限制，子进程超时分别为 Piper 90 秒、新引擎 600 秒。未就绪、异常退出或格式错误不回退、不登记替代素材。更新根 README、API、MCP 说明及 `tests/live.py` 的工具发现断言。
- Node v26.0.0 执行 `FRAMEBAY_VERIFY_PIPER="<项目目录>/data/models" node --test tests/*.mjs` 通过 21/21。新增 `tests/voice-api.mjs` 经内存流进入生产 HTTP 解析器和处理器，无端口监听。覆盖发现、同源限制、非法参数、风格拒绝、并发拒绝、两新音色未就绪且不回退、旧 WAV 字节不变与工程文件未生成。
- 复用 NAS 既有模型，逐字合成「雨停了。先听一听，屋檐还在滴水。别急——等那盏灯亮起来，我们就出发。」初次结果保留在 `data/verify-voice-ojSaID/`。收紧生成文件的 FFprobe 格式限制后复测，结果留在 `data/verify-voice-hPWXFE/data/assets/`。超文默认 6.151383 秒，小雅 1.5 倍速 5.757823 秒，均为 22050 Hz 单声道 PCM s16le。FFmpeg 测得峰值分别为 -3.6、-6.9 dB，未做主观听评。
- Python 3.14.5 执行 `python3 -B mcp/test_server.py -v` 通过 9/9。真实 stdio 子进程完成初始化、九工具发现和非法参数拒绝，离线核对 GET 路由及 POST 请求体。核对两份 README 工具表、示例参数、Shell 和 Node/Python 语法及差异空白。两新模型未就绪，未验证其实际合成。未执行现役 HTTP 联调、`tests/live.py`、工作站启停、浏览器或渲染。未改前端、`tts/`、NAS 工程或素材，未安装、清理或提交。

## 2026-12-21 · NAS 权重加载与分引擎配音风格

- 独立工作树 `2e8067567e`，基线 `957d790`。新增 `tts/catalog.json` 和 `tts/catalog.py`，修改 `tts/synthesize.py`、`server.mjs`、`mcp/server.py` 和网页共用选择器 `web/app.js`。更新 `tests/voice-api.mjs`、`mcp/test_server.py` 及根 README、API、TTS 和 MCP 说明。保留工作树改动，未暂存、提交或切换分支。
- 旧采样 `data/tts-audition-54a3adadc3/qwen-process-sample.txt:64–66` 显示 MLX ParallelFileReader 与 pread，不能据此确定 GPU 超时的原因。适配器构造模型期间将 MLX safetensors 逐文件按 8 MiB 顺序读入 BytesIO，从内存加载并求值。IndexTTS 的 MaskGCT、CAMPPlus、统计量和情绪矩阵从内存加载，W2V-BERT 指定 `disable_mmap=True`。生成前求值并同步所有 MLX 参数，预处理原 Piper 参考 WAV。stderr 记录读取、加载、预热、合成与成品指标。临时权重副本会增加内存占用。
- NAS venv 的 `lib/python3.12/site-packages/mlx/include/mlx/utils.h:182–190` 确认 IndexTTS 进程默认设置的 `MLX_MAX_OPS_PER_BUFFER=10` 和 `MLX_MAX_MB_PER_BUFFER=20`。MLX 0.33.0 的流读取、提交条件，以及 NAS 上 MLX Audio、mlx-indextts、Transformers 与 PyTorch 的具体源码路径及行号见 [TTS 复核说明](tts/README.md#加载预热与复核)。已用 cmp 确认 venv 的 generate_v2.py 与试听目录 c25a3dbb 源码一致。
- HTTP 和 MCP 按音色标记、入口及模型文件给出风格和中文标签。Qwen3 优先 1.7B CustomVoice 8-bit，固定 Vivian、Chinese 和三条指定指令。0.6B 只接受自然。IndexTTS 使用 calm 0.7、happy 0.25 加 calm 0.65、afraid 0.25 加 surprised 0.15 加 calm 0.5，alpha 依次为 0.6、0.6、0.65。新 WAV 名含引擎与中文风格，元数据新增 style。保留 Piper 音色前缀、参数和 90 秒子进程限时。神经引擎默认 900 秒，MCP 另留 60 秒，统一读取 FRAMEBAY_TTS_TIMEOUT_SECONDS。
- `npm test` 29/29，`python3 -B mcp/test_server.py` 11/11。用工作树独立文件样例检查目录动态切换、未支持风格拒绝、旧 Piper 兼容、网页请求、素材名称和元数据构造。保留 `data/verify-catalog-*` 和 `data/verify-mcp-catalog-*`，未用样例执行任何模型。内存 HTTP 处理器和 MCP schema 只读核对 NAS 文件，两个 Piper 可用，Qwen3 已选 1.7B 且可列三种风格。现有 Qwen3 就绪标记来自 0.6B。IndexTTS 辅助文件齐全，缺少音色就绪标记，目录仍禁用。检查仅反映文件状态。
- NAS Python 的 CLI 帮助、非法语速和空文案检查符合预期。导入 mlx.core 报 `No Metal device available` 后停止，未绕过。未实测本次配音、峰值内存、加速幅度、超时修复或主观听感，留待合并后在正常 macOS 会话依次复验。未启动浏览器、服务或渲染，未调用现役服务，未安装、下载、清理或改动 NAS 数据。

## 2026-12-21 · 续做 Qwen3 1.7B 克隆与本地参考音频

- 工作树 `2e8067567e`，继续在 `957d790` 的未提交改动上实现。此节取代上节的 0.6B 选型。仅保留 1.7B CustomVoice 8-bit 风格旁白与 1.7B Base 8-bit 克隆，0.6B 文件和历史素材原样保留。HTTP 和 MCP 发现时如就绪标记与本地权重均记录了修订号，要求两者一致。工作树处理器只读检查 NAS 时，两个 Piper 可用，CustomVoice 的原标记为 08c72cad，现有权重为 41d3337e，需重新验收。Base 目录尚缺，IndexTTS 缺少音色标记。未改写任何标记。
- `server.mjs`、`tts/catalog.json`、`tts/catalog.py`、`tts/synthesize.py`、`mcp/server.py` 加入版本、许可、就绪原因和参考要求。HTTP 只收素材 ID，按素材表核对文件、类型、实际路径、登记时长并用 FFmpeg 解码核对 3–15 秒。克隆文案与转写经 stdin JSON 传递。IndexTTS 接受可选自选参考，省略时保持原 Piper 样本，非 WAV 在进程内用本地 FFmpeg 转为临时 WAV。生成素材只记参考 ID，不另建参考素材、不保存转写。MCP 音频返回本机 previewUrl。
- API 依据为 NAS venv 的 `lib/python3.12/site-packages/mlx_audio/tts/models/qwen3_tts/qwen3_tts.py:215–241,1185–1195,1297–1329`。Base 使用 lang_code、ref_audio、ref_text，拒绝预置 voice 和 instruct，并在合成前确认 `speech_tokenizer.py:1104–1106` 的 has_encoder。IndexTTS 的 `mlx_indextts/generate_v2.py:582–601,699–714,780–785` 接收 reference_audio，复用预热特征。许可和详细复验入口见 [TTS 说明](tts/README.md)。
- `web/app.js`、`web/voices.js`、`web/style.css` 为单镜、批量和文案成片复用紧凑的选择器，禁用未就绪项并显示原因。参考音频按时长筛选、可试听，提示声音授权。仅克隆要求参考转写。保留旧配音轨、波形、批量挂载和撤销处理。更新根 README、API、TTS 和 MCP 说明，调整 `tests/live.py` 目录与本机试听链接断言，未执行该联调脚本。
- `npm test` 33/33，`python3 -B mcp/test_server.py` 13/13。扩展 `tests/voice-api.mjs`、`tests/voice-ui.mjs`、`mcp/test_server.py`。内存 HTTP 解析器使用仓库真实 WAV 和图片在工作树独立目录登记素材。FFmpeg 核对 WAV、MP3、M4A、AAC、OGG 可解码，3 与 15 秒通过，2.95 与 15.1 秒被拒绝。保留 `data/verify-reference-*`、`data/verify-formats-TsJpHw` 和目录检查样例。单测覆盖拒绝未登记、越权、链接、类型或转写错误，检查页面展示数据、请求、命令参数、元数据及 MCP schema。
- 未运行模型推理、浏览器、工作站或渲染，未安装、下载、清理、改写 NAS 工程或素材、暂存、提交或切换分支。实际克隆相似度、IndexTTS 自选参考生成、Metal 性能、网页实机试听和工程联调待合并后复验。

## 2026-12-22 · 配音二版收尾与合并

- 修复 `tests/voice-ui.mjs` 的一项失败。选择器标签后来改为短名，型号移至 `name` 和状态行，未就绪原因移至折叠列表，旧断言仍检查标签。改为核对现有字段，并补充 `voiceStatus`、`voiceProgress` 的断言。未改产品代码。
- 上两节的早期设定以代码为准。旁白音色为 Serena。IndexTTS 温暖为 happy 0.18 加 calm 0.70，有张力为 melancholic 0.25、calm 0.60 加 afraid 0.10，alpha 均为 0.55，已同步到 `tts/README.md`。
- 现有 `qwen3_narrator.ready` 记录的是 0.6B 修订号，与 1.7B 权重不符。合并后 Qwen3 旁白显示未就绪，须用 1.7B 验收后更新标记。IndexTTS 缺少标记，克隆的 Base 模型未下载。NAS 试听记录见 `data/tts-audition-6bf6af7c6d/WORKLOG.md`。

## 2026-12-22 · Qwen3 1.7B 旁白验收

- 在 main `7e87d81` 用正式 CLI 依次生成自然、温暖、有张力三条，文案同前几轮。三条退出码均为 0，时长 10.32、9.44、8.48 秒，RMS −27.9、−29.3、−27.2 dBFS，峰值 −7.8、−11.7、−8.2 dBFS，24 kHz 单声道 PCM16。整进程 138、68、65 秒，其中加载 128、61、61 秒，合成 3.4–5.2 秒，MLX 峰值 5.9–6.2 GiB。试听、日志和核验保存在 `data/tts-audition-ScRYElnx/`。
- `data/tts/qwen3_narrator.ready` 更新为 1.7B 修订号 `41d3337e`，旧 0.6B 标记备份在上述目录的 `qwen3_narrator.ready.0.6B.bak`。`GET /api/voices` 随即返回可用及三种风格，无需重启。
- 经现役服务 `POST /api/voice` 合成一条温暖风格，HTTP 200，4 秒，共 230 秒，其中加载 225 秒、合成 1.9 秒。新增素材 `1165b151-d982-4e09-873c-4dfda403b3d9`，工程文件哈希未变。加载耗时波动大，瓶颈在从 NAS 读取和构造模型。
- 音量低于 Piper（超文对照样本 RMS −18.1 dBFS），混音时旁白可能偏轻，未做响度归一。未做主观听评、未在浏览器中操作。IndexTTS 与克隆仍未就绪。

## 2026-12-23 · 神经配音常驻、响度统一与自定义声音实测

- 新增 `voice-worker.mjs`，`tts/synthesize.py` 增加 `--serve`。同一神经音色连续配音复用已加载的模型，空闲 180 秒（`FRAMEBAY_TTS_IDLE_SECONDS`）、切换神经音色、失败或提交渲染时结束进程。任务经 stdin 传递，文案、转写和路径不再出现在进程参数中。原单次 CLI 保留。Piper 路径不变。
- 神经引擎成品按 `ebur128` 测量后以固定增益调到 −19 LUFS（素材库超文配音的平均值），峰值限制在 −1.5 dBFS。旧素材不改。网页等待提示改为首镜约 1–4 分钟，后续每镜几秒到半分钟。
- 真实 Qwen3 经生产 HTTP 处理器连续配音，未监听端口。首条 70.2 秒（加载 63 秒），后四条 2.6、2.3、1.9、0.9 秒，同一进程，空闲后自动退出。五条均为 −19.0 LUFS，峰值 −2.6 至 −5.5 dBFS，对照超文 −19.6 LUFS。常驻时 MLX 占用 2.93 GiB，峰值 6.20 GiB。
- 真实 IndexTTS 以 `--serve` 跑两轮，加载 135、87 秒，短句每条 5–10 秒，24.5 秒长文案 28 秒。默认参考 1 条，自选参考 4 条，覆盖三种风格及 WAV、M4A 参考，均为 −19 LUFS 左右。首轮物理内存峰值 9.1 GiB。用 CAMPPlus 比较声纹，参考为库内 Serena 样本时，前两条自选成品与参考相似度 0.79、0.80，与默认超文 0.10、0.08。其余见 `similarity.txt`。未用真人录音，未主观听评。
- 自定义声音的界面、接口、参考校验已完成。IndexTTS 可用但未写 `indextts_narrator.ready`，页面仍显示未就绪。Qwen3 克隆的 Base 模型未下载，未验证。
- 日志、脚本和试听在 `data/tts-audition-DoGGOVVz/`。Node 37/37、MCP 13/13、`tts/test_synthesize.py` 4/4、真实 Piper 回归 1/1 通过。工程文件哈希与素材库数量未变。现役服务未重启，常驻在重启后生效。未启动浏览器或渲染，渲染时释放模型仅做了代码复核。

## 2026-12-23 · 启用 IndexTTS 与重启服务

- 经用户确认写入 `data/tts/indextts_narrator.ready`，重启 `local.framebay.studio`，PID 由 84318 变为 8736。首页、脚本及五个只读接口均返回 200，IndexTTS 显示可用及三种风格。克隆仍因缺少 Base 模型未就绪。
- 经现役服务 `POST /api/voice` 用库内 Serena 素材作参考合成一条温暖风格，HTTP 200，4.1 秒，−19.0 LUFS，峰值 −2.5 dBFS，可播放。共 291 秒，其中加载 281 秒、单条合成 8.4 秒。新增素材 `7d499f4b-c0c4-402f-aea6-8221262c9b86`，工程文件哈希未变。
- 加载耗时波动大，网页和根 README 的首镜提示由 1–4 分钟改为 1–5 分钟。

## 2026-12-23 · 导出清晰度与帧率、徽标揭示样片

- 工程新增可选 `resolution`（720p、1080p、4k）和 `fps`（24、30、60），网页、HTTP 与 MCP 均支持。缺省为 1080p30，旧工程不改文件，再次导出由 720p24 变为 1080p30。预览仍为 720p。`hyperframes.sh` 增加可选帧率参数，默认 24。
- 导出改为标注并转换到 BT.709 有限范围。此前为全范围 BT.601，部分播放器可能偏色。
- 用 `render()` 实导 2 秒片段，1080p30、1080p60、4K30、4K60 分别 3.6、2.8、4.0、7.0 秒。ffprobe 核对尺寸、帧数和色彩标记均正确。片段不含视频素材，含素材的耗时未测。
- 服务空闲时重启，新选项已生效。在内置浏览器查看页面，选项显示正常，无控制台错误。未改动选项，也未从网页点击导出，以免改动现有工程。
- 新增 `examples/crest/`，14 秒虚构校徽揭示片。HyperFrames 1080p60 渲染 33 秒，配乐为 `evidence/晚风.wav`，成品 `data/crest-sample.mp4`，约 20 MB，未导入素材库。840 帧无重复帧、无黑场，−19.9 LUFS。抽帧核对了描线对位、转场和文字，未试听配乐，未逐帧观看。
- 首次渲染时 HyperFrames 将宋体替换为黑体，改用 `@font-face` 的 `local()` 后恢复。
- Node 39/39、MCP 13/13、`tts/test_synthesize.py` 4/4 通过，`git diff --check` 无误。`tests/live.py` 未运行。`data/project.json` 哈希未变。

## 2026-12-23 · README 整理与 GitHub 私人仓库

- README 开头增加功能介绍、文档索引、代码结构和换机安装步骤，新增样片拼图 `evidence/crest.jpg`。原有 NAS 使用说明保留在后。
- 将待提交文件复制到无 `data/` 的干净目录，Node 39/39、MCP 13/13 通过。未装依赖时 `tests/voice-api.mjs` 无法加载，因此安装步骤先 `npm run setup` 再测试。未在另一台 Mac 上实际安装。
- 提交前用常见密钥格式扫描全部历史与工作区，未命中。`data/` 从未入库。推送至私人仓库 `framebay`，只推 `main`，本地 `dispatchdesk/*` 分支不推。

## 2026-12-23 · 开源前清理

- 代码与文档不再写死本机绝对路径。`tts/synthesize.py` 默认使用项目内 `data/tts`，可用 `FRAMEBAY_TTS_HOME` 覆盖。`.codex/config.toml` 改为相对路径，须从项目根目录启动。
- 原 `evidence/voice.wav` 来源查不到，原「远方的回声」使用超文，其模型从限非商用的小雅微调。两者改用 Qwen3 自带音色 Serena（Apache-2.0）重配。视频流未变，配乐仍为代码生成的「晚风」。未试听。
- `evidence/desktop.png` 更新为当前界面。截图时拦截写入，素材列表只保留演示素材，`data/project.json` 哈希未变。
- 重写 `main` 历史，提交者改为 GitHub 用户名和 noreply 邮箱，历史文本中的本机路径替换为占位符，并移除上述两个旧音频文件。提交数和顺序不变，哈希全部改变。早期版本因此缺少这两个文件，个别旧测试无法运行。
- 原仓库全部分支和被替换文件备份在 `data/backup-before-open-source/`。本地 `dispatchdesk/*` 仍是旧历史且均已合入，**不要再合并到 `main` 或推送**，否则会带回已清理的内容。
- Node 39/39、MCP 13/13、`tts/test_synthesize.py` 4/4 通过。真实 Qwen3 按新路径合成 3 条，加载 60 秒，每条 1–2 秒。

## 2026-12-23 · Qwen3 声音克隆实机验收

- 在 NAS 补齐 Qwen3-TTS-12Hz-1.7B-Base-8bit（e7dd0585652209fa0d7783659aad4e8a324de11c），复用已校验的分词器及现有 MLX 环境。14 个文件均与仓库清单一致，主权重 SHA-256 已核对。
- 通过本地适配器常驻模式，用库内自生成 Serena（4 秒）及小雅（3.75 秒）分别克隆短问句和含日期、时间的长句。加载 62.87 秒，四条分别用时 7.02、2.26、5.86、6.84 秒，MLX 峰值 6.97 GiB。逐条试听读数和句尾完整，Serena 长句换气较明显。24 kHz 单声道，均为 −19.0 LUFS。
- CAMPPlus 与各自参考的余弦相似度，Serena 短/长 0.795/0.712，小雅 0.866/0.843，交叉对照 0.319–0.454。仅供本轮对照，未测试真人录音。日志、指标和两组对比 WAV 在 data/tts-audition-base-1223/。
- 写入 data/tts/qwen3_clone.ready，现役 GET /api/voices 已返回可用、仅自然风格，参考音频及转写均必填。未重启服务，未从网页或 HTTP 提交合成，工程文件 SHA-256 未变。

## 2026-12-23 · 原创七音色和 GenshinVoice 本地部署

- 核对空间后在 NAS 安装 mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-8bit（f90d617701d9f7f4ca499291e0b57f2b3c2fd2ee），复用已有 MLX 与校验一致的分词器，14 个文件均校验通过。加载 64.53 秒。七种设定各合成两版，逐一试听，选定 5.36–9.04 秒参考音。原始指令、转写、两轮 WAV、配音入口和试听页在 data/VoiceDesign-7/。
- Qwen3 Base 加载 64.39 秒，七种参考均以同一句中文实合成并试听。CAMPPlus 逐条与全部参考比较，七条最接近的均为各自参考，余弦相似度为 0.851–0.922。樱桃和星璃同属偏高声线，辨识度较接近。
- data/GenshinVoice/ 使用 TimeRainStarSky/GenshinVoice d8d4aaf 和同维护者 TRSS-Plugin 发布的 G_809000.pth.xz，流式解压，无压缩包副本。权重本地 SHA-256 记录在 weights.sha256。沿用工作站 Python 与 PyTorch，增量包隔离在 local-packages/，去掉不兼容的 torch.jit.script 装饰器，保留原运算。以 weights_only=True 加载并严格匹配参数，53 个角色依次实合成 22.05 kHz 单声道 WAV，均通过时长、信号和峰值检查，抽听派蒙、可莉、钟离、雷电将军、胡桃、鹿野院平藏。角色声音商用授权未确认。
- 两套均独立本地运行，无外部语音请求，未接入工作站音色下拉菜单，未启动浏览器或新服务。离线核对两页全部 67 个音频来源和下载链接，FFmpeg 解码连播文件通过。工程文件 SHA-256 不变，模型与产物不入库。
- 经「原创配音.command」另以夜岚合成新文案，输出 4.48 秒，合成 2.70 秒。

## 2026-12-23 · 工作站集成两套预设音色

- 常用配音 5 项、原创二次元 7 项、原神角色 53 项。单镜、批量及文案成片共用分类选择器，原神角色可按名筛选。预设支持本地试听、调速和直接合成。HTTP 与 MCP 使用同一份预设 ID，生成的素材保留角色名与音色 ID。
- 试听接口只允许目录内的普通 WAV，拒绝链接和未登记文件。样音和原创参考转写在 data/tts/presets/，均不入库。原创预设共用 Base，原神角色共用 VITS。初测强制结束空闲进程时出现资源回收警告，改为先关闭输入流，超时再强制退出，复测未再出现该警告。
- 在隔离目录通过生产 HTTP 处理器复核 65 项均就绪，60 条样音完整读取及 Range 读取均通过。实际合成派蒙、钟离、樱桃、夜岚并核对素材登记，夜岚使用 1.15 倍速。首轮四条逐一试听，复测日志与成品保存在 data/voice-integration/。当前工程 SHA-256 未变。
- Node 41/41、MCP 13/13、Python 配音 5/5 通过，git diff --check 通过。恢复任务时本地 47831 端口不可达，按项目规则未启动或重启服务，未进行浏览器操作或渲染联调。
