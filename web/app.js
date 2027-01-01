import { gifPlayer, stickerClock } from './gifs.js'
import { browsePack } from './pack.js'
import { cuesFor } from './subtitles.js'
import { teachingTemplates } from './courses.js'
import { courseEditor } from './teachui.js'
import { courses, diagrams, visualNames } from './teaching.js'
import { lessonEditor } from './lessonui.js'
import { lessonId, speakers } from './lesson.js'
import {
  frameSize,
  styles,
  effects,
  scene,
  replyScene,
  chatFrame,
  chatImageIds,
  demo,
  validate,
  attach,
  fitVoiceBatch,
} from './project.js'
import { PreviewAudio, audioPlan } from './preview.js'
const soundtrack = new PreviewAudio()
import { paint } from './paint.js'
import { readTemplates } from './templates.js'
import { downloadableExport } from './export.js'
import { readVoiceCatalog, readVoiceWaveformAudio, referenceTranscript, voiceGroups, voicePickerView, voiceProgress, voiceRequest, voiceStatus, voiceStyle } from './voices.js'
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
  redo = [],
  voiceSettings = { voice: 'chaowen', style: '', speed: 1, referenceAssetId: '', referenceText: '' },
  voicePickers = new WeakMap()
let courseBackend=false
let p,
  i = 0,
  t = 0,
  tab = 0,
  filter = 0,
  muted = false,
  playing = false,
  playback = 0,
  loop,
  toastTimer,
  saved,
  queue = Promise.resolve(),
  voiceCatalog = { state: 'idle', voices: [] },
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
  if ((path==='project'||path==='render') && data?.scenes?.some(s=>s.teach)) {
    if (data.scenes.some(s=>s.teach?.reactions)) await api('library?page=1')
    const {templates}=await api('templates')
    if (!Object.keys(courses).every(id=>templates.some(t=>t.id===id)))
      throw Error('当前服务版本不支持教学图示。请先更新工作站服务，再保存或导出。')
  }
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
function pauseSamples() {
  document.querySelectorAll('.voice-sample audio').forEach((audio) => audio.pause())
}
modal.addEventListener('close', pauseSamples)
function dialog(title, html) {
  pauseSamples()
  stop()
  modal.innerHTML =
    '<div class="head"><b id="modalTitle">' +
    title +
    '</b><button id="close" aria-label="关闭弹窗">' +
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
  if (a.kind === 'video') {
    el.playsInline = true
    el.dataset.silent = String(!a.sound)
  }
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
  el.muted = muted || el.dataset.silent === 'true' || vol === 0
  if (active && Math.abs(el.currentTime - pos) > (playing ? 0.18 : 0.015))
    el.currentTime = pos
  if (playing && active && el.paused && !el.ended)
    el.play().catch((e) => {
      if (e.name !== 'AbortError') toast(e.message)
    })
  else if (!playing || !active) el.pause()
}
const gifPlayers = new Map()
function visual(id, seconds, key) {
  const item=assets.get(id)
  if (!item || seconds===null) return null
  if (!(item.gifDelays?.length>1)) return media(id)
  const slot=key+':'+id
  let player=gifPlayers.get(slot)
  gifPlayers.delete(slot)
  if (!player) player=gifPlayer(item)
  gifPlayers.set(slot,player)
  if (gifPlayers.size>8) {
    const first=gifPlayers.keys().next().value
    gifPlayers.get(first).close()
    gifPlayers.delete(first)
  }
  const task=player.seek(seconds)
  if (task && task!==player.task) {
    player.task=task
    task.then(()=>{if(!playing && gifPlayers.has(slot)) draw()}).catch(e=>{
      if (gifPlayers.has(slot)) { player.close(); toast(e.message) }
    })
  }
  return player.canvas
}
function drawScene(s) {
  const chat = chatFrame(p, i, assets)
  const local = t - offset(i)
  const now=chat && !playing && local===0 ? 0.25 : local
  const images=chatImageIds(s,chat).map((id,k)=>visual(id,stickerClock(s,chat,now,k),k))
  paint(canvas,s,now,visual(s.asset,s.start+now,'main'),chat,images)
}
function draw() {
  drawScene(current())
}
function position() {
  const s = current(),
    local = t - offset(i)
  sync(media(s.asset), s.start + local, s.volume)
  if (p.music && assets.get(p.music).duration > 600) {
    const bg = media(p.music, 'music' + p.music)
    bg.loop = true
    sync(bg, t % assets.get(p.music).duration, p.musicVolume)
  }
  const level = soundtrack.level()
  $('level').value = level
  $('level').title =
    '旁白与配乐峰值 ' + (level === -60 ? '静音' : level + ' dB')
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
  playback++
  soundtrack.stop()
  $('level').value = -60
  $('level').title = '旁白与配乐峰值'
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
async function toggle() {
  pauseSamples()
  if (playing) return stop()
  if (t >= total()) jump(0)
  playing = true
  const start = t,
    session = ++playback
  playIcon()
  let elapsed
  try {
    // Stream very long music rather than decoding hour-long files into RAM.
    const clips = audioPlan(p, assets, start).filter(
      (c) => !c.loop || assets.get(c.id).duration <= 600,
    )
    const pending = soundtrack.play(clips, assets)
    soundtrack.mute(muted)
    if (muted) toast('预览已静音，点扬声器恢复')
    else if (
      !clips.length &&
      !p.music &&
      !p.scenes.slice(i).some((s) => s.volume && assets.get(s.asset)?.sound)
    )
      toast('剩余画面没有声音，可在「AI 配音」生成旁白或添加背景音乐')
    elapsed = await pending
  } catch (e) {
    if (session === playback) {
      stop()
      toast('预览音频启动失败：' + e.message)
    }
    return
  }
  if (session !== playback || !elapsed) return
  function tick() {
    jump(start + elapsed())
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
  el.width = s.teach ? 180 : 320
  el.height = s.teach ? 320 : 180
  if (s.teach) paint(el, s, s.duration*.75, null, chatFrame(p,p.scenes.indexOf(s),assets))
  else paint(el, scene({ style: s.style }), 1)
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
function putReaction(id, cue) {
  change((n,s)=>{
    const ids=[...(s.teach.reactions??[])]
    while(ids.length<=cue) ids.push('')
    ids[cue]=id
    while(ids.length && !ids.at(-1)) ids.pop()
    if (ids.length) s.teach.reactions=ids
    else delete s.teach.reactions
  },i,false)
}
function openPack(forceCue) {
  const s=current()
  const mode=forceCue!==undefined || (s.teach && s.teach.visual!=='focus')?'teach':s.chat?'chat':'normal'
  const cue=forceCue??Math.max(0,cuesFor(s,Math.min(s.duration,assets.get(s.audio)?.duration??Infinity)).slice(0,31).findLastIndex(row=>row.start<=t-offset(i)))
  browsePack({dialog,api,mode,cue,receive(a,use,k){
    assets.set(a.id,a)
    library()
    if (!use || current()!==s) { inspector();return }
    if (mode==='teach') putReaction(a.id,k)
    else apply(a)
  }})
}
$('browsePack').onclick=()=>openPack()
function apply(a) {
  if (a.kind === 'audio') {
    tab = 2
    change((n) => (n.music = a.id))
    return
  }
  if (current().teach && current().teach.visual!=='focus' && a.kind==='image')
    return putReaction(a.id,Number($('reactionCue')?.value||0))
  change((n, s) => {
    if (s.teach && s.teach.visual !== 'focus')
      throw Error('请先切换为普通镜头或实战操作中的聚焦镜头')
    s.asset = a.id
    s.start = 0
    if (s.teach) {
      if (a.kind === 'video') {
        s.duration = Math.min(s.duration,a.duration)
        s.volume = 0
      }
      return
    }
    if (a.kind === 'video') {
      delete s.chat
      delete s.lesson
      s.duration = Math.min(60, a.duration)
      s.title = s.caption = ''
    }
  })
}
function library() {
  $('styles').replaceChildren()
  $('assets').replaceChildren()
  $('hyperframes').replaceChildren()
  for (const [style, name] of Object.entries(styles))
    card(
      'styles',
      name,
      thumb({ style }),
      () => change((n, s) => {
        delete s.chat
        delete s.lesson
        delete s.teach
        Object.assign(s, { style, asset: '', start: 0 })
      }),
      '替换当前画面',
    )
  const all = [...assets.values()].filter(a => !a.boardPlate && !a.lessonPose && a.lessonIndex == null && !a.lessonBed).reverse()
  const signal = all.find((a) => a.name === '信号之间.mp4')
  $('hyperframes').hidden = !signal
  $('hyperframesHint').hidden = !!signal
  if (signal)
    card(
      'hyperframes',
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
$('importGenerated').onclick = async () => {
  const button = $('importGenerated')
  button.disabled = true
  try {
    const asset = await api('generated/import', {})
    assets.delete(asset.id)
    assets.set(asset.id, asset)
    $('filter').firstElementChild.click()
    inspector()
    toast('已载入「' + asset.name + '」，点击素材即可使用')
  } catch (error) {
    fail(error)
  } finally {
    button.disabled = false
  }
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
const playbackControl = (audio) =>
  '<audio controls preload="metadata" aria-label="' +
  esc(audio.name) +
  '" src="' +
  esc(audio.url) +
  '"></audio>'
async function refreshVoices() {
  if (voiceCatalog.state === 'loading') return
  const update = () =>
    document
      .querySelectorAll('.voice-picker')
      .forEach((root) => voicePickers.get(root)?.())
  voiceCatalog = { state: 'loading', voices: [] }
  update()
  try {
    const catalog = await readVoiceCatalog(await fetch('/api/voices'))
    voiceCatalog = { state: 'ready', ...catalog }
  } catch {
    voiceCatalog = { state: 'error', voices: [] }
  }
  update()
}
function mountVoicePicker(id, settings, updateActions) {
  const root = $(id)
  root.innerHTML = `
    <div class="voice-heading">
      <label for="${id}Category">音色分类</label>
      <button type="button" id="${id}Refresh" class="soft">刷新音色状态</button>
    </div>
    <select id="${id}Category"></select>
    <label for="${id}Voice">选择音色</label>
    <input id="${id}Search" type="search" aria-label="筛选角色" placeholder="输入角色名筛选" hidden>
    <select id="${id}Voice" aria-describedby="${id}Status"></select>
    <div id="${id}Sample" class="voice-sample hint" hidden></div>
    <details id="${id}Unavailable" class="hint" hidden>
      <summary>查看未就绪原因</summary><ul></ul>
    </details>
    <div id="${id}ReferenceFields" hidden>
      <label for="${id}Reference">参考音频</label>
      <select id="${id}Reference" aria-describedby="${id}Rights"></select>
      <div id="${id}Listen"></div>
      <p class="hint" id="${id}Rights"><strong>声音授权</strong> · 模型许可不含声音授权。仅用本人自有或明确获授权的 3–15 秒清晰人声。</p>
      <p class="hint review" id="${id}DefaultReference" hidden>默认参考为本地自生成的 Piper 超文样本，由小雅模型微调，商用前请复核模型卡和数据授权。</p>
      <div id="${id}TranscriptField" hidden>
        <label for="${id}Transcript">参考转写（必填）</label>
        <textarea id="${id}Transcript" aria-describedby="${id}Status" rows="2" maxlength="300" placeholder="逐字填写参考音频中的原话"></textarea>
      </div>
    </div>
    <div class="row">
      <section id="${id}Styles" hidden>
        <label for="${id}Style">风格</label>
        <select id="${id}Style"></select>
      </section>
      <section>
        ${field(id + 'Speed', '语速', settings.speed, 'number', 'title="语速 0.75–1.5" aria-label="语速 0.75–1.5" required min=".75" max="1.5" step="any"')}
      </section>
    </div>
    <p id="${id}Status" class="hint" role="status"></p>
    <p id="${id}License" class="hint" hidden></p>
  `
  const category = $(id + 'Category'),
    search = $(id + 'Search'),
    sample = $(id + 'Sample'),
    choice = $(id + 'Voice'),
    stylePicker = $(id + 'Style'),
    speedInput = $(id + 'Speed'),
    status = $(id + 'Status'),
    refresh = $(id + 'Refresh')
  const reference = $(id + 'Reference'),
    transcript = $(id + 'Transcript'),
    license = $(id + 'License'),
    unavailable = $(id + 'Unavailable')
  const option = (item, selected) => {
    const o = new Option(item.label, item.id, false, item.id === selected)
    o.disabled = item.disabled
    return o
  }
  const styleLabels = new Map([['neutral', '自然'], ['warm', '温暖'], ['tense', '有张力']])
  const updateStatus = () => {
    const { state, voices, legacy } = voiceCatalog
    const voice = voices.find((v) => v.id === settings.voice)
    const result = voiceStatus(voice, settings, assets, legacy)
    speedInput.setAttribute('aria-invalid', String(result.invalidSpeed))
    transcript.setAttribute('aria-invalid', String(result.invalidTranscript))
    status.classList.toggle('review', !!voice && !result.request)
    if (state === 'loading') status.textContent = '正在读取音色目录…'
    else if (state === 'error') status.textContent = '暂时无法读取音色目录。'
    else if (!voices.length) status.textContent = '当前没有登记的音色。'
    else if (!voice)
      status.textContent = legacy ? '旧版服务仅提供 Piper，请选择音色。' : '请选择音色。'
    else status.textContent = result.message
    updateActions()
  }
  const update = () => {
    const { state, voices } = voiceCatalog
    const groups = voiceGroups(voices)
    const current = voices.find((v) => v.id === settings.voice)
    const group = current?.category || (groups.has(settings.category) ? settings.category : '常用配音')
    category.replaceChildren(...Array.from(groups, ([name, list]) =>
      new Option(name + ' · ' + list.length, name, false, group === name)))
    category.disabled = !groups.size
    const members = groups.get(group) || []
    search.hidden = members.length < 10
    if (search.hidden) search.value = ''
    const filtered = members.filter((v) => v.label.includes(search.value.trim()))
    const view = voicePickerView(filtered, settings, assets)
    const { voice } = view
    const prompt = new Option(search.value && !filtered.length ? '没有匹配的角色' : '请选择音色', '', false, !voice)
    prompt.disabled = true
    choice.replaceChildren(prompt, ...view.choices.map((v) => option(v, settings.voice)))
    choice.disabled = !filtered.length
    sample.querySelector('audio')?.pause()
    sample.hidden = !view.sample
    sample.innerHTML = view.sample ? esc(view.sample.name) + playbackControl(view.sample) : ''
    const player = sample.querySelector('audio')
    if (player) {
      player.onplay = () => {
        stop()
        document.querySelectorAll('.voice-picker audio').forEach((a) => {
          if (a !== player) a.pause()
        })
      }
      player.onerror = () => { sample.textContent = '试听样本无法播放，请刷新音色状态。' }
    }
    const disabled = view.choices.filter((item) => item.disabled)
    unavailable.hidden = !disabled.length
    unavailable.querySelector('ul').replaceChildren(...disabled.map((item) => {
      const li = document.createElement('li')
      li.textContent = item.name + ' · ' + item.reason
      return li
    }))
    $(id + 'ReferenceFields').hidden = !view.showReference
    root.querySelector('label[for="' + id + 'Reference"]').textContent =
      voice?.requiresReference ? '参考音频（必填）' : '参考音频（可选）'
    $(id + 'TranscriptField').hidden = !view.showTranscript
    reference.required = !!voice?.requiresReference
    transcript.required = view.showTranscript
    reference.replaceChildren(new Option(view.referencePrompt, ''),
      ...view.references.map((item) => option(item, settings.referenceAssetId)))
    reference.value = settings.referenceAssetId || ''
    transcript.value = settings.referenceText || ''
    $(id + 'Listen').innerHTML = view.reference ? playbackControl(view.reference) : ''
    const style = voiceStyle(voice, settings.style)
    stylePicker.replaceChildren(
      ...(voice?.styles ?? []).map(
        (s) => new Option(voice.styleLabels?.[s] ?? styleLabels.get(s) ?? s, s, false, s === style),
      ),
    )
    $(id + 'Styles').hidden = !style
    license.textContent = view.license
    license.hidden = !view.license
    license.classList.toggle('review', view.reviewLicense)
    $(id + 'DefaultReference').hidden = !view.defaultReference
    refresh.disabled = state === 'loading'
    refresh.textContent = state === 'error' ? '重试读取音色' : '刷新音色状态'
    updateStatus()
  }
  const choose = (value) => {
    settings.category = category.value
    settings.voice = value
    settings.style = ''
    settings.referenceAssetId = settings.referenceText = ''
    update()
  }
  choice.onchange = () => choose(choice.value)
  const selectMatch = () => {
    const list = voiceGroups(voiceCatalog.voices).get(category.value) || []
    const matches = list.filter((v) => v.label.includes(search.value.trim()))
    choose((matches.find((v) => v.available) || matches[0])?.id || '')
  }
  category.onchange = () => {
    search.value = ''
    selectMatch()
  }
  search.oninput = selectMatch
  reference.onchange = () => {
    settings.referenceAssetId = reference.value
    settings.referenceText = transcript.required ? referenceTranscript(assets.get(reference.value)) : ''
    update()
  }
  transcript.oninput = () => {
    settings.referenceText = transcript.value
    updateStatus()
  }
  stylePicker.onchange = () => (settings.style = stylePicker.value)
  speedInput.oninput = () => {
    settings.speed = speedInput.valueAsNumber
    updateStatus()
  }
  refresh.onclick = refreshVoices
  voicePickers.set(root, update)
  if (voiceCatalog.state === 'idle') refreshVoices()
  else update()
}
function inspector() {
  pauseSamples()
  const s = current(),
    a = assets.get(s.asset),
    area = $('inspect')
  $('sceneLabel').textContent = '镜头 ' + String(i + 1).padStart(2, '0')
  $('type').textContent = s.teach ? courses[s.teach.kind] : s.lesson ? '双人教学' : s.chat ? '贴图对话' : a
    ? a.kind === 'image'
      ? '图片'
      : '视频'
    : styles[s.style]
  Array.from($('tabs').children).forEach((b, k) =>
    b.classList.toggle('on', k === tab),
  )
  if (tab === 0) {
    area.innerHTML =
      '<label for="chat">画面布局</label><select id="chat">' +
      options({ '': '普通镜头', left: '贴图对话 · 左侧', right: '贴图对话 · 右侧', ...(s.teach ? {teach:courses[s.teach.kind]} : {}) }, s.teach ? 'teach' : s.chat || '') +
      '</select>' +
      (s.teach ? '<label for="diagram">教学图示</label><select id="diagram">' +
        options(Object.fromEntries(diagrams[s.teach.kind].map(v=>[v,visualNames[v]])),s.teach.visual) +
        '</select><label for="notes">图示内容（用空格 / 空格分项）</label><textarea rows="3" id="notes" maxlength="240">'+
        esc(s.teach.notes)+'</textarea><button class="soft wide" id="applyNotes">应用图示和内容</button>' +
        (a?.boardPlate?'<p class="hint">上方是原片的黑板动画。可单独编辑下方表情和字幕。</p><button id="clearPlate" class="soft wide">换回可编辑图示</button>':'') +
        '<label for="reactionCue">表情随字幕切换</label><select id="reactionCue"></select>' +
        '<div class="row"><button class="soft" id="pickReaction">选择表情</button><button class="soft" id="clearReaction">取消切换</button></div>' +
        (s.teach.visual==='focus' ? '<p class="hint">点击素材库的录屏或图片替换示意。按原图宽、高百分比设置点击位置。</p><div class="row"><section>'+
          field('focusX','横向 %',s.teach.x,'number','min="0" max="100"')+'</section><section>'+
          field('focusY','纵向 %',s.teach.y,'number','min="0" max="100"')+'</section></div>'+
          (s.asset?'<button id="clearFocus" class="soft wide">恢复示意界面</button>':'') : '') : '') +
      (s.chat ? '<label for="sticker">角色贴图</label><select id="sticker">' +
        options(Object.fromEntries([['', '用角色首字'], ...[...assets.values()]
          .filter((item) => item.kind === 'image').map((item) => [item.id, item.name])]), s.asset) +
        '</select><p class="hint">可从素材库导入透明 PNG，新消息会随配音弹出，自动上推旧消息。</p>' : '') +
      (s.lesson ? field('lessonBoard', '板书（留空按台词生成）', s.lesson.board, 'text', 'maxlength="48"') +
        '<button id="editLesson" class="soft wide">修改全片文案与配音</button>' : '') +
      field('title', s.chat ? '角色名' : '标题', s.title, 'text', 'maxlength="80"' + (s.lesson ? ' disabled' : '')) +
      '<label for="caption">' + (s.chat ? '台词' : '字幕') + '</label><textarea id="caption" rows="2" maxlength="200">' +
      esc(s.caption) +
      '</textarea>' +
      (s.chat ? '<button class="soft wide" id="reply">＋ 添加对方回复</button>' : '') +
      '<div class="row"><section>' +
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
    if (s.teach) {
      if ($('clearPlate')) {
        for (const key of ['diagram','notes','applyNotes','title']) $(key).disabled=true
        $('clearPlate').onclick=()=>change((n,x)=>{x.asset='';x.start=0})
      }
      const cues=cuesFor(s,Math.min(s.duration,assets.get(s.audio)?.duration??Infinity))
      if (!cues.length) cues.push({start:0,text:'镜头开始'})
      const select=$('reactionCue')
      for(const [j,line] of cues.slice(0,31).entries()){
        const id=s.teach.reactions?.[j]
        const option=new Option((j+1)+' · '+line.text+(id?'  ✓':''),String(j))
        if(id) option.title=assets.get(id).name
        select.add(option)
      }
      select.selectedIndex=Math.max(0,cues.slice(0,31).findLastIndex(c=>c.start<=t-offset(i)))
      select.onchange=()=>{
        stop()
        t=offset(i)+cues[select.selectedIndex].start+.001
        position()
      }
      $('pickReaction').onclick=()=>openPack(select.selectedIndex)
      $('clearReaction').onclick=()=>putReaction('',select.selectedIndex)
      const edit = () => change((n,x) => {
        x.teach.notes=$('notes').value
        x.teach.visual=$('diagram').value
        if(x.teach.visual!=='focus'&&x.asset)throw Error('请先恢复示意界面再切换图示')
      })
      $('applyNotes').onclick = edit
      for (const key of ['X','Y']) if ($('focus'+key))
        $('focus'+key).onchange=e=>change((n,x)=>{x.teach[key.toLowerCase()]=e.target.valueAsNumber})
      if ($('clearFocus')) $('clearFocus').onclick=()=>change((n,x)=>{x.asset='';x.start=0})
    }
    $('chat').onchange = (event) => {
      const side = event.target.value
      if (side && a?.kind === 'video') {
        event.target.value = s.teach ? 'teach' : ''
        return toast('请先添加空镜头或选择一张图片')
      }
      change((n, x) => {
        delete x.teach
        if (x.lesson && side && side !== x.chat) {
          const from = x.asset
          x.asset = x.lesson.partner
          x.lesson.partner = from
          x.title = speakers[side].name
          x.audio = ''
        }
        if (!side) { delete x.chat; delete x.lesson }
        else {
          x.chat = side
          if (!x.narration) x.narration = x.caption
        }
      })
    }
    if (s.chat) {
      if (s.lesson) {
        $('editLesson').onclick = () => $('templates').click()
        $('lessonBoard').onchange = event => change((n, x) => { x.lesson.board = event.target.value.trim() })
        $('caption').maxLength = 26
        $('sticker').options[0].disabled = true
      }
      $('sticker').onchange = (event) => change((n, x) => (x.asset = event.target.value))
      $('reply').onclick = () => {
        change((n) => n.scenes.splice(i + 1, 0, replyScene(n.scenes, i)), i + 1)
        $('caption').focus()
      }
    }
    for (const key of ['title', 'caption', 'duration', 'start']) {
      const input = $(key)
      input.onchange = () =>
        change(
          (n, x) => {
            if (key === 'caption' && x.teach) {
              if (x.caption.replaceAll('\n','')===x.narration.replaceAll('\n','')) {
                x.narration=input.value
                x.audio=''
              }
              delete x.teach.cuts
            }
            if (key === 'caption' && x.chat && (!x.narration || x.narration === x.caption)) {
              x.narration = input.value
              x.audio = ''
            }
            x[key] = input.type === 'number' ? input.valueAsNumber : input.value
            if (key==='caption' && x.teach?.reactions)
              x.teach.reactions=x.teach.reactions.slice(0,Math.max(1,cuesFor(x,x.duration).length))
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
          !(key==='caption' && s.teach),
        )
      input.oninput = () => {
        if (input.type !== 'number') {
          stop()
          drawScene({ ...current(), [key]: input.value })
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
      '</textarea><div class="voice-picker" id="sceneVoicePicker"></div><button class="primary wide" id="speak">' +
      icon('mic') +
      '生成本镜配音</button><button class="soft wide" id="batch">为全部文案生成配音</button><label for="audio">配音轨</label><select id="audio">' +
      options(audioOptions(), s.audio) +
      '</select>' +
      (s.audio
        ? '<div id="audition"><p class="hint">更改配音设置后，请重新生成配音。</p>' +
          playbackControl(assets.get(s.audio)) +
          '<button class="wide soft" id="match">匹配配音时长 · ' +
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
    if (s.lesson) $('narration').maxLength = 26
    $('narration').onchange = (e) =>
      change(
        (n, x) => {
          if (x.teach) delete x.teach.cuts
          if (x.lesson || (x.teach && x.caption.replaceAll('\n','')===x.narration.replaceAll('\n','') && e.target.value.length<=200)) x.caption = e.target.value
          x.narration = e.target.value
          x.audio = ''
          $('audio').value = ''
          if ($('audition')) $('audition').hidden = true
        },
        i,
        false,
        true,
      )
    if (s.lesson) {
      $('sceneVoicePicker').hidden = true
      $('speak').textContent = '生成本句配音 · ' + speakers[s.chat].name
      $('speak').onclick = async () => {
        const id = speakers[s.chat].voice
        const target = current()
        const line = target.narration.trim()
        if (!line) return toast('请先填写台词')
        dialog('正在合成 · ' + speakers[s.chat].name, '<progress></progress>')
        const marker = $('notice')
        try {
          const a = await api('voice',{text:line,voice:id})
          assets.set(a.id,a)
          library()
          if (!modal.open || !modal.contains(marker) || current() !== target)
            return toast('已将配音保存在素材库')
          modal.close()
          change((n,x) => { x.audio=a.id; x.duration=Math.max(.5,a.duration+.21) })
        } catch (error) { fail(error) }
      }
      $('batch').textContent = '修改全片文案与配音'
      $('batch').onclick = () => $('templates').click()
      $('audio').onchange = (e) => change((n,x) => attach(x,assets.get(e.target.value)))
      return
    }
    const request = () => voiceRequest(voiceCatalog.voices, voiceSettings, assets)
    mountVoicePicker('sceneVoicePicker', voiceSettings, () => {
      $('speak').disabled = $('batch').disabled = !request()
    })
    $('speak').onclick = () => speak(false, request())
    $('batch').onclick = () => speak(true, request())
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
async function speak(all, request) {
  if (!request) return
  const list = p.scenes
    .map((s, j) => ({ s, j }))
    .filter(({ s, j }) => (all || j === i) && s.narration.trim())
  if (!list.length) return toast('请先填写旁白文案')
  const voice = voiceCatalog.voices.find((v) => v.id === request.voice)
  if (!voice) return toast('音色目录已变化，请重新选择音色')
  const progress = (k, seconds) => voiceProgress(voice, request.style, k + 1, list.length, seconds)
  const initial = progress(0, 0)
  dialog(
    esc(initial.title),
    '<p id="speaking" role="status"></p><div id="voiceWait">' +
      '<progress aria-label="正在合成"></progress><p id="voiceElapsed" role="timer"></p>' +
      '<p class="hint">' + esc(initial.hint) + '</p></div><ul id="voiceResults" class="hint" hidden></ul>',
  )
  const wait = $('voiceWait'), elapsed = $('voiceElapsed'), speaking = $('speaking')
  $('close').disabled = true
  modal.oncancel = (e) => e.preventDefault()
  try {
    const generated = []
    let failed
    for (const [k, item] of list.entries()) {
      const start = performance.now()
      const tick = () => {
        const step = progress(k, Math.floor((performance.now() - start) / 1000))
        if (speaking.textContent !== step.message) speaking.textContent = step.message
        elapsed.textContent = step.elapsed
      }
      tick()
      const timer = setInterval(tick, 1000)
      try {
        const a = await api('voice', { text: item.s.narration, ...request })
        assets.set(a.id, a)
        generated.push({ j: item.j, audio: a })
      } catch (e) {
        failed = { j: item.j, message: '未取得配音合成结果：' + e.message }
        break
      } finally {
        clearInterval(timer)
      }
    }
    const { scenes, skipped } = fitVoiceBatch(p, generated, assets)
    const attached = generated.length - skipped.length
    if (attached) change((n) => (n.scenes = scenes))
    if (!skipped.length && !failed) {
      modal.close()
      return true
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
      audio: generated.find((item) => item.j === j).audio,
    }))
    if (failed) issues.push(failed)
    const results = $('voiceResults')
    for (const { j, message, audio } of issues) {
      const detail = document.createElement('li')
      const title = p.scenes[j].title.trim()
      detail.textContent =
        '第 ' +
        (j + 1) +
        ' 镜' +
        (title ? '「' + title + '」' : '') +
        ' ' +
        message
      if (audio) detail.insertAdjacentHTML('beforeend', playbackControl(audio))
      results.append(detail)
    }
    results.hidden = false
  } catch (e) {
    fail(e)
  } finally {
    wait.hidden = true
    $('close').disabled = false
    modal.oncancel = null
    library()
    inspector()
  }
}
const peaks = new Map()
async function waveform(btn, a, duration) {
  if (!peaks.has(a.id))
    peaks.set(
      a.id,
      (async () => {
        const data = await readVoiceWaveformAudio(a)
        if (!data) return null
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
    if (!samples || !btn.isConnected) return
    const strip = document.createElement('canvas')
    strip.width = 720
    strip.height = 32
    strip.style.width = Math.min(100, (100 * a.duration) / duration) + '%'
    strip.setAttribute('aria-hidden', 'true')
    const c = strip.getContext('2d')
    c.fillStyle = '#77ebc9'
    samples.forEach((v, k) =>
      c.fillRect(k * 2, 16 - v * 16, 1, Math.max(1, v * 32)),
    )
    btn.prepend(strip)
  } catch {
    peaks.delete(a.id)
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
    if (s.audio) {
      const audio = assets.get(s.audio)
      v.title = audio.name
      v.innerHTML = '<span>' + icon('audio-lines') + esc(audio.name) + '</span>'
      waveform(v, audio, s.duration)
    } else v.innerHTML = icon('plus') + '配音'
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
  for (const s of p.scenes) if (s.lesson) {
    media(s.asset)
    media(s.lesson.partner)
  }
  $('ratio').value = p.ratio
  $('ratio').disabled = p.scenes.some(s => s.lesson || s.teach)
  $('undo').disabled = !undo.length
  $('redo').disabled = !redo.length
  $('delete').disabled = p.scenes.length === 1
  $('end').textContent = fmt(total())
  $('count').textContent = p.scenes.length + ' 个镜头'
  $('resolution').value = p.resolution
  $('fps').value = p.fps
  // Preview stays light. The export draws the same scene at its own size.
  ;[canvas.width, canvas.height] = frameSize(p.ratio, '720p')
  inspector()
  tracks()
  position()
}
// New content keeps the frame and export settings already chosen.
const frame = () => ({ ratio: p.ratio, resolution: p.resolution, fps: p.fps })
function replace(next, nextTab = 0) {
  try {
    const newP = validate(next, assets)
    if (newP.scenes.some(s=>s.teach) && !courseBackend)
      throw Error('请在正常 macOS 会话更新工作站服务并刷新页面，再载入教学工程。')
    modal.close()
    tab = nextTab
    change((n) => Object.assign(n, newP), 0)
    return true
  } catch (e) {
    fail(e)
    return false
  }
}
function previewTemplates(templates) {
  const missing=teachingTemplates().filter(t=>!templates.some(x=>x.id===t.id))
  const previewOnly=missing.length>0
  courseBackend=!previewOnly
  templates=[...templates,...missing]
  const choice = $('templateChoice')
  choice.replaceChildren(...templates.map(({ name }) => new Option(name)))
  $('templatePicker').hidden = templates.length === 1
  const selection = () => templates[choice.selectedIndex]
  const lesson = templates.findIndex(item => item.id === lessonId)
  const editor = lesson < 0 ? null : lessonEditor({
    project: p, template: templates[lesson].project, assets,
    synthesize: request => api('voice', request),
    busy: () => $('export').disabled || ['queued', 'running'].includes(job?.status),
    refresh: library,
    onReady: (project, output) => {
      if (replace(project) && output) exporting(true)
    },
  })
  const course=courseEditor({
    previewOnly,frame,settings:{...voiceSettings},mount:mountVoicePicker,stopSamples:pauseSamples,
    request:settings=>voiceRequest(voiceCatalog.voices,settings,assets),
    onReady:async (draft,request,settings,output)=>{
      if (output && ($('export').disabled || ['queued','running'].includes(job?.status)))
        return toast('已有导出任务进行中')
      if (!replace(draft,request?1:0) || !request) return
      Object.assign(voiceSettings,settings)
      if (await speak(true,request) && output) exporting(true)
    },
  })
  if (editor) choice.selectedIndex = lesson
  const selectedCourse=templates.findIndex(item=>item.id===current().teach?.kind)
  if(selectedCourse>=0)choice.selectedIndex=selectedCourse
  const defaultWarning=$('templateWarning').textContent
  const defaultAction=$('applyTemplate').textContent
  const show = () => {
    $('templateWarning').textContent=defaultWarning
    $('applyTemplate').textContent=defaultAction
    $('applyTemplate').disabled=false
    $('templateSummary').hidden=$('templateScenes').hidden=false
    const { name, description, project } = selection()
    editor?.setActive(selection().id === lessonId)
    const duration = project.scenes.reduce((sum, s) => sum + s.duration, 0)
    $('templateName').textContent = name
    $('templateDescription').textContent = description
    course.select(selection())
    if (Object.hasOwn(courses,selection().id)) return
    $('templateSummary').textContent =
      `${project.scenes.length} 个镜头 · ${fmt(duration)} · 应用画幅 ${p.ratio}` +
      (project.ratio === p.ratio ? '' : '（模板 ' + project.ratio + '）')
    $('templateScenes').innerHTML = project.scenes
      .map((s) => {
        const title = esc(s.title.trim() || '未命名镜头')
        const details = `${styles[s.style]} · ${effects[s.effect]} · ${fmt(s.duration)}`
        const summary = s.caption.trim() || s.narration.trim()
        return `<li><b>${title}</b><span class="hint">${details}</span>${
          summary ? `<p>${esc(summary)}</p>` : ''
        }</li>`
      })
      .join('')
  }
  choice.onchange = show
  $('applyTemplate').onclick = () =>
    Object.hasOwn(courses,selection().id) ? course.apply() : selection().id === lessonId ? editor.generate() : replace({ ...selection().project, ...frame() }, 1)
  $('cancelTemplate').onclick = editor?.stop ?? (() => modal.close())
  show()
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
$('templates').onclick = () => {
  dialog(
    '代码动效模板',
    `<p id="templateStatus" class="hint" role="status">正在读取代码动效模板…</p>
    <button id="retryTemplates" class="soft wide" hidden>重试</button>
    <div id="templatePreview" hidden>
      <div id="templatePicker" hidden>
        <label for="templateChoice">选择模板</label>
        <select id="templateChoice"></select>
      </div>
      <h3 id="templateName"></h3>
      <p id="templateDescription"></p>
      <section id="coursePanel" hidden></section>
      <section id="lessonEditor" hidden>
        <label for="lessonName">视频标题（选填）</label>
        <input id="lessonName" maxlength="80" placeholder="默认取首句，原稿沿用第一期标题">
        <div class="row lesson-tools">
          <label for="lessonText">对话文案</label>
          <button id="lessonFirst" class="soft">第一期原稿</button>
          <button id="lessonClear" class="soft">清空重写</button>
        </div>
        <textarea id="lessonText" maxlength="4800" rows="8" placeholder="派蒙：怎么检查复习效果？&#10;芙宁娜：合上书，自己讲一遍。"></textarea>
        <p class="hint">每行一句，默认从派蒙开始轮流说。未分行的纯文本按句号、问号或叹号拆分。可写「派蒙：」或「芙宁娜：」指定角色。用「｜」在句末附上板书，如「先试一遍。｜第一步：尝试」。</p>
        <p class="hint">原稿保留小车和曲线演示。新文案自动生成问题、步骤和重点卡片。角色及声音的商业授权需另行确认。</p>
        <label for="lessonMode">完成后</label>
        <select id="lessonMode"><option value="export">自动导出 MP4</option><option value="edit">留在时间线预览和编辑</option></select>
        <p id="lessonStatus" role="status"></p>
        <progress id="lessonProgress" hidden></progress>
      </section>
      <p id="templateSummary" class="hint" aria-live="polite"></p>
      <ol id="templateScenes" aria-label="镜头概要"></ol>
      <p id="templateWarning" class="hint">载入会替换当前工程并自动保存，可用一次「撤销」恢复。载入时不会自动合成旁白，可在「AI 配音」中手动生成。</p>
      <div class="row template-actions">
        <button id="cancelTemplate" class="soft">取消</button>
        <button id="applyTemplate" class="primary" aria-describedby="templateWarning">载入并替换工程</button>
      </div>
    </div>`,
  )
  const status = $('templateStatus'),
    preview = $('templatePreview'),
    retry = $('retryTemplates')
  async function load() {
    retry.hidden = true
    status.textContent = '正在读取代码动效模板…'
    try {
      const payload = await api('templates')
      if (!modal.open || !modal.contains(status)) return
      const templates = readTemplates(payload, assets)
      if (!templates.length) {
        status.textContent = '当前没有可用的代码动效模板。'
        return
      }
      previewTemplates(templates)
      preview.hidden = false
      status.hidden = true
    } catch {
      if (!modal.open || !modal.contains(status)) return
      status.textContent = '暂时无法读取代码动效模板，请重试。'
      retry.hidden = false
    }
  }
  retry.onclick = () => {
    $('close').focus()
    load()
  }
  load()
}
$('story').onclick = () => {
  const settings = { ...voiceSettings }
  dialog(
    '文案成片',
    '<p class="hint">按换行或句末标点拆分镜头，自动匹配时长和动态场景。用「标题 | 旁白」指定字幕和配音文案。生成后可撤销。</p><textarea id="script" rows="7" placeholder="日出 | 第一束光穿过云层。&#10;远行 | 新一天的旅程开始了。"></textarea><label>动态场景</label><select id="preset">' +
      options({ '': '轮换场景', ...styles }, '') +
      '</select><label for="dub">旁白</label><select id="dub"><option value="">只生成分镜</option><option value="voice">同步生成旁白</option></select><div class="voice-picker" id="storyVoicePicker" hidden></div><button class="primary wide" id="generate">生成并替换时间线</button>',
  )
  const dub = $('dub'),
    picker = $('storyVoicePicker'),
    generate = $('generate')
  let pending = false
  const updateGenerate = () => {
    generate.disabled =
      pending || (!!dub.value && !voiceRequest(voiceCatalog.voices, settings, assets))
  }
  mountVoicePicker('storyVoicePicker', settings, updateGenerate)
  dub.onchange = () => {
    pauseSamples()
    picker.hidden = !dub.value
    updateGenerate()
  }
  generate.onclick = async () => {
    pauseSamples()
    const selected = { ...settings }
    const request = dub.value ? voiceRequest(voiceCatalog.voices, selected, assets) : null
    if (pending || (dub.value && !request)) return
    const isOpen = () => modal.open && modal.contains(generate)
    pending = true
    updateGenerate()
    try {
      const draft = await api('story', {
        text: $('script').value,
        style: $('preset').value || undefined,
        ratio: p.ratio,
      })
      if (!isOpen()) return
      if (request) Object.assign(voiceSettings, selected)
      if (replace({ ...draft, ...frame() }, 1) && request) await speak(true, request)
    } catch (e) {
      if (isOpen()) fail(e)
    } finally {
      pending = false
      updateGenerate()
    }
  }
}
function showExport(result) {
  dialog(
    '导出完成',
    '<a href="' +
      esc(result.url) +
      '" download="' +
      esc(result.project.name) +
      '.mp4" class="primary wide">下载此工程成片</a><button id="again" class="soft wide">重新导出当前工程</button>',
  )
  $('again').onclick = () => {
    modal.close()
    exporting(true)
  }
}
async function exporting(force = false) {
  const button = $('export')
  if (button.disabled) return
  const previous = downloadableExport(job, p)
  if (!force && previous) return showExport(previous)

  const pending = ['queued', 'running'].includes(job?.status)
  const project = pending ? job.project : structuredClone(p)
  dialog(
    '导出 MP4',
    '<p>' +
      esc(project.name) +
      ' · ' +
      frameSize(project.ratio, project.resolution).join(' × ') +
      ' · ' +
      project.fps +
      ' fps</p><progress id="bar" max="100" value="0"></progress><p class="hint" id="percent">准备渲染…</p>',
  )
  const bar = $('bar')
  const progressOpen = () => modal.open && modal.contains(bar)
  button.disabled = true
  try {
    if (!pending) job = { ...(await api('render', project)), project }
    while (!['done', 'error'].includes(job.status)) {
      await new Promise((resolve) => setTimeout(resolve, 550))
      job = { ...(await api('jobs/' + job.id)), project }
      if (progressOpen()) {
        bar.value = job.progress
        $('percent').textContent = '正在导出 ' + job.progress + '%'
      }
    }
    if (job.status === 'error') throw Error(job.error)
    const result = downloadableExport(job, p)
    if (progressOpen()) {
      modal.close()
      if (result) return showExport(result)
    }
    toast(
      result
        ? '导出完成，点击导出 MP4 下载'
        : `先前工程「${project.name}」已导出`,
    )
  } catch (e) {
    if (progressOpen()) fail(e)
    else toast(e.message)
  } finally {
    button.disabled = false
  }
}
$('export').onclick = () => exporting()
$('subtitles').onclick = () => {
  dialog('字幕', '<label for="chatSubs">全片贴图对话</label><select id="chatSubs">' +
    options({show: '显示随声字幕', hide: '只显示聊天气泡'}, p.chatSubtitles === false ? 'hide' : 'show') +
    '</select><p class="hint">按镜头与配音长度生成。对话优先取旁白，普通镜头优先取字幕。单句内按字数估时。</p>' +
    '<button class="soft wide" id="srt">下载 SRT</button><button class="soft wide" id="vtt">下载 WebVTT</button>')
  $('chatSubs').onchange = e => change(n => (n.chatSubtitles = e.target.value === 'show'), i, false)
  for (const format of ['srt', 'vtt']) $(format).onclick = async () => {
    try {
      const name = p.name
      const result = await api('subtitles', {project: p, format})
      const link = document.createElement('a')
      link.download = name + '.' + format
      link.href = URL.createObjectURL(new Blob([result.text], {type: 'text/plain;charset=utf-8'}))
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch (e) { fail(e) }
  }
}
$('play').onclick = canvas.onclick = toggle
$('prev').onclick = () => select(Math.max(0, i - 1))
$('next').onclick = () => select(Math.min(p.scenes.length - 1, i + 1))
$('full').onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : canvas.requestFullscreen()
$('mute').onclick = () => {
  muted = !muted
  soundtrack.mute(muted)
  $('mute').title = muted ? '取消预览静音' : '预览静音'
  $('mute').setAttribute('aria-pressed', String(muted))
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
  change((n) => n.scenes.splice(i + 1, 0, current().lesson ? replyScene(n.scenes, i) : current().teach ? scene({teach:{kind:current().teach.kind,visual:'steps',notes:'新要点'}}) : scene()), i + 1)
$('cut').onclick = () => {
  const s = current(),
    d = t - offset(i)
  if (d < 0.5 || s.duration - d < 0.5) return toast('分割两侧至少保留 0.5 秒')
  if (s.audio) return toast('分割前请先在配音轨选择「无」，再分别配音')
  change((n, x) => {
    if(x.teach)delete x.teach.cuts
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
$('resolution').onchange = (e) =>
  change((n) => (n.resolution = e.target.value), i, false)
$('fps').onchange = (e) => change((n) => (n.fps = +e.target.value), i, false)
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
  if (
    e.code === 'Space' &&
    !e.target.closest?.('#templates, .voice-picker button, .voice-picker summary, #speak, #batch, #voices button')
  ) {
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
    jump(t + (e.code === 'ArrowLeft' ? -1 : 1) / p.fps)
  }
}
try {
  const [project, list] = await Promise.all([api('project'), api('assets')])
  try {
    const catalog=await api('templates')
    courseBackend=Object.keys(courses).every(id=>catalog.templates.some(t=>t.id===id))
  } catch { /* The template dialog can retry the catalog request. */ }
  list.assets.reverse().forEach((a) => assets.set(a.id, a))
  p = validate(project, assets)
  saved = JSON.stringify(project)
  $('saved').textContent = '本地工程'
  library()
  playIcon()
  redraw()
  $('templates').disabled = false
  new ResizeObserver(tracks).observe($('scroller'))
} catch (e) {
  console.error(e)
  fail(e)
}
