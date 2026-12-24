import { diagram } from './diagrams.js'
import { classroom } from './classroom.js'
import { cuesFor } from './subtitles.js'
// All motion is evaluated at an absolute time so seeking and offline rendering agree.
const tau = Math.PI * 2,
  { sin, cos, PI } = Math
const fract = (x) => x - Math.floor(x),
  random = (i) => fract(sin(i * 293.51 + 71) * 41631.74)
function gradient(g, ...colors) {
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
  return g
}
function disc(c, x, y, r, color) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fill()
}
function glow(c, x, y, r, color) {
  disc(
    c,
    x,
    y,
    r,
    gradient(
      c.createRadialGradient(x, y, 0, x, y, r),
      color,
      color.slice(0, 7) + '00',
    ),
  )
}
let grain
function texture(c, w, h) {
  if (!grain) {
    grain = document.createElement('canvas')
    grain.width = grain.height = 180
    const g = grain.getContext('2d'),
      im = g.createImageData(180, 180)
    for (let i = 0; i < im.data.length; i += 4) {
      const n = random(i) * 255
      im.data.set([n, n, n, 15], i)
    }
    g.putImageData(im, 0, 0)
  }
  c.fillStyle = c.createPattern(grain, 'repeat')
  c.fillRect(0, 0, w, h)
}
function dune(c, w, h, t) {
  c.fillStyle = gradient(
    c.createLinearGradient(0, 0, 0, h * 0.68),
    '#493655',
    '#ab5863',
    '#ff8b55',
    '#ffd899',
  )
  c.fillRect(0, 0, w, h)
  const x = w * 0.709,
    y = h * 0.352 - t * 1.7
  glow(c, x, y, 320, '#ff9a46e6')
  disc(
    c,
    x,
    y,
    100,
    gradient(
      c.createLinearGradient(x, y - 100, x, y + 90),
      '#fffce1',
      '#ffdf87',
    ),
  )
  for (let i = 0; i < 60; i++) {
    const j = fract(random(i) + t * 0.006)
    c.fillStyle = '#ffe3a426'
    c.fillRect(
      j * w,
      random(i + 31) * h * 0.5,
      random(i - 38) * 136,
      0.4 + random(i + 66) * 2,
    )
  }
  const colors = [
    '#df7553',
    '#be5444',
    '#9d3736',
    '#72283b',
    '#451d31',
    '#24172c',
    '#171322',
  ]
  colors.forEach((col, k) => {
    const level = h * (0.49 + 0.061 * k)
    const curve = (u) =>
      level +
      sin(u * 6 + k * 3.2) * h * (0.04 + k * 0.009) +
      sin(u * 11.5 + 1.3 * k) * 21 +
      (k < 3
        ? sin(51 * u) * 6 +
          sin(130 * u) * 2 +
          cos(u * 289) * 1.9 +
          sin(u * 637) * 1.3
        : 0)
    c.beginPath()
    c.moveTo(0, h)
    for (let i = 0; i <= w + 2; i += 2)
      c.lineTo(i, curve((i + t * (k + 1) * 1.4) / w))
    c.lineTo(w, h)
    c.closePath()
    c.fillStyle = gradient(
      c.createLinearGradient(0, level - 50, 0, level + 136),
      col,
      colors[Math.min(6, k + 1)],
    )
    c.fill()
    if (k >= 2) {
      c.save()
      c.clip()
      const u = w * (k % 2 ? 0.75 : 0.28) - t * (k + 1) * 1.4
      c.fillStyle = gradient(
        c.createLinearGradient(u - 80, 0, u + 160, 220),
        '#ff9849ad',
        '#f9492810',
      )
      c.beginPath()
      c.moveTo(u, -10)
      c.bezierCurveTo(u - 36, level + 50, u + 100, level - 30, u + 350, h)
      c.lineTo(w, h)
      c.lineTo(w, 0)
      c.fill()
      c.restore()
    }
  })
  for (let i = 0; i < 7; i++) {
    const bx = w * (0.45 + random(i) * 0.16) + t * 10,
      by = h * (0.245 + random(i + 11) * 0.1) + sin(i + t) * 6,
      r = 2 + random(i * 4) * 6
    c.beginPath()
    c.moveTo(bx - r, by - r * 0.4)
    c.quadraticCurveTo(bx - r * 0.2, by - r * 0.36, bx, by + 2)
    c.quadraticCurveTo(bx + r * 0.3, by - 2, bx + r, by - r * 0.3)
    c.strokeStyle = '#482434'
    c.lineWidth = 1.7
    c.stroke()
  }
}
function orbit(c, w, h, t) {
  c.fillStyle = '#080c1e'
  c.fillRect(0, 0, w, h)
  const x = w * 0.69,
    y = h * 0.43,
    r = Math.min(w * 0.3, h * 0.32)
  glow(c, x, y, r * 2, '#257eccad')
  for (let i = 0; i < 480; i++)
    disc(
      c,
      fract(random(i) + t * 0.004) * w,
      random(i + 711) * h,
      random(i + 111) ** 4 * 1.6 + 0.3,
      '#d1eeffbd',
    )
  c.save()
  c.translate(x, y)
  c.rotate(-0.32 + 0.04 * sin(t * 0.6))
  function rings(side) {
    for (let i = 0; i < 62; i++) {
      const a = r * (1.18 + random(i) * 0.79)
      c.beginPath()
      c.ellipse(0, 0, a, a * 0.24, 0, side, side + PI)
      c.strokeStyle = i % 3 ? '#9adbff45' : '#ffdbad90'
      c.lineWidth = 0.3 + random(i) * 1.9
      c.stroke()
    }
  }
  const satellite = () =>
    disc(c, cos(t * 0.7) * r * 1.7, sin(t * 0.7) * r * 0.42, 7, '#fafafe')
  rings(PI)
  if (sin(t * 0.7) < 0) satellite()
  disc(
    c,
    0,
    0,
    r,
    gradient(
      c.createRadialGradient(
        -r * 0.67,
        -r * 0.7,
        1,
        -r * 0.57,
        -r * 0.72,
        r * 1.85,
      ),
      '#fff6d7',
      '#4694db',
      '#142552',
      '#060716',
      '#000',
    ),
  )
  rings(0)
  if (sin(t * 0.7) >= 0) satellite()
  c.restore()
}
function wave(c, w, h, t) {
  c.fillStyle = gradient(
    c.createLinearGradient(0, 0, w, h),
    '#100a2d',
    '#0c2261',
    '#34215e',
  )
  c.fillRect(0, 0, w, h)
  glow(c, w * 0.72, h * 0.4, 340, '#2585eb80')
  for (let i = 0; i < 114; i++) {
    c.beginPath()
    for (let x = 0; x <= w + 5; x += 5) {
      const u = x / w,
        q = i / 114
      c.lineTo(
        x,
        h *
          (0.49 +
            q * 0.4 +
            0.18 * sin(u * 6 + q * 3 + t * 0.8) +
            0.12 * cos(u * 9 - q * 2.6 + t) +
            0.1 * sin(u * 4 + t * 0.4)),
      )
    }
    c.strokeStyle =
      'hsla(' +
      (166 + i * 0.95) +
      ',92%,72%,' +
      (0.4 + 0.35 * sin(i * 0.23)) +
      ')'
    c.lineWidth = 1.5
    c.stroke()
  }
}
function lines(c, text = '', size, width, weight) {
  c.font = weight + ' ' + size + 'px "PingFang SC",sans-serif'
  const out = []
  let line = ''
  for (const ch of text) {
    if (ch === '\n') {
      out.push(line)
      line = ''
      continue
    }
    if (line && c.measureText(line + ch).width > width) {
      const chars = Array.from(line)
      let carry = ''
      if (
        chars.length > 1 &&
        (/[，。！？：、；》」）…]/.test(ch) || /[《「（]$/.test(line))
      )
        carry = chars.pop()
      out.push(chars.join(''))
      line = carry
    }
    if (ch !== '\n') line += ch
  }
  if (line) out.push(line)
  return out
}
// History is derived from the timeline. Seeking reconstructs the same scroll position.
function conversation(c, w, h, s, image, t, chat, stickers = []) {
  const portrait = h > w
  const visible = portrait ? 3 : 2
  const pad = w * 0.047
  const top = h * 0.115, step = h * 0.675 / visible
  const history = (chat?.history || []).slice(-visible)
  const progress = Math.min(1, Math.max(0, t / 0.25))
  const slide = 1 - Math.pow(1 - progress, 3)
  const scroll = history.length === visible ? slide : 0
  c.fillStyle = '#ededed'
  c.fillRect(0, 0, w, h)
  c.fillStyle = '#f7f7f7'
  c.fillRect(0, 0, w, top * 0.88)
  c.fillStyle = '#d5d5d5'
  c.fillRect(0, top * 0.88, w, 1.5)
  c.fillStyle = '#19211f'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = '600 32px "PingFang SC",sans-serif'
  c.fillText(chat?.name || '对话', w / 2, top * 0.44, w * 0.78)
  c.lineWidth = 3.5
  c.strokeStyle = '#19211f'
  c.beginPath()
  c.moveTo(pad + 12, top * 0.44 - 12)
  c.lineTo(pad, top * 0.44)
  c.lineTo(pad + 12, top * 0.44 + 12)
  c.stroke()
  for (let j = 0; j < 3; j++) disc(c, w - pad - 12 * j, top * 0.44, 3.8, '#19211f')

  function message(item, sticker, row, current) {
    const left = item.chat === 'left'
    const side = left ? 1 : -1
    const box = Math.min(w * 0.245, step * 0.82)
    const cx = left ? pad + box / 2 : w - pad - box / 2
    const edge = cx + side * (box / 2 + 20)
    const y = top + step * (row + 0.5 - scroll)
    const name = item.title.trim()
    const content = item.caption.trim().replace(/\n{3,}/g, '\n\n')
    const maxWidth = Math.min(680, w - 2 * pad - box - 52)
    let size = 37, rows
    do {
      rows = lines(c, content, size, maxWidth - 46, 500)
      if (rows.length * size * 1.32 + 48 <= step * 0.9 - 32) break
      size *= 0.9
    } while (size > 1)
    const width = Math.min(maxWidth, Math.max(70, ...rows.map(r => c.measureText(r).width + 46)))
    const height = Math.max(62, rows.length * size * 1.32 + 36)
    const x = left ? edge : edge - width
    const cy = y + (name ? 17 : 0)
    c.save()
    if (current) {
      c.globalAlpha *= 0.15 + 0.85 * slide
      c.translate(cx - side * 22 * (1 - slide), y + 42 * (1 - slide))
      const pop = 0.82 + 0.18 * slide + 0.04 * sin(PI * progress)
      c.scale(pop, pop)
      c.translate(-cx, -y)
    }
    const iw = sticker?.naturalWidth ?? sticker?.width, ih = sticker?.naturalHeight ?? sticker?.height
    if (iw && ih) {
      const z = box / Math.max(iw, ih)
      c.drawImage(sticker, cx - iw * z / 2, y - ih * z / 2, iw * z, ih * z)
    } else {
      const r = box * 0.29
      c.fillStyle = left ? '#ffdfb3' : '#c3dbff'
      c.beginPath()
      c.roundRect(cx - r, y - r, r * 2, r * 2, 20)
      c.fill()
      c.fillStyle = left ? '#794721' : '#1f4572'
      c.font = '600 ' + r + 'px "PingFang SC",sans-serif'
      c.fillText(Array.from(name)[0] || (left ? 'A' : 'B'), cx, y)
    }
    c.fillStyle = left ? '#ffffff' : '#95ec69'
    c.beginPath()
    c.roundRect(x, cy - height / 2, width, height, 15)
    c.fill()
    c.beginPath()
    c.moveTo(edge + side, cy - 12)
    c.lineTo(edge - side * 14, cy)
    c.lineTo(edge + side, cy + 12)
    c.fill()
    c.textAlign = 'left'
    c.font = '500 ' + size + 'px "PingFang SC",sans-serif'
    c.fillStyle = '#121815'
    rows.forEach((line, j) => c.fillText(line, x + 23,
      cy + (j - (rows.length - 1) / 2) * size * 1.32, width - 46))
    if (name) {
      c.textAlign = left ? 'left' : 'right'
      c.fillStyle = '#57615f'
      c.font = '500 24px "PingFang SC",sans-serif'
      c.fillText(name, edge, cy - height / 2 - 23, maxWidth)
    }
    c.restore()
  }
  c.save()
  c.beginPath()
  c.rect(0, top - 6, w, step * visible + 12)
  c.clip()
  history.forEach((item, row) => message(item, stickers[stickers.length - history.length + row], row, false))
  message(s, image, history.length, true)
  c.restore()
  if (chat?.subtitles === false) return
  const cue = cuesFor(s, chat?.seconds ?? s.duration).find(v => t >= v.start && t < v.end)
  if (cue) {
    const size = portrait ? 35 : 32
    const rows = lines(c, cue.text, size, w * 0.86, 600)
    const width = Math.min(w * 0.94, Math.max(...rows.map(l => c.measureText(l).width)) + 48)
    const cy = h * 0.861, height = rows.length * size * 1.29 + 24
    c.fillStyle = '#13221fed'
    c.beginPath()
    c.roundRect((w - width) / 2, cy - height / 2, width, height, 16)
    c.fill()
    c.fillStyle = '#ffffff'
    rows.forEach((line, j) => c.fillText(line, w / 2,
      cy + (j - (rows.length - 1) / 2) * size * 1.29, width - 30))
  }
}
export function paint(canvas, s, t, media, chat, stickers) {
  const c = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height,
    scale = Math.min(w, h) / 720
  c.save()
  c.fillStyle = '#000'
  c.fillRect(0, 0, w, h)
  if (s.effect === 'fade')
    c.globalAlpha = Math.min(
      1,
      0.22 + t * 2.5,
      0.22 + Math.max(0, s.duration - t) * 2.5,
    )
  c.save()
  if (s.effect === 'zoom') {
    const z = 1 + (0.12 * t) / s.duration
    c.translate(((1 - z) * w) / 2, ((1 - z) * h) / 2)
    c.scale(z, z)
  }
  const mono = s.effect === 'mono',
    warm = s.effect === 'warm'
  if (s.teach) {
    c.scale(scale, scale)
    diagram(c, s, t, media, chat, stickers)
  } else if (s.chat) {
    c.scale(scale, scale)
    if (s.lesson && chat?.lesson) classroom(c, s, t, media, chat, stickers)
    else conversation(c, w / scale, h / scale, s, media, t, chat, stickers)
  } else if (media) {
    const mw = media.videoWidth || media.naturalWidth || media.width,
      mh = media.videoHeight || media.naturalHeight || media.height
    if (mw && mh) {
      const z = Math.max(w / mw, h / mh)
      c.drawImage(media, (w - mw * z) / 2, (h - mh * z) / 2, mw * z, mh * z)
    }
  } else {
    c.scale(scale, scale)
    ;({ dune, orbit, wave })[s.style](c, w / scale, h / scale, t)
    texture(c, w / scale, h / scale)
  }
  c.restore()
  if (mono) {
    c.save()
    c.globalCompositeOperation = 'saturation'
    c.fillStyle = 'black'
    c.fillRect(0, 0, w, h)
    c.restore()
  }
  if (warm) {
    c.fillStyle = '#ff812137'
    c.fillRect(0, 0, w, h)
  }
  if (!s.chat && !s.teach && (s.title || s.caption)) {
    c.fillStyle = gradient(
      c.createLinearGradient(0, h * 0.33, 0, h),
      '#05061500',
      '#040512a6',
    )
    c.fillRect(0, h * 0.33, w, h * 0.67)
    const pad = w * 0.075,
      space = w - pad * 2
    let a = scale * 92,
      b = scale * 33,
      tl,
      cl
    do {
      tl = lines(c, s.title, a, space, 700)
      cl = lines(c, s.caption, b, space, 500)
      if (tl.length * a * 1.23 + cl.length * b * 1.55 < h * 0.68) break
      a *= 0.9
      b *= 0.9
    } while (b > 9)
    const bottom = h * (h > w ? 0.8 : 0.865)
    glow(c, w * 0.22, bottom - h * 0.09, w * 0.55, '#04061770')
    c.translate(pad, bottom + scale * 24 * Math.exp(-t * 6))
    c.shadowColor = '#03051070'
    c.shadowBlur = 8 * scale
    c.shadowOffsetY = 2 * scale
    c.save()
    c.globalAlpha *= 0.7 + 0.3 * (1 - Math.exp(-Math.max(0, t - 0.08) * 7))
    c.translate(0, scale * 10 * Math.exp(-t * 5))
    c.font = '500 ' + b + 'px "PingFang SC",sans-serif'
    c.fillStyle = '#fff9e9'
    cl.forEach((line, i) => c.fillText(line, 0, (i - cl.length + 1) * b * 1.55))
    c.restore()
    c.font = '700 ' + a + 'px "PingFang SC",sans-serif'
    c.fillStyle = 'white'
    tl.forEach((line, i) =>
      c.fillText(
        line,
        0,
        (i - tl.length + 1) * a * 1.23 -
          (cl.length ? cl.length * b * 1.55 + 18 * scale : 0),
      ),
    )
  }
  c.restore()
}
