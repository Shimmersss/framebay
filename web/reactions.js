import { cuesFor } from './subtitles.js'

// A blank slot keeps the preceding reaction playing across subtitle boundaries.
export function reactionAt(scene, seconds, t) {
  const cues = cuesFor(scene, seconds)
  const cue = Math.max(0, cues.findLastIndex(c => c.start <= t))
  const ids = scene.teach?.reactions ?? []
  let slot = Math.min(cue, ids.length - 1)
  while (slot >= 0 && !ids[slot]) slot--
  const start = cues[slot]?.start ?? 0
  return { slot, cue, start, elapsed: Math.max(0, t - start), line: cues[cue] }
}

export function reactionPanel(g, s, t, context, stickers, lines) {
  const { slot, line, elapsed } = reactionAt(s, context.seconds, t)
  if (slot < 0) return false
  const img = stickers?.[slot]
  const ink = '#112851', blue = '#1957e9', yellow = '#ffe36a'
  const card = (x,y,w,h,r,color,border) => {
    g.beginPath()
    g.roundRect(x,y,w,h,r)
    g.fillStyle = color
    g.fill()
    if (border) { g.strokeStyle = border; g.lineWidth = 3; g.stroke() }
  }
  const term = line && line.end > t ? line.text.replace(/[，。]$/u,'') : ''
  const loud = /[！？!?]$/u.test(term)
  const q = Math.min(1, elapsed / .27)
  const z = 1 + 1.05 * (q - 1) ** 3 + .78 * (q - 1) ** 2
  g.save()
  g.translate(128, 1078 + (1-q)*16)
  g.rotate(-.045 + (1-q)*.12)
  g.scale(z,z)
  card(-91,-83,182,180,32,ink)
  card(-91,-90,182,180,32,'#fff',ink)
  if (img) {
    const w=img.naturalWidth ?? img.width, h=img.naturalHeight ?? img.height
    if (w && h) {
      g.save()
      g.beginPath()
      g.roundRect(-85,-84,170,168,27)
      g.clip()
      const scale = Math.min(174/w, 174/h)
      g.drawImage(img,-w*scale/2,-h*scale/2,w*scale,h*scale)
      g.restore()
    }
  }
  g.restore()
  if (term) {
    const k = Math.min(1, (t-line.start+.04)/.17)
    g.save()
    g.translate(445,1074 + 14*(1-k)**2)
    g.scale(.94+.06*k, .94+.06*k)
    card(-204,-68,408,150,28,ink)
    card(-204,-75,408,150,28,loud?yellow:'#fff',ink)
    g.fillStyle=loud?yellow:'#fff'
    g.strokeStyle=ink
    g.lineWidth=3
    g.beginPath()
    g.moveTo(-202,-12);g.lineTo(-222,4);g.lineTo(-202,16)
    g.stroke();g.fill()
    lines(term,0,1,term.length<=8?44:40,372,ink,2,800)
    g.restore()
  }
  g.save()
  g.fillStyle=blue
  g.font='600 20px "PingFang SC",sans-serif'
  g.textAlign='left'
  g.textBaseline='middle'
  g.fillText(context.speaker || 'AI 合成旁白',244,1183,390)
  g.restore()
  return true
}

export function gifIndex(delays, time) {
  const period = delays.reduce((a,b)=>a+b,0)
  let ms = Math.floor(Math.max(0,time)*1000+1e-6) % period
  for (let i=0;i<delays.length;i++) {
    if (ms < delays[i]) return i
    ms -= delays[i]
  }
  return 0
}
