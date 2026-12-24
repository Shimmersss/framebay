import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listProjectTemplates } from '../templates.mjs'
import { teachingTemplates } from '../web/courses.js'
import { courseScript, courseDraft, readTemplates } from '../web/templates.js'
import { chart } from '../web/teaching.js'
import { fitVoiceBatch, validate, chatFrame, chatImageIds } from '../web/project.js'
import { subtitleNodes, cuesFor } from '../web/subtitles.js'
import { plan } from '../render.mjs'

const empty = new Map()
test('all three teaching templates load, edit and round-trip independently', () => {
  const entries = readTemplates(listProjectTemplates(), empty)
  assert.deepEqual(
    entries.map((t) => t.id),
    ['signal-study', 'duo-lesson', 'blackboard', 'walkthrough', 'compare'],
  )
  assert.deepEqual(entries.slice(2), teachingTemplates())
  for (const { id, project } of entries.slice(2)) {
    assert.equal(project.ratio, '9:16')
    assert.deepEqual(courseDraft(id, project.name, courseScript(project)), project)
    assert.ok(
      project.scenes.every((s) => s.teach.kind === id && s.narration && !s.audio && !s.asset),
    )
    assert.ok(plan(project, empty).frame > 0)
    assert.ok(subtitleNodes(project, empty).length >= project.scenes.length)
    project.scenes[0].teach.notes = 'change'
    assert.notEqual(
      teachingTemplates().find((t) => t.id === id).project.scenes[0].teach.notes,
      'change',
    )
  }
})
test('script shorthand gives useful errors and accepts explicit diagram choices', () => {
  const p = courseDraft('blackboard', '', '先猜猜？\n演算｜逐行计算｜2x = 6 / x = 3｜公式推导')
  assert.deepEqual(
    p.scenes.map((s) => s.teach.visual),
    ['blank', 'derive'],
  )
  assert.equal(
    courseDraft('compare', '', '原提问；换一种问法').scenes[0].teach.notes,
    '原提问 / 换一种问法',
  )
  assert.throws(() => courseDraft('compare', '', '只有一栏'), /第 1 行/)
  assert.throws(() => courseDraft('compare', '', '标题｜解说｜A / B｜公式推导'), /图示/)
  assert.throws(
    () => courseDraft('blackboard', '', '测试\n演算｜逐行计算｜甲 10 / 乙 30｜概率条形图'),
    /第 2 行/,
  )
  assert.deepEqual(
    chart('晴天 / 甲 20% / 乙 80').rows.map((r) => r.value),
    [20, 80],
  )
  assert.throws(() => courseDraft('blackboard', '', '重复\n'.repeat(61)), /60/)
})
test('walkthrough accepts only local media with valid focus coordinates and timing', () => {
  const assets = new Map([['v', { kind: 'video', duration: 10, sound: true, file: 'demo.mp4' }]])
  const p = teachingTemplates()[1].project
  const s = p.scenes[0]
  s.asset = 'v'
  s.start = 2
  s.teach.x = 79
  assert.equal(validate(p, assets).scenes[0].teach.x, 79)
  assert.throws(() => validate({ ...p, ratio: '1:1' }, assets), /9:16/)
  s.teach.y = 101
  assert.throws(() => validate(p, assets), /100/)
  s.teach.y = 19
  s.start = 9.9
  assert.throws(() => validate(p, assets), /视频/)
  s.start = 0
  s.teach.visual = 'steps'
  assert.throws(() => validate(p, assets), /聚焦/)
})
test('batch narration matches the illustration clock and never overwrites the input', () => {
  const p = teachingTemplates()[0].project
  const audio = { id: 'a', kind: 'audio', duration: 1.4, sound: true, file: 'example.wav' }
  const assets = new Map([['a', audio]])
  p.scenes[0].caption = '先看\n后想'
  p.scenes[0].teach.cuts = [0.65]
  assert.equal(subtitleNodes(validate(p, assets), assets)[1].data.start, 650)
  const { scenes, skipped } = fitVoiceBatch(p, [{ j: 0, audio }], assets)
  assert.equal(skipped.length, 0)
  assert.deepEqual(p.scenes[0].teach.cuts, [0.65])
  assert.equal(scenes[0].teach.cuts, undefined)
  assert.ok(Math.abs(scenes[0].duration - 1.64) < 0.011)
  const frame = chatFrame({ ...p, scenes }, 0, assets)
  assert.deepEqual(chatImageIds(scenes[0], frame), [])
  assert.equal(frame.seconds, 1.4)
  assert.equal(cuesFor(scenes[0], frame.seconds).at(-1).end, 1.4)
  p.scenes[0].teach.cuts = [99]
  assert.throws(() => validate(p, assets), /字幕切点/)
})
