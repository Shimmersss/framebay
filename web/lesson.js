import { scene, validate, check, str } from './project.js'

export const lessonId = 'duo-lesson'
export const speakers = {
  left: { name: '派蒙', voice: 'spark_paimon' },
  right: { name: '芙宁娜', voice: 'spark_furina' },
}
export function episodeName(assets) {
  const copy = [...assets.values()].find((a) => a.lessonIndex === 0)?.lessonCopy
  return copy?.series && copy.titles?.[0] ? copy.series + ' · ' + copy.titles[0] : '双人教学'
}
const originalCast = [
  ['P4', 'F1'],
  ['P4', 'F9'],
  ['P6', 'F9'],
  ['P6', 'F1'],
  ['P2', 'F10'],
  ['P2', 'F10'],
  ['P5', 'F3'],
  ['P5', 'F8'],
  ['P4', 'F8'],
  ['P1', 'F1'],
  ['P3', 'F1'],
  ['P6', 'F5'],
  ['P7', 'F5'],
  ['P2', 'F9'],
]

export function lessonScript(scenes) {
  return scenes
    .map(
      (s) =>
        speakers[s.chat].name + '：' + s.caption + (s.lesson.board ? '｜' + s.lesson.board : ''),
    )
    .join('\n')
}
export function firstEpisode(assets) {
  const lines = [...assets.values()]
    .filter((a) => Number.isInteger(a.lessonIndex))
    .sort((a, b) => a.lessonIndex - b.lessonIndex)
  if (lines.length !== originalCast.length) return ''
  return lines
    .map((a) => (a.voiceId === speakers.left.voice ? '派蒙' : '芙宁娜') + '：' + a.voiceText)
    .join('\n')
}

// Prefer punctuation boundaries. Each chunk remains a separately editable message.
function chunks(text) {
  const letters = [...text],
    result = []
  while (letters.length > 26) {
    let n = 26
    while (n > 10 && !/[，。？！；、：,.!?;\s]/u.test(letters[n - 1])) n--
    if (n === 10) {
      n = 26
      if (/[，。！？；、,.!?]/.test(letters[n])) n--
    }
    result.push(letters.splice(0, n).join('').trim())
  }
  if (letters.length) result.push(letters.join('').trim())
  return result.filter(Boolean)
}
export function parseLesson(text, name = '') {
  const scenes = []
  let side = 'left'
  const script = str(text, 4800).trim()
  const prefix = /^(派蒙|芙宁娜|左|右|A|B)\s*[:：]\s*/i
  const rows =
    /[\n|｜]/.test(script) || prefix.test(script)
      ? script.split(/\r?\n/)
      : script.split(/(?<=[。？！?!])(?![。？！?!])/u)
  for (const [index, raw] of rows.entries()) {
    const line = raw.trim()
    if (!line) continue
    const speaker = prefix.exec(line)
    if (speaker) side = /^(派蒙|左|A)$/i.test(speaker[1]) ? 'left' : 'right'
    const parts = line.slice(speaker?.[0].length ?? 0).split(/[|｜]/)
    const [speech, board = ''] = parts.map((s) => s.trim())
    check(
      speech && parts.length <= 2 && !speech.includes('\0') && board.length <= 48,
      '请检查第 ' + (index + 1) + ' 行，台词不能为空，板书最多 48 字，最多使用一个分隔符',
    )
    for (const caption of chunks(speech)) {
      scenes.push(
        scene({
          chat: side,
          title: speakers[side].name,
          caption,
          narration: caption,
          lesson: { board, partner: '' },
          duration: Math.max(1.3, Math.ceil(caption.length / 4)),
        }),
      )
    }
    side = side === 'left' ? 'right' : 'left'
  }
  check(scenes.length && scenes.length <= 60, '拆分后需有 1 至 60 条消息，请缩短文案或分集制作')
  return validate(
    {
      name: name.trim() || scenes[0].caption.slice(0, 24),
      ratio: '9:16',
      chatSubtitles: false,
      scenes,
    },
    new Map(),
  )
}

function selectCast(s, i, previous) {
  const question = /[？?]|怎么|为什么/.test(s.caption)
  const success = /[!！]|懂了|答对|学会/.test(s.caption)
  const choices =
    s.chat === 'left'
      ? question
        ? ['P6', 'P5', 'P4']
        : success
          ? ['P2', 'P7', 'P1']
          : ['P4', 'P3', 'P1']
      : question
        ? ['F5', 'F3']
        : success
          ? ['F9', 'F10']
          : ['F1', 'F8', 'F10']
  const next = [...previous]
  const k = Number(s.chat === 'right')
  next[k] =
    choices[i % choices.length] === previous[k]
      ? choices[(i + 1) % choices.length]
      : choices[i % choices.length]
  return next
}

export function lessonDraft(text, name, assets) {
  const project = parseLesson(text, name)
  const original = lessonScript(project.scenes) === firstEpisode(assets)
  const poses = new Map(
    [...assets.values()].filter((a) => a.lessonPose).map((a) => [a.lessonPose, a.id]),
  )
  let pair = ['P4', 'F1']
  for (const [i, s] of project.scenes.entries()) {
    pair = original ? originalCast[i] : selectCast(s, i, pair)
    const k = Number(s.chat === 'right')
    s.asset = poses.get(pair[k])
    s.lesson.partner = poses.get(pair[1 - k])
    check(s.asset && s.lesson.partner, '本机缺少双人教学立绘包，请检查素材库')
  }
  if (original) {
    if (!name.trim()) project.name = episodeName(assets)
    project.music = [...assets.values()].find((a) => a.lessonBed)?.id || ''
    project.musicVolume = 0.15
  }
  return validate(project, assets)
}

// Work in voice groups to avoid reloading models between every line.
// Register clips immediately for retry, but only replace the timeline on success.
export async function voiceLesson(
  draft,
  assets,
  synthesize,
  progress = () => {},
  cancelled = () => false,
) {
  const p = structuredClone(draft)
  const cache = new Map()
  for (const a of assets.values()) {
    if (a.kind === 'audio' && a.voiceText && a.style === 'neutral')
      cache.set(a.voiceId + '\n' + a.voiceText, a)
  }
  let count = 0
  const original = firstEpisode(assets) === lessonScript(p.scenes)
  if (original)
    for (const a of assets.values()) {
      if (Number.isInteger(a.lessonIndex)) cache.set(a.voiceId + '\n' + a.voiceText, a)
    }
  for (const [side, { name, voice }] of Object.entries(speakers)) {
    for (const [i, s] of p.scenes.entries()) {
      if (s.chat !== side) continue
      if (cancelled()) throw Error('已停止生成')
      const key = voice + '\n' + s.narration
      let a = cache.get(key)
      progress({ name, index: i, count, total: p.scenes.length, cached: !!a })
      try {
        if (!a) {
          a = await synthesize({ text: s.narration, voice, style: 'neutral', speed: 1 })
          check(a.kind === 'audio' && a.voiceId === voice && a.id, '配音音色不匹配')
          assets.set(a.id, a)
          cache.set(key, a)
        }
        s.audio = a.id
        const pause = original
          ? i === 11
            ? 0.95
            : 0.19
          : /[？?]$/.test(s.caption)
            ? 0.48
            : i === p.scenes.length - 1
              ? 0.65
              : 0.21
        s.duration = Math.max(0.5, Math.round((a.duration + pause) * 1000) / 1000)
        check(s.duration <= 60, '配音超过一分钟，请拆成短句')
      } catch (e) {
        throw Error('第 ' + (i + 1) + ' 句（' + name + '）' + e.message)
      }
      count++
    }
  }
  if (cancelled()) throw Error('已停止生成')
  return validate(p, assets)
}
