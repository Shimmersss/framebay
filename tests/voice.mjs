import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demo, fitVoiceBatch, scene, validate } from '../web/project.js'

function generatedVoices(assets, durations, first = 0) {
  return durations.map((duration, index) => {
    const j = first + index
    const audio = { id: 'voice-' + j, kind: 'audio', duration }
    assets.set(audio.id, audio)
    return { j, audio }
  })
}

test('mixed batch retains prior voice and generated assets when a shot cannot fit', () => {
  const assets = new Map([
    ['video', { kind: 'video', duration: 10 }],
    ['existing', { kind: 'audio', duration: 0.75 }],
  ])
  const project = validate(
    {
      ...demo,
      scenes: [
        scene({ duration: 1 }),
        scene({ duration: 1, asset: 'video', start: 9, audio: 'existing' }),
        scene({ duration: 1, asset: 'video', start: 8 }),
        scene({ duration: 59 }),
        scene({ duration: 59 }),
      ],
    },
    assets,
  )
  const generated = generatedVoices(assets, [1.121, 2, 2, 60.01, 60])
  const { scenes, skipped } = fitVoiceBatch(project, generated, assets)

  assert.deepEqual(skipped, [
    { j: 1, reason: '截取范围超过视频长度' },
    { j: 3, reason: '数字应在 0.5 至 60 之间' },
  ])
  assert.deepEqual(scenes.map(({ audio, duration }) => [audio, duration]), [
    ['voice-0', 1.13],
    ['existing', 1],
    ['voice-2', 2],
    ['', 59],
    ['voice-4', 60],
  ])
  assert.equal(scenes[1], project.scenes[1])
  assert.equal(scenes[2].start, 8)
  assert.equal(project.scenes[0].audio, '')
  assert.equal(project.scenes[0].duration, 1)
  for (const { audio } of generated) assert.equal(assets.get(audio.id), audio)
  assert.deepEqual(validate({ ...project, scenes }, assets).scenes, scenes)
  assert.equal(fitVoiceBatch(project, [generated[1]], assets).scenes, project.scenes)
})

test('a rejected extension leaves enough project time for a later voice', () => {
  const assets = new Map([['existing', { kind: 'audio', duration: 1 }]])
  const project = validate(
    {
      ...demo,
      scenes: [
        ...Array.from({ length: 9 }, () => scene({ duration: 60 })),
        scene({ duration: 55 }),
        scene({ duration: 1 }),
        scene({ duration: 1, audio: 'existing' }),
        scene({ duration: 1 }),
      ],
    },
    assets,
  )
  const generated = generatedVoices(assets, [2, 3, 2], 10)
  const { scenes, skipped } = fitVoiceBatch(project, generated, assets)

  assert.deepEqual(skipped, [{ j: 11, reason: '工程最长 10 分钟' }])
  assert.deepEqual(
    scenes.slice(10).map(({ audio, duration }) => [audio, duration]),
    [['voice-10', 2], ['existing', 1], ['voice-12', 2]],
  )
  assert.equal(scenes.reduce((sum, s) => sum + s.duration, 0), 600)
  assert.deepEqual(validate({ ...project, scenes }, assets).scenes, scenes)
})
