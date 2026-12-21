import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { audioPlan } from '../web/preview.js'
import { demo, fitVoiceBatch, scene, validate } from '../web/project.js'
import { readVoiceCatalog, readVoiceWaveformAudio, voiceRequest } from '../web/voices.js'

const audition = '雨停了。先听一听，屋檐还在滴水。别急——等那盏灯亮起来，我们就出发。'
const directory = [
  { id: 'chaowen', label: '超文', engine: 'piper', available: true, styles: [] },
  {
    id: 'qwen3_narrator',
    label: '叙述音色',
    engine: 'qwen3',
    available: true,
    styles: ['warm', 'neutral'],
  },
  {
    id: 'indextts_narrator',
    label: '叙述音色',
    engine: 'indextts',
    available: false,
    styles: ['warm'],
  },
]

test('voice requests use the selected ID and the styles listed for that voice', async () => {
  const { voices, legacy } = await readVoiceCatalog(Response.json({ voices: directory }))
  assert.equal(legacy, false)
  assert.deepEqual(voices, directory)
  const settings = { voice: 'qwen3_narrator', style: 'warm', speed: 1.15 }
  assert.deepEqual(voiceRequest(voices, settings), settings)
  assert.deepEqual(voiceRequest(voices, { ...settings, style: '' }), {
    ...settings,
    style: 'neutral',
  })
  assert.equal(voiceRequest(voices, { ...settings, voice: 'indextts_narrator' }), null)
  assert.equal(voiceRequest(voices, { ...settings, speed: 1.6 }), null)
  assert.equal(voiceRequest(voices, { ...settings, speed: NaN }), null)

  const ready = [{ ...directory[2], available: true }]
  assert.deepEqual(voiceRequest(ready, { ...settings, voice: ready[0].id, style: 'neutral' }), {
    voice: 'indextts_narrator',
    style: 'warm',
    speed: 1.15,
  })
})

test('a missing endpoint exposes only the two legacy Piper request shapes', async () => {
  const { voices, legacy } = await readVoiceCatalog(new Response(null, { status: 404 }))
  assert.equal(legacy, true)
  assert.deepEqual(voices.map((v) => [v.id, v.engine]), [
    ['chaowen', 'Piper'],
    ['xiao_ya', 'Piper'],
  ])
  for (const voice of ['chaowen', 'xiao_ya'])
    assert.deepEqual(voiceRequest(voices, { voice, speed: 1, style: 'warm' }), { voice, speed: 1 })
  for (const voice of ['qwen3_narrator', 'indextts_narrator'])
    assert.equal(voiceRequest(voices, { voice, speed: 1 }), null)
})

test('a failing, empty or invalid directory does not substitute Piper', async () => {
  await assert.rejects(readVoiceCatalog(new Response(null, { status: 503 })), /无法读取/)
  await assert.rejects(readVoiceCatalog(Response.json({ voices: [directory[0], directory[0]] })), /格式错误/)
  await assert.rejects(
    readVoiceCatalog(Response.json({ voices: [{ ...directory[0], available: 'false' }] })),
    /格式错误/,
  )
  const { voices, legacy } = await readVoiceCatalog(Response.json({ voices: [] }))
  assert.equal(legacy, false)
  assert.equal(voiceRequest(voices, { voice: 'chaowen', speed: 1 }), null)
})

test('waveform audio is fetched for generated assets and both historical Piper prefixes', async () => {
  const wav = await readFile(new URL('../evidence/voice.wav', import.meta.url))
  const asset = { kind: 'audio', name: '雨停了', url: '/assets/voice' }
  const eligible = [
    { engine: 'piper', voiceId: 'chaowen' },
    { engine: 'Piper', voiceId: 'xiao_ya' },
    { engine: 'qwen3', voiceId: 'qwen3_narrator' },
    { engine: 'indextts', voiceId: 'indextts_narrator' },
    { name: '超文 · 雨停了' },
    { name: '小雅 · 雨停了' },
  ]
  for (const metadata of eligible) {
    const bytes = await readVoiceWaveformAudio({ ...asset, ...metadata }, (url) => {
      assert.equal(url, asset.url)
      return new Response(wav, { headers: { 'Content-Length': wav.length } })
    })
    assert.deepEqual(Buffer.from(bytes), wav)
  }
})

test('uploads and assets with incomplete or mismatched metadata never fetch waveform audio', async () => {
  const asset = { kind: 'audio', name: '屋檐原声.wav', url: '/assets/upload' }
  const ineligible = [
    {},
    { name: 'Qwen3 旁白 · 雨停了' },
    { engine: 'piper' },
    { voiceId: 'qwen3_narrator' },
    { engine: 'piper', voiceId: 'qwen3_narrator' },
    { name: '超文 · 雨停了', engine: 'other', voiceId: 'chaowen' },
    { kind: 'video', name: '小雅 · 雨停了' },
  ]
  for (const metadata of ineligible)
    assert.equal(await readVoiceWaveformAudio({ ...asset, ...metadata }, () => {
      assert.fail('Ineligible media must not be fetched for a waveform')
    }), null)
})

test('a large upload with a historical Piper prefix is rejected before reading its response body', async () => {
  const asset = { kind: 'audio', name: '超文 · 屋檐原声.wav', url: '/assets/upload' }
  let cancelled = false
  const stream = new ReadableStream({
    pull() { assert.fail('An oversized body must not be buffered') },
    cancel() { cancelled = true },
  }, { highWaterMark: 0 })
  const response = new Response(stream, { headers: { 'Content-Length': 2 * 1024 ** 3 } })
  assert.equal(await readVoiceWaveformAudio(asset, () => response), null)
  assert.equal(cancelled, true)
})

test('generated audio metadata uses the same attachment and playback plan as older Piper audio', () => {
  const old = { id: 'old', name: '超文 · 雨停了', kind: 'audio', duration: 2, url: '/assets/old' }
  const audio = {
    id: 'new',
    name: '叙述音色 · 雨停了',
    kind: 'audio',
    duration: 6.421,
    url: '/assets/new',
    engine: 'qwen3',
    voiceId: 'qwen3_narrator',
  }
  const assets = new Map([[old.id, old], [audio.id, audio]])
  const existing = validate({
    ...demo,
    scenes: [
      scene({ narration: audition, audio: old.id, duration: 3 }),
      scene({ narration: audition, duration: 3 }),
    ],
  }, assets)
  const { scenes, skipped } = fitVoiceBatch(existing, [{ j: 1, audio }], assets)
  assert.deepEqual(skipped, [])
  assert.equal(scenes[1].narration, audition)
  assert.equal(scenes[1].duration, 6.43)
  const plan = audioPlan({ ...existing, scenes }, assets, 0)
  assert.deepEqual(plan.map((clip) => [assets.get(clip.id).url, clip.delay]), [
    ['/assets/old', 0],
    ['/assets/new', 3],
  ])
  assert.equal(plan[0].duration, old.duration)
  assert.ok(Math.abs(plan[1].duration - audio.duration) < 1e-9)
})
