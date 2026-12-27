import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { audioPlan } from '../web/preview.js'
import { demo, fitVoiceBatch, scene, validate } from '../web/project.js'
import { referenceTranscript, voiceGroups, readVoiceCatalog, readVoiceWaveformAudio, voicePickerView, voiceProgress, voiceRequest, voiceStatus } from '../web/voices.js'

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
    { engine: 'genshin', voiceId: 'genshin_52' },
    { engine: 'mambo', voiceId: 'mambo_zh' },
    { engine: 'qwen3', voiceId: 'mambo_clear' },
    { engine: 'qwen3', voiceId: 'original_07' },
    { engine: 'Piper', voiceId: 'xiao_ya' },
    { engine: 'qwen3', voiceId: 'qwen3_narrator' },
    { engine: 'qwen3', voiceId: 'qwen3_clone', referenceAssetId: 'sample' },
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
    voiceId: 'qwen3_clone', style: 'neutral', referenceAssetId: 'old',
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

const clone = {
  id: 'qwen3_clone', label: '音色克隆', engine: 'qwen3', version: '1.7B Base 8-bit',
  available: true, styles: ['neutral'], supportsReference: true,
  requiresReference: true, requiresReferenceText: true,
}
const index = { ...directory[2], available: true, styles: ['neutral', 'tense'], supportsReference: true }
const choices = [directory[0], clone, index,
  { ...directory[1], available: false, reason: '缺少验收标记' }]
const samples = new Map([
  ['video', { kind: 'video', id: 'video', name: '片头', duration: 6 }],
  ...[2, 3, 15, 16].map((duration) =>
    ['a' + duration, { id: 'a' + duration, kind: 'audio', duration, name: '参考' + duration }]),
])

test('saved transcripts only prefill valid voice references and stay editable', () => {
  const sample = { ...samples.get('a3'), referenceText: '  早安。 ' }
  assert.equal(referenceTranscript(sample), '早安。')
  for (const referenceText of [null, 1, ' ', 'a\0b', '字'.repeat(301)])
    assert.equal(referenceTranscript({ ...sample, referenceText }), '')
  assert.equal(referenceTranscript(undefined), '')
  assert.equal(referenceTranscript({ ...sample, duration: 16 }), '')
  assert.equal(referenceTranscript({ ...sample, kind: 'video' }), '')
  const assets = new Map([[sample.id, sample]])
  const settings = { voice: clone.id, speed: 1, referenceAssetId: sample.id, referenceText: '修改。' }
  assert.equal(voiceRequest(choices, settings, assets).referenceText, '修改。')
})

test('picker keeps labels short and exposes version, disabled reasons, audio choices and clone-only transcript', () => {
  const settings = { voice: clone.id, referenceAssetId: 'a3' }
  const view = voicePickerView(choices, settings, samples)
  assert.equal(view.showReference, true)
  assert.equal(view.showTranscript, true)
  assert.equal(view.reference, samples.get('a3'))
  assert.equal(view.choices[1].label, 'Qwen3 · 音色克隆')
  assert.match(view.choices[1].name, /Qwen3.*克隆.*1\.7B Base/)
  assert.match(view.choices[3].label, /^未就绪 · /)
  assert.equal(view.choices[3].reason, '缺少验收标记')
  assert.equal(view.choices[3].disabled, true)
  assert.deepEqual(view.references.map((r) => [r.id, r.disabled]), [
    ['a16', true], ['a15', false], ['a3', false], ['a2', true],
  ])
  const optional = voicePickerView(choices, { voice: index.id }, samples)
  assert.equal(optional.showReference, true)
  assert.equal(optional.showTranscript, false)
  assert.match(optional.referencePrompt, /默认.*Piper/)
  assert.equal(voicePickerView(choices, { voice: 'chaowen' }, samples).showReference, false)
})

test('shared scene, batch and story requests reject stale samples and never leak old transcripts', () => {
  const settings = { voice: clone.id, speed: 1, style: 'neutral', referenceAssetId: 'a3', referenceText: '  早安。 ' }
  const build = (patch) => voiceRequest(choices, { ...settings, ...patch }, samples)
  assert.deepEqual(build({}), { ...settings, referenceText: '早安。' })
  for (const referenceAssetId of ['', 'missing', 'video', 'a2', 'a16'])
    assert.equal(build({ referenceAssetId }), null)
  for (const referenceText of ['', ' ', '字'.repeat(301)]) assert.equal(build({ referenceText }), null)
  assert.deepEqual(build({ voice: index.id, style: 'tense' }), {
    voice: index.id, speed: 1, style: 'tense', referenceAssetId: 'a3',
  })
  assert.deepEqual(build({ voice: index.id, referenceAssetId: '' }), {
    voice: index.id, speed: 1, style: 'neutral',
  })
  assert.deepEqual(build({ voice: 'chaowen' }), { voice: 'chaowen', speed: 1 })
})

test('status names the model version or the missing input, and progress counts batch time', () => {
  const settings = { voice: clone.id, speed: 1, referenceAssetId: 'a3', referenceText: '早安。' }
  const ready = voiceStatus(clone, settings, samples)
  assert.match(ready.message, /1\.7B Base.*已就绪/)
  assert.ok(ready.request)
  const missing = voiceStatus(clone, { ...settings, referenceText: '' }, samples)
  assert.equal(missing.request, null)
  assert.match(missing.message, /逐字转写/)
  const blocked = voiceStatus(choices[3], settings, samples)
  assert.equal(blocked.request, null)
  assert.match(blocked.message, /未就绪.*缺少验收标记/)
  const step = voiceProgress(clone, 'neutral', 2, 3, 65)
  assert.match(step.message, /第 2\/3 镜/)
  assert.match(step.elapsed, /01:05/)
  assert.match(step.hint, /首次加载耗时取决于模型和存储位置.*共 3 镜，后续每镜几秒到半分钟/)
  assert.doesNotMatch(voiceProgress(directory[0], undefined, 1, 1, 0).hint, /分钟/)
})

test('preset groups, audition and direct requests share the selected ID', () => {
  const v = { id: 'original_01', label: '樱桃', engine: 'qwen3', tag: '元气甜美',
    category: '原创二次元', sampleUrl: '/api/voice-samples/original_01', available: true, styles: ['neutral'] }
  const voices = [...directory, v]
  assert.deepEqual([...voiceGroups(voices).keys()], ['常用配音', '原创二次元'])
  const settings = { voice: v.id, speed: 1.1, style: 'warm', referenceText: '旧转写', referenceAssetId: 'a3' }
  const view = voicePickerView(voices, settings, samples)
  assert.equal(view.showReference, false)
  assert.equal(view.sample.url, v.sampleUrl)
  assert.equal(view.choices.at(-1).label, '樱桃 · 元气甜美')
  const clear = { ...v, id: 'mambo_clear', tag: undefined, label: '录屏曼波 · 清亮快讲', category: '热门配音' }
  assert.equal(voicePickerView([clear], { voice: clear.id }, samples).choices[0].label, clear.label)
  assert.deepEqual(voiceRequest(voices, settings, samples), { voice: v.id, speed: 1.1, style: 'neutral' })
  assert.equal(voicePickerView([{ ...v, sampleUrl: '/assets/private' }], settings, samples).sample, null)
})
