import { reactionPanel } from './reactions.js'
import { terms, chart, courses } from './teaching.js'
import { cuesFor } from './subtitles.js'

const paper = '#ffffff',
  navy = '#102249',
  muted = '#405477',
  blue = '#1657ee',
  violet = '#7342cf',
  orange = '#d9490a',
  grid = '#b8cce6'
const { cos, sin, PI, min, max } = Math
const tau = PI * 2
const clamp = (n) => max(0, min(1, n))
const ease = (n) => 1 - (1 - clamp(n)) ** 3
const pad = (n) => String(n).padStart(2, '0')
const colors = [blue, violet, orange, '#008474']
export function diagram(g, s, t, media, context, stickers) {
  const { kind, notes, visual, x, y } = s.teach
  const { name, index, count, seconds, prior } = context || {
    name: courses[kind],
    index: 0,
    count: 1,
    seconds: s.duration,
  }
  const u = clamp(t / seconds)
  const parts = terms(notes)
  const ramp = (start, len = 0.13) => ease((u - start) / len)
  const progress = (index + u) / count
  const accent = kind === 'compare' ? orange : kind === 'walkthrough' ? violet : blue
  const font = (size, weight = 600, mono = false) =>
    (g.font =
      weight + ' ' + size + 'px ' + (mono ? 'Menlo,' : '') + '"PingFang SC","Heiti SC",sans-serif')
  function txt(
    str,
    cx,
    cy,
    size,
    color = navy,
    width = 600,
    weight = 600,
    align = 'center',
    mono = false,
  ) {
    font(size, weight, mono)
    g.textBaseline = 'middle'
    g.textAlign = align
    g.fillStyle = color
    g.fillText(String(str), cx, cy, width)
  }
  function lines(str, cx, cy, size, width, color = navy, limit = 2, weight = 600) {
    let rows
    do {
      font(size, weight)
      rows = ['']
      for (const ch of str) {
        if (g.measureText(rows.at(-1) + ch).width > width && !'。，、！？；）」』'.includes(ch))
          rows.push('')
        rows[rows.length - 1] += ch
      }
      if (
        (rows.length <= limit && (rows.length === 1 || rows.at(-1).length > 3 || size < 23)) ||
        size <= 18
      )
        break
      size -= 2
    } while (true)
    if (rows.length > limit)
      rows = Array.from({ length: limit }, (_, k) => {
        const a = Array.from(str),
          n = Math.ceil(a.length / limit)
        return a.slice(k * n, (k + 1) * n).join('')
      })
    if (rows.length === 2 && rows[1].length < 4 && str.length >= 6) {
      const mid = Math.ceil(str.length / 2)
      rows = [str.slice(0, mid), str.slice(mid)]
    }
    rows.forEach((row, k) =>
      txt(row, cx, cy + (k - (rows.length - 1) / 2) * size * 1.32, size, color, width, weight),
    )
  }
  function group(cx, cy, z, alpha, draw, angle = 0) {
    if (z <= 0 || alpha <= 0) return
    g.save()
    g.translate(cx, cy)
    g.scale(z, z)
    g.rotate(angle)
    g.globalAlpha *= alpha
    draw()
    g.restore()
  }
  function box(l, top, w, h, r, fill, stroke, thick = 2) {
    g.beginPath()
    g.roundRect(l, top, w, h, r)
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = thick
      g.stroke()
    }
  }
  function circle(cx, cy, r, fill, stroke, thick = 2, from = 0, to = tau) {
    g.beginPath()
    g.arc(cx, cy, r, from, to)
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = thick
      g.stroke()
    }
  }
  function path(points, color, thick = 2, fill) {
    g.beginPath()
    g.moveTo(...points[0])
    for (const p of points.slice(1)) {
      if (p.length === 2) g.lineTo(...p)
      else if (p.length === 4) g.quadraticCurveTo(...p)
      else g.bezierCurveTo(...p)
    }
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    if (color) {
      g.strokeStyle = color
      g.lineWidth = thick
      g.stroke()
    }
  }
  const line = (x1, y1, x2, y2, c, w = 2) =>
    path(
      [
        [x1, y1],
        [x2, y2],
      ],
      c,
      w,
    )
  function shine(cx, cy, r, color) {
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r)
    grad.addColorStop(0, color + '1c')
    grad.addColorStop(1, color + '00')
    circle(cx, cy, r, grad)
  }
  function label(str, cx, cy, col = blue, w = 166) {
    box(cx - w / 2, cy - 25, w, 50, 25, col + '16', col + '64', 1.5)
    txt(str, cx, cy, 25, col, w - 22)
  }
  function arrow(cx, cy, rot, col) {
    group(
      cx,
      cy,
      1,
      1,
      () =>
        path(
          [
            [-10, -8],
            [0, 0],
            [-10, 8],
          ],
          col,
          3,
        ),
      rot,
    )
  }
  function spark(cx, cy, r, color) {
    const pts = Array.from({ length: 9 }, (_, j) => [
      cx + cos((j * PI) / 4) * r * (j % 2 ? 0.24 : 1),
      cy + sin((j * PI) / 4) * r * (j % 2 ? 0.24 : 1),
    ])
    path(pts, null, 1, color)
  }
  function blank() {
    const cue = parts.length === 3 ? parts[0] : '',
      answer = parts.at(-1)
    const show = cue ? ramp(0.56, 0.11) : 0
    const rain = answer === '伞',
      pen = answer === '笔'
    const c = pen ? orange : blue
    shine(360, 493, 257, c)
    for (let k = 0; k < 3; k++) {
      const r = 144 + 24 * k
      const a = t * (k % 2 ? -0.4 : 0.34) + 2 * k
      circle(360, 490, r, null, c + '24', 1.5)
      circle(360, 490, r, null, c + '99', 2, a, a + 0.45)
      circle(360 + cos(a) * r, 490 + sin(a) * r, 4, c)
    }
    if (rain)
      for (let i = 0; i < 26; i++) {
        const v = (t * 0.54 + i * 0.31) % 1
        const dx = 99 + ((i * 71) % 525) - 25 * v,
          dy = 319 + 350 * v
        if (Math.hypot(dx - 360, dy - 490) > 119) line(dx, dy, dx - 6, dy + 17, '#347bff99', 3)
      }
    group(360, 488 + 6 * sin(3 * t), 1, 0.99 - show * 0.99, () =>
      txt('?', 0, 0, 202, blue, 180, 700, 'center', true),
    )
    group(
      360,
      484 + 5 * sin(3 * t),
      show,
      show,
      () => {
        if (rain) {
          path(
            [
              [0, -110],
              [0, 74],
              [0, 121, 36, 111],
              [54, 106, 54, 85],
            ],
            navy,
            10,
          )
          path(
            [
              [-121, 0],
              [-110, -130, 110, -130, 121, 0],
              [85, -21, 46, 0],
              [0, -23, -46, 0],
              [-87, -21, -121, 0],
            ],
            navy,
            4,
            blue,
          )
          path(
            [
              [-46, -3],
              [-41, -80, 0, -96],
              [44, -80, 46, -3],
              [0, -23, -46, -3],
            ],
            navy,
            3,
            '#46caff',
          )
        } else if (pen) {
          group(
            0,
            0,
            1,
            1,
            () => {
              box(-30, -107, 60, 191, 6, '#ffb82e', navy, 4)
              box(-30, -114, 60, 31, 6, '#ff8577', navy, 4)
              box(-31, -87, 62, 15, 1, navy)
              line(-10, -68, -10, 74, '#ffdf9e', 9)
              path(
                [
                  [-30, 82],
                  [0, 135],
                  [30, 82],
                ],
                navy,
                4,
                '#ffe0a5',
              )
              path(
                [
                  [-10, 117],
                  [0, 135],
                  [10, 117],
                ],
                null,
                1,
                navy,
              )
            },
            0.72,
          )
        } else txt(answer, 0, 0, 112, c, 212)
        spark(-144, -82, 20, orange)
        spark(131, 80, 15, violet)
      },
      rain ? -0.18 + 0.05 * sin(3 * t) : 0,
    )
    if (cue) label(cue, 360, 292, c, 180)
    const prompt = parts.at(-2)
    txt(prompt, 281, 771, 65, navy, 413)
    box(510, 715, 108, 108, 20, show ? c + '15' : '#ffffff', c, 4)
    txt(show > 0.35 ? answer : '？', 564, 770, 64, c, 90)
    path(
      [
        [100, 846],
        [254, 829, 488, 843],
      ],
      c,
      4,
    )
    txt(cue ? '上下文改变，预测也会变' : '先想一秒，再往下看', 360, 902, 26, muted)
  }
  function loop() {
    const n = parts.length
    const point = (a) => [360 + 218 * cos(a), 581 + 211 * sin(a)]
    const phase = -PI / 2 + tau * u * 1.28
    shine(360, 581, 239, violet)
    for (let j = 0; j < 7; j++) {
      const a = phase + j * 0.32
      group(
        360,
        581,
        1,
        0.42,
        () => {
          g.scale(1, 0.42)
          circle(0, 0, 101, null, j % 2 ? blue : violet, 2)
        },
        a,
      )
    }
    spark(360, 581, 32 + sin(t * 3) * 6, navy)
    const [xx, yy] = point(phase)
    shine(xx, yy, 55, blue)
    circle(xx, yy, 7, navy)
    for (let i = 0; i < n; i++) {
      const a = -PI / 2 + (tau * i) / n,
        b = a + tau / n
      const col = colors[i]
      circle(360, 581, 215, null, col + '99', 3, a, b)
      arrow(...point(b - 0.47), b - 0.47 + PI / 2, col)
      const [px, py] = point(a)
      box(px - 101, py - 41, 202, 82, 19, '#ffffff', col)
      txt(parts[i], px, py, 33, col, 174)
    }
    txt('重复这一轮，直到生成结束', 360, 900, 26, muted)
  }
  function tokens() {
    const n = parts.length,
      step = 596 / n
    const cx = (i) => 360 + (i - (n - 1) / 2) * step
    const links = visual === 'attention'
    const py = links ? 668 : 582
    if (!links) {
      txt(parts.join(''), 360, 368, 45, navy, 563)
      for (let i = 0; i < 3; i++) arrow(360, 431 + i * 16, PI / 2, blue)
    } else {
      label('情境线索', 154, 358, violet, 157)
      label('当前位置', 563, 358, blue, 157)
      const end = cx(n - 1)
      for (let i = n - 2; i >= 0; i--) {
        const f = ramp(0.04 + (n - i - 2) * 0.072, 0.21),
          col = i === 0 ? violet : blue
        const origin = cx(i),
          mid = (origin + end) / 2,
          top = py - 85 - (end - origin) * 0.76
        group(0, 0, 1, f, () => {
          path(
            [
              [origin, py - 51],
              [mid, top, end, py - 51],
            ],
            col + (i ? '5a' : 'ee'),
            i ? 2 : 6,
          )
          const v = (t * 0.55 + i * 0.17) % 1
          const X = origin + (end - origin) * v,
            Y = py - 51 + 2 * v * (1 - v) * (top - py + 51)
          circle(X, Y, i ? 4 : 8, col)
        })
      }
    }
    for (let i = 0; i < n; i++) {
      const q = links ? 1 : ramp(0.1 + i * 0.045, 0.22)
      const col = links ? (i === 0 ? violet : i === n - 1 ? blue : muted) : colors[i % 4]
      group(cx(i), py + 32 * (1 - q), 0.82 + 0.18 * q, links ? 1 : 0.1 + 0.9 * q, () => {
        box(-step / 2 + 4, -47, step - 8, 94, 12, col + '18', col, 2)
        txt(parts[i], 0, 0, 40, col, step - 19)
        if (!links) txt(pad(i + 1), 0, 78, 24, muted, 52, 500, 'center', true)
      })
    }
    if (links) {
      txt(parts[0] + '   →   ' + parts[n - 1], 360, 799, 44, violet, 540)
      txt('连线示意 · 非实测注意力权重', 360, 888, 24, muted)
    } else {
      group(360, 794, 1, ramp(0.45), () => {
        txt('Token', 0, 0, 52, blue, 430, 700, 'center', true)
        txt('模型处理的基本片段 · 切分示意', 0, 88, 25, muted)
      })
    }
  }
  function vectors() {
    txt('Token', 140, 329, 29, muted, 178, 600, 'center', true)
    txt('向量   /   Vector', 466, 329, 29, blue, 303)
    parts.forEach((str, j) => {
      const yy = 441 + j * 129,
        c = colors[j]
      box(61, yy - 42, 151, 84, 15, c + '17', c)
      txt(str, 136, yy, 36, c, 118)
      line(227, yy, 264, yy, muted)
      arrow(266, yy, 0, muted)
      for (let i = 0; i < 6; i++) {
        const q = ramp(0.08 + j * 0.13 + i * 0.028)
        const val = sin((i + 1) * 3.5 + j * 5.2)
        group(311 + i * 60, yy, 1, q, () => {
          box(-26, -38, 52, 76, 8, val > 0 ? blue : violet)
          txt(val.toFixed(1), 0, 0, 21, paper, 46, 700, 'center', true)
        })
      }
    })
    txt('数值与维度仅供示意', 360, 852, 25, muted)
  }
  function bars() {
    const { context: prompt, rows } = chart(notes)
    const old = prior?.visual === 'bars' ? chart(prior.notes).rows : []
    const maxV = Math.max(...rows.map((r) => r.value))
    label(prompt || '候选片段', 360, 338, prompt && old.length ? orange : blue, 264)
    const gap = rows.length === 4 ? 105 : 134,
      top = 610 - ((rows.length - 1) * gap) / 2
    for (let i = 0; i <= 4; i++) {
      const x = 182 + i * 87
      line(x, top - 65, x, top + (rows.length - 1) * gap + 60, grid, 1.5)
      txt(i * 25 + '', x, top - 89, 22, muted, 55, 500, 'center', true)
    }
    rows.forEach((r, i) => {
      const prev = old.find((x) => x.name === r.name)?.value || 0
      const q = ramp(old.length ? 0.17 : 0.25 + i * 0.04, old.length ? 0.38 : 0.47)
      const val = prev + (r.value - prev) * q
      const y = top + gap * i,
        c = [blue, orange, violet, navy][i],
        w = 3.48 * val
      txt(r.name, 141, y, 41, r.value === maxV ? navy : muted, 93, 600, 'right')
      box(182, y - 26, 348, 52, 8, '#dae5f4')
      if (w > 0.1) box(182, y - 26, w, 52, 8, c)
      if (r.value === maxV) shine(182 + w, y, 60, c)
      txt(Math.round(val) + '%', 651, y, 42, c, 109, 700, 'right', true)
    })
    txt('教学示意  /  非模型实测概率', 360, 886, 25, muted)
  }
  function append() {
    const [seed, ...rest] = parts
    const i = min(rest.length - 1, Math.floor(u * rest.length))
    const val = seed + rest.slice(0, i + 1).join('')
    box(66, 313, 588, 196, 24, '#fafdff', grid)
    txt('当前文本', 116, 360, 24, muted, 217, 500, 'left')
    txt(val, 360, 433, 49, navy, 519)
    const a = (u * rest.length) % 1
    path(
      [
        [490, 687],
        [630, 687, 630, 565],
        [630, 531],
      ],
      blue,
      3,
    )
    arrow(630, 528, -PI / 2, blue)
    path(
      [
        [102, 512],
        [102, 687, 218, 687],
      ],
      violet,
      3,
    )
    arrow(220, 687, 0, violet)
    group(360, 687, 1 + 0.07 * sin(a * PI), 1, () => {
      box(-112, -75, 224, 150, 22, blue)
      txt(rest[i], 0, 0, 70, paper, 184)
    })
    txt('预测 → 接回上文 → 再预测', 360, 870, 29, muted)
  }
  function source() {
    group(
      360,
      564,
      1,
      1,
      () => {
        box(-201, -249, 402, 508, 13, violet)
      },
      -0.12,
    )
    group(
      360,
      564,
      1,
      1,
      () => {
        box(-202, -248, 404, 506, 13, paper, navy, 2)
        txt('REFERENCE    /    01', -155, -197, 23, navy, 310, 700, 'left', true)
        line(-156, -157, 156, -157, navy, 3)
        parts.forEach((str, j) => {
          const y = -100 + j * 65
          txt(str, -154, y, 27, navy, 120, 600, 'left')
          line(-21, y, 127 - j * 11, y, '#96a8bc', 11)
        })
        for (let i = 0; i < 3; i++)
          line(-151, 164 + i * 25, 141 - i * 24, 164 + i * 25, '#cfdae3', 7)
        const q = ramp(0.53, 0.12)
        group(
          57,
          90,
          1.8 - 0.8 * q,
          q,
          () => {
            box(-145, -54, 290, 108, 6, '#fbf3ea', '#ca4436', 6)
            txt('有待核验', 0, 1, 54, '#ca4436', 260, 800)
          },
          -0.23,
        )
      },
      0.04 * sin(t),
    )
    txt('格式完整 ≠ 真实存在', 360, 896, 31, orange)
  }
  function sequence() {
    const math = visual === 'derive',
      n = parts.length
    parts.forEach((str, i) => {
      const y = 581 + (i - (n - 1) / 2) * (n === 4 ? 151 : 184)
      const q = ramp(0.02 + (i * 0.64) / n, 0.15)
      group(0, y + 30 * (1 - q), 1, q, () => {
        const col = colors[i]
        if (math) {
          if (i) arrow(360, -76, PI / 2, col)
          txt(str, 360, 0, 55, col, 557, 600, 'center', true)
        } else {
          box(58, -66, 604, 132, 18, '#ffffff', col + '56', 1.5)
          txt(pad(i + 1), 125, 0, 35, col, 80, 600, 'center', true)
          line(186, -32, 186, 32, col + '66', 2)
          lines(str, 415, 0, 33, 401, navy, 2)
        }
      })
    })
  }
  function check() {
    const q = ramp(0.55, 0.17)
    shine(360, 390, 178, violet)
    shine(360, 773, 185, blue)
    txt(parts[0], 360, 389, 104, violet, 476, 700)
    group(360, 581, 1, q, () => {
      line(-66, -19, 66, -19, navy, 14)
      line(-66, 20, 66, 20, navy, 14)
      line(-36, 65, 37, -65, orange, 13)
    })
    group(360, 785, 1.2 - 0.2 * q, q, () => txt(parts[1], 0, 0, 104, blue, 476, 700))
    if (q > 0)
      path(
        [
          [219, 864],
          [334, 841, 219 + 285 * q, 856],
        ],
        blue,
        4,
      )
  }
  function diff() {
    const [a, b] = parts
    let same = 0
    const left = Array.from(a),
      right = Array.from(b)
    while (same < min(left.length, right.length) && left[same] === right[same]) same++
    parts.forEach((str, j) => {
      const c = j ? blue : orange,
        q = ramp(j ? 0.32 : 0, 0.2)
      group(203 + j * 314, 587 + (1 - q) * 49, 1, 0.14 + 0.86 * q, () => {
        box(-145, -238, 290, 476, 24, '#ffffff', c + '90')
        txt(j ? 'B' : 'A', 0, -172, 60, c, 112, 700, 'center', true)
        line(-100, -114, 100, -114, c + '5c')
        const head = same ? Array.from(str).slice(0, same).join('') : ''
        const tail = Array.from(str)
          .slice(same)
          .join('')
          .replace(/^[，；。]/, '')
        if (head) lines(head, 0, tail ? -37 : 29, 30, 254, navy, 2)
        if (tail) lines(tail, 0, head ? 93 : 48, 34, 248, c, head ? 4 : 6)
      })
    })
    circle(360, 573, 33, paper, grid)
    txt('VS', 360, 573, 23, navy, 50, 700, 'center', true)
    txt(same ? '高亮两种写法的差异' : '对照两种做法', 360, 899, 25, muted)
  }
  function focus() {
    const mw = media?.videoWidth || media?.naturalWidth || media?.width
    const mh = media?.videoHeight || media?.naturalHeight || media?.height
    const zoom = ramp(0.22, 0.25) - ramp(0.82, 0.18)
    const z = 1 + zoom * (mw ? 0.65 : 0.08)
    const w = 602,
      h = 506
    const width = mw ? min(w, (h * mw) / mh) : w,
      height = mh ? min(h, (w * mh) / mw) : h
    const tx = mw ? width * (x / 100 - 0.5) : 157,
      ty = mh ? height * (y / 100 - 0.5) : 150
    const dx = tx * (z - 1),
      dy = ty * (z - 1)
    box(53, 304, w + 12, h + 12, 27, '#ddedff', violet + '56')
    g.save()
    g.beginPath()
    g.roundRect(59, 310, w, h, 21)
    g.clip()
    group(360 - dx, 563 - dy, z, 1, () => {
      if (mw && mh) g.drawImage(media, -width / 2, -height / 2, width, height)
      else {
        box(-301, -253, 602, 506, 20, '#f1f1fb')
        for (let k = 0; k < 3; k++)
          circle(-256 + k * 27, -209, 7, ['#fb897a', orange, '#51ce9a'][k])
        txt('操作示意', 232, -209, 19, '#596289', 117, 600, 'right')
        line(-301, -171, 301, -171, '#c1c8d8')
        txt(parts[0], -246, -119, 34, navy, 468, 700, 'left')
        box(-250, -60, 500, 139, 16, '#fff', '#b7bdd2')
        const input = Array.from(parts[1] || s.title)
        lines(
          input.slice(0, Math.ceil(input.length * ramp(0, 0.55))).join(''),
          0,
          9,
          29,
          452,
          navy,
          3,
        )
        box(70, 117, 174, 66, 14, '#624de1')
        txt(parts[2] || '确认', 157, 150, 29, paper, 153)
      }
    })
    const px = 360 + tx,
      py = 563 + ty
    const hit = (u - 0.56) / 0.26
    if (zoom > 0) {
      g.fillStyle = 'rgba(12,37,85,' + 0.19 * zoom + ')'
      g.beginPath()
      g.rect(59, 310, w, h)
      g.moveTo(px + 110, py)
      g.arc(px, py, 110, 0, tau)
      g.fill('evenodd')
      circle(px, py, 110, null, violet, 3)
    }
    if (hit > 0 && hit < 1) group(px, py, 1, 1 - hit, () => circle(0, 0, hit * 99, null, orange, 7))
    group(
      px - 109 * (1 - ramp(0.23, 0.33)),
      py + 79 * (1 - ramp(0.23, 0.33)),
      1 - 0.17 * max(0, 1 - Math.abs(hit) * 5),
      1,
      () => {
        path(
          [
            [0, 0],
            [9, 48],
            [20, 35],
            [31, 56],
            [42, 49],
            [30, 29],
            [48, 26],
            [0, 0],
          ],
          paper,
          3,
          navy,
        )
      },
    )
    g.restore()
    lines(parts[0], 360, 898, 32, 558, violet, 2)
  }
  g.lineCap = 'round'
  g.lineJoin = 'round'
  box(0, 0, 720, 1280, 0, paper)
  const shade = g.createLinearGradient(0, 0, 720, 990)
  shade.addColorStop(0, '#fff9e9')
  shade.addColorStop(0.48, '#fffefa')
  shade.addColorStop(1, '#eff6ff')
  box(0, 0, 720, 1280, 0, shade)
  for (let j = 0; j < 17; j++) line(8 + 44 * j, 260, 8 + 44 * j, 940, '#4675b719', 1)
  for (let j = 0; j < 16; j++) line(0, 263 + j * 44, 720, 263 + j * 44, '#4675b719', 1)
  for (const yy of [264, 924])
    for (const xx of [52, 668]) {
      line(xx - 7, yy, xx + 7, yy, '#63788e', 1)
      line(xx, yy - 7, xx, yy + 7, '#63788e', 1)
    }
  for (let j = 0; j < 20; j++)
    circle(
      30 + ((j * 89) % 663),
      288 + ((j * 103) % 609) + 8 * sin(t + j),
      j % 3 === 0 ? 2 : 1,
      '#3578ef38',
    )
  for (let k = 0; k < 3; k++) line(57 + k * 10, 91, 65 + k * 10, 70, accent, 5)
  txt(name.split(/[：:]/)[0] || courses[kind], 103, 82, 28, accent, 385, 600, 'left')
  txt(pad(index + 1) + ' / ' + pad(count), 661, 82, 25, muted, 149, 500, 'right', true)
  group(360, 177 + 14 * (1 - ease(t / 0.33)), 1, 0.72 + 0.28 * ease(t / 0.24), () => {
    font(60, 800)
    const w = min(296, g.measureText(s.title).width / 2 + 14)
    if (s.title && g.measureText(s.title).width < 1150) {
      const q = 0.45 + 0.55 * ease(t / 0.44)
      path(
        [
          [-w, 17],
          [-w + q * 2 * w, 9],
          [-w + q * 2 * w - 6, 30],
          [-w - 6, 36],
        ],
        null,
        1,
        '#ffdf59',
      )
    }
    lines(s.title, 0, 0, 60, 612, navy, 1, 800)
  })
  const illustrations = {
    blank,
    loop,
    tokens,
    vectors,
    attention: tokens,
    bars,
    append,
    source,
    steps: sequence,
    derive: sequence,
    check,
    focus,
    diff,
  }
  group(-1, 26, 0.95, 1, illustrations[visual])
  line(59, 955, 661, 955, grid)
  line(59, 955, 59 + 602 * progress, 955, accent, 3)
  circle(59 + 602 * progress, 955, 4, accent)
  // A silent 3:4 board clip preserves bespoke illustrations above the editable captions.
  if (context?.boardPlate && media?.videoWidth && media.readyState>=2)
    g.drawImage(media,0,0,720,960)
  if (s.teach.reactions && reactionPanel(g,s,t,context,stickers,lines)) return
  const cue = cuesFor(s, seconds).find((cue) => cue.start <= t && cue.end > t)
  if (cue) lines(cue.text, 341, 1032, 42, 562, navy, 2, 700)
  txt(courses[kind], 59, 1156, 21, muted, 220, 600, 'left')
  txt(s.audio ? 'AI 合成旁白' : 'FRAMEBAY', 651, 1156, 20, muted, 224, 500, 'right')
}
