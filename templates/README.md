# FrameBay 工程模板

[预览与下载](../README.md#模板下载) · [安装工作站](../README.md#快速开始) · [工程格式](../API.md#工程与模板)

选中任意一个 `.json` 文件，在 GitHub 文件页点击 **Download raw file**。工作站左上角点工程名，先「下载工程 JSON」备份，再「打开工程 JSON」选择刚下载的文件。**打开后会替换当前工程并自动保存。** 已导入的媒体要另行备份。

- [信号之间](signal-study.json) 的三镜画面由工作站绘制。可以先改第一镜的标题和字幕，播放看看效果。
- [动态黑板](blackboard.json)、[实战操作](walkthrough.json)和 [AI 对比实验](compare.json) 支持逐镜编辑。批量换稿时从「代码动效模板」进入，见[每行一镜的写法](../docs/teaching.md)。
- [双人教学](duo-lesson.json) 自带通用对话。立绘和语音轨道留空，自动配音前请查看[双人教学配置](../docs/duo-lesson.md)。

## 同步内置示例

这五个文件分别对应 [模板目录](../templates.mjs) 中各项的 `project` 字段。用 HTTP 或 MCP 获取模板时，保存该字段即可。带有 `templates` 或 `project` 外层的响应无法直接导入。

维护者修改内置示例后，可在仓库根目录执行以下命令。命令会覆盖同名示例，只使用代码中的模板定义，无需启动服务。请先把自己的改稿另存到其他位置。

```sh
node --input-type=module <<'JS'
import { writeFileSync } from 'node:fs'
import { listProjectTemplates } from './templates.mjs'

for (const { id, project } of listProjectTemplates().templates) {
  writeFileSync(`templates/${id}.json`, JSON.stringify(project, null, 2) + '\n')
}
JS
node --test tests/templates.mjs
```

测试会比较目录中的文件名和内置模板 ID，逐项核对工程内容，再用空素材库校验。提交前检查 `git diff -- templates/` 和 `git status --short`，确认没有带入个人工程或素材。
