import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validate, story, demo, frameSize, scene, previousChat, replyScene } from '../web/project.js'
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
      fps: 24,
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
test('frame size and rate default to 1080p30 and accept only listed values', () => {
  const { resolution, fps } = validate(demo, assets)
  assert.deepEqual([resolution, fps], ['1080p', 30])
  for (const [ratio, preset, size] of [
    ['16:9', '720p', [1280, 720]], ['16:9', '1080p', [1920, 1080]], ['16:9', '4k', [3840, 2160]],
    ['9:16', '1080p', [1080, 1920]], ['9:16', '4k', [2160, 3840]], ['1:1', '1080p', [1080, 1080]],
  ]) assert.deepEqual(frameSize(ratio, preset), size)
  for (const patch of [
    { resolution: '8k' }, { resolution: '__proto__' }, { resolution: 1080 },
    { fps: 25 }, { fps: '30' }, { fps: 0 }, { ratio: '4:3' }, { ratio: '__proto__' },
  ]) assert.throws(() => validate({ ...demo, ...patch }, assets))
})
test('each rate keeps the full length and aligned scene boundaries', () => {
  const scenes = [{ duration: 1.33 }, { duration: 2.3, audio: 'bg' }, { duration: 0.51 }]
  for (const fps of [24, 30, 60]) {
    const p = validate({ ...demo, fps, scenes }, assets)
    const { args, counts, frame } = plan(p, assets)
    assert.equal(frame, Math.round(4.14 * fps))
    assert.equal(counts.reduce((a, b) => a + b), frame)
    assert.equal(args[args.indexOf('-framerate') + 1], String(fps))
    const delay = Math.round((Math.round(1.33 * fps) * 1000) / fps)
    assert.match(args.join(' '), new RegExp('adelay=' + delay + ':all=1'))
  }
})

test('sticker chat keeps image layout and audio across project saves', () => {
  const library = new Map(assets).set('sticker', { kind: 'image' })
  const line = { chat: 'left', asset: 'sticker', title: '甲', caption: '你会了吗？', audio: 'bg' }
  const p = validate({ ...demo, scenes: [line] }, library)
  assert.deepEqual(validate(JSON.parse(JSON.stringify(p)), library), p)
  for (const [k, v] of Object.entries(line)) assert.equal(p.scenes[0][k], v)
  for (const chat of [null, false, 'center', ['left']])
    assert.throws(() => project({ chat }), /对话位置/)
  for (const asset of ['src', 'bg', 'missing'])
    assert.throws(() => project({ chat: 'right', asset }))
  assert.ok(!('chat' in project({}).scenes[0]))
})

test('replies reuse the other speaker but never their audio or a previous conversation', () => {
  const a = scene({ chat: 'right', title: '甲', caption: '试一试', asset: 'a', narration: '试一试', audio: 'v' })
  const b = scene({ chat: 'left', title: '乙', asset: 'b' })
  const scenes = [a, b, b]
  assert.deepEqual(replyScene(scenes, 2), scene({ chat: 'right', title: '甲', asset: 'a' }))
  assert.equal(previousChat(scenes, 1), a)
  assert.equal(previousChat(scenes, 0), null)
  assert.equal(previousChat([a, scene()], 1), null)
  assert.equal(previousChat([scene(), b], 1), null)
  assert.deepEqual(replyScene([a, scene(), b], 2), scene({ chat: 'right' }))
})
