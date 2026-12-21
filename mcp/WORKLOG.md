# MCP 工作记录

## 2026-12-21

- 核对基线 `4281076` 的项目规则、API 和工作记录。根目录暂无 README。
- 新增标准库 stdio 服务和客户端配置。七项工具共用发现与校验用的参数定义，直接连接固定回环端口，拒绝 3xx，只有任务 ID 会拼入路径。
- 新增 `test_server.py` 和接入说明。Python 3.14.5 下执行 `python3 -B mcp/test_server.py -v`，5 项真实 stdio 子进程测试、4 项请求构造和校验测试全部通过。
- 初版配置指向审查工作树时，独立读取 `mcp.json` 中的启动命令并逐条收发 initialize、initialized 通知、tools/list、ping，确认列出七项工具，关闭 stdin 后退出码 0，无额外 stdout 或 stderr。
- 对照根 API 审查路由、请求体、参数约束和错误分流。ID 采用安全字符集，未指定的镜头时长交主服务处理。固定目标、拒绝跳转和不使用代理只做了代码审查。主服务和前端暂不可用，未做 HTTP 或端到端联调，未使用模拟服务。

### 交付配置修订

- 将 `mcp.json` 的入口改为 `<项目目录>/mcp/server.py`，避免回收审查工作树后配置失效。README 分别说明合并后接入、审查分支本地运行和迁移部署。
- 复跑 `python3 -B mcp/test_server.py -v`，9 项全部通过。用 `python3 -I -B -m json.tool --no-ensure-ascii mcp/mcp.json` 校验 JSON，并核对配置参数及 README 路径字符串，均通过。仅运行工作树内的服务，未访问或启动 NAS 入口，未与主服务和前端联调。
