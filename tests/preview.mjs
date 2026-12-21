import test from 'node:test'
import assert from 'node:assert/strict'
import { audioPlan } from '../web/preview.js'

const assets = new Map([
  ['a', { duration: 2 }],
  ['b', { duration: 3 }],
  ['m', { duration: 4 }],
])
const project = {
  music: 'm',
  musicVolume: 0.18,
  scenes: [
    { duration: 4, audio: 'a' },
    { duration: 3.5, audio: 'b' },
    { duration: 5, audio: 'a' },
  ],
}

test('schedule narration and one continuous music loop across cuts', () => {
  const clips = audioPlan(project, assets, 0)
  assert.deepEqual(
    clips.map((c) => [c.id, c.delay, c.duration]),
    [
      ['a', 0, 2],
      ['b', 4, 3],
      ['a', 7.5, 2],
      ['m', 0, 12.5],
    ],
  )
  assert.equal(clips[3].loop, true)
  assert.equal(clips[3].volume, 0.18)
})
test('seeking skips finished lines, resumes voice and wraps music', () => {
  assert.deepEqual(
    audioPlan(project, assets, 5).map((c) => [
      c.id,
      c.delay,
      c.offset,
      c.duration,
    ]),
    [
      ['b', 0, 1, 2],
      ['a', 2.5, 0, 2],
      ['m', 0, 1, 7.5],
    ],
  )
  assert.deepEqual(
    audioPlan(project, assets, 7).map((c) => c.id),
    ['a', 'm'],
  )
  assert.deepEqual(audioPlan(project, assets, 12.5), [])
})
test('no narration or muted music creates no scheduled clips', () => {
  assert.deepEqual(
    audioPlan(
      { scenes: [{ duration: 4 }], music: 'm', musicVolume: 0 },
      assets,
      0,
    ),
    [],
  )
})
