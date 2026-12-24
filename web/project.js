export const ratios = ['16:9', '9:16', '1:1']
// Pixels on the short side of the frame.
export const resolutions = { '720p': 720, '1080p': 1080, '4k': 2160 }
export const frameRates = [24, 30, 60]
export function frameSize(ratio, resolution) {
  const sides = ratio.split(':').map(Number)
  const unit = resolutions[resolution] / Math.min(...sides)
  return sides.map((n) => n * unit)
}
export const styles = { dune: '暮色沙丘', orbit: '环形轨道', wave: '潮汐频谱' }
export const effects = {
  none: '原画',
  fade: '淡入淡出',
  zoom: '推进',
  mono: '黑白',
  warm: '暖调',
}
export const scene = (patch = {}) => ({
  title: '',
  caption: '',
  style: 'dune',
  duration: 4,
  start: 0,
  effect: 'none',
  asset: '',
  volume: 1,
  narration: '',
  audio: '',
  ...patch,
})
export const demo = {
  name: '远方的回声',
  ratio: '16:9',
  music: '',
  musicVolume: 0.18,
  scenes: [
    scene({
      title: '风起沙丘',
      caption: '在暮色里，追寻风的足迹',
      narration: '在暮色里，追寻风的足迹。',
      duration: 4,
      effect: 'zoom',
    }),
    scene({
      title: '听见潮汐',
      caption: '海面有了自己的呼吸',
      narration: '海面有了自己的呼吸。',
      style: 'wave',
      duration: 3.5,
      effect: 'fade',
    }),
    scene({
      title: '飞向星环',
      caption: '每一次出发，都有回声',
      narration: '每一次出发，都有回声。',
      style: 'orbit',
      duration: 4.5,
      effect: 'zoom',
    }),
  ],
}
export function check(test, msg) {
  if (!test) throw Error(msg)
}
export function str(v, max = 200) {
  check(
    typeof v === 'string' && v.length <= max,
    '文字格式错误或超过 ' + max + ' 字',
  )
  return v
}
export function num(n, low, high) {
  check(
    Number.isFinite(n) && n >= low && n <= high,
    '数字应在 ' + low + ' 至 ' + high + ' 之间',
  )
  return n
}
export function validate(p, assets) {
  check(
    p &&
      str(p.name, 80).trim() &&
      ratios.includes(p.ratio),
    '请检查工程名与比例',
  )
  // Projects saved before these options existed use the defaults.
  const { resolution = '1080p', fps = 30 } = p
  check(
    typeof resolution === 'string' && Object.hasOwn(resolutions, resolution),
    '清晰度须为 720p、1080p 或 4k',
  )
  check(frameRates.includes(fps), '帧率须为 24、30 或 60')
  check(
    Array.isArray(p.scenes) && p.scenes.length && p.scenes.length <= 60,
    '需要 1 至 60 个镜头',
  )
  const ref = (id, audio) => {
    if (id === '') return ''
    const a = assets.get(id)
    check(a && (a.kind === 'audio') === audio, '素材不存在或类型不符')
    return id
  }
  check(p.chatSubtitles === undefined || typeof p.chatSubtitles === 'boolean', '对话字幕开关格式错误')
  const scenes = p.scenes.map((raw) => {
    check(raw && typeof raw === 'object' && !Array.isArray(raw), '镜头格式错误')
    const s = scene(raw)
    check(
      Object.hasOwn(styles, str(s.style)) &&
        Object.hasOwn(effects, str(s.effect)),
      '未知风格或效果',
    )
    const asset = ref(s.asset, false),
      a = assets.get(asset)
    if (s.chat !== undefined) {
      check(['left', 'right'].includes(s.chat), '对话位置须为 left 或 right')
      check(!asset || a.kind === 'image', '对话贴图只能选择图片')
    }
    let lesson
    if (s.lesson !== undefined) {
      check(s.chat && p.ratio === '9:16' && s.lesson && typeof s.lesson === 'object' &&
        !Array.isArray(s.lesson), '双人教学仅支持竖屏对话镜头')
      const partner = ref(s.lesson.partner ?? '', false)
      check(!partner || assets.get(partner).kind === 'image', '对方立绘必须为图片')
      lesson = { partner, board: str(s.lesson.board ?? '', 48) }
    }
    if (a?.kind === 'video')
      check(s.start + s.duration <= a.duration + 0.041, '截取范围超过视频长度')
    const audio = ref(s.audio, true)
    if (audio)
      check(
        assets.get(audio).duration <= s.duration + 0.041,
        '配音过长，请延长镜头',
      )
    return {
      ...(lesson ? { lesson } : {}),
      ...(s.chat ? { chat: s.chat } : {}),
      asset,
      audio,
      title: str(s.title, 80),
      caption: str(s.caption),
      style: s.style,
      effect: s.effect,
      narration: str(s.narration, 300),
      duration: num(s.duration, 0.5, 60),
      start: num(s.start, 0, 86400),
      volume: num(s.volume, 0, 1),
    }
  })
  check(scenes.reduce((n, s) => n + s.duration, 0) <= 600, '工程最长 10 分钟')
  return {
    ...(p.chatSubtitles === undefined ? {} : {chatSubtitles: p.chatSubtitles}),
    name: p.name,
    ratio: p.ratio,
    resolution,
    fps,
    scenes,
    music: ref(p.music ?? '', true),
    musicVolume: num(p.musicVolume ?? 0.18, 0, 1),
  }
}
export function previousChat(scenes, i) {
  return scenes[i]?.chat && scenes[i - 1]?.chat ? scenes[i - 1] : null
}
// Retain one extra row while it slides off the top.
export function chatFrame(p, i, assets) {
  const s = p.scenes[i]
  if (!s.chat) return null
  if (s.lesson) {
    const audio = assets.get(s.audio)
    const previous = p.scenes[i-1]?.lesson ? p.scenes[i-1] : null
    const seconds = Math.min(s.duration, audio?.duration ?? Infinity)
    const starts = [0]
    for (const item of p.scenes) starts.push(starts.at(-1) + item.duration)
    // Authored board text belongs to the local recording, never to the catalog.
    const copy = assets.get(p.scenes[0].audio)?.lessonCopy
    const original = Array.isArray(copy?.titles) && copy.titles.length === 7 &&
      Array.isArray(copy.rules) && copy.rules.length === 3 && p.scenes.length === 14 && p.scenes.every((item,j) => {
      const clip = assets.get(item.audio)
      return item.lesson && !item.lesson.board && clip?.lessonIndex === j &&
        item.caption === clip.voiceText && item.narration === item.caption
    })
    return {history: previous ? [previous] : [], name:p.name, seconds,
      subtitles: p.chatSubtitles === true,
      lesson: { index:i, starts, original, copy:original ? copy : undefined, levels:audio?.levels || [] } }
  }
  const history = []
  for (let j = i; history.length < 3 && previousChat(p.scenes, j); j--)
    history.unshift(p.scenes[j - 1])
  return { history, name: p.name, subtitles: p.chatSubtitles !== false,
    seconds: Math.min(s.duration, assets.get(s.audio)?.duration ?? Infinity) }
}
export function replyScene(scenes, i) {
  const chat = scenes[i].chat === 'left' ? 'right' : 'left'
  const item = scenes[i]
  if (item.lesson) return scene({ chat, title:chat === 'left' ? '派蒙' : '芙宁娜',
    asset:item.lesson.partner, lesson:{partner:item.asset, board:''} })
  for (let j = i - 1; j >= 0 && scenes[j].chat; j--) {
    const { title, asset } = scenes[j]
    if (scenes[j].chat === chat) return scene({ chat, title, asset })
  }
  return scene({ chat })
}
export function attach(s, a) {
  s.audio = a?.id || ''
  if (a) s.duration = Math.max(s.duration, Math.ceil(a.duration * 100) / 100)
}
export function fitVoiceBatch(p, generated, assets) {
  let scenes = p.scenes
  const skipped = []
  for (const { j, audio } of generated) {
    const candidate = scenes.slice()
    candidate[j] = { ...scenes[j] }
    attach(candidate[j], audio)
    try {
      validate({ ...p, scenes: candidate }, assets)
      scenes = candidate
    } catch (e) {
      skipped.push({ j, reason: e.message })
    }
  }
  return { scenes, skipped }
}
export function story({ text, style, ratio = '16:9' }) {
  const lines = str(text, 4800)
    .trim()
    .split(/\n+|(?<=[。！？!?])/)
    .map((x) => x.trim())
    .filter(Boolean)
  check(lines.length && lines.length <= 60, '请提供 1 至 60 句文案')
  return validate(
    {
      name: lines[0].split(/[|｜]/)[0].trim().slice(0, 18) || '新分镜',
      ratio,
      scenes: lines.map((v, i) => {
        check(v.length <= 200, '单句最多 200 字，请换行分段')
        const [title, ...rest] = v.split(/[|｜]/).map((part) => part.trim())
        return scene({
          title: rest.length
            ? title
            : v.length > 16
              ? ''
              : v.replace(/[。！？!?]$/, ''),
          caption: rest.length ? rest.join(' ') : v.length > 16 ? v : '',
          narration: rest.length ? rest.join(' ') : v,
          style: style ?? Object.keys(styles)[i % 3],
          effect: i % 2 ? 'fade' : 'zoom',
          duration: Math.max(3, Math.ceil(v.length / 3.6)),
        })
      }),
    },
    new Map(),
  )
}

export function chatImageIds(s, chat) {
  if (!chat) return []
  if (!s.lesson) return chat.history.map(item => item.asset)
  const prev = chat.history[0]
  return [s.lesson.partner, prev?.asset, prev?.lesson?.partner]
}
