# 本地数据与发布检查

[返回首页](README.md) · [HTTP 接口](API.md) · [MCP 客户端](mcp/README.md)

## 工作站保存什么

| 位置 | 可能包含的内容 |
| --- | --- |
| `data/project.json` 和手动下载的工程 JSON | 工程名、台词、板书、旁白、素材 ID 和剪辑参数 |
| `data/assets/` | 导入文件、参考人声、生成的配音、素材名、逐句台词和原稿元数据 |
| `data/library.json` | 本地素材包绝对路径、文件名、来源链接、检索词、许可说明和校验值。分享代码时请保留在本机 |
| `data/exports/`、下载目录 | 成片、字幕和编辑后导出的文件 |
| `data/tts/`、`data/models/`、`data/GenshinVoice/` | 模型、参考音频、转写、配置、环境和验收记录 |
| `~/Library/Application Support/FrameBay/` | 运行依赖、可选的本机模型和校验清单。清单可能包含绝对路径 |
| `~/Library/Logs/FrameBay/` | 运行日志。报错可能包含文件路径和素材名 |

安装依赖和下载模型时会访问外部站点。编辑、语音合成和导出使用本机进程。工程自动保存，替换前请备份。撤销剪辑后，已导入或生成的文件仍在本地。

## 分享和接入工具

- 服务只监听 `127.0.0.1:47831`。请勿通过端口转发或反向代理对外开放。本机其他客户端也可能读写当前工程。
- 接入 MCP 时，工程、素材列表、部分音轨的完整台词会返回给调用方。请确认客户端如何处理这些内容。只在本地客户端配置中填写绝对路径。
- 反馈问题时，用示例文字重现，遮住用户名、路径、工程名和素材列表。不要直接粘贴接口响应、日志、参考录音、转写或模型下载凭证。
- `evidence/` 下已有演示样片和测试输入。角色立绘、专用模型、个人声音和原稿不随仓库分发。请独立核对素材、模型及声音的使用范围。

## 提交前检查

在仓库根目录执行以下只读命令。输出可能包含本机路径，请仅在本地查看。

```sh
git status --short
git diff --cached --stat
git diff --cached --check
git check-ignore data/project.json .env.local demo.wav weights.safetensors
git ls-files -- data/ '.env*' '*.pem' '*.key' '*.safetensors' '*.onnx'
git log main --format='%an <%ae> | %cn <%ce>' | sort -u
git ls-remote --heads --tags origin
```

`git check-ignore` 应列出四个样例，`git ls-files` 应为空。忽略规则只保护未跟踪文件。检查暂存差异和可达历史，特别留意提交者姓名和邮箱、绝对路径、访问令牌、旧截图与音视频中的个人信息。仅推送已核对的分支。不要把含旧身份信息的本地备份分支重新合入或批量推送。

切换可见性前，还应检查仓库介绍、其他分支和标签、议题、拉取请求、发布附件及自动化日志。如果过去已推送过凭证，应先撤销或轮换，再处理历史。涉及重写远端历史时先备份并与协作者协调。
