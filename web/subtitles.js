// One caption per short clause. Audio boundaries come from the actual clip.
// Within one clip, allocate time by character count (no speech recognition).
export function cuesFor(s, seconds) {
  const source = (s.chat ? s.narration.trim() || s.caption : s.caption || s.narration).trim()
  if (!source || seconds <= 0) return []
  if (s.teach?.cuts) {
    const times=[0, ...s.teach.cuts, seconds]
    return s.caption.split('\n').map((text,i)=>({text,start:times[i],end:Math.min(times[i+1],seconds)}))
      .filter(cue=>cue.end>cue.start)
  }
  const parts = []
  for (const line of source.split(/\n+/)) {
    let buffer = ''
    for (const chunk of line.split(/(?<=[，。！？；,.!?])/u)) {
      if (buffer && Array.from(buffer + chunk).length > 17) {
        parts.push(buffer)
        buffer = ''
      }
      buffer += chunk
    }
    if (buffer.trim()) parts.push(buffer)
  }
  const pieces = parts.flatMap((p) => p.match(/.{1,20}/gu) || []).map(x => x.trim()).filter(Boolean)
  const weight = pieces.reduce((n, p) => n + p.length, 0)
  let count = 0
  return pieces.map(text => {
    const start = seconds * count / weight
    count += text.length
    return { start, end: seconds * count / weight, text }
  })
}

export function subtitleNodes(p, assets) {
  const nodes = []
  const frames = t => Math.round(t * p.fps) / p.fps
  let time = 0
  for (const s of p.scenes) {
    const start = frames(time)
    time += s.duration
    const length = Math.min(frames(time) - start, assets.get(s.audio)?.duration ?? Infinity)
    for (const cue of cuesFor(s, length)) {
      const ms = t => Math.round(1000 * (start + t))
      nodes.push({ type: 'cue', data: { start: ms(cue.start), end: ms(cue.end), text: cue.text } })
    }
  }
  return nodes
}
