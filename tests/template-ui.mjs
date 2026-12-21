import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demo, story, validate } from '../web/project.js'
import { downloadableExport } from '../web/export.js'
import { readTemplates } from '../web/templates.js'

const assets = new Map()
const entry = {
  id: 'signal-study',
  name: '信号练习',
  description: '<信号> & "轨道"',
  project: demo,
}

test('reads template metadata as text and normalizes the project without assets', () => {
  const [template] = readTemplates({ templates: [entry] }, assets)

  assert.deepEqual(template, { ...entry, project: validate(demo, assets) })
  assert.ok(template.project.scenes.every((s) => s.narration && !s.audio))
  assert.deepEqual(readTemplates({ templates: [] }, assets), [])
})

test('rejects invalid template payloads before they can be applied', () => {
  assert.throws(() => readTemplates({}, assets), /列表格式错误/)
  assert.throws(
    () => readTemplates({ templates: [{ ...entry, description: {} }] }, assets),
    /信息格式错误/,
  )
  assert.throws(
    () =>
      readTemplates({ templates: [{ ...entry, project: { ...demo, scenes: [] } }] }, assets),
    /需要 1 至 60 个镜头/,
  )
})

test('a completed export belongs only to the project snapshot that was submitted', () => {
  const original = validate(demo, assets)
  const job = {
    status: 'done',
    project: structuredClone(original),
    url: '/exports/first.mp4',
  }
  const [template] = readTemplates(
    { templates: [{ ...entry, project: { ...demo, scenes: [demo.scenes[0]] } }] },
    assets,
  )
  const replacements = [
    template.project,
    story({ text: '日出 | 第一束光穿过云层。' }),
    validate(JSON.parse(JSON.stringify({ ...demo, ratio: '9:16' })), assets),
  ]

  assert.equal(downloadableExport(job, original), job)
  for (const project of replacements) {
    assert.equal(downloadableExport(job, project), null)
  }
  assert.equal(downloadableExport(job, structuredClone(original)), job)
})

test('a job that finishes after the project changes remains tied to its earlier snapshot', () => {
  const project = validate(demo, assets)
  const job = { status: 'queued', project: structuredClone(project) }
  for (const status of ['queued', 'running', 'error']) {
    assert.equal(downloadableExport({ ...job, status }, project), null)
  }

  project.scenes[0].caption = '导出期间修改字幕'
  const finished = { ...job, status: 'done', url: '/exports/original.mp4' }
  assert.equal(downloadableExport(finished, project), null)
  assert.equal(downloadableExport(finished, job.project), finished)
})
