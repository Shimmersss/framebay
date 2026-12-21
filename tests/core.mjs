import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validate, story, demo } from '../web/project.js'
import { plan } from '../render.mjs'
import { dep } from '../runtime.mjs'

if (process.env.CODEX_SANDBOX === 'seatbelt') {
  test('macOS Codex sandbox rejects Puppeteer before launch', () => {
    assert.throws(() => dep('puppeteer-core'), /沙盒内禁止启动 Puppeteer/)
  })
}

const assets = new Map([
  ['src', { kind: 'video', duration: 9, file: 'in.mp4', sound: true }],
  ['bg', { kind: 'audio', duration: 1.8, file: 'bg.wav', sound: true }],
])
const project = (s) => validate({ ...demo, scenes: [s] }, assets)
test('story preserves separated captions and cycles scenes', () => {
  const p = story({ text: '日出|第一束光。\n启程！', ratio: '9:16' })
  assert.equal(p.scenes.length, 2)
  assert.equal(p.scenes[0].narration, '第一束光。')
  assert.equal(p.scenes[1].style, 'orbit')
  assert.equal(p.ratio, '9:16')
})
test('reject mismatched and out-of-range media', () => {
  for (const s of [
    { asset: 'bg' },
    { audio: 'src' },
    { asset: '../file' },
    { asset: 'src', start: 6 },
    { duration: 1, audio: 'bg' },
    { volume: -1 },
    { style: '__proto__' },
  ])
    assert.throws(() => project(s))
})
test('audio and picture use the same frame boundaries', () => {
  const p = validate(
    {
      ...demo,
      music: 'bg',
      scenes: [
        { duration: 1.33 },
        { duration: 2.3, asset: 'src', start: 0.2, audio: 'bg' },
        { duration: 2.3 },
      ],
    },
    assets,
  )
  const { args, counts, frame } = plan(p, assets)
  assert.equal(frame, Math.round(5.93 * 24))
  assert.equal(counts[0], 32)
  assert.match(args.join(' '), /adelay=1333:all=1/)
  assert.match(args.join(' '), /amix=inputs=3/)
})
