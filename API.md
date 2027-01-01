# 工作站 HTTP API v1

服务地址为 `http://127.0.0.1:47831`。除媒体与原始字节上传外，请求与响应使用 JSON。HTTP 4xx/5xx 错误通常返回 `{error:string}`。工程引用素材 ID，不接受远程 URL 或本地路径。

> `GET /api/project` 和 `GET /api/assets` 可能返回完整文案、素材名和本地音轨元数据。请勿公开原始响应。接口仅供可信的本机客户端使用，详见[隐私说明](PRIVACY.md)。

## 路由

| 操作 | 接口 | 对本地数据的影响 |
| --- | --- | --- |
| 查询 | `GET /api/project`、`/api/templates`、`/api/assets`、`/api/voices`、`/api/jobs/:id` | 只读 |
| 取样音 | `GET /api/voice-samples/:id` | 只读，可使用 HEAD |
| 分镜和字幕 | `POST /api/story`、`/api/subtitles` | 返回结果，不保存工程 |
| 导入与合成 | `POST /api/assets`、`/api/voice` | 新增本地素材 |
| [导入生成镜头](#导入生成镜头) | `POST /api/generated/import` | 新增或复用本地素材 |
| 保存 | `PUT /api/project` | 覆盖当前工程 |
| 渲染 | `POST /api/render` | 新增任务，成功后写入 MP4 |

### 导入生成镜头

`POST /api/generated/import` 发送 `{}`。按文件修改时间选择 `data/generated/` 中最新的任务 MP4，跳过符号链接。返回带 `generatedId` 的视频 Asset，按任务 ID 复用。无文件时返回 400。操作不调用外部 API，不改工程。

### 创作素材库

- `GET /api/library` 按 `group`、`sub`、`kind`、`q`、`page` 查询。每页 20 项，返回 `{online,total,groups,sections,count,page,pages,items}`。每项包含内容哈希 ID、名称、分类、类型、预览 URL、来源及许可备注。
- `GET /library/:id` 及 HEAD 只读访问已索引的本地媒体，支持 Range。此处 ID 为 64 位十六进制 SHA-256。
- `POST /api/library/import` 接受 `{"id":"素材库内容哈希"}`。服务校验原件并按需导入，返回普通 Asset。重复选用复用素材。工程引用返回的 Asset ID。动图的 `gifDelays` 记录各帧时长，单位毫秒。

### 参数和返回值

- GET /api/project 返回当前工程。PUT /api/project 覆盖保存，body 为工程，返回工程。
- GET /api/templates 无参，返回 `{templates:[{id:string,name:string,description:string,project:Project}]}`。网页和 AI 共用此只读入口，不读取或写入当前工程与素材库。每项的 `project` 是下述完整工程。加载前须提示用户将替换当前工程并自动保存，确认后再应用。
- POST /api/story body {text:string,style?:"orbit"|"dune"|"wave",ratio?:"16:9"|"9:16"|"1:1"} 按换行或句子拆分分镜，返回工程，不自动保存。无需模型。AI 也可以直接创作工程 JSON。
- GET /api/assets 返回 {assets:Asset[]}。POST /api/assets?name=文件名 发送原始字节，返回 Asset。Asset 为 {id:string,name:string,kind:"video"|"image"|"audio",duration:number,url:string}。
- GET /api/voices 无参，只读返回 `{voices:[{id,label,category,tag?,sampleUrl?,engine,version,license,available,reason,styles,styleLabels,supportsReference,requiresReference,requiresReferenceText}]}`。只检查本地入口、配置、文件及验收标记，不加载权重。`available:false` 表示未就绪，查看 `reason`。已就绪条目的 `reason` 为空。三个布尔字段分别表示允许参考音频、必填参考音频、必填参考转写。风格选自该音色实时 `styles`，中文名来自 `styleLabels`。未就绪条目保留默认 `neutral`，不可合成。
- GET 或 HEAD /api/voice-samples/:id 只读访问已登记预设的本地 WAV，支持 Range。以目录返回的相对路径 `sampleUrl` 为准，样音缺失时为 null。试听与生成就绪状态独立。
- POST /api/voice 仅接受 `{text:string,voice?:string,style?:"neutral"|"warm"|"tense",speed?:number,referenceAssetId?:string,referenceText?:string}`。文案非空白，最多 300 字。默认超文、`neutral`、1 倍速，范围 0.75–1.5。每次重新检查参数及就绪状态。错误返回 HTTP 400 和中文原因，不自动切换音色、模型或风格。
- POST /api/render body 为完整工程，可选 `resolution`（`720p`、`1080p`、`4k`，按短边计，默认 `1080p`）和 `fps`（24、30、60，默认 30），立即返回 {id:string,status:"queued"|"running"}。GET /api/jobs/:id 返回 {id,status:"queued"|"running"|"done"|"error",progress:0到100,url?:string,error?:string}。成功后 GET url 下载 MP4。

## 贴图对话镜头

普通镜头省略 `chat`。提供 `"chat":"left"` 或 `"chat":"right"` 时，`title` 是角色名，`caption` 是气泡台词，`asset` 只能是已登记图片 ID 或空串。空图显示角色首字。竖屏最多显示三句，其余画幅两句。新消息在镜头开始时弹出，音频只取当前句。工程可设 `chatSubtitles:false` 关闭对话底部字幕。API 调用方可单独填写 `narration` 和 `audio`。例如 `{"chat":"left","title":"同学","caption":"请给我一个提示。","duration":3}`。

## 竖屏教学

`GET /api/templates` 提供 `blackboard`、`walkthrough`、`compare` 三个可编辑的示例工程。网页分镜规则见[教学模板](docs/teaching.md)。镜头 `teach` 仅用于 9:16，与 `chat` 互斥。`title`、`caption`、`narration` 分别控制标题、字幕与配音。

```json
{"name":"练习","ratio":"9:16","scenes":[{"title":"概率示意","caption":"看看两个选项。","duration":3,"teach":{"kind":"blackboard","visual":"bars","notes":"甲 65 / 乙 35"}}]}
```

- `kind` 对应上述模板 ID。`visual` 在黑板模板可用 `blank`、`loop`、`tokens`、`vectors`、`attention`、`bars`、`append`、`source`、`check`、`derive`。实战操作用 `focus`，对比实验用 `diff`，三者均支持 `steps`。
- `notes` 最多 240 字，用 ` / ` 分隔各项。仅 `focus` 支持镜头 `asset` 图片或视频，可设 `teach.x`、`teach.y` 为 0–100 的聚焦位置百分比。
- 可选 `teach.reactions` 接受最多 31 个图片素材 ID，按字幕顺序从第一句起对应。空串沿用之前的表情。新表情在该句开始时从第一帧播放。带有本地 `boardPlate:true` 元数据的无声教学视频可作为上方演示画面，字幕、表情和配音各自独立。
- 可选 `teach.cuts` 是相对于镜头起点的字幕换行时间数组，单位为秒，最多 30 项。每个换行对应一个严格递增的正数，最后一项小于镜头与音频的有效时长。省略后按文字长度分配时间。

## 双人教学

本地资源要求见[双人教学配置](docs/duo-lesson.md)。

`GET /api/templates` 的 `duo-lesson` 项是无本地媒体引用的文案示例。网页读取素材库后将台词绑定到本机立绘和配音，并可继续调用导出。普通 `POST /api/story` 保持原有行为。单独调用 API 时，使用 `POST /api/voice` 指定 `spark_paimon` 或 `spark_furina`，再将返回的 ID 填入镜头。自然语速的 Spark 音频额外保留 `voiceText` 及每秒 30 个采样点的音量数组 `levels`，用于匹配原句和绘制声波。

9:16 对话镜头可带 `lesson: {partner, board}`。当前说话者由 `chat` 决定，左侧为派蒙，右侧为芙宁娜。`asset` 为说话者立绘，`partner` 为另一个角色的图片 ID，`board` 为最长 48 字的可选板书，不参与配音。图片素材可通过 `lessonPose` 找到，P 和 F 分别对应左侧和右侧。台词填入 `caption` 和 `narration`。本地专属演示要求完整匹配 14 条已登记的原稿配音，首段录音带有 `lessonCopy` 板书配置，且镜头没有额外板书。该配置随素材保存在本地，模板目录不含原稿。设置 `chatSubtitles: true` 可额外显示底部字幕。

## 导出字幕

POST /api/subtitles 接收 `{project:Project,format:"srt"|"vtt"}`，返回 `{text:string}`。字幕起点对齐镜头帧，结束点不超过对应配音或镜头，镜内分句按字数估时。只读工程数据，不保存、不提交渲染。对话先取 narration，其余先取 caption，空值时使用另一项。

在已有服务上用两行示例台词导出字幕，不需要导入素材或覆盖当前工程。

```sh
curl --noproxy '*' -fsS http://127.0.0.1:47831/api/subtitles \
  -H 'Content-Type: application/json' \
  -d '{"format":"srt","project":{"name":"复习","ratio":"9:16","scenes":[{"chat":"left","caption":"怎么复习？","duration":2},{"chat":"right","caption":"先合上书。","duration":2}]}}'
```

## 本地配音

| voice | 引擎和版本 | 就绪后支持的风格 | 参考音频 / 转写 |
| --- | --- | --- | --- |
| `mambo_clear` | 热门配音，录屏曼波 · 清亮快讲（Qwen3 Base 1.7B 固定参考） | 自然 | 均不接受 |
| `mambo_zh` | 热门配音，曼波中文解说（`engine=mambo`，GPT-SoVITS v2） | 自然 | 均不接受 |
| `original_01`–`original_07` | 原创二次元，Qwen3 Base 固定参考 | 自然 | 均不接受 |
| `spark_paimon`、`spark_furina` | 派蒙与芙宁娜，Spark-TTS 0.5B | 自然 | 均不接受 |
| `genshin_00`–`genshin_52` | 原神角色，GenshinVoice VITS | 自然 | 均不接受 |
| `chaowen`、`xiao_ya` | Piper medium INT8 | 自然 | 均不接受 |
| `qwen3_narrator` | Qwen3 1.7B CustomVoice 8-bit，Serena 中文 | 自然、温暖、有张力 | 均不接受 |
| `qwen3_clone` | Qwen3 1.7B Base 8-bit，中文 | 自然 | 两项必填 |
| `indextts_narrator` | IndexTTS 2.0 Standard GPT 8-bit | 自然、温暖、有张力 | 可选参考音频，省略时使用本地 Piper 超文样本，不接受转写 |

自然、温暖、有张力分别对应 `neutral`、`warm`、`tense`。0.6B 已从目录及适配器移除。模型许可和就绪条件见[部署说明](tts/README.md)。

仅使用本地自生成、本人自有或明确获授权的声音。先通过网页导入，再用 GET /api/assets 查找 `kind:"audio"` 的素材。`referenceAssetId` 必须是已登记的本地音频 ID，不接受路径、网址、链接文件或任意音频字节。登记时长和本地 FFmpeg 解码时长均须为 3–15 秒（含端点）。`referenceText` 是参考音频中逐字说出的内容，非空白，最多 300 字，与新文案分开传递。以下示例中的 ID 要换成实际素材 ID。

```json
{"voice":"qwen3_clone","text":"雨停了。先听一听。","referenceAssetId":"sample-id","referenceText":"早晨的街道很安静。"}
```

返回新 WAV 音频 Asset，附 `engine`、`voiceId`、`style`，使用自选参考时另含 `referenceAssetId`。不保存参考转写，不另建参考素材。旧素材允许缺省这些字段。名称含引擎、中文风格和文案前 16 字，Piper 保留「超文 · 」或「小雅 · 」前缀。用返回的 `url` 在本机试听，用新 `id` 填镜头的 `audio`。合成不写工程、不替换旧素材。一次一条，Piper 限时 90 秒，神经引擎默认 900 秒，可用 `FRAMEBAY_TTS_TIMEOUT_SECONDS` 配置。神经引擎加载后常驻，同一音色连续配音直接复用。空闲 180 秒（`FRAMEBAY_TTS_IDLE_SECONDS`，0–99999 的整数）、切换到另一神经音色、合成失败或提交渲染时释放。神经引擎的输出统一到约 −19 LUFS。

## 工程与模板

首项 `signal-study`「信号之间 · 动效模板」为 16:9、11 秒，依次使用 `dune/warm`、`wave/zoom`、`orbit/fade`。每镜含标题、字幕和旁白文案，`asset`、`audio` 与工程的 `music` 均为空字符串。模板只包含工程数据，不接受脚本。

工程示例，name、ratio、scenes 必填，其余字段可选。music 与 audio 是音频素材 id，asset 是图片或视频素材 id。视频原声默认保留。start 为截取视频入点秒数，duration 为镜头时长秒数，旁白过长需先调整 duration。最多 60 镜头，每段 0.5 到 60 秒，合计最多 600 秒。title 最长 80 字，caption 最长 200 字，narration 为配音文案（最长 300 字，需调 voice 得到 audio 才发声）。style 可选 orbit、dune、wave，effect 可选 none、fade、zoom、mono、warm。音量 0 到 1。resolution 可选 720p、1080p（默认）、4k，指短边像素。fps 可选 24、30（默认）、60。
```json
{"name":"轨迹","ratio":"16:9","resolution":"1080p","fps":30,"music":"","musicVolume":0.18,"scenes":[{"title":"向光而行","caption":"第一章","style":"orbit","effect":"fade","duration":4,"asset":"","start":0,"volume":1,"narration":"向光而行","audio":""}]}
```
