import {
  sizes,
  styles,
  effects,
  scene,
  demo,
  validate,
  attach,
  fitVoiceBatch,
} from './project.js'
import { paint } from './paint.js'
const $ = (id) => document.getElementById(id),
  icon = (n) => '<i data-lucide="' + n + '"></i>',
  icons = () => lucide.createIcons()
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&quot;')
const fmt = (t) =>
  String(Math.floor(Math.round(t * 10) / 600)).padStart(2, '0') +
  ':' +
  ((Math.round(t * 10) % 600) / 10).toFixed(1).padStart(4, '0')
const modal = $('modal'),
  canvas = $('preview'),
  assets = new Map(),
  players = new Map(),
  undo = [],
  redo = []
let p,
  i = 0,
  t = 0,
  tab = 0,
  filter = 0,
  muted = false,
  playing = false,
  base,
  loop,
  toastTimer,
  saved,
  queue = Promise.resolve(),
  voice = 'chaowen',
  speed = 1,
  job
function toast(msg) {
  clearTimeout(toastTimer)
  $('toast').textContent = msg
  toastTimer = setTimeout(() => ($('toast').textContent = ''), 4200)
}
function fail(err) {
  if (modal.open) $('notice').textContent = err.message
  else toast(err.message)
}
async function api(path, data, method = data ? 'POST' : 'GET', headers = {}) {
  const res = await fetch('/api/' + path, {
    method,
    body: data instanceof File ? data : JSON.stringify(data),
    headers:
      data instanceof File
        ? {}
        : { 'Content-Type': 'application/json', ...headers },
  })
  const out = await res.json()
  if (!res.ok) throw Error(out.error)
  return out
}
const current = () => p.scenes[i],
  offset = (j) => p.scenes.slice(0, j).reduce((n, s) => n + s.duration, 0),
  total = () => offset(p.scenes.length)
function save() {
  const snapshot = JSON.stringify(p)
  $('saved').textContent = '保存中…'
  queue = queue
    .then(async () => {
      if (snapshot !== saved) {
        const digest = await crypto.subtle.digest(
          'SHA-256',
          new TextEncoder().encode(saved),
        )
        const tag = Array.from(new Uint8Array(digest), (v) =>
          v.toString(16).padStart(2, '0'),
        ).join('')
        saved = JSON.stringify(
          await api('project', JSON.parse(snapshot), 'PUT', {
            'If-Match': '"' + tag + '"',
          }),
        )
      }
      $('saved').textContent = '已保存'
    })
    .catch((e) => {
      $('saved').textContent = '未保存'
      fail(e)
    })
}
function change(fn, j = i, seek = true, keepInputs = false) {
  stop()
  const next = structuredClone(p)
  try {
    fn(next, next.scenes[i])
    const checked = validate(next, assets)
    undo.push({ p, i, t })
    if (undo.length > 60) undo.shift()
    redo.length = 0
    p = checked
    i = Math.min(j, p.scenes.length - 1)
    t =
      offset(i) +
      (seek
        ? 0
        : Math.max(0, Math.min(t - offset(i), current().duration - 0.001)))
    save()
  } catch (err) {
    fail(err)
    keepInputs = false
  }
  if (keepInputs) {
    tracks()
    position()
    $('undo').disabled = false
    $('redo').disabled = true
    $('end').textContent = fmt(total())
  } else redraw()
}
function history(a, b) {
  if (!a.length) return
  stop()
  b.push({ p, i, t })
  ;({ p, i, t } = a.pop())
  save()
  redraw()
}
function dialog(title, html) {
  stop()
  modal.innerHTML =
    '<div class="head"><b>' +
    title +
    '</b><button id="close">' +
    icon('x') +
    '</button></div>' +
    html +
    '<p class="hint" id="notice"></p>'
  $('close').onclick = () => modal.close()
  icons()
  modal.showModal()
}
function media(id, key = id) {
  if (!id) return null
  if (players.has(key)) return players.get(key)
  const a = assets.get(id),
    el = document.createElement(a.kind === 'image' ? 'img' : a.kind)
  el.preload = 'auto'
  el.src = a.url
  el.onloadeddata = el.onload = () => {
    if (!playing) draw()
  }
  el.onseeked = () => {
    if (!playing) draw()
  }
  el.onerror = () => toast('浏览器无法解码 ' + a.name)
  players.set(key, el)
  return el
}
function sync(el, pos, vol, active = true) {
  if (!el || el.tagName === 'IMG') return
  el.volume = vol
  el.muted = muted
  if (active && Math.abs(el.currentTime - pos) > (playing ? 0.18 : 0.015))
    el.currentTime = pos
  if (playing && active && el.paused && !el.ended)
    el.play().catch((e) => {
      if (e.name !== 'AbortError') toast(e.message)
    })
  else if (!playing || !active) el.pause()
}
function draw() {
  const s = current(),
    local = t - offset(i)
  paint(canvas, s, local, media(s.asset))
}
function position() {
  const s = current(),
    local = t - offset(i),
    v = media(s.asset),
    audio = media(s.audio),
    bg = media(p.music, 'music' + p.music)
  sync(v, s.start + local, s.volume)
  sync(audio, local, 1, !audio || local < assets.get(s.audio).duration)
  if (bg) {
    bg.loop = true
    sync(bg, t % assets.get(p.music).duration, p.musicVolume)
  }
  draw()
  $('now').textContent = fmt(t)
  $('cursor').style.left = (100 * t) / total() + '%'
}
function pauseMedia() {
  players.forEach((el) => el.pause?.())
}
function stop() {
  if (!playing) return
  playing = false
  cancelAnimationFrame(loop)
  pauseMedia()
  playIcon()
}
function playIcon() {
  $('play').innerHTML = icon(playing ? 'pause' : 'play')
  icons()
}
function jump(sec) {
  const j = p.scenes.findIndex((s, k) => offset(k + 1) > sec)
  t = Math.min(total(), Math.max(0, sec))
  const next = j < 0 ? p.scenes.length - 1 : j
  if (i !== next) {
    pauseMedia()
    i = next
    inspector()
    document
      .querySelectorAll('#clips button')
      .forEach((b, k) => b.classList.toggle('selected', i === k))
  }
  position()
}
function select(j) {
  stop()
  jump(offset(j))
}
function toggle() {
  if (playing) return stop()
  if (t >= total()) jump(0)
  playing = true
  base = performance.now() - t * 1000
  playIcon()
  function tick() {
    jump((performance.now() - base) / 1000)
    if (t >= total()) return stop()
    const sc = $('scroller'),
      x = $('cursor').offsetLeft
    if (x > sc.scrollLeft + sc.clientWidth - 35 || x < sc.scrollLeft)
      sc.scrollLeft = Math.max(0, x - 80)
    loop = requestAnimationFrame(tick)
  }
  tick()
}
function thumb(s) {
  const a = assets.get(s.asset)
  if (a) {
    const el = document.createElement(a.kind === 'image' ? 'img' : 'video')
    el.muted = true
    el.preload = 'metadata'
    el.src = a.url + (a.kind === 'video' ? '#t=' + (s.start + 0.01) : '')
    return el
  }
  const el = document.createElement('canvas')
  el.width = 320
  el.height = 180
  paint(el, scene({ style: s.style }), 1)
  return el
}
function card(id, name, el, action, tip) {
  const b = document.createElement('button')
  b.innerHTML = '<div class="thumb"></div><span>' + esc(name) + '</span>'
  b.firstChild.append(el)
  b.title = tip
  b.onclick = action
  $(id).append(b)
}
function apply(a) {
  if (a.kind === 'audio') {
    tab = 2
    change((n) => (n.music = a.id))
    return
  }
  change((n, s) => {
    s.asset = a.id
    s.start = 0
    if (a.kind === 'video') {
      s.duration = Math.min(60, a.duration)
      s.title = s.caption = ''
    }
  })
}
function library() {
  $('styles').replaceChildren()
  $('assets').replaceChildren()
  for (const [style, name] of Object.entries(styles))
    card(
      'styles',
      name,
      thumb({ style }),
      () => change((n, s) => Object.assign(s, { style, asset: '', start: 0 })),
      '替换当前画面',
    )
  const all = [...assets.values()].reverse()
  const signal = all.find((a) => a.name === '信号之间.mp4')
  if (signal)
    card(
      'styles',
      '信号之间',
      thumb({ asset: signal.id, start: 2 }),
      () => apply(signal),
      '替换为 HyperFrames 片头',
    )
  $('assetCount').textContent = all.length - Number(!!signal)
  for (const a of all) {
    if (a === signal) continue
    if (filter && (filter === 2) !== (a.kind === 'audio')) continue
    const el =
      a.kind === 'audio'
        ? document.createElement('i')
        : thumb({ asset: a.id, start: 0 })
    if (a.kind === 'audio') el.dataset.lucide = 'audio-lines'
    card(
      'assets',
      a.name,
      el,
      () => apply(a),
      a.name + ' · ' + (a.kind === 'audio' ? '设为背景音乐' : '替换当前画面'),
    )
  }
  icons()
}
async function upload(files) {
  for (const file of files) {
    toast('正在导入 ' + file.name)
    try {
      const a = await api('assets?name=' + encodeURIComponent(file.name), file)
      assets.set(a.id, a)
      library()
      inspector()
      toast('已导入，点击素材即可使用')
    } catch (e) {
      fail(e)
    }
  }
  $('file').value = ''
}
function tabs(id, fn) {
  Array.from($(id).children).forEach(
    (el, k) =>
      (el.onclick = () => {
        Array.from($(id).children).forEach((b) =>
          b.classList.toggle('on', el === b),
        )
        fn(k)
      }),
  )
}
function options(obj, val) {
  return Object.entries(obj)
    .map(
      ([k, v]) =>
        '<option value="' +
        k +
        '" ' +
        (k === val ? 'selected' : '') +
        '>' +
        esc(v) +
        '</option>',
    )
    .join('')
}
const audioOptions = () =>
  Object.fromEntries([
    ['', '无'],
    ...[...assets.values()]
      .filter((a) => a.kind === 'audio')
      .map((a) => [a.id, a.name]),
  ])
const field = (id, name, value, type = 'text', extra = '') =>
  '<label for="' +
  id +
  '">' +
  name +
  '</label><input id="' +
  id +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '" ' +
  extra +
  '>'
function inspector() {
  const s = current(),
    a = assets.get(s.asset),
    area = $('inspect')
  $('sceneLabel').textContent = '镜头 ' + String(i + 1).padStart(2, '0')
  $('type').textContent = a
    ? a.kind === 'image'
      ? '图片'
      : '视频'
    : styles[s.style]
  Array.from($('tabs').children).forEach((b, k) =>
    b.classList.toggle('on', k === tab),
  )
  if (tab === 0) {
    area.innerHTML =
      field('title', '标题', s.title, 'text', 'maxlength="80"') +
      '<label for="caption">字幕</label><textarea id="caption" rows="2" maxlength="200">' +
      esc(s.caption) +
      '</textarea><div class="row"><section>' +
      field(
        'duration',
        '时长 (秒)',
        s.duration,
        'number',
        'step=".1" min=".5" max="60"',
      ) +
      '</section><section>' +
      field(
        'start',
        '入点 (秒)',
        s.start,
        'number',
        'step=".1" min="0" ' + (a?.kind === 'video' ? '' : 'disabled'),
      ) +
      '</section></div>' +
      (a
        ? '<p class="hint">' +
          esc(a.name) +
          (a.duration ? ' · ' + a.duration.toFixed(2) + ' s' : '') +
          '</p>'
        : '') +
      '<label>画面效果</label><div class="fx">' +
      Object.entries(effects)
        .map(
          ([key, v]) =>
            '<button data-key="' +
            key +
            '" class="' +
            (s.effect === key ? 'on' : '') +
            '">' +
            v +
            '</button>',
        )
        .join('') +
      '</div>'
    for (const key of ['title', 'caption', 'duration', 'start']) {
      const input = $(key)
      input.onchange = () =>
        change(
          (n, x) => {
            x[key] = input.type === 'number' ? input.valueAsNumber : input.value
            if (
              key === 'start' &&
              a?.kind === 'video' &&
              x.start + x.duration > a.duration
            ) {
              x.duration = Math.round((a.duration - x.start) * 1000) / 1000
              $('duration').value = x.duration
            }
          },
          i,
          false,
          true,
        )
      input.oninput = () => {
        if (input.type !== 'number') {
          stop()
          paint(
            canvas,
            { ...current(), [key]: input.value },
            t - offset(i),
            media(s.asset),
          )
        }
      }
    }
    area
      .querySelectorAll('.fx button')
      .forEach(
        (b) =>
          (b.onclick = () =>
            change((n, x) => (x.effect = b.dataset.key), i, false)),
      )
  } else if (tab === 1) {
    area.innerHTML =
      '<label for="narration">旁白文案</label><textarea id="narration" rows="3" maxlength="300">' +
      esc(s.narration) +
      '</textarea><div class="row"><section><label for="voice">本地音色</label><select id="voice">' +
      options({ chaowen: '超文', xiao_ya: '小雅' }, voice) +
      '</select></section><section>' +
      field(
        'speed',
        '语速',
        speed,
        'number',
        'min=".75" max="1.5" step=".05"',
      ) +
      '</section></div><p class="hint">小雅训练数据限非商业用途。修改文案或音色后请重新生成。</p><button class="primary wide" id="speak">' +
      icon('mic') +
      '生成本镜配音</button><button class="soft wide" id="batch">为全部文案生成配音</button><label for="audio">配音轨</label><select id="audio">' +
      options(audioOptions(), s.audio) +
      '</select>' +
      (s.audio
        ? '<div id="audition"><audio controls src="' +
          assets.get(s.audio).url +
          '"></audio><button class="wide soft" id="match">匹配配音时长 · ' +
          assets.get(s.audio).duration.toFixed(2) +
          ' 秒</button></div>'
        : '')
    if (s.audio)
      $('match').onclick = () =>
        change(
          (n, x) =>
            (x.duration = Math.max(
              0.5,
              Math.ceil(assets.get(x.audio).duration * 100) / 100,
            )),
        )
    $('narration').onchange = (e) =>
      change(
        (n, x) => {
          x.narration = e.target.value
          x.audio = ''
          $('audio').value = ''
          if ($('audition')) $('audition').hidden = true
        },
        i,
        false,
        true,
      )
    $('voice').onchange = (e) => (voice = e.target.value)
    $('speed').onchange = (e) => (speed = e.target.valueAsNumber)
    $('speak').onclick = () => speak(false)
    $('batch').onclick = () => speak(true)
    $('audio').onchange = (e) =>
      change((n, x) => attach(x, assets.get(e.target.value)))
  } else {
    area.innerHTML =
      field(
        'volume',
        '视频原声 · ' + Math.round(s.volume * 100) + '%',
        s.volume,
        'range',
        'min="0" max="1" step=".01" ' + (a?.sound ? '' : 'disabled'),
      ) +
      '<label>背景音乐 · 循环播放</label><select id="bg">' +
      options(audioOptions(), p.music) +
      '</select>' +
      field(
        'musicVolume',
        '音乐音量 · ' + Math.round(p.musicVolume * 100) + '%',
        p.musicVolume,
        'range',
        'min="0" max="1" step=".01"',
      ) +
      (p.music
        ? '<audio controls src="' + assets.get(p.music).url + '"></audio>'
        : '') +
      '<p class="hint">导入音频后可选作全片配乐，或在 AI 配音中指定为单镜旁白。</p>'
    $('bg').onchange = (e) =>
      change((n) => (n.music = e.target.value), i, false)
    $('volume').onchange = (e) =>
      change((n, x) => (x.volume = +e.target.value), i, false)
    $('musicVolume').onchange = (e) =>
      change((n) => (n.musicVolume = +e.target.value), i, false)
  }
  icons()
}
async function speak(all) {
  const list = p.scenes
    .map((s, j) => ({ s, j }))
    .filter(({ s, j }) => (all || j === i) && s.narration.trim())
  if (!list.length) return toast('请先填写旁白文案')
  dialog(
    '本地神经配音',
    '<p id="speaking" role="status"></p><ul id="voiceResults" class="hint" hidden></ul>',
  )
  $('close').disabled = true
  modal.oncancel = (e) => e.preventDefault()
  try {
    const generated = []
    let failed
    for (const [k, item] of list.entries()) {
      $('speaking').textContent = '正在合成 ' + (k + 1) + ' / ' + list.length
      try {
        const a = await api('voice', { text: item.s.narration, voice, speed })
        assets.set(a.id, a)
        generated.push({ j: item.j, audio: a })
      } catch (e) {
        failed = { j: item.j, message: '未取得配音合成结果：' + e.message }
        break
      }
    }
    const { scenes, skipped } = fitVoiceBatch(p, generated, assets)
    const attached = generated.length - skipped.length
    if (attached) change((n) => (n.scenes = scenes))
    if (!skipped.length && !failed) {
      modal.close()
      return
    }
    const summary = ['已挂载 ' + attached + ' 个镜头。']
    if (skipped.length)
      summary.push(skipped.length + ' 段已生成的配音未挂载，已保留在素材库。')
    const remaining = list.length - generated.length - (failed ? 1 : 0)
    if (remaining) summary.push('其后 ' + remaining + ' 个镜头未开始合成。')
    $('speaking').textContent = summary.join('')
    const issues = skipped.map(({ j, reason }) => ({
      j,
      message: '未挂载：' + reason,
    }))
    if (failed) issues.push(failed)
    const results = $('voiceResults')
    for (const { j, message } of issues) {
      const detail = document.createElement('li')
      const title = p.scenes[j].title.trim()
      detail.textContent =
        '第 ' + (j + 1) + ' 镜' + (title ? '「' + title + '」' : '') + ' ' + message
      results.append(detail)
    }
    results.hidden = false
  } catch (e) {
    fail(e)
  } finally {
    $('close').disabled = false
    modal.oncancel = null
    library()
    inspector()
  }
}
const peaks = new Map()
async function waveform(btn, a, duration) {
  if (!a.name.startsWith('小雅 · ') && !a.name.startsWith('超文 · ')) return
  if (!peaks.has(a.id))
    peaks.set(
      a.id,
      (async () => {
        const data = await (await fetch(a.url)).arrayBuffer()
        const buffer = await new OfflineAudioContext(
          1,
          1,
          22050,
        ).decodeAudioData(data)
        const samples = buffer.getChannelData(0),
          out = new Float32Array(360)
        for (let j = 0; j < samples.length; j++) {
          const k = Math.floor((j * 360) / samples.length)
          out[k] = Math.max(out[k], Math.abs(samples[j]))
        }
        return out
      })(),
    )
  try {
    const samples = await peaks.get(a.id)
    if (!btn.isConnected) return
    const strip = document.createElement('canvas')
    strip.width = 720
    strip.height = 32
    strip.style.width = (100 * a.duration) / duration + '%'
    const c = strip.getContext('2d')
    c.fillStyle = '#77ebc9'
    samples.forEach((v, k) =>
      c.fillRect(k * 2, 16 - v * 16, 1, Math.max(1, v * 32)),
    )
    btn.title = a.name
    btn.replaceChildren(strip)
  } catch {
    /* Keep the label for unavailable audio decoders. */
  }
}
function tracks() {
  const sc = $('scroller'),
    line = $('timeline'),
    len = total(),
    width =
      Math.max(sc.clientWidth - 36, 60 * p.scenes.length) * +$('zoom').value
  line.style.width = width + 'px'
  const step =
    [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60].find((v) => (width * v) / len > 58) ||
    60
  $('ruler').style.setProperty('--tick', (100 * step) / len / 5 + '%')
  $('ruler').replaceChildren()
  for (let x = 0; x < len - 0.01; x += step) {
    const mark = document.createElement('span')
    mark.style.left = (x / len) * 100 + '%'
    mark.textContent = x + 's'
    $('ruler').append(mark)
  }
  $('clips').replaceChildren()
  $('voices').replaceChildren()
  p.scenes.forEach((s, k) => {
    const pct = (s.duration / len) * 100,
      b = document.createElement('button'),
      v = document.createElement('button')
    b.style.width = v.style.width = pct + '%'
    b.classList.toggle('selected', k === i)
    b.draggable = true
    b.title = '点击定位，拖动排序'
    b.innerHTML =
      '<div class="strip"></div><span>' +
      esc(s.title || assets.get(s.asset)?.name || styles[s.style]) +
      ' · ' +
      Number(s.duration.toFixed(2)) +
      's</span>'
    const img = thumb(s)
    b.firstChild.append(img)
    for (
      let n = 1;
      n < Math.min(12, Math.round((width * pct) / 100 / 100));
      n++
    ) {
      const clone = img.cloneNode()
      if (img.tagName === 'CANVAS') clone.getContext('2d').drawImage(img, 0, 0)
      b.firstChild.append(clone)
    }
    b.onclick = (e) => {
      stop()
      jump(at(e))
    }
    b.ondragstart = (e) => e.dataTransfer.setData('text/plain', String(k))
    b.ondragover = (e) => e.preventDefault()
    b.ondrop = (e) => {
      e.preventDefault()
      const index = e.dataTransfer.getData('text/plain')
      if (/^\d+$/.test(index) && +index < p.scenes.length)
        change((n) => n.scenes.splice(k, 0, ...n.scenes.splice(+index, 1)), k)
    }
    v.classList.toggle('empty', !s.audio)
    v.innerHTML = s.audio
      ? icon('audio-lines') + esc(assets.get(s.audio).name)
      : icon('plus') + '配音'
    if (s.audio) waveform(v, assets.get(s.audio), s.duration)
    v.onclick = () => {
      select(k)
      tab = 1
      inspector()
    }
    $('clips').append(b)
    $('voices').append(v)
  })
  $('music').innerHTML =
    '<button class="' +
    (p.music ? '' : 'empty') +
    '">' +
    (p.music
      ? icon('music') + esc(assets.get(p.music).name)
      : icon('plus') + '添加背景音乐') +
    '</button>'
  $('music').firstChild.onclick = () => {
    tab = 2
    inspector()
  }
  icons()
}
function at(e) {
  const r = $('timeline').getBoundingClientRect()
  return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * total()
}
function redraw() {
  $('projectName').textContent = p.name
  $('ratio').value = p.ratio
  $('undo').disabled = !undo.length
  $('redo').disabled = !redo.length
  $('delete').disabled = p.scenes.length === 1
  $('end').textContent = fmt(total())
  $('count').textContent = p.scenes.length + ' 个镜头'
  ;[canvas.width, canvas.height] = sizes[p.ratio]
  inspector()
  tracks()
  position()
}
function replace(next) {
  try {
    const newP = validate(next, assets)
    modal.close()
    tab = 0
    change((n) => Object.assign(n, newP), 0)
  } catch (e) {
    fail(e)
  }
}
$('files').onclick = () => {
  dialog(
    '工程管理',
    field('rename', '工程名称', p.name, 'text', 'maxlength="80"') +
      '<button id="apply" class="primary wide">保存名称</button><button class="soft wide" id="reload">载入服务端最新工程</button><button class="soft wide" id="backup">下载工程 JSON</button><label>打开工程 JSON</label><input type="file" id="import" accept=".json"><button id="new" class="soft wide">新建空白工程</button><p class="hint">本机仅保存一个当前工程，编辑后自动保存。新建或打开前建议下载备份。素材单独保存在本机。</p>',
  )
  $('apply').onclick = () => {
    const name = $('rename').value
    modal.close()
    change((n) => (n.name = name), i, false)
  }
  $('new').onclick = () =>
    replace({ ...demo, name: '未命名工程', scenes: [scene()] })
  $('backup').onclick = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }),
    )
    a.download = p.name + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  $('reload').onclick = () => location.reload()
  $('import').onchange = async (e) => {
    try {
      replace(JSON.parse(await e.target.files[0].text()))
    } catch (err) {
      fail(err)
    }
  }
}
$('story').onclick = () => {
  dialog(
    '文案成片',
    '<p class="hint">按换行或句末标点拆分镜头，自动匹配时长和动态场景。用「标题 | 旁白」指定字幕和配音文案。生成后可撤销。</p><textarea id="script" rows="7" placeholder="日出 | 第一束光穿过云层。&#10;远行 | 新一天的旅程开始了。"></textarea><label>动态场景</label><select id="preset">' +
      options({ '': '轮换场景', ...styles }, '') +
      '</select><label for="dub">同步生成旁白</label><select id="dub"><option value="">只生成分镜</option><option value="chaowen">超文 · 中文</option><option value="xiao_ya">小雅 · 训练数据限非商用</option></select><button class="primary wide" id="generate">生成并替换时间线</button>',
  )
  $('generate').onclick = async () => {
    try {
      const draft = await api('story', {
        text: $('script').value,
        style: $('preset').value || undefined,
        ratio: p.ratio,
      })
      const dub = $('dub').value
      if (dub) voice = dub
      replace(draft)
      tab = 1
      inspector()
      if (dub) await speak(true)
    } catch (e) {
      fail(e)
    }
  }
}
async function exporting() {
  if (job?.status === 'running') return
  if (job?.status === 'done') {
    dialog(
      '导出完成',
      '<a href="' +
        job.url +
        '" download="' +
        esc(job.name) +
        '.mp4" class="primary wide">下载上次成片</a><button id="again" class="soft wide">重新导出当前工程</button>',
    )
    $('again').onclick = () => {
      job = null
      modal.close()
      exporting()
    }
    return
  }
  const name = p.name
  dialog(
    '导出 MP4',
    '<p>' +
      esc(name) +
      ' · ' +
      sizes[p.ratio].join(' × ') +
      ' · 24 fps</p><progress id="bar" max="100" value="0"></progress><p class="hint" id="percent">准备渲染…</p>',
  )
  $('export').disabled = true
  try {
    job = await api('render', p)
    while (!['done', 'error'].includes(job.status)) {
      await new Promise((resolve) => setTimeout(resolve, 550))
      job = await api('jobs/' + job.id)
      if ($('bar')) {
        $('bar').value = job.progress
        $('percent').textContent = '正在导出 ' + job.progress + '%'
      }
    }
    if (job.status === 'error') throw Error(job.error)
    job.name = name
    if (modal.open && $('bar')) {
      modal.close()
      exporting()
    } else toast('导出完成，点击导出 MP4 下载')
  } catch (e) {
    fail(e)
  } finally {
    $('export').disabled = false
  }
}
$('export').onclick = exporting
$('play').onclick = canvas.onclick = toggle
$('prev').onclick = () => select(Math.max(0, i - 1))
$('next').onclick = () => select(Math.min(p.scenes.length - 1, i + 1))
$('full').onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : canvas.requestFullscreen()
$('mute').onclick = () => {
  muted = !muted
  $('mute').innerHTML = icon(muted ? 'volume-x' : 'volume-2')
  icons()
  position()
}
$('mute').innerHTML = icon('volume-2')
$('undo').onclick = () => history(undo, redo)
$('redo').onclick = () => history(redo, undo)
$('zoom').oninput = tracks
$('fit').onclick = () => {
  $('zoom').value = 1
  tracks()
}
$('copy').onclick = () =>
  change((n, s) => n.scenes.splice(i + 1, 0, structuredClone(s)), i + 1)
$('delete').onclick = () => change((n) => n.scenes.splice(i, 1))
$('add').onclick = () =>
  change((n) => n.scenes.splice(i + 1, 0, scene()), i + 1)
$('cut').onclick = () => {
  const s = current(),
    d = t - offset(i)
  if (d < 0.5 || s.duration - d < 0.5) return toast('分割两侧至少保留 0.5 秒')
  if (s.audio) return toast('分割前请先在配音轨选择「无」，再分别配音')
  change((n, x) => {
    const after = {
      ...x,
      duration: x.duration - d,
      start: assets.get(x.asset)?.kind === 'video' ? x.start + d : 0,
    }
    x.duration = d
    n.scenes.splice(i + 1, 0, after)
  }, i + 1)
}
$('ratio').onchange = (e) => change((n) => (n.ratio = e.target.value), i, false)
$('ruler').onpointerdown = (e) => {
  stop()
  $('ruler').setPointerCapture(e.pointerId)
  jump(at(e))
}
$('ruler').onpointermove = (e) => {
  if ($('ruler').hasPointerCapture(e.pointerId)) jump(at(e))
}
$('upload').onclick = $('drop').onclick = () => $('file').click()
$('file').onchange = (e) => upload(e.target.files)
$('drop').ondragover = (e) => {
  e.preventDefault()
  $('drop').classList.add('drag')
}
$('drop').ondragleave = () => $('drop').classList.remove('drag')
$('drop').ondrop = (e) => {
  e.preventDefault()
  $('drop').classList.remove('drag')
  upload(e.dataTransfer.files)
}
tabs('filter', (k) => {
  filter = k
  library()
})
tabs('tabs', (k) => {
  tab = k
  inspector()
})
document.onkeydown = (e) => {
  if (
    modal.open ||
    ['INPUT', 'TEXTAREA', 'SELECT', 'AUDIO'].includes(e.target.tagName)
  )
    return
  if (e.code === 'Space') {
    e.preventDefault()
    toggle()
  }
  if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ') {
    e.preventDefault()
    $(e.shiftKey ? 'redo' : 'undo').click()
  }
  if (['ArrowLeft', 'ArrowRight'].includes(e.code)) {
    e.preventDefault()
    stop()
    jump(t + (e.code === 'ArrowLeft' ? -1 : 1) / 24)
  }
}
try {
  const [project, list] = await Promise.all([api('project'), api('assets')])
  list.assets.reverse().forEach((a) => assets.set(a.id, a))
  p = validate(project, assets)
  saved = JSON.stringify(project)
  $('saved').textContent = '本地工程'
  library()
  playIcon()
  redraw()
  new ResizeObserver(tracks).observe($('scroller'))
} catch (e) {
  console.error(e)
  fail(e)
}
