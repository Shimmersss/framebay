![FrameBay · 本地视频剪辑工作站，横幅取自「信号之间」的沙丘、频谱和星环](docs/images/framebay.jpg)

<h1 align="center">FrameBay · 视频剪辑工作站</h1>

<p align="center">用 Codex 把文字和分镜变成镜头，在 Mac 上剪辑、配音，导出带字幕的短片。</p>

<p align="center">
  <a href="#生成镜头选映">生成镜头</a> ·
  <a href="#快速开始">安装工作站</a> ·
  <a href="#千问生视频"><strong>生成第一个镜头</strong></a> ·
  <a href="#模板下载">模板下载</a> ·
  <a href="docs/guide.md">使用手册</a> ·
  <a href="API.md">HTTP API</a> ·
  <a href="mcp/README.md">MCP</a>
</p>

## 生成镜头选映

以下四段截自**万相 3.0** 的实际生成结果。点击动图可单独观看。GIF 保留原速，静音循环播放。

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/images/paper-flight.gif"><img src="docs/images/paper-flight.gif" width="100%" alt="纸飞机掠过云层，向远处的白城滑翔"></a><br>
      <strong>云海航线</strong>　<sub>跟拍 · 4 秒</sub><br>
      纸飞机掠过云层，向远处的白城滑翔。
    </td>
    <td width="50%" valign="top">
      <a href="docs/images/paper-scatter.gif"><img src="docs/images/paper-scatter.gif" width="100%" alt="礼帽飞起，黑衣人的身影散成纸片"></a><br>
      <strong>纸上谢幕</strong>　<sub>形变 · 3 秒</sub><br>
      礼帽飞起，黑衣人的身影散成纸片。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/images/sun-gate.gif"><img src="docs/images/sun-gate.gif" width="100%" alt="骑士推开巨门，镜头穿过门缝进入长廊"></a><br>
      <strong>日落之门</strong>　<sub>推进 · 4 秒</sub><br>
      骑士推开巨门，镜头穿过门缝进入长廊。
    </td>
    <td width="50%" valign="top">
      <a href="docs/images/dark-wings.gif"><img src="docs/images/dark-wings.gif" width="100%" alt="双翼在落日下展开，黑羽随人物落下"></a><br>
      <strong>逆光降临</strong>　<sub>角色动作 · 4 秒</sub><br>
      双翼在落日下展开，黑羽随人物落下。
    </td>
  </tr>
</table>

[试着生成自己的镜头](#千问生视频)　·　[查看多图参考用法](#选对参考图)　·　[直接用本地模板剪辑](#模板下载)

## 快速开始

在 macOS 上准备 **Node.js ≥ 22.19.0**、npm、Python 3、FFmpeg（含 libx264、AAC 和 ffprobe）与 Google Chrome。首次安装会联网下载依赖和两套 Piper 中文语音模型。剪辑、配音和导出都在本机完成。

```sh
git clone https://github.com/Shimmersss/framebay.git
cd framebay
npm run setup
npm test
bash 启动工作站.command
```

打开 [127.0.0.1:47831](http://127.0.0.1:47831/)。下次可双击 [启动工作站.command](启动工作站.command)。如果看不到新模板，请检查[服务版本与启动方式](docs/guide.md#启动与环境准备)。

### 导出第一支短片

1. **选画面**　备份后，打开「代码动效模板」→「信号之间 · 动效模板」→「载入并替换工程」。菜单载入会沿用当前画幅。想按示例的 16:9 画幅播放，也可以直接打开下载的 JSON。
2. **加旁白**　模板默认无声。按需在「AI 配音」选「超文」，点击「为全部文案生成配音」。配音较长时，镜头会随之延长。
3. **导出**　选择清晰度和帧率，点「导出 MP4」。成片保存在 `data/exports/`。需要独立字幕时，在时间线的「字幕」菜单下载 SRT 或 WebVTT。

<details>
<summary><strong>查看工作站界面和成片示例</strong></summary>

![FrameBay 时间线、预览和配音面板](evidence/desktop.png)

[远方的回声 · 12 秒有声样片](evidence/远方的回声.mp4) · [徽标揭示 · 六帧预览](evidence/crest.jpg) · [更多样片与参数](docs/guide.md#演示样片与验证记录)

</details>

### 把两行文案变成一节小课

在「代码动效模板」中选「动态黑板」，把下面两行粘到「每行一个镜头」。每行依次写标题、解说、图示内容和图示类型。只有第二栏会读出声。

```text
先猜答案｜一个数乘二再加一，结果是七。这个数是多少？｜2x + 1 = 7 / ？｜互动填空
分步求解｜先减一，再除以二，答案是三。｜2x + 1 = 7 / 2x = 6 / x = 3｜公式推导
```

切换「预览镜头」看看两步推导。确认后选「载入时间线，稍后配音」，点击「载入教学时间线」。更多写法见[图示与换稿示例](docs/teaching.md)。

## 千问生视频

**描述动作 → 预览请求 → 确认生成 → 导入镜头 → 剪辑导出**

在 Codex 中打开本仓库，使用 [FrameBay 视频技能](.agents/skills/framebay-video/SKILL.md)。只用本地模板、配音和剪辑时，可以跳过这一步。

### 先试一条文字提示

在项目对话中粘贴下面这段话。预览会列出模型、画幅、时长和音频设置，无需密钥，也不会提交生成任务。

```text
$framebay-video 只做本地预览。清晨的空站台上，一架纸飞机从画面左侧滑入，
擦过长椅，打着旋落在一只红色行李箱上。镜头贴着纸飞机平稳跟拍，一镜到底。
只保留风声和纸张落下的轻响，无配乐、无对白。
```

默认使用 **万相 3.0 · 5 秒 · 720P · 16:9 · 原生声音**。可指定 3 至 15 秒、竖屏 9:16 或方形 1:1。模型权限和额度以账号为准。

1. **配置密钥**　在[千问 AI 平台](https://platform.qianwenai.com/home/api-keys)获取 Token Plan 专用 Key，在 Mac 上双击 [配置生视频.command](配置生视频.command)，粘贴后按回车。输入时字符隐藏。也可设置环境变量 `TOKEN_PLAN_API_KEY`。
2. **确认提交**　核对预览后，在同一对话中说明「允许将这条描述发送到阿里云，使用套餐额度生成一次」。保留返回的任务 ID。下载后，技能会检查 MP4 的画面尺寸和时长。
3. **放上时间线**　选中一个普通镜头，点「素材库 → 导入最新生成视频」，再点导入的素材。要挑选其他结果，用「导入」打开 `data/generated/` 中的 MP4。
4. **检查声音并导出**　试听原声和旁白，调整镜头时长与字幕，选清晰度和帧率，点「导出 MP4」。成片在 `data/exports/`。

> [!TIP]
> 中途断开时，在 Codex 输入「$framebay-video 续查任务 你的任务ID，下载原结果」。没有拿到 ID 时先检查平台记录，避免重复扣费。

### 选对参考图

| 画面要求 | 在对话中怎么说 | 可用模型 |
| --- | --- | --- |
| 从指定构图开始 | 用这张图作首帧，镜头向前推进 | 万相 3.0、HappyWan、HappyHorse 1.1 I2V |
| 固定开头和结尾 | 第一张作首帧，第二张作尾帧 | 万相 3.0、HappyWan |
| 连贯完成一组动作 | 按起势、腾空、落地的顺序参考三张图 | 万相 3.0（最多 10 张）、HappyWan（最多 50 张） |
| 同时参考人物和场景 | 用图一的人物，在图二的站台上奔跑 | HappyHorse 1.1 R2V（最多 9 张） |

首帧决定画幅。多图参考无法锁定每个姿势出现的时间，也不能与首尾帧混用。三款模型都支持纯文字输入。万相 3.0 和 HappyWan 可指定静音，HappyHorse 使用模型默认音轨。

> [!IMPORTANT]
> 提交时，指定的描述和图片原文件会发送到阿里云。只选有权发送的图片，勿在对话里粘贴密钥。工作站的导入按钮只读取本机文件。请阅读[隐私说明](PRIVACY.md)、[视频 API](https://help.aliyun.com/zh/model-studio/token-plan-video-generation)和[套餐使用限制](https://help.aliyun.com/zh/model-studio/token-plan-faq)。

<details>
<summary><strong>可选 · 补画动作原画与离线检查</strong></summary>

在项目根目录的私有 `.env` 中设置 `OPENAI_IMAGE_MODEL=gpt-image-2.6-sunburst`（正式稿）和 `OPENAI_IMAGE_DRAFT_MODEL=gpt-image-2.6-flare`（草稿）。密钥使用 `OPENAI_API_KEY`，也兼容已有的 `gpt-image` 条目。需要本机 imagegen 技能与安装 openai 包的 Python。调用前确认图片允许发送到 OpenAI，费用独立于千问套餐。

在仓库根目录运行以下命令，检查密钥格式和 ffprobe，再用仓库图片预览首帧请求。两步均不联网。

```sh
tool=.agents/skills/framebay-video/scripts/video.py
python3 -IB "$tool" check
printf '%s\n' '镜头沿沙丘缓慢推进，保留风声。' | python3 -IB "$tool" generate --first-frame docs/images/framebay.jpg
```

</details>

## 模板下载

**5 套可编辑模板 · 18 个镜头**　动图按原时长循环播放。点模板名查看工程内容，右键点击「下载 JSON」可将文件另存到本机。

<table>
  <tr>
    <td colspan="2" width="50%" valign="top">
      <a href="docs/images/signal-study.gif"><img src="docs/images/signal-study.gif" width="100%" alt="信号之间，夕阳沉入沙丘，脉冲穿过频谱，星环闪烁回信"></a><br>
      <sub>横屏模板　·　16:9　·　3 镜　·　11 秒</sub><br>
      <strong><a href="templates/signal-study.json">信号之间</a></strong><br>
      沙丘电台发出三道脉冲，星环那头也闪了三下。<br>
      <a href="https://raw.githubusercontent.com/Shimmersss/framebay/main/templates/signal-study.json">↓ 下载 JSON</a>
    </td>
    <td colspan="2" width="50%" valign="top">
      <a href="https://raw.githubusercontent.com/Shimmersss/framebay/main/evidence/transformer-01.mp4"><img src="docs/images/transformer-01.gif" width="100%" alt="做题王和大阪翻开论文，对照图一找出解码器的输入。点击获取完整有声 MP4"></a><br>
      <sub>成片选映　·　做题王 × 大阪　·　约 2 分 30 秒</sub><br>
      <strong>Transformer 小课堂 01</strong><br>
      翻译还没开始，哪来的「输出」？<br>
      <a href="https://raw.githubusercontent.com/Shimmersss/framebay/main/evidence/transformer-01.mp4">▶ 完整有声版</a>　<sub>MP4 · 720p · 16.2 MB</sub>
    </td>
  </tr>
  <tr>
    <td width="25%" valign="top">
      <a href="docs/images/blackboard.gif"><img src="docs/images/blackboard.gif" width="100%" alt="动态黑板，将一句话拆成片段，画出注意力连线，比较下一个词的概率"></a><br>
      <sub>9:16 · 5 镜 · 18.8 秒</sub><br>
      <strong><a href="templates/blackboard.json">动态黑板</a></strong><br>
      拆词、连线与概率图<br>
      <a href="https://raw.githubusercontent.com/Shimmersss/framebay/main/templates/blackboard.json">↓ 下载 JSON</a>
    </td>
    <td width="25%" valign="top">
      <a href="docs/images/walkthrough.gif"><img src="docs/images/walkthrough.gif" width="100%" alt="实战操作，聚焦上传按钮、演示点击并生成操作步骤卡"></a><br>
      <sub>9:16 · 3 镜 · 10.2 秒</sub><br>
      <strong><a href="templates/walkthrough.json">实战操作</a></strong><br>
      录屏放大与点击提示<br>
      <a href="https://raw.githubusercontent.com/Shimmersss/framebay/main/templates/walkthrough.json">↓ 下载 JSON</a>
    </td>
    <td width="25%" valign="top">
      <a href="docs/images/compare.gif"><img src="docs/images/compare.gif" width="100%" alt="AI 对比实验，并排显示两种问法，逐步标出新增要求"></a><br>
      <sub>9:16 · 3 镜 · 10.4 秒</sub><br>
      <strong><a href="templates/compare.json">AI 对比实验</a></strong><br>
      双栏对照与差异高亮<br>
      <a href="https://raw.githubusercontent.com/Shimmersss/framebay/main/templates/compare.json">↓ 下载 JSON</a>
    </td>
    <td width="25%" valign="top">
      <a href="docs/images/duo-lesson.gif"><img src="docs/images/duo-lesson.gif" width="100%" alt="双人教学，对话气泡左右交替，上方板书依次展示复习步骤"></a><br>
      <sub>9:16 · 4 镜 · 18 秒</sub><br>
      <strong><a href="templates/duo-lesson.json">双人教学</a></strong><br>
      轮流问答与同步板书<br>
      <a href="https://raw.githubusercontent.com/Shimmersss/framebay/main/templates/duo-lesson.json">↓ 下载 JSON</a>
    </td>
  </tr>
</table>

<sub>点模板动图可放大。点做题王的片段可获取完整成片，含 AI 辅助插画和合成语音。也可查看<a href="docs/images/teaching.webp">竖屏模板静态对照图</a>。</sub>

> [!IMPORTANT]
> 工作站只保存一个当前工程。**打开 JSON 或载入模板会替换当前工程并自动保存。** 先点左上角的工程名，选择「下载工程 JSON」备份，另行保留素材。然后在同一菜单选择「打开工程 JSON」。

五份工程都含字幕和旁白文案，空素材库也能打开。已安装工作站也可直接点「代码动效模板」。三套[竖屏教学模板](docs/teaching.md)支持先换稿、看预览，再载入时间线。体验双人教学时，如果还没有立绘，请用「打开工程 JSON」载入下载的无声示例。要从模板菜单生成双人配音，请先[配置立绘与音色](docs/duo-lesson.md)。

## 工作站功能

| 任务 | 用法 |
| --- | --- |
| [时间线剪辑](docs/guide.md#日常使用) | 导入图片、动图和视频，调整入点、时长、画面效果，混合原声、旁白和循环配乐。 |
| [贴图对话](docs/guide.md#贴图对话) | 逐句切换左右角色、气泡和贴图，也能在教学镜头里让表情跟着字幕变。 |
| [本地配音](tts/README.md) | 基础安装提供超文和小雅。可选装 Qwen3-TTS、IndexTTS 等引擎，按句试听和重新生成。 |
| [画幅与导出](docs/guide.md#格式与限制) | 支持 16:9、9:16 和 1:1，720p 到 4K，24、30 或 60 fps。单个工程最多 60 镜、10 分钟。 |
| [代码片头](examples/signal/README.md) | 用 HyperFrames 制作独立的 5 秒「信号之间」片头或 [14 秒徽标动效](examples/crest/README.md)，再导入工作站。 |
| [自动化](docs/guide.md#用-ai-工具操作) | 通过 [HTTP](API.md) 或 [MCP](mcp/README.md) 读取模板、创建分镜、合成配音、查询导出任务。 |

<details>
<summary><strong>查看可选音色和使用条件</strong></summary>

| 音色 | 用法 |
| --- | --- |
| 热门配音（`mambo_clear`） | 录屏曼波 · 清亮快讲，Qwen3 Base 1.7B 固定参考。需单独部署本地音频和转写。 |
| 热门配音（`mambo_zh`） | 曼波中文解说，独立 GPT-SoVITS v2 环境。声音商用授权未确认。 |
| 原创二次元（`original_01` 至 `original_07`） | 樱桃、白露、星璃、月见、初雪、铃音、夜岚。由 Qwen3 Base 读取本地固定样音与转写。 |
| 原神角色（`spark_paimon`、`spark_furina`） | Spark-TTS 独立中文权重。角色声音商用授权未确认。 |
| 原神角色（`genshin_00` 至 `genshin_52`） | GenshinVoice VITS，按角色直接生成。角色声音商用授权未确认。 |
| Piper 超文（默认 `chaowen`）、小雅（`xiao_ya`） | 自然风格，沿用旧工程和配音。 |
| Qwen3 1.7B CustomVoice 8-bit（`qwen3_narrator`） | 固定中文女声 Serena，选自然、温暖或有张力。0.6B 已移出目录，不会回退。 |
| Qwen3 1.7B Base 8-bit（`qwen3_clone`） | 选择参考音频并填写原声的逐字转写，使用自然风格。 |
| IndexTTS 2.0 Standard GPT 8-bit（`indextts_narrator`） | 默认使用本地自生成 Piper 超文，也可选择参考音频。无需转写，支持三种风格。 |

仅使用自有或已获授权的声音。模型、预设样音及立绘需单独准备。查看[本地配音与就绪检查](docs/guide.md#本地配音与就绪检查)。

</details>

## 参与项目

遇到问题或想提新模板，欢迎[提交 Issue](https://github.com/Shimmersss/framebay/issues/new)。请附上模板名、复现步骤和预期画面，尽量用示例文案重现，隐去本机路径、素材名和私人台词。

修改模板后，按[模板维护说明](templates/README.md)同步 JSON，再运行 `node --test tests/templates.mjs tests/template-ui.mjs tests/teaching.mjs tests/lesson.mjs`。完整测试方法见[使用手册](docs/guide.md#离线测试与服务检查)。

- **本地数据**　服务只监听 `127.0.0.1`。`data/` 中的工程、素材、模型和导出文件不入库。连接 AI 客户端前请阅读[隐私说明](PRIVACY.md)。
- **许可**　仓库尚未指定项目许可证。第三方软件、模型、角色和声音各有使用条件，详见[依赖与授权说明](docs/guide.md#项目与第三方资源)。

---

[更新记录](WORKLOG.md) · [代码结构](docs/guide.md#代码结构) · [协作规则](AGENTS.md) · 首页布局参考 [Wan2.1](https://github.com/Wan-Video/Wan2.1) 和 [Best-README-Template](https://github.com/othneildrew/Best-README-Template)
