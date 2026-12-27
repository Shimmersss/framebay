# 视频剪辑工作站 MCP

只用 Python 3 标准库，无需安装依赖。主服务未启动时仍能初始化、列工具和校验参数。

## 接入客户端

- **接入客户端**　将 [mcp.json](mcp.json) 中的 `video-workstation` 条目加入本机 MCP 客户端的 `mcpServers`，仅在客户端副本中把路径改为 `mcp/server.py` 的实际绝对路径。
- **审查分支运行**　在当前工作树根目录直接执行 `python3 -I -B mcp/server.py`，无需加载交付配置。进程会等待 stdin 输入，不显示提示符。可用下方的[无主服务检查](#无主服务检查)验证。
- **迁移部署**　将客户端配置中 `video-workstation.args` 的最后一项替换为新部署目录下 `mcp/server.py` 的绝对路径，保留 `-I` 和 `-B`。如果客户端的 PATH 找不到 `python3`，可将 `command` 改成本机解释器的绝对路径。

客户端应通过 stdio 启动进程。每行收发一个 UTF-8 JSON-RPC 消息，stdout 只输出协议响应，诊断走 stderr，关闭 stdin 即退出。支持协商 `2025-11-25`、`2025-06-18`、`2025-03-26` 和 `2024-11-05`。未知版本回复 `2025-11-25`。协议参考 [MCP 生命周期](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)、[stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) 和 [工具](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)。

所有业务请求都直连 `http://127.0.0.1:47831`。无法配置其他目标，不读取环境代理，不跟随重定向，不接受上传、下载或本地文件路径。返回主服务的素材及成片元数据，并为音频附本机试听链接。工程、素材名和部分音轨的完整台词会通过 stdio 返回给调用方。连接前请检查[数据边界](../PRIVACY.md)，仅使用可信的本地客户端。

## 工具与参数

`tools/list` 返回完整的 `inputSchema`。以下参数直接放在 `tools/call` 的 `params.arguments` 内，不要再包一层 `project` 或 `body`。业务约定见 [API.md](../API.md)。

| 工具 | 参数 | 作用 |
| --- | --- | --- |
| `list_assets` | `{}` | GET /api/assets，列出素材 |
| `get_project` | `{}` | GET /api/project，读取当前工程 |
| `list_project_templates` | `{}` | GET /api/templates，只读列出内置模板及完整工程 |
| `create_story` | 必填非空白 `text`，可选 `style` 和 `ratio` | POST /api/story，生成分镜，不自动保存 |
| `list_voices` | `{}` | GET /api/voices，只读列出音色、版本、许可、就绪状态与原因、风格、参考音频和转写要求 |
| `synthesize_voice` | 必填非空白 `text`，最多 300 字，可选 `voice`、`style` 和 `speed`（0.75 至 1.5），按音色传 `referenceAssetId`、`referenceText` | POST /api/voice，生成本地音频素材 |
| `save_project` | 完整工程 | PUT /api/project，**覆盖保存当前工程** |
| `submit_render` | 完整工程 | POST /api/render，提交后返回任务 `id` 和 `status` |
| `get_job` | 必填任务 `id` | GET /api/jobs/{id}，返回 `progress` 和 `status` |

[竖屏教学](../docs/teaching.md)可通过 `list_project_templates` 取回完整工程。`save_project` 和 `submit_render` 支持镜头字段 `teach`，请确认服务已列出对应模板后再提交。

双人教学模板 `duo-lesson` 的目录示例不带本地媒体。9:16 对话镜头可以包含 `lesson`，其中 `partner` 为对方图片素材 ID，`board` 为最长 48 字的可选板书。当前说话者立绘填 `asset`，左侧派蒙用 `spark_paimon`，右侧芙宁娜用 `spark_furina`。网页会自动匹配立绘和逐句配音。通过 MCP 直接保存时需自行填入已登记素材 ID。

工程可选布尔值 `chatSubtitles` 开关对话字幕。镜头可选 `chat` 为 `left` 或 `right`，角色名填 title，台词填 caption，贴图填图片 asset。工程必填 `name`、`ratio`、`scenes`。画幅为 `16:9`、`9:16` 或 `1:1`。可选 `resolution` 为 `720p`、`1080p`（默认）或 `4k`，`fps` 为 24、30（默认）或 60。风格为 `orbit`、`dune` 或 `wave`。最多 60 个镜头，每段 0.5 至 60 秒，总计不超过 600 秒。代理检查已填写的时长之和，省略的 `duration` 由主服务处理。素材和任务 ID 允许 ASCII 字母、数字、下划线、连字符、波浪号及非首位的点。素材 ID 可以留空。不要将素材 `url` 填入 ID 字段。

配音前用已初始化的客户端查询音色。

```json
{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"list_voices","arguments":{}}}
```

按 `category` 分组。预设可通过 `sampleUrl` 在本机试听。热门配音（曼波中文解说 `mambo_zh`、Qwen3 克隆的录屏曼波 · 清亮快讲 `mambo_clear`）、原创二次元（`original_01` 至 `original_07`）和原神角色（`genshin_00` 至 `genshin_52`、`spark_paimon`、`spark_furina`）仅支持自然风格，无需参考参数。角色声音商用授权未确认。

从 `voices` 选择 `available:true` 的条目，将其 `id` 传给 `voice`。未就绪时查看 `reason`，向用户说明 `version` 和 `license`。只提交该音色 `styles` 内的 ID，中文名见 `styleLabels`。默认 Piper 超文 `chaowen`，另有小雅 `xiao_ya`，均只支持 `neutral`（自然）。

- `qwen3_narrator` 固定使用 1.7B CustomVoice 8-bit，提供自然、`warm`（温暖）、`tense`（有张力），不接受参考。0.6B 已移除，不会自动回退。
- `qwen3_clone` 使用 1.7B Base 8-bit，风格仅自然。必须传 `referenceAssetId` 和 `referenceText`，后者为参考音频的准确转写，最多 300 字。
- `indextts_narrator` 使用 IndexTTS 2.0 Standard GPT 8-bit，提供三种风格。可传 `referenceAssetId`，省略时使用本地 Piper 超文样本。不要传 `referenceText`。

仅使用本地自生成、本人自有或明确获授权的声音。先用 `list_assets` 找到已导入的 3–15 秒音频，使用其 `id`。不可传文件路径或 URL。目录中的 `supportsReference`、`requiresReference`、`requiresReferenceText` 分别表示允许参考、必须参考、必须转写。Qwen 模型采用 [Apache-2.0](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)，IndexTTS 受 [bilibili 模型许可](https://github.com/index-tts/index-tts/blob/main/LICENSE)约束，商用需复核。

`tools/list` 在 MCP 入口所在项目检查[本地模型目录](../tts/README.md)，无需 HTTP。风格枚举随就绪状态生成，非自然风格须显式指定支持它的音色。部署变化后重新列工具。若在独立工作树启动 MCP，其文件检查与固定端口的服务可能指向不同目录，业务调用以 `list_voices` 和合成时主服务的检查为准。

以下调用会新增配音素材，默认语速为 1，不保存工程。新素材名含引擎与中文风格，结果保留 `engine`、`voiceId` 并附 `style`，旧素材可以缺少这些字段。

```json
{"jsonrpc":"2.0","id":8,"method":"tools/call","params":{"name":"synthesize_voice","arguments":{"text":"雨停了。先听一听，屋檐还在滴水。别急——等那盏灯亮起来，我们就出发。","voice":"chaowen","style":"neutral","speed":1}}}
```

克隆调用示例。替换 `sample-id` 和转写后再用。选择自定义 IndexTTS 参考时将 `voice` 改为 `indextts_narrator` 并删除 `referenceText`。

```json
{"jsonrpc":"2.0","id":"clone","method":"tools/call","params":{"name":"synthesize_voice","arguments":{"voice":"qwen3_clone","referenceAssetId":"sample-id","referenceText":"早晨的街道很安静。","text":"雨停了。先听一听。"}}}
```

`list_assets` 的音频和 `synthesize_voice` 的结果含 `previewUrl`，可在工作站本机试听。使用自选参考时，结果记录 `referenceAssetId`，不另存参考音频和转写。将生成结果的 `id` 写入镜头 `audio`，按时长调整镜头。保存前复核最新工程并确认覆盖。

已初始化的客户端可用以下请求获取动效模板。

```json
{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"list_project_templates","arguments":{}}}
```

从返回的 `templates` 数组中找到 `id` 为 `signal-study` 的条目，取其 `project` 即可在本地编辑，无需导入素材。查询不读写当前工程或素材库。要生成旁白可从下方第 2 步开始。保存前须提示会覆盖当前工程并取得确认。

也可用以下请求从文案生成分镜。

```json
{"jsonrpc":"2.0","id":10,"method":"tools/call","params":{"name":"create_story","arguments":{"text":"向光而行。\n看见远方。","style":"orbit","ratio":"16:9"}}}
```

1. 用 `get_project` 核对现有工程，用 `list_assets` 找到已有素材。将分镜结果中的 `scenes[].asset` 设为图片或视频 ID。
2. 逐段将 `narration` 作为 `synthesize_voice` 的 `text`，把返回的音频 `id` 写进对应镜头的 `audio`。按音频时长调整 `duration`。单写旁白文字不会发声。
3. 确认允许覆盖后调用 `save_project`。渲染时将完整工程传给 `submit_render`。以下是一个无素材的示例，调用会实际提交渲染。

```json
{"jsonrpc":"2.0","id":11,"method":"tools/call","params":{"name":"submit_render","arguments":{"name":"轨迹","ratio":"16:9","scenes":[{"title":"向光而行","style":"orbit","duration":4,"effect":"fade"}]}}}
```

4. 用返回的任务 ID 调用 `get_job`。当状态为 `queued` 或 `running` 时隔几秒再查。进度范围为 0 至 100。`done` 时查看相对地址 `url`，`error` 时查看 `error` 字段。

成功时 `result.content[0].text` 是 JSON 文本。2025 年 6 月及 11 月协议同时返回 `result.structuredContent`。先检查 JSON-RPC 的 `error` 和工具结果的 `isError`。参数校验、HTTP 或连接错误会返回 `isError: true`。服务串行处理请求，配音套接字默认超时 960 秒（神经引擎限时加 60 秒，调整时给 MCP 和主服务设置相同的 `FRAMEBAY_TTS_TIMEOUT_SECONDS`），其他请求 120 秒，不自动重试。同一神经音色连续合成时复用已加载的模型，首条较慢，请按音色分组依次提交。遇到超时请先核实是否已保存、合成或提交。

## 无主服务检查

在仓库根目录执行 `python3 -B mcp/test_server.py -v`。测试会启动真实子进程收发协议消息，并直接检查九条路由的请求构造及参数边界。没有替身 HTTP 服务，不验证真实业务响应、代理环境或重定向行为。

也可在启动命令的 stdin 依次输入以下四行。应收到初始化、九项工具列表和非法任务 ID 的错误结果，共三条响应。第二行是通知，无响应。

```jsonl
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"local-check","version":"1"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_job","arguments":{"id":"../project"}}}
```
