# 工作记录
## 2026-12-21 · 初始化
核对 NAS 空目录和调度台允许根目录，创建「视频剪辑」项目。对比 HyperFrames、Remotion、OpenCut、Editly 与 edge-tts，选用本地代码动效、FFmpeg 和离线中文语音。确定 HTTP 工程协议，检查本机 FFmpeg 编码能力与 Chrome。

## 本地工作站和首轮审查
- 实现本地 HTTP 服务、浏览器时间线、代码动效、中文离线配音、音轨混合、24 fps 导出、HyperFrames 和素材导入入口。依赖放在本机 FrameBay 目录，模型留在 NAS 的 data/models。
- 调度台对话 414c384ddd。Codex 主脑派发工具和视频工程师，Google Antigravity 任务 b29ad0ffb1 检查样片。采用卫星前后遮挡、山脊平滑、字重一致、标点换行、竖屏安全区和局部压暗建议。
- 验证两个音色、12 秒动效、HyperFrames 5 秒样片，Playwright 实测混音和批量配音。检查了首轮截图，修正隐藏文件控件与时间线复制画布为空的问题。已检查工程校验、媒体边界与混音对齐。
