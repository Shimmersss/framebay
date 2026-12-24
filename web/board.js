const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-CN', { granularity: 'word' }) : null
// Pure, local rules. Only use the author's words on the board.
function wrap(text, width) {
  const chars = [...text.trim()],
    lines = []
  while (chars.length > width) {
    const target = Math.ceil(chars.length / Math.ceil(chars.length / width))
    let cut = Math.min(width, target + 2)
    while (cut > target * 0.65 && !/[，。？！、；：,.!?\s]/u.test(chars[cut - 1])) cut--
    if (cut <= target * 0.65) cut = target
    if (/^[，。！？、；：,.!?]$/u.test(chars[cut])) cut++
    lines.push(chars.splice(0, cut).join('').trim())
  }
  if (chars.length) lines.push(chars.join('').trim())
  return lines.filter(Boolean)
}

export function boardFor(s, index, count) {
  const text = (s.lesson.board || s.caption || s.narration || '请输入台词').trim()
  const segments = text
    .split(/[，。；！？,;!?\n]+|\s*→\s*/u)
    .map((t) => t.trim())
    .filter(Boolean)
  const question = /[？?]|怎么|如何|为什么/.test(text)
  const example = /举例|比如|例如|假设|[=＝]/.test(text)
  const recap = !question && count > 1 && index === count - 1
  const type = question ? '提个问题' : example ? '举个例子' : recap ? '记住这一步' : '拆开来看'
  const focus = s.lesson.board
    ? text
    : text
        .replace(/^(那我|那就|原来|那你|我想知道|请问|你知道)/, '')
        .replace(/^(复习时|上课时|考试前)，/, '') || text
  if (
    !question &&
    !example &&
    segments.length >= 2 &&
    segments.length <= 3 &&
    segments.every((t) => [...t].length <= 17)
  )
    return { type, kind: 'steps', lines: segments }
  return {
    type,
    kind: question ? 'question' : example ? 'example' : 'note',
    lines: wrap(focus, 11),
  }
}

export function speechLines(raw) {
  const chars = [...raw]
  if (chars.length <= 13) return [raw]
  const mid = Math.ceil(chars.length / 2)
  let cut = mid
  for (let i = 0; i < 5; i++) {
    const split = [mid + i, mid - i].find(
      (n) => n >= chars.length - 14 && n <= 14 && /[，。！？；,!?]/u.test(chars[n - 1]),
    )
    if (split) {
      cut = split
      break
    }
  }
  // Keep word boundaries where two lines can stay balanced.
  if (cut === mid && segmenter) {
    const candidates = [...segmenter.segment(raw)]
      .map((token) => [...raw.slice(0, token.index)].length)
      .filter((n) => n >= Math.max(chars.length - 14, mid - 3) && n <= Math.min(14, mid + 3))
    cut = candidates.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || b - a)[0] || cut
  }
  if (/[，。！？；,!?]/u.test(chars[cut])) cut++
  return [chars.slice(0, cut).join(''), chars.slice(cut).join('')]
}
