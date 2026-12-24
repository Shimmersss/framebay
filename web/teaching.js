export const courses = {
  blackboard: '动态黑板',
  walkthrough: '实战操作',
  compare: 'AI 对比实验',
}
export const visualNames = {
  steps: '步骤卡',
  blank: '互动填空',
  loop: '循环流程',
  tokens: '片段拆分',
  vectors: '向量映射',
  attention: '注意力连线',
  bars: '概率条形图',
  append: '逐段生成',
  source: '引用核查',
  check: '概念辨析',
  derive: '公式推导',
  focus: '操作聚焦',
  diff: '双栏对比',
}
export const diagrams = {
  blackboard: [
    'steps',
    'blank',
    'loop',
    'tokens',
    'vectors',
    'attention',
    'bars',
    'append',
    'source',
    'check',
    'derive',
  ],
  walkthrough: ['focus', 'steps'],
  compare: ['diff', 'steps'],
}
export function terms(notes) {
  return notes
    .split(/\s+\/\s+|\n|→/u)
    .map((x) => x.trim())
    .filter(Boolean)
}
export function chart(notes) {
  const parts = terms(notes)
  const labels = parts.map((x) => /^(.+?)\s+(\d+(?:\.\d+)?)%?$/.exec(x))
  const context = labels[0] ? '' : parts.shift()
  const rows = labels.slice(context ? 1 : 0).map((m) => m && { name: m[1], value: +m[2] })
  if (
    rows.length < 2 ||
    rows.length > 4 ||
    !rows.every((r) => r && r.value <= 100) ||
    Math.abs(rows.reduce((sum, r) => sum + r.value, 0) - 100) > 0.001
  )
    throw Error('概率图需要 2 至 4 项，合计 100，例如「晴 70 / 雨 30」')
  return { context, rows }
}
export function teaching(input) {
  if (
    !input ||
    typeof input.kind !== 'string' ||
    !Object.hasOwn(courses, input.kind) ||
    !diagrams[input.kind].includes(input.visual)
  )
    throw Error('请选择有效的教学模板和图示')
  const { kind, visual, notes } = input
  if (typeof notes !== 'string' || !notes.trim() || notes.length > 240)
    throw Error('请填写图示内容，最多 240 字')
  const values = terms(notes)
  const [min, max] = {
    steps: [1, 4],
    blank: [2, 3],
    loop: [2, 4],
    tokens: [2, 8],
    vectors: [1, 3],
    attention: [2, 8],
    bars: [2, 5],
    append: [2, 6],
    source: [1, 4],
    check: [2, 2],
    derive: [1, 4],
    focus: [1, 3],
    diff: [2, 2],
  }[visual]
  if (values.length < min || values.length > max)
    throw Error(
      visualNames[visual] +
        '需要 ' +
        (min === max ? min : min + ' 至 ' + max) +
        ' 项，用「 / 」分隔',
    )
  if (visual === 'bars') chart(notes)
  const result = { kind, visual, notes }
  if (visual === 'focus') {
    for (const key of ['x', 'y']) {
      const value = input[key] === undefined ? 50 : input[key]
      if (!Number.isFinite(value) || value < 0 || value > 100) throw Error('聚焦坐标须为 0 至 100')
      result[key] = value
    }
  }
  return result
}
