import { courseDraft, courseScript } from './templates.js'
import { courses, diagrams, visualNames } from './teaching.js'
import { chatFrame } from './project.js'
import { paint } from './paint.js'

export function courseEditor({
  previewOnly,
  frame,
  settings,
  request,
  mount,
  onReady,
  stopSamples,
}) {
  const el = (id) => document.getElementById(id)
  const panel = el('coursePanel')
  panel.innerHTML = `
    <label for="courseTitle">工程名称</label><input id="courseTitle" maxlength="80">
    <label for="courseText">每行一个镜头</label>
    <textarea id="courseText" rows="6" maxlength="12000"></textarea>
    <p id="courseGuide" class="hint"></p>
    <div class="course-preview">
      <canvas id="courseThumb" width="360" height="640" aria-label="教学画面预览"></canvas>
      <div>
        <label for="courseShot">预览镜头</label>
        <select id="courseShot"></select>
        <label for="courseAt">镜头进度</label>
        <input type="range" id="courseAt" min="0" max="99" value="75">
        <p id="courseStatus" class="hint" role="status"></p>
      </div>
    </div>
    <label for="courseAction">生成方式</label>
    <select id="courseAction"><option value="edit">载入时间线，稍后配音</option>
    <option value="voice">载入并合成旁白</option>
    <option value="export">配音完成后导出 MP4</option></select>
    <div class="voice-picker" id="coursePicker" hidden></div>`
  const title = el('courseTitle'),
    text = el('courseText'),
    status = el('courseStatus')
  const shot = el('courseShot'),
    at = el('courseAt'),
    thumb = el('courseThumb'),
    action = el('courseAction')
  const picker = el('coursePicker'),
    submit = el('applyTemplate')
  const drafts = new Map()
  let active,
    draft,
    mounted = false
  function update() {
    if (!active) return
    submit.textContent = previewOnly
      ? '仅供预览'
      : { edit: '载入教学时间线', voice: '载入并配音', export: '配音并导出 MP4' }[action.value]
    submit.disabled = previewOnly || !draft || (action.value !== 'edit' && !request(settings))
  }
  function preview() {
    if (!draft) return
    const i = shot.selectedIndex
    const s = draft.scenes[i]
    paint(thumb, s, (s.duration * at.valueAsNumber) / 100, null, chatFrame(draft, i, new Map()), [])
  }
  function rebuild() {
    if (!active) return
    const i = shot.selectedIndex
    drafts.set(active, [title.value, text.value])
    try {
      draft = { ...courseDraft(active, title.value, text.value), ...frame(), ratio: '9:16' }
      shot.replaceChildren(...draft.scenes.map((s, j) => new Option(j + 1 + ' · ' + s.title)))
      shot.selectedIndex = Math.max(0, Math.min(i, draft.scenes.length - 1))
      status.textContent = `${draft.scenes.length} 镜 · 9:16 · ${draft.resolution} · ${draft.fps} fps`
      preview()
    } catch (e) {
      draft = null
      status.textContent = e.message
      shot.replaceChildren()
      thumb.getContext('2d').clearRect(0, 0, thumb.width, thumb.height)
    }
    update()
  }
  shot.onchange = at.oninput = preview
  title.oninput = text.oninput = rebuild
  action.onchange = () => {
    stopSamples()
    picker.hidden = action.value === 'edit'
    if (!mounted && !picker.hidden) {
      mounted = true
      mount('coursePicker', settings, update)
    }
    update()
  }
  function select(entry) {
    stopSamples()
    active = Object.hasOwn(courses, entry.id) ? entry.id : null
    panel.hidden = !active
    if (!active) return
    el('templateScenes').hidden = el('templateSummary').hidden = true
    if (previewOnly) {
      action.disabled = true
      el('templateWarning').textContent =
        '旧版服务只能预览。请保存原工程，待导出结束后在正常 macOS 会话重新加载工作站服务并刷新页面。'
    }
    const [name, body] = drafts.get(active) || [entry.project.name, courseScript(entry.project)]
    title.value = name
    text.value = body
    const tip = {
      blackboard: '也可只写解说，自动生成重点卡。',
      walkthrough: '载入后选择操作聚焦镜头，点击素材库里的录屏或截图替换示意界面。',
      compare: '纯文本可用分号隔开两种做法。',
    }[active]
    el('courseGuide').textContent =
      '标题｜解说｜要点 / 要点｜图示。' +
      tip +
      ' 可用图示：' +
      diagrams[active].map((i) => visualNames[i]).join('、') +
      '。'
    if (!previewOnly)
      el('templateWarning').textContent =
        '生成将替换当前工程并自动保存，可撤销。选择合成时会先载入时间线，再逐镜配音。'
    shot.replaceChildren()
    action.value = 'edit'
    action.onchange()
    rebuild()
  }
  function apply() {
    if (!active || !draft || submit.disabled) return
    stopSamples()
    const voice = action.value === 'edit' ? null : request(settings)
    if (action.value !== 'edit' && !voice) return update()
    return onReady(draft, voice, settings, action.value === 'export')
  }
  return { select, apply }
}
