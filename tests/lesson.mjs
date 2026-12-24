import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listProjectTemplates } from '../templates.mjs'
import { chatFrame, chatImageIds, replyScene, validate } from '../web/project.js'
import { lessonId, lessonDraft, lessonScript, parseLesson, voiceLesson } from '../web/lesson.js'
import { boardFor, speechLines } from '../web/board.js'
import { subtitleNodes } from '../web/subtitles.js'
import { plan } from '../render.mjs'

const poses = 'P1 P2 P3 P4 P5 P6 P7 F1 F3 F5 F8 F9 F10'.split(' ')
const library = () => new Map(poses.map((id) => [id, { id, lessonPose: id, kind: 'image' }]))
const clip = (voiceId, voiceText, id, duration = 2) => ({
  id,
  voiceId,
  voiceText,
  duration,
  style: 'neutral',
  kind: 'audio',
  sound: true,
  file: id + '.wav',
})
test('duo lesson remains a portable catalog entry and resets on each read', () => {
  const entry = listProjectTemplates().templates.find((t) => t.id === lessonId)
  assert.deepEqual(validate(entry.project, new Map()), entry.project)
  assert.equal(entry.project.ratio, '9:16')
  assert.equal(entry.project.scenes.length, 4)
  assert.throws(() => lessonDraft(lessonScript(entry.project.scenes), '', new Map()), /立绘/)
})
test('role overrides, long lines, Chinese and ASCII separators and prompt round-trip', () => {
  assert.deepEqual(
    parseLesson('准备好了吗？可以了！再来一道。').scenes.map((s) => s.chat),
    ['left', 'right', 'left'],
  )
  const draft = parseLesson('派蒙：复习了？｜提问\n\n派蒙: 我还有问题。\n继续吧\nA: 你好|重点')
  assert.deepEqual(
    draft.scenes.map((s) => s.chat),
    ['left', 'left', 'right', 'left'],
  )
  assert.equal(draft.scenes[0].narration, '复习了？')
  assert.equal(draft.scenes[3].lesson.board, '重点')
  assert.deepEqual(parseLesson(lessonScript(draft.scenes)), draft)
  const long = parseLesson('芙宁娜：' + '话'.repeat(55) + '\n下一句')
  assert.deepEqual(
    long.scenes.map((s) => s.chat),
    ['right', 'right', 'right', 'left'],
  )
  assert.throws(() => parseLesson('派蒙：｜只有板书'), /第 1 行/)
  assert.throws(() => parseLesson('好的\n'.repeat(61)), /60/)
  assert.throws(() => parseLesson('文案|' + '字'.repeat(49)), /48/)
})
test('lesson uses speech for balloons and separate, optional visual cues only on the board', () => {
  const {
    scenes: [q, steps, example],
  } = parseLesson('你学会了吗？\n用这三步。｜合上书→试着讲→再做题\n举例，x=2。')
  assert.equal(boardFor(q, 0, 3).kind, 'question')
  assert.deepEqual(boardFor(steps, 1, 3).lines, ['合上书', '试着讲', '再做题'])
  assert.equal(boardFor(example, 2, 3).kind, 'example')
  assert.equal(steps.narration, '用这三步。')
  assert.ok(speechLines('那我怎么让人工智能帮我检查呢？').some((line) => line.includes('人工智能')))
})
test('paired voice groups preserve order, audio durations, subtitles and partner after seeking', async () => {
  const assets = library(),
    draft = lessonDraft('问？\n好。\n好。\n好。', '测试', assets)
  const calls = []
  const p = await voiceLesson(draft, assets, async (job) => {
    calls.push(job.voice)
    return clip(job.voice, job.text, 'clip' + calls.length, 1 + calls.length / 10)
  })
  assert.deepEqual(calls, ['spark_paimon', 'spark_paimon', 'spark_furina'])
  assert.deepEqual(
    p.scenes.map((s) => s.audio),
    ['clip1', 'clip3', 'clip2', 'clip3'],
  )
  assert.deepEqual(
    p.scenes.map((s) => s.duration),
    [1.58, 1.51, 1.41, 1.95],
  )
  assert.equal(draft.scenes[0].audio, '')
  assert.deepEqual(await voiceLesson(draft, assets, assert.fail), p)
  const chat = chatFrame(p, 2, assets)
  assert.deepEqual(chat.history, [p.scenes[1]])
  assert.deepEqual(chatImageIds(p.scenes[2], chat), [
    p.scenes[2].lesson.partner,
    p.scenes[1].asset,
    p.scenes[1].lesson.partner,
  ])
  const reply = replyScene(p.scenes, 2)
  assert.equal(reply.asset, p.scenes[2].lesson.partner)
  assert.equal(reply.lesson.partner, p.scenes[2].asset)
  assert.equal(reply.audio, '')
  const { counts } = plan(p, assets)
  assert.deepEqual(
    subtitleNodes(p, assets).map((c) => c.data.start),
    counts.map((_, i) =>
      Math.round((counts.slice(0, i).reduce((a, b) => a + b, 0) * 1000) / p.fps),
    ),
  )
  assert.throws(() => validate({ ...p, ratio: '16:9' }, assets), /竖屏/)
  p.scenes[0].lesson.partner = 'clip1'
  assert.throws(() => validate(p, assets), /类型/)
})
test('cancel, failure and retry never partially apply a project or use a fallback voice', async () => {
  const assets = library(),
    draft = lessonDraft('听见了吗？\n听见了。', '', assets)
  const prev = structuredClone(draft)
  await assert.rejects(
    voiceLesson(
      draft,
      assets,
      assert.fail,
      () => {},
      () => true,
    ),
    /停止/,
  )
  await assert.rejects(
    voiceLesson(draft, assets, async (job) => {
      if (job.voice === 'spark_furina') throw Error('模型缺失')
      return clip(job.voice, job.text, 'once')
    }),
    /第 2 句.*芙宁娜.*模型缺失/,
  )
  assert.deepEqual(draft, prev)
  await assert.rejects(
    voiceLesson(draft, assets, async (job) => clip('chaowen', job.text, 'bad')),
    /不匹配/,
  )
  const p = await voiceLesson(draft, assets, async (job) => {
    assert.equal(job.voice, 'spark_furina')
    return clip(job.voice, job.text, 'second')
  })
  assert.deepEqual(
    p.scenes.map((s) => s.audio),
    ['once', 'second'],
  )
})
test('authored board copy stays with local recordings and out of portable projects', async () => {
  const assets = library()
  const lines = Array.from({ length: 14 }, (_, i) => '练习' + i)
  const copy = {
    series: '本地标题样例',
    titles: Array(7).fill('本地板书样例'),
    rules: ['一', '二', '三'],
  }
  for (const [i, line] of lines.entries()) {
    const id = 'take' + i
    assets.set(id, {
      ...clip(i % 2 ? 'spark_furina' : 'spark_paimon', line, id),
      lessonIndex: i,
      ...(i === 0 ? { lessonCopy: copy } : {}),
    })
  }
  const draft = lessonDraft(lines.join('\n'), '', assets)
  assert.equal(draft.name, copy.series + ' · ' + copy.titles[0])
  const p = await voiceLesson(draft, assets, assert.fail)
  assert.equal(chatFrame(p, 8, assets).lesson.copy, copy)
  assert.ok(!JSON.stringify(p).includes('lessonCopy'))
  assert.ok(!JSON.stringify(listProjectTemplates()).includes(copy.series))
  p.scenes[2].lesson.board = '新板书'
  assert.equal(chatFrame(p, 8, assets).lesson.copy, undefined)
  p.scenes[2].lesson.board = ''
  delete assets.get('take0').lessonCopy
  assert.equal(chatFrame(p, 8, assets).lesson.original, false)
})
