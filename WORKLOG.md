# 工作记录
## 2026-12-21 · 初始化
核对 NAS 空目录和调度台允许根目录，创建「视频剪辑」项目。对比 HyperFrames、Remotion、OpenCut、Editly 与 edge-tts，选用本地代码动效、FFmpeg 和离线中文语音。确定 HTTP 工程协议，检查本机 FFmpeg 编码能力与 Chrome。

## 本地工作站和首轮审查
- 批量配音逐镜复用工程校验，跳过超出视频尾端、单镜 60 秒或全片 600 秒限制的挂载，按镜号和标题提示原因，保留生成的音频及原配音。成功项合并为一次撤销。通过 Node 回归，并用隔离目录中的 FFmpeg 视频和超文离线模型实测混合批次。按用户要求暂停浏览器验证，本轮未做 UI 端到端测试。
- 实现本地 HTTP 服务、浏览器时间线、代码动效、中文离线配音、音轨混合、24 fps 导出、HyperFrames 和素材导入入口。依赖放在本机 FrameBay 目录，模型留在 NAS 的 data/models。
- 调度台对话 414c384ddd。Codex 主脑派发工具和视频工程师，Google Antigravity 任务 b29ad0ffb1 检查样片。采用卫星前后遮挡、山脊平滑、字重一致、标点换行、竖屏安全区和局部压暗建议。
- 验证两个音色、12 秒动效、HyperFrames 5 秒样片，Playwright 实测混音和批量配音。检查了首轮截图，修正隐藏文件控件与时间线复制画布为空的问题。已检查工程校验、媒体边界与混音对齐。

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
