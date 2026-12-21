# 工作站 HTTP API v1
默认 http://127.0.0.1:47831 。请求与响应为 JSON，错误 HTTP 4xx/5xx 返回 {error:string}。素材上传为原始字节。路径均相对服务，不接受远程 URL 或本地路径。
- GET /api/project 返回当前工程。PUT /api/project 覆盖保存，body 为工程，返回工程。
- GET /api/templates 无参，返回 `{templates:[{id:string,name:string,description:string,project:Project}]}`。网页和 AI 共用此只读入口，不读取或写入当前工程与素材库。每项的 `project` 是下述完整工程。加载前须提示用户将替换当前工程并自动保存，确认后再应用。
- POST /api/story body {text:string,style?:"orbit"|"dune"|"wave",ratio?:"16:9"|"9:16"|"1:1"} 按换行或句子拆分分镜，返回工程，不自动保存。无需模型。AI 也可以直接创作工程 JSON。
- GET /api/assets 返回 {assets:Asset[]}。POST /api/assets?name=文件名 发送原始字节，返回 Asset。Asset 为 {id:string,name:string,kind:"video"|"image"|"audio",duration:number,url:string}。
- GET /api/voices 无参，只读返回 `{voices:[{id,label,engine,available,styles}]}`。按音色 ID 选择引擎。Piper 的 `chaowen`、`xiao_ya` 对应 `piper`，`qwen3_narrator` 对应 `qwen3`，`indextts_narrator` 对应 `indextts`。`available` 为本地文件与入口检查结果（布尔值），查询不会加载模型或合成。两款新模型尚未就绪，部署后以实时结果为准。
- POST /api/voice 仅接受 `{text:string,voice?:"chaowen"|"xiao_ya"|"qwen3_narrator"|"indextts_narrator",style?:"neutral"|"warm",speed?:number}`。文案非空白，最多 300 字。默认超文、`neutral`、1 倍速，语速范围 0.75–1.5。仅选择 `available:true` 的音色及其 `styles` 中的风格。当前只开放 `neutral`，请求 `warm` 会报错。成功返回新的 WAV 音频 Asset，另含 `engine`、`voiceId`，旧素材可缺省这两项。一次只处理一条配音。忙碌、未就绪、不支持的参数或合成失败均返回错误，不切换音色、不替换旧素材、不写工程。
- POST /api/render body 为完整工程，立即返回 {id:string,status:"queued"|"running"}。GET /api/jobs/:id 返回 {id,status:"queued"|"running"|"done"|"error",progress:0到100,url?:string,error?:string}。成功后 GET url 下载 MP4。

首项 `signal-study`「信号之间 · 动效模板」为 16:9、11 秒，依次使用 `dune/warm`、`wave/zoom`、`orbit/fade`。每镜含标题、字幕和旁白文案，`asset`、`audio` 与工程的 `music` 均为空字符串。模板只包含工程数据，不接受脚本。

工程示例，name、ratio、scenes 必填，其余字段可选。music 与 audio 是音频素材 id，asset 是图片或视频素材 id。视频原声默认保留。start 为截取视频入点秒数，duration 为镜头时长秒数，旁白过长需先调整 duration。最多 60 镜头，每段 0.5 到 60 秒，合计最多 600 秒。title 最长 80 字，caption 最长 200 字，narration 为配音文案（最长 300 字，需调 voice 得到 audio 才发声）。style 可选 orbit、dune、wave，effect 可选 none、fade、zoom、mono、warm。音量 0 到 1。
```json
{"name":"轨迹","ratio":"16:9","music":"","musicVolume":0.18,"scenes":[{"title":"向光而行","caption":"第一章","style":"orbit","effect":"fade","duration":4,"asset":"","start":0,"volume":1,"narration":"向光而行","audio":""}]}
```
