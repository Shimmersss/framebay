import { boardFor, speechLines } from './board.js'
import { cuesFor } from './subtitles.js'
const { sin, cos, PI, abs, min, max, pow } = Math,
  TA = PI * 2
const ink = '#14284b',
  white = '#fffefa',
  mint = '#81efd1',
  gold = '#ffcf50',
  red = '#ff644b',
  navy = '#12274d',
  blue = '#a3d9ff'
const clamp = (x) => min(1, max(0, x)),
  ease = (x) => 1 - pow(1 - clamp(x), 3),
  smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
function pop(x) {
  if (x <= 0) return 0
  x = clamp(x) - 1
  return 1 + 2.55 * x * x * x + 1.55 * x * x
}

// All clocks derive from the current frame, including the history transition.
export function classroom(g, s, local, media, chat, images = []) {
  const { index, starts, original, levels, copy } = chat.lesson
  const time = starts[index] + local,
    stop = starts.at(-1),
    previous = chat.history[0]
  const pair = (item, a, b) => (item.chat === 'left' ? [a, b] : [b, a])
  const now = pair(s, media, images[0])
  const prior = previous ? pair(previous, images[1], images[2]) : now
  const side = Number(s.chat === 'right')
  const prevSide = previous ? Number(previous.chat === 'right') : side
  const power = (d = 0) => (levels[Math.round(local * 30) + d] || 0) / 100
  function fit(str, x, y, size, width, color) {
    g.font = '700 ' + size + 'px "PingFang SC",sans-serif'
    text(str, x, y, Math.min(size, (size * width) / Math.max(1, g.measureText(str).width)), color)
  }
  function group(x, y, r, z, f) {
    g.save()
    g.translate(x, y)
    g.rotate(r)
    g.scale(z, z)
    f()
    g.restore()
  }
  function path(fill, stroke, w = 3) {
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = w
      g.stroke()
    }
  }
  function box(x, y, w, h, r, f, s, b) {
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    path(f, s, b)
  }
  function oval(x, y, a, b, f, s, w) {
    g.beginPath()
    g.ellipse(x, y, a, b, 0, 0, TA)
    path(f, s, w)
  }
  const dot = (x, y, a, f, s, w) => oval(x, y, a, a, f, s, w)
  function line(x, y, u, v, color, width = 3) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(u, v)
    path(null, color, width)
  }
  function text(str, x, y, size, col = ink, align = 'center', latin = false, weight = 700) {
    g.textAlign = align
    g.textBaseline = 'middle'
    g.fillStyle = col
    g.font =
      weight +
      ' ' +
      size +
      'px ' +
      (latin ? '"Arial Rounded MT Bold",' : '') +
      '"PingFang SC",sans-serif'
    g.fillText(str, x, y)
  }
  function arc(x, y, r, a, b, col, sw) {
    g.beginPath()
    g.arc(x, y, r, a, b)
    path(null, col, sw)
  }
  function star(x, y, r, col, n = 4, rot = 0) {
    if (r <= 0) return
    g.beginPath()
    for (let j = 0; j < n * 2; j++) {
      let a = rot + (j * PI) / n,
        b = j % 2 ? r * 0.39 : r
      g.lineTo(x + cos(a) * b, y + sin(a) * b)
    }
    g.closePath()
    path(col)
  }
  function gradient(y, h, c1, c2) {
    const a = g.createLinearGradient(0, y, 0, h + y)
    a.addColorStop(0, c1)
    a.addColorStop(1, c2)
    return a
  }
  function tag(title, x, y, w, bg, col = ink, size = 25) {
    box(x - w / 2, y - 24, w, 48, 24, bg)
    text(title, x, y + 1, size, col)
  }
  function card(x, y, w, h, r = 23, fill = white) {
    box(x + 3, y + 7, w, h, r, ink)
    box(x, y, w, h, r, fill, ink, 3.5)
  }
  function splash(x, y, t) {
    let u = clamp(t / 0.97)
    if (!u || u === 1) return
    g.save()
    g.globalAlpha *= 1 - smooth((u - 0.47) / 0.53)
    for (let j = 0; j < 42; j++) {
      let a = j * 2.4,
        v = 120 + ((j * 47) % 170)
      group(
        x + cos(a) * v * ease(u),
        y + sin(a) * v * ease(u) - 180 * u + 240 * u * u,
        j + u * 6,
        1,
        () => box(-4, -9, 8, 18, 2, [red, gold, white, mint, blue][j % 5]),
      )
    }
    g.restore()
  }
  const accent = ['#ffbc69', '#74bcff'],
    names = ['派蒙', '芙宁娜']
  function person(k, t) {
    const age = local,
      active = side === k,
      was = prevSide === k
    const id = now[k],
      changed = previous && id !== prior[k] && (!id?.src || id.src !== prior[k]?.src)
    const a = !previous ? +active : +was + (+active - +was) * ease(age / 0.23)
    const x = k ? 531 : 171,
      y = 1081 - 21 * a + 3.5 * sin(t * 2.65 + k * 3)
    const d = k ? -1 : 1
    group(x, y, 0, 1, () => {
      dot(0, 23, 159, k ? '#a8caf4' : '#f5c485')
      dot(0, 23, 151, k ? '#cee8ff' : '#ffdfab')
      arc(0, 23, 168, t * 0.32 + k, t * 0.32 + k + PI * 1.28, '#ffffffbd', 2)
      for (let k = 0; k < 6; k++)
        star(
          163 * cos(t * 0.28 + (k * PI) / 3),
          23 + 163 * sin(t * 0.28 + (k * PI) / 3),
          8 + (k % 2) * 3,
          white,
        )
    })
    const amp = power()
    const z = 0.84 + 0.15 * a + (active ? 0.008 * amp : 0)
    const u = changed ? ease(age / 0.19) : 1
    function art(key, alpha, off) {
      if (alpha < 0.001 || !key || key.complete === false || !key.width) return
      g.save()
      g.globalAlpha = alpha * (0.965 + 0.035 * a)
      group(x + off * d, y + abs(off) * 0.3, sin(t * 1.8 + k) * 0.016, z, () => {
        g.drawImage(key, -275, -245, 550, 480)
      })
      g.restore()
    }
    if (changed) art(prior[k], 1 - u, -17 * u)
    art(id, u, -34 * (1 - u))
  }
  function badge(k) {
    const active = k === side,
      x = k ? 531 : 171,
      y = 1202
    const c = active ? accent[k] : '#edf2ff'
    group(x, y, 0, active ? 0.94 + 0.06 * pop(local / 0.28) : 0.88, () => {
      box(-92, -26, 184, 57, 28, '#16295440')
      box(-92, -30, 184, 56, 28, '#14264a', c, 3)
      text(names[k], active ? -20 : 0, 0, 29, c)
      if (active)
        for (let j = 0; j < 5; j++) {
          const h = 5 + 25 * power(j - 2) * (1 - 0.16 * abs(j - 2))
          line(36 + j * 8, -2 - h / 2, 36 + j * 8, -2 + h / 2, c, 4)
        }
    })
  }
  function bubble(item, old) {
    const start = starts[index],
      age = old ? 1 : local,
      rise = ease(age / 0.2)
    const side = Number(item.chat === 'right')
    const raw = item.caption || item.narration || '…'
    const full = speechLines(raw)
    const cut = full[0].length / raw.length
    // Align the second line to a nearby speech pause, never to trailing silence.
    let split = Math.round(chat.seconds * 30 * cut)
    if (!old && full.length === 2 && levels.length) {
      const target = split
      let score = Infinity
      for (let n = Math.max(2, target - 7); n <= Math.min(levels.length - 3, target + 7); n++) {
        const rank = (levels[n - 1] + levels[n] + levels[n + 1]) / 3 + Math.abs(n - target) * 3
        if (rank < score) {
          score = rank
          split = n
        }
      }
    }
    const at = start + split / 30
    const lines = !old && full.length > 1 && time < at ? [full[0]] : full
    const push = index + 1 === starts.length - 1 ? 0 : smooth((local - s.duration + 0.18) / 0.18)
    const j = old ? index - 1 : index,
      t = time
    const progress = old ? 1 : push
    const y = (j === 0 ? 806 : 832) - progress * (j === 0 ? 99 : 125) - (old ? 90 * push : 0)
    const z = old ? 0.71 : (0.87 + 0.13 * pop(age / 0.26)) * (1 - 0.29 * progress)
    const x = side ? 628 : 60,
      sign = side ? -1 : 1
    g.save()
    g.globalAlpha = old ? 0.76 * (1 - push) : (0.74 + 0.26 * rise) * (1 - 0.24 * progress)
    g.translate(x - sign * 17 * (1 - rise), y + 15 * (1 - rise))
    g.scale(z, z)
    g.font = '700 36px "PingFang SC"'
    const size = min(36, (36 * 485) / max(...lines.map((l) => g.measureText(l).width)))
    g.font = '700 ' + size + 'px "PingFang SC"'
    const w = max(234, max(...lines.map((l) => g.measureText(l).width)) + 62),
      h = lines.length * 47 + 34
    const l = side ? -w : 0,
      b = h / 2,
      tail = sign * 102
    const color = side ? '#b5f6df' : white
    box(l, b - h + 6, w, h, 26, '#26386325')
    box(l, -b, w, h, 26, color, ink, 2.8)
    if (progress < 0.99) {
      const u = 1 - progress
      g.beginPath()
      g.moveTo(tail - 16, b - 1)
      g.lineTo(tail - 6 * sign, b + 20 * u)
      g.lineTo(tail + 16, b - 1)
      path(color, ink, 2.8)
      line(tail - 15, b - 1, tail + 15, b - 1, color, 4)
    }
    lines.forEach((str, k) => {
      const fresh = !old && k === 1
      const u = fresh ? ease((t - at) / 0.14) : 1
      g.save()
      g.globalAlpha *= 0.66 + 0.34 * u
      text(str, l + 31, (k - (lines.length - 1) / 2) * 47 + 2 + 5 * (1 - u), size, ink, 'left')
      g.restore()
    })
    g.restore()
  }
  function chats(t) {
    const age = local
    g.save()
    g.beginPath()
    g.rect(0, 645, 720, 635)
    g.clip()
    const wash = g.createLinearGradient(0, 700, 720, 1230)
    wash.addColorStop(0, '#fff3d7')
    wash.addColorStop(0.52, '#edf0ff')
    wash.addColorStop(1, '#b9dafa')
    box(0, 645, 720, 635, 0, wash)
    for (let k = 0; k < 21; k++)
      star(
        (k * 171) % 720,
        694 + ((k * 83) % 493) + sin(t * 2 + k) * 6,
        4 + 3 * (k % 3),
        '#ffffffd0',
        4,
        t * 0.12,
      )
    person(1 - side, t)
    person(side, t)
    if (/[？?]/.test(s.caption))
      group(side ? 365 : 334, 1002 + sin(t * 4) * 6, side ? -0.22 : 0.22, pop(age / 0.26), () => {
        text('?', 0, 0, 76, ink, 'center', true)
        text('?', 0, -5, 70, gold, 'center', true)
      })
    if (/[！!]|答对|明白/.test(s.caption)) {
      star(353, 1018, 17 + 4 * cos(t * 5), gold, 4, t)
      star(373, 977, 10, mint, 4, t)
    }
    box(0, 1120, 720, 160, 0, gradient(1120, 160, '#25345800', '#1a2c59b5'))
    badge(0)
    badge(1)
    if (previous) bubble(previous, true)
    bubble(s, false)
    g.restore()
    box(52, 1251, 612, 5, 3, '#ffffff55')
    box(52, 1251, max(3, (612 * t) / stop), 5, 3, '#ffe3a2')
    line(0, 645, 720, 645, '#f7c773', 4)
    for (let k = 0; k < 3; k++) star(330 + 30 * k, 645, k === 1 ? 14 : 7, '#ffda87')
  }
  function newBoard(t) {
    const n = starts.length - 1
    const { kind, type, lines } = boardFor(s, index, n)
    const age = t - starts[index],
      span = chat.seconds
    const u = ease(age / 0.28)
    tag(type, 154, 76, 212, mint, ink, 26)
    text(s.audio ? 'AI 合成配音' : '双人教学', 650, 63, 22, '#d0dcfb', 'right')
    box(471, 90, 179, 6, 3, '#435b82')
    box(471, 90, (179 * (index + clamp(age / span))) / n, 6, 3, gold)
    const heading = chat.name === s.caption.slice(0, 24) ? '双人小课堂' : chat.name
    fit(heading, 360, 166, 52, 620, white)
    const base = kind === 'question' ? blue : kind === 'example' ? mint : gold
    const count = lines.length
    if (kind === 'steps') {
      for (let k = 0; k < count; k++) {
        const y = 423 + (k - (count - 1) / 2) * 122
        const at = (span * k) / count
        const q = ease((age - at) / 0.25)
        group(360 + (1 - q) * 15, y, 0, 1, () => {
          g.save()
          g.globalAlpha = 0.38 + 0.62 * q
          card(-298, -48, 596, 96, 23, white)
          box(-279, -29, 59, 58, 16, [gold, mint, blue][k])
          text('0' + (k + 1), -250, 2, 25, ink, 'center', true)
          fit(lines[k], 14, 0, 37, 427, ink)
          if (q > 0)
            group(258, 0, 0, pop((age - at) / 0.3), () => {
              dot(0, 0, 19, '#057966')
              line(-9, 0, -3, 7, white, 4)
              line(-3, 7, 9, -7, white, 4)
            })
          g.restore()
        })
      }
    } else {
      group(360, 430 + 18 * (1 - u), -0.012 * (1 - u), 0.96 + 0.04 * u, () => {
        group(0, 0, 0.038, 1, () => card(-287, -165, 574, 330, 25, base))
        card(-290, -163, 580, 326, 24, white)
        const badge = kind === 'question' ? '?' : kind === 'example' ? '=' : '!'
        group(0, -159, 0.1 * sin(t * 4), 0.9 + 0.1 * pop(age / 0.31), () => {
          dot(0, 0, 43, ink)
          dot(0, -4, 40, base, ink, 3)
          text(badge, 0, -3, 50, ink, 'center', true)
        })
        const step = min(70, 216 / count)
        lines.forEach((lineText, k) => {
          const y = 14 + (k - (count - 1) / 2) * step
          const q = clamp((age * count) / span - k)
          const z = ease(q * 2)
          g.font = '700 ' + step * 0.71 + 'px "PingFang SC",sans-serif'
          const marker = Math.min(504, g.measureText(lineText).width + 10)
          box(-marker / 2, y + step * 0.19, max(0.1, marker * z), step * 0.27, 5, base)
          fit(lineText, 0, y, step * 0.71, 510, ink)
        })
        star(276, -132, 21 + sin(t * 4) * 4, gold, 4, t * 0.45)
        star(-262, 132, 14, base)
      })
    }
  }
  function page(t) {
    group(
      360,
      425 + 5 * sin(t * 3),
      -0.055 + 0.05 * sin(t * 2),
      0.92 + 0.08 * pop(t / 0.55),
      () => {
        for (let j = 2; j >= 0; j--)
          group(0, 0, j === 1 ? -0.13 : j === 2 ? 0.19 : 0, 1, () => {
            card(-187, -154, 374, 308, 18, j === 0 ? white : j === 1 ? gold : mint)
            if (j) return
            for (let k = 0; k < 6; k++) line(-161, -75 + k * 38, 161, -75 + k * 38, '#d4e6e6', 2)
            text(copy.sheet, -156, -113, 26, ink, 'left')
            for (let k = 0; k < 3; k++)
              dot(
                80 + k * 32,
                -112,
                t > 1.2 + 0.45 * k ? 11 : 7,
                t > 1.2 + 0.45 * k ? red : '#b9c7da',
              )
            text('s(t) = t²', 0, -25, 53, ink, 'center', true)
            text('v(3) = 9 ?', -25, 65, 49, '#57736d', 'center', true)
            group(148, 96, 0.18, pop((t - 3.06) / 0.32), () => {
              dot(0, 0, 63, white, red, 7)
              line(-24, -24, 24, 24, red, 12)
              line(-24, 24, 24, -24, red, 12)
            })
          })
      },
    )
    for (let k = 0; k < 3; k++)
      group(84 + k * 273, 334 + (k % 2) * 272, 0, pop((t - 0.35 * k) / 0.42), () =>
        text('?', 0, 0, 81, gold, 'center', true),
      )
  }
  function rules(t) {
    const all = copy.rules
    if (t < 3.58) {
      group(360, 411, 0, pop(t / 0.48), () => {
        card(-240, -105, 480, 210, 28, white)
        tag(copy.badge, 0, -104, 204, mint)
        text(copy.prompt, 0, -19, 46, ink)
        text(copy.steps, 0, 50, 31, '#048669')
        star(221, -85, 30 + 4 * sin(t * 6), gold)
      })
      return
    }
    const up = clamp((t - 3.58) / 1.2)
    if (t < 6.41) {
      group(360, 507, 0, pop((t - 3.58) / 0.36), () => {
        card(-220, -65, 440, 130, 22, white)
        text(up < 1 ? copy.sending : copy.received, 0, -17, 32, ink)
        box(-165, 20, 330, 10, 5, '#d7e6e2')
        box(-165, 20, max(0.1, 330 * up), 10, 5, '#079674')
      })
    }
    group(360, 282 + 120 * (1 - ease(up)) - 0.5 * cos(time * 4), 0, 1, () => {
      box(-151, -30, 302, 60, 15, '#264671')
      box(-129, -18, 27, 36, 4, white)
      for (let j = 0; j < 3; j++) line(-124, -8 + j * 7, -108, -8 + j * 7, navy, 2)
      text(copy.filename, -83, 1, 25, white, 'left')
      text(up < 1 ? '↑' : '✓', 115, -1, 32, mint)
      box(-126, 23, max(0.1, 252 * up), 4, 2, mint)
    })
    all.forEach((str, i) => {
      const at = [6.41, 7.95, 9.42][i],
        u = pop((t - at) / 0.41)
      if (u <= 0) return
      group(360 + 70 * (1 - u), 380 + i * 105, 0, 0.4 + 0.6 * u, () => {
        card(-287, -41, 574, 82, 19, white)
        box(-267, -25, 61, 50, 13, [gold, mint, blue][i])
        text('0' + (i + 1), -237, 1, 26, ink, 'center', true)
        text(str, -182, 1, 34, ink, 'left')
        let k = pop((t - at - 0.32) / 0.2)
        group(242, 1, 0, max(0.001, k), () => {
          line(-12, 0, -4, 9, '#078664', 6)
          line(-4, 9, 13, -10, '#078664', 6)
        })
      })
    })
  }
  function car(x, y, a, z = 1) {
    group(x, y, 0, z, () => {
      oval(0, 0, 90, 9, '#14333538')
      box(-72, -51, 149, 37, 12, red, ink, 4)
      g.beginPath()
      g.moveTo(-57, -49)
      g.lineTo(-40, -83)
      g.lineTo(21, -83)
      g.lineTo(52, -49)
      g.closePath()
      path('#ff9259', ink, 4)
      g.beginPath()
      g.moveTo(-45, -53)
      g.lineTo(-33, -75)
      g.lineTo(17, -75)
      g.lineTo(36, -53)
      g.closePath()
      path('#ceebff', ink, 3)
      line(-9, -75, -9, -51, ink, 4)
      line(-2, -42, 8, -42, ink, 3)
      box(60, -42, 17, 11, 5, gold, ink, 2)
      box(-77, -24, 159, 9, 4, '#f2eac8', ink, 3)
      for (let k of [-46, 48])
        group(k, -16, a, 1, () => {
          dot(0, 0, 17, ink)
          dot(0, 0, 9, white)
          line(-6, 0, 6, 0, ink, 3)
          line(0, -6, 0, 6, ink, 3)
        })
    })
  }
  function ride(t) {
    let u = clamp((t - 0.35) / 3),
      d = 9 * u * u,
      x = 122 + d * 52
    g.save()
    g.beginPath()
    g.roundRect(42, 240, 636, 395, 31)
    g.clip()
    box(42, 240, 636, 395, 0, gradient(240, 270, '#91daeb', '#e4f8eb'))
    dot(570, 316, 44, '#ffe68b')
    for (let q of [112, 340, 640]) {
      let a = q - 10 * t
      oval(a, 338, 51, 12, white)
      dot(a - 12, 328, 18, white)
      dot(a + 10, 322, 20, white)
    }
    for (let j = 0; j < 8; j++) dot(j * 127 - 17 * u, 462 + 30 * cos(j * 4), 86, '#7cc9ac')
    for (let j = 0; j < 13; j++) dot(j * 73 - 26 * u, 482 + 16 * sin(j), 42, '#368979')
    box(42, 461, 636, 59, 0, '#4c676a')
    for (let j = 0; j < 9; j++) line(50 + 81 * j, 500, 86 + 81 * j, 500, white, 4)
    box(42, 520, 636, 130, 0, white)
    line(122, 557, 590, 557, ink, 3)
    for (let j = 0; j <= 9; j++) {
      line(122 + 52 * j, 555, 122 + 52 * j, j % 3 === 0 ? 574 : 564, ink, 3)
      if (j % 3 === 0) text(j + ' m', 122 + 52 * j, 598, 23, ink, 'center', true)
    }
    line(122, 546, x, 546, red, 8)
    dot(x, 546, 8, red)
    car(x, 475, (x - 122) / 14, 0.84)
    tag('t = ' + (u * 3).toFixed(1) + ' s', 158, 287, 164, navy, white, 26)
    if (t < 3.35) tag('s(t) = t²', 356, 373, 197, white, ink, 32)
    if (t >= 3.35)
      group(364, 367, -0.04, pop((t - 3.35) / 0.33), () =>
        tag('3² = 9 米', 0, 0, 251, gold, ink, 33),
      )
    g.restore()
  }
  function hint(t) {
    const k = ease((t - 5.39) / 0.72)
    group(360, 294, 0, 1, () => text('s(3) = 3² = 9', 0, 0, 57, white, 'center', true))
    for (let j = 0; j < 2; j++)
      group(
        202 + 316 * j,
        459,
        0.014 * sin(t * 3 + j),
        0.92 + 0.08 * pop((t - j * 0.22) / 0.37),
        () => {
          const lit = (j === 0 && t >= 4.58 && t < 5.39) || (j === 1 && t >= 5.39 && t < 6.76)
          if (lit) box(-151, -103, 302, 206, 29, white)
          card(-143, -95, 286, 190, 24, j ? blue : gold)
          if (!j) {
            group(0, -42, -0.15, 1, () => {
              box(-70, -16, 140, 34, 3, white, ink, 3)
              for (let l = 0; l < 13; l++)
                line(-60 + l * 10, -16, -60 + l * 10, l % 3 === 0 ? 3 : -6, ink, 2)
            })
          } else {
            arc(0, -18, 49, PI, TA, ink, 8)
            let a = PI * (1.14 + 0.6 * k)
            line(0, -18, 40 * cos(a), -18 + 40 * sin(a), red, 6)
            dot(0, -18, 7, ink)
          }
          text(j ? '米每秒' : '米', 0, 27, 39)
          text(j ? '速度' : '路程', 0, 69, 24, ink)
          if (!j && t > 6.76)
            group(104, -76, -0.15, pop((t - 6.76) / 0.29), () => {
              dot(0, 0, 36, navy)
              line(-14, 0, -3, 11, mint, 7)
              line(-3, 11, 16, -11, mint, 7)
            })
        },
      )
    if (t > 6.76) {
      text(copy.distance, 360, 612, 36, gold)
      splash(202, 408, t - 6.76)
    }
  }
  function slope(t, quiz) {
    const a = quiz ? 2 : 1,
      n = quiz ? 4 : 3
    const p = clamp(t / (quiz ? 3.4 : 1.8)),
      answer = quiz ? 7.87 : 4.86
    const formula = quiz ? 5.18 : 2.396,
      sub = quiz ? 6.844 : 3.91
    const x0 = 116,
      y0 = 502,
      dx = 430 / n,
      dy = 208 / (a * n * n)
    box(45, 229, 630, 411, 24, '#1c3967')
    for (let j = 0; j <= n; j++) {
      let x = x0 + j * dx
      line(x, 265, x, y0, '#2d507d', 1.6)
      text('' + j, x, 525, 22, white, 'center', true)
      line(x0, y0 - (j * 208) / n, 614, y0 - (j * 208) / n, '#2d507d', 1.6)
    }
    line(x0, 258, x0, y0, white, 2)
    line(x0, y0, 620, y0, white, 2)
    text('米', 83, 262, 21, white)
    text('秒', 617, 525, 21, white)
    g.beginPath()
    for (let j = 0; j <= 100; j++) {
      let u = (p * j) / 100
      g.lineTo(x0 + 430 * u, y0 - 208 * u * u)
    }
    path(null, mint, 6)
    const x = x0 + 430 * p,
      y = y0 - 208 * p * p
    g.save()
    g.setLineDash([5, 7])
    line(x, y, x, y0, '#a6e4d6', 2)
    g.restore()
    if (t >= formula - 0.5) {
      const q = ease((t - formula + 0.5) / 0.42)
      line(x - 140 * q, y + (140 * q * 416) / 430, x + 51 * q, y - (51 * q * 416) / 430, gold, 5)
    }
    dot(x, y, 17 + 4 * sin(t * 6), '#ffda5844')
    dot(x, y, 9, gold, navy, 3)
    text(quiz ? 's(t) = 2t²' : 's(t) = t²', 155, 301, 34, white, 'left', true)
    if (t >= formula) text(quiz ? 'v(t) = 4t' : 'v(t) = 2t', 155, 361, 34, gold, 'left', true)
    if (t < answer) {
      const ask = quiz
        ? t < 2.61
          ? copy.variation
          : copy.question
        : copy.slope
      text(
        t < sub ? ask : quiz ? '4 × 4 = ?' : '2 × 3 = ?',
        360,
        588,
        t < sub ? 30 : 37,
        t < sub ? white : gold,
      )
      if (quiz && t >= 4.23 && t < formula) box(160, 619, (400 * (formula - t)) / 0.95, 5, 2, gold)
    } else
      group(360, 588, 0, pop((t - answer) / 0.34), () => {
        box(-258, -31, 516, 62, 17, gold)
        text(quiz ? '4 × 4 = 16 米每秒' : '2 × 3 = 6 米每秒', 0, 0, 37, ink)
      })
    if (t > answer) splash(567, 393, t - answer)
  }
  function draw(t) {
    g.lineCap = 'round'
    g.lineJoin = 'round'
    box(0, 0, 720, 1280, 0, navy)
    g.save()
    g.beginPath()
    g.rect(0, 0, 720, 645)
    g.clip()
    g.translate(0, -22)
    for (let i = -1; i < 19; i++)
      line(i * 44 + ((t * 5) % 44), 0, i * 44 + ((t * 5) % 44), 710, '#1e3760', 1)
    for (let j = 0; j < 17; j++) line(0, j * 44, 720, j * 44, '#1e3760', 1)
    for (let i = 0; i < 18; i++)
      star(
        26 + ((i * 157) % 665),
        100 + ((i * 97) % 534),
        1.6 + 2.4 * (1 + sin(t * 2 + i)),
        '#ecf0ff5c',
        4,
        t * 0.22,
      )
    if (original) {
      // Anchor the authored episode to its actual scene boundaries after trimming.
      const reference = [
        0, 4.63, 6.82, 8.21, 12.58, 15.15, 18.52, 21.53, 23.74, 28.29, 31.24, 37.33, 42.51, 46.54,
        49.43,
      ]
      firstBoard(
        reference[index] + clamp(local / s.duration) * (reference[index + 1] - reference[index]),
      )
    } else newBoard(t)
    g.restore()
    chats(t)
    if (chat.subtitles) {
      const cue = cuesFor(s, chat.seconds).find((c) => local >= c.start && local < c.end)
      if (cue) {
        box(41, 1110, 638, 56, 16, '#14264aef')
        fit(cue.text, 360, 1139, 31, 602, white)
      }
    }
  }
  function firstBoard(t) {
    const starts = [0, 4.63, 15.15, 21.53, 31.24, 37.33, 46.54]
    const j = starts.findLastIndex((n) => n <= t),
      local = t - starts[j]
    tag(copy.series, 174, 74, 252, mint, ink, 26)
    text('AI 合成配音', 651, 65, 22, '#d0dcfb', 'right')
    for (let k = 0; k < 5; k++)
      box(471 + k * 37, 92, 31, 6, 3, k <= [0, 1, 2, 3, 3, 4, 4][j] ? gold : '#435b82')
    const title = copy.titles[j]
    const u = j ? ease(local / 0.35) : 1
    g.save()
    g.translate(0, 30 * (1 - u))
    g.globalAlpha = 0.25 + 0.75 * u
    fit(
      j === 0 && !chat.name.includes(title) ? chat.name : title,
      360,
      167,
      title.length > 9 ? 50 : 55,
      635,
      white,
    )
    g.restore()
    g.save()
    if (j) {
      g.translate((1 - u) * 75, 0)
      g.globalAlpha = u
    }
    if (j === 0) page(local)
    if (j === 1) rules(local)
    if (j === 2) ride(local)
    if (j === 3) hint(local)
    if (j === 4 || j === 5) slope(local, j === 5)
    if (j === 6) rules(local + 12)
    g.restore()
    if (j && local < 0.27) box(0, 120, 720 * (1 - u), 590, 0, '#3c65ac')
  }
  draw(time)
}
