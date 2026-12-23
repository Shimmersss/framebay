# 工作站 HTTP API v1
默认 http://127.0.0.1:47831 。请求与响应为 JSON，错误 HTTP 4xx/5xx 返回 {error:string}。素材上传为原始字节。路径均相对服务，不接受远程 URL 或本地路径。
- GET /api/project 返回当前工程。PUT /api/project 覆盖保存，body 为工程，返回工程。
- GET /api/templates 无参，返回 `{templates:[{id:string,name:string,description:string,project:Project}]}`。网页和 AI 共用此只读入口，不读取或写入当前工程与素材库。每项的 `project` 是下述完整工程。加载前须提示用户将替换当前工程并自动保存，确认后再应用。
- POST /api/story body {text:string,style?:"orbit"|"dune"|"wave",ratio?:"16:9"|"9:16"|"1:1"} 按换行或句子拆分分镜，返回工程，不自动保存。无需模型。AI 也可以直接创作工程 JSON。
- GET /api/assets 返回 {assets:Asset[]}。POST /api/assets?name=文件名 发送原始字节，返回 Asset。Asset 为 {id:string,name:string,kind:"video"|"image"|"audio",duration:number,url:string}。
- GET /api/voices 无参，只读返回 `{voices:[{id,label,category,tag?,sampleUrl?,engine,version,license,available,reason,styles,styleLabels,supportsReference,requiresReference,requiresReferenceText}]}`。只检查本地入口、配置、文件及验收标记，不加载权重。`available:false` 表示未就绪，查看 `reason`。已就绪条目的 `reason` 为空。三个布尔字段分别表示允许参考音频、必填参考音频、必填参考转写。风格选自该音色实时 `styles`，中文名来自 `styleLabels`。未就绪条目保留默认 `neutral`，不可合成。
- GET 或 HEAD /api/voice-samples/:id 只读访问已登记预设的本地 WAV，支持 Range。以目录返回的相对路径 `sampleUrl` 为准，样音缺失时为 null。试听与生成就绪状态独立。
- POST /api/voice 仅接受 `{text:string,voice?:string,style?:"neutral"|"warm"|"tense",speed?:number,referenceAssetId?:string,referenceText?:string}`。文案非空白，最多 300 字。默认超文、`neutral`、1 倍速，范围 0.75–1.5。每次重新检查参数及就绪状态。错误返回 HTTP 400 和中文原因，不自动切换音色、模型或风格。
- POST /api/render body 为完整工程，可选 `resolution`（`720p`、`1080p`、`4k`，按短边计，默认 `1080p`）和 `fps`（24、30、60，默认 30），立即返回 {id:string,status:"queued"|"running"}。GET /api/jobs/:id 返回 {id,status:"queued"|"running"|"done"|"error",progress:0到100,url?:string,error?:string}。成功后 GET url 下载 MP4。

## 本地配音

| voice | 引擎和版本 | 就绪后支持的风格 | 参考音频 / 转写 |
| --- | --- | --- | --- |
| `original_01`–`original_07` | 原创二次元，Qwen3 Base 固定参考 | 自然 | 均不接受 |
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
