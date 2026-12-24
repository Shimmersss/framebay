import { test } from 'node:test'
import assert from 'node:assert/strict'
import { duplexPair } from 'node:stream'
import { text } from 'node:stream/consumers'
import { server } from '../server.mjs'
import { validate, chatFrame } from '../web/project.js'
import { subtitleNodes } from '../web/subtitles.js'
import { dep } from '../runtime.mjs'

const assets = new Map([['clip', { kind: 'audio', duration: 1.28 }]])
const scenes = Array.from({ length: 5 }, (_, i) => ({
  title: String(i), chat: i % 2 ? 'right' : 'left', duration: 2,
  caption: '第' + (i + 1) + '句', narration: '你好，继续练习。',
}))

test('chat history follows timeline order across seeks and never crosses a cutaway', () => {
  const p = validate({ name: '测试', ratio: '9:16', scenes }, assets)
  assert.deepEqual(chatFrame(p, 4, assets).history.map(s => s.title), ['1', '2', '3'])
  assert.equal(chatFrame(p, 0, assets).history.length, 0)
  p.scenes[2] = {}
  assert.equal(chatFrame(p, 2, assets), null)
  assert.deepEqual(chatFrame(p, 4, assets).history.map(s => s.title), ['3'])
  assert.throws(() => validate({ ...p, chatSubtitles: 0 }, assets))
})

test('subtitles stop at voice end and use frame-rounded scene boundaries', () => {
  const p = validate({ name: '测试', ratio: '9:16', fps: 24, chatSubtitles: false,
    scenes: [{...scenes[0], audio: 'clip', duration: 1.51}, {caption: '下一句', duration: 1.5}] }, assets)
  assert.equal(chatFrame(p, 0, assets).subtitles, false)
  assert.deepEqual(subtitleNodes(p, assets).map(n => n.data), [
    { start: 0, end: 1280, text: scenes[0].narration },
    { start: 1500, end: 3000, text: '下一句' },
  ])
})

test('subtitle download returns round-trippable SRT and WebVTT without saving', async () => {
  for (const format of ['srt', 'vtt', 'html']) {
    assert.equal(server.listening, false)
    const [client, peer] = duplexPair()
    server.emit('connection', peer)
    const payload = JSON.stringify({project: { name: '测试', ratio: '9:16', scenes }, format})
    client.write('POST /api/subtitles HTTP/1.0\r\nHost: 127.0.0.1:47831\r\nContent-Type: application/json\r\nContent-Length: ' +
      Buffer.byteLength(payload) + '\r\n\r\n' + payload)
    const [head, body] = (await text(client)).split('\r\n\r\n')
    if (format === 'html') {
      assert.match(head, /400/)
      continue
    }
    assert.match(head, /200/)
    const out = JSON.parse(body).text
    assert.equal(out.startsWith('WEBVTT'), format === 'vtt')
    const cues = dep('subtitle').parseSync(out).filter(n => n.type === 'cue')
    assert.equal(cues.length, 5)
    assert.equal(cues[4].data.end, 10000)
    assert.equal(cues[0].data.text, scenes[0].narration)
  }
})
