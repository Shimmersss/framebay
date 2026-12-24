import { episodeName, firstEpisode, lessonDraft, lessonScript, voiceLesson } from './lesson.js'

export function lessonEditor({ project, template, assets, synthesize, onReady, refresh, busy }) {
  const el = (id) => document.getElementById(id)
  const panel = el('lessonEditor')
  const text = el('lessonText'),
    name = el('lessonName'),
    status = el('lessonStatus')
  const submit = el('applyTemplate'),
    choice = el('templateChoice'),
    cancel = el('cancelTemplate')
  const notice = el('notice'),
    warning = el('templateWarning'),
    progress = el('lessonProgress')
  const warningText = warning.textContent,
    actionText = submit.textContent
  const first = firstEpisode(assets)
  const editing = project.scenes.some((s) => s.lesson)
  const editable = project.scenes.filter((s) => s.lesson)
  text.value = editing ? lessonScript(editable) : first || lessonScript(template.scenes)
  const inheritedTitle =
    editing && (project.name === episodeName(assets) || project.name === editable[0].caption.slice(0, 24))
  name.value = editing && !inheritedTitle ? project.name : ''
  let active = false,
    running = false,
    stopped = false

  function update() {
    if (!active || running) return
    notice.textContent = ''
    try {
      const draft = lessonDraft(text.value, name.value, assets)
      const left = draft.scenes.filter((s) => s.chat === 'left').length
      status.textContent =
        '派蒙 ' +
        left +
        ' 句 · 芙宁娜 ' +
        (draft.scenes.length - left) +
        ' 句 · 9:16 · 1080p · 30 fps'
      submit.disabled = false
    } catch (err) {
      status.textContent = err.message
      submit.disabled = true
    }
  }
  el('lessonFirst').hidden = !first
  el('lessonFirst').onclick = () => {
    text.value = first
    name.value = ''
    update()
  }
  el('lessonClear').onclick = () => {
    text.value = name.value = ''
    text.focus()
    update()
  }
  text.oninput = name.oninput = update
  el('lessonMode').onchange = () => {
    submit.textContent = el('lessonMode').value === 'export' ? '生成并导出 MP4' : '生成双人时间线'
  }
  function setActive(value) {
    panel.hidden = !(active = value)
    el('templateScenes').hidden = el('templateSummary').hidden = active
    warning.textContent = active
      ? '配音全部完成后替换当前工程并自动保存，可撤销。已生成的相同台词会直接复用。' +
        (editing && editable.length !== project.scenes.length
          ? '当前文案仅含双人教学镜头，其他镜头不会保留。'
          : '')
      : warningText
    submit.disabled = false
    notice.textContent = ''
    if (active) {
      el('lessonMode').onchange()
      update()
    } else submit.textContent = actionText
  }
  function lock(value) {
    running = value
    for (const control of panel.querySelectorAll('input,textarea,button,select'))
      control.disabled = value
    submit.disabled = choice.disabled = el('close').disabled = value
    progress.hidden = !value
    cancel.textContent = value ? '停止生成' : '取消'
    cancel.disabled = false
    el('modal').oncancel = value
      ? (e) => {
          e.preventDefault()
          stop()
        }
      : null
  }
  function stop() {
    if (!running) return el('modal').close()
    stopped = true
    cancel.disabled = true
    status.textContent = '正在完成当前句，随后停止…'
  }
  async function generate() {
    if (running) return
    const output = el('lessonMode').value === 'export'
    if (output && busy()) {
      notice.textContent = '已有导出任务进行中，请选择只生成时间线，或等任务结束。'
      return
    }
    notice.textContent = ''
    stopped = false
    let result
    try {
      const draft = lessonDraft(text.value, name.value, assets)
      progress.max = draft.scenes.length
      progress.value = 0
      lock(true)
      result = await voiceLesson(
        draft,
        assets,
        synthesize,
        (step) => {
          progress.value = step.count
          status.textContent =
            '已完成 ' +
            step.count +
            '/' +
            step.total +
            ' · ' +
            (step.cached ? '复用' : '正在合成') +
            '第 ' +
            (step.index + 1) +
            ' 句 · ' +
            step.name
        },
        () => stopped,
      )
    } catch (err) {
      status.textContent = '当前工程未变，已完成的配音保留在素材库。'
      notice.textContent = err.message
    } finally {
      lock(false)
      refresh()
    }
    if (result && !stopped) onReady(result, output)
  }
  return { setActive, generate, stop }
}
