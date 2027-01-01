---
name: framebay-video
description: 在 FrameBay 项目中按用户交互请求，用阿里云 Token Plan 的 HappyWan、Wan 3.0 或 HappyHorse 1.1 生成文生视频、首帧图生视频、首尾帧或多图动作参考镜头，按需用 OpenAI 官方图像 API 制作动作原画，或用任务 ID 续查下载。用于千问生视频和为剪辑补镜头。
---

在项目根目录运行。遵守 AGENTS.md。仅供本人在智能体中交互使用，勿接入后端、定时运行或批量提交。

1. 仅取用户明确允许发送的独立画面描述。不要读取工程台词拼接提示词，图生视频只发送用户明确授权用于该任务的画面，先确认画面内容和范围，不上传其他素材、脚本或音频。默认用万相 3.0（wan3.0-video）多图动作参考和原生现场声。按项目或用户要求确定时长和画幅，未指定时用 5 秒、720P、16:9。在提示中列明动作声，默认排除配乐和对白。HappyWan 和 Wan 3.0 默认开启原声，需要无声时加 --no-audio。HappyHorse 按模型默认音频处理。不要自动切换计费渠道或模型。

   有分镜时先核对相邻镜头的方向、视线和动作落点，优先复用已有成片及原画。按起势、过渡、发力、收势的动作顺序逐张传 --reference，复杂动作通常用 5 到 6 张。获准补图时只补缺失的关键姿势。单图、锁首尾帧或纯文字需求按下表处理。连续镜头先按原时间线本地试剪，复核动作和音效再决定是否需要补拍，未经授权不要重抽。
2. 仅预览时直接运行 generate，无需密钥。正式提交或续查前用 check 检查本机配置。缺密钥时请用户双击项目内的「配置生视频.command」，不要在对话中索取密钥或显示密钥文件。预览只在本地构造请求，用标准输入安全传入提示词，避免 shell 插值。

   ```sh
   tool=.agents/skills/framebay-video/scripts/video.py
   python3 -IB "$tool" check
   python3 -IB "$tool" generate --reference "起势.jpg" --reference "蹬地.jpg" --reference "落地.jpg" <<'FRAMEBAY_PROMPT'
   图1屈膝，图2蹬地越过台阶，图3落地缓冲。单个连续镜头。只听见同步的脚步和衣料声，无配乐、无对白。
   FRAMEBAY_PROMPT
   ```

   选择模式时使用以下参数。各路径单独引用。先预览画幅、图片数量和用途，预览不消耗额度。

   | 输入 | generate 参数 | 模型 |
   | --- | --- | --- |
   | 文字 | --ratio 16:9（可选 9:16 或 1:1） | happywan、wan3.0-video、happyhorse-1.1-t2v |
   | 一张首帧 | --first-frame "首帧.jpg"（省略 --ratio） | happywan、wan3.0-video、happyhorse-1.1-i2v |
   | 首尾帧 | --first-frame "起势.jpg" --last-frame "结束.png" | happywan、wan3.0-video |
   | 动作参考 | --reference "起势.jpg" --reference "中段.png" --ratio 16:9 | happywan、wan3.0-video |
   | 多图主体参考 | --reference "人物.png" --reference "环境.jpg" --ratio 16:9 | happyhorse-1.1-r2v |

   每张图重复一次 --reference。HappyWan 最多 50 张，Wan 3.0 最多 10 张，按图1、图2等写明姿势和动作时段。HappyHorse R2V 最多 9 张，短边至少 400 像素，在提示中用 [Image 1]、[Image 2] 等指定主体。参考图不会锁定起始画面和指定帧，禁止与首尾帧混传。多模型比较使用同一原图、动作描述、时长、清晰度。留意各自的帧率和音频，检查音轨是否可听、是否混入人声或音乐。比较时每次只播放一路原声，保留单片声音。比较动作时看人物相对背景的位移、关节变化、道具连续性和动作停顿。

3. 只有用户已授权向阿里云发送该描述并使用套餐额度生成此镜头时，才在 generate 参数中加入 --submit，提交一次。仅咨询、接入或预览时不提交。用 --model 指定上表中的模型。记录返回的任务 ID。中断时用 python3 -IB "$tool" resume 任务ID 查询原任务，通常需在 24 小时内完成。无 ID 的异常先核对平台记录，勿自动重提。
4. 返回已校验的 MP4 路径、尺寸和时长。提示用户在工作站素材库点「导入最新生成视频」，再点击素材应用到普通镜头。多条结果时可通过「导入」选定文件。不要替换现有工程、启动工作站或提交渲染。

## 可选的动作原画

仅在用户授权使用官方图像 API 和指定素材时，运行项目脚本。优先复用 ~/.config/framebay/image-env 下的 Python 环境，否则当前解释器需有 openai 包。遵循 imagegen 技能，脚本调用其原装 CLI。先预览，再加 --submit 正式生成。重复 --image 加入多个参考，不传图片为文生图。输出使用 data/ 中不存在的 PNG 路径。

```sh
python3 -IB .agents/skills/framebay-video/scripts/image.py --image "首帧.jpg" --image "中段.png" --prompt-file "收势说明.txt" --out "data/收势.png"
```

正式稿采用项目 .env 的 OPENAI_IMAGE_MODEL，仅在明确需要草稿时用 --draft 选择 OPENAI_IMAGE_DRAFT_MODEL。缺配置或请求失败时不自动改模型。不要将 OpenAI 与 Token Plan 密钥混用。
