import { courses, diagrams, visualNames, terms } from './teaching.js'
import { validate } from './project.js'

export function readTemplates(payload, assets) {
  if (!Array.isArray(payload?.templates)) throw Error('工程模板列表格式错误')
  return payload.templates.map((entry) => {
    if (
      typeof entry?.id !== 'string' ||
      !entry.id.trim() ||
      typeof entry.name !== 'string' ||
      !entry.name.trim() ||
      typeof entry.description !== 'string'
    )
      throw Error('工程模板信息格式错误')
    return {
      id: entry.id,
      name: entry.name,
      description: entry.description,
      project: validate(entry.project, assets),
    }
  })
}

export function courseScript(project) {
  return project.scenes
    .map((s) => [s.title, s.narration, s.teach.notes, visualNames[s.teach.visual]].join('｜'))
    .join('\n')
}

export function courseDraft(kind, name, script) {
  if (!Object.hasOwn(courses, kind) || typeof script !== 'string' || script.length > 12000)
    throw Error('请检查教学模板和文案长度')
  const lines = script
    .trim()
    .split(/\r?\n/)
    .filter((s) => s.trim())
  if (!lines.length || lines.length > 60) throw Error('请提供 1 至 60 行教学内容')
  const scenes = lines.map((line, i) => {
    const fields = line.split(/[｜|]/).map((x) => x.trim())
    const [heading, speech = heading, hints = '', mode = ''] = fields
    try {
      if (!speech || fields.length > 4 || speech.length > 200)
        throw Error('请填写 1–200 字的解说，每行最多四栏')
      const title =
        fields.length === 1 ? (speech.split(/[。！？；，]/)[0] || speech).slice(0, 16) : heading
      let notes = hints || speech
      let visual = mode
        ? diagrams[kind].find((v) => v === mode || visualNames[v] === mode)
        : diagrams[kind][0]
      if (!mode && !hints) {
        const parts = speech
          .split(/[。；！？]/)
          .map((x) => x.trim())
          .filter(Boolean)
        if (kind === 'compare') {
          const pair = speech.split(/(?:；|→|，改成|，换成)/)
          if (pair.length !== 2)
            throw Error('请用「；」隔开两种做法，或在第三栏填写「做法甲 / 做法乙」')
          notes = pair.join(' / ')
        } else if (kind === 'blackboard') {
          notes = parts.slice(0, 3).join(' / ') || speech
          if (terms(notes).length === 1 && /[？?]/.test(speech)) {
            notes = title + ' / ？'
            visual = 'blank'
          }
        }
      }
      return validate(
        {
          name: '预览',
          ratio: '9:16',
          scenes: [
            {
              title,
              caption: speech,
              narration: speech,
              teach: { kind, visual, notes },
              duration: Math.max(2.4, Math.ceil((speech.length / 4.8) * 10) / 10),
            },
          ],
        },
        new Map(),
      ).scenes[0]
    } catch (e) {
      throw Error('第 ' + (i + 1) + ' 行：' + e.message)
    }
  })
  return validate({ name: name.trim() || courses[kind], ratio: '9:16', scenes }, new Map())
}
