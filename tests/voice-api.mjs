import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { duplexPair } from 'node:stream'
import { text } from 'node:stream/consumers'
import { beforeEach, test } from 'node:test'
import { neuralTimeoutMs, referenceFile, server, voiceAsset, voiceWorkerInput } from '../server.mjs'
import { readVoiceCatalog, voiceRequest } from '../web/voices.js'
import presets from '../tts/presets.json' with { type: 'json' }
import catalog from '../tts/catalog.json' with { type: 'json' }

const line = '雨停了。先听一听，屋檐还在滴水。别急——等那盏灯亮起来，我们就出发。'
const models = process.env.FRAMEBAY_VERIFY_PIPER && resolve(process.env.FRAMEBAY_VERIFY_PIPER)

// Route real HTTP messages through Node's parser without listening on a port.
async function request(path, data, host = '127.0.0.1:47831') {
  assert.equal(server.listening, false)
  const [client, peer] = duplexPair()
  server.emit('connection', peer)
  const payload = Buffer.isBuffer(data) ? data : data === undefined ? '' : JSON.stringify(data)
  client.write(
    `${payload ? 'POST' : 'GET'} ${path} HTTP/1.0\r\nHost: ${host}\r\n` +
    `Content-Type: application/json\r\nContent-Length: ${Buffer.byteLength(payload)}\r\n\r\n`,
  )
  if (payload) client.write(payload)
  const [headers, body] = (await text(client)).split('\r\n\r\n')
  assert.match(headers, /Cache-Control: no-store/i)
  return { status: Number(headers.split(' ')[1]), body: JSON.parse(body) }
}
const synth = (args) => request('/api/voice', { text: line, ...args })

// Never submit a POST from the project directory, even for invalid arguments.
beforeEach((t) => {
  const cwd = process.cwd()
  t.after(() => process.chdir(cwd))
  process.chdir(import.meta.dirname)
})

test('voice discovery is local, read-only and explicit about missing dependencies', async () => {
  const { status, body } = await request('/api/voices')
  assert.equal(status, 200)
  assert.deepEqual(body.voices.map(({ id, engine }) => [id, engine]), [
    ['chaowen', 'piper'], ['xiao_ya', 'piper'],
    ['qwen3_narrator', 'qwen3'], ['qwen3_clone', 'qwen3'], ['indextts_narrator', 'indextts'],
    ...Object.entries(presets).map(([id, v]) => [id, v.engine]),
  ])
  for (const v of body.voices) {
    assert.ok(v.label.trim() && v.version && v.reason && v.license)
    assert.equal(v.requiresReferenceText, v.id === 'qwen3_clone')
    assert.equal(v.requiresReference, v.id === 'qwen3_clone')
    assert.equal(v.supportsReference, ['qwen3_clone', 'indextts_narrator'].includes(v.id))
    assert.equal(v.available, false)
    assert.deepEqual(v.styles, ['neutral'])
    assert.deepEqual(v.styleLabels, { neutral: '自然' })
    const rejected = await synth({ voice: v.id, style: 'warm' })
    assert.equal(rejected.status, 400)
    assert.match(rejected.body.error, /风格|未就绪/)
    const response = await synth({ voice: v.id, style: 'neutral' })
    assert.equal(response.status, 400)
    assert.match(response.body.error, v.requiresReference ? /参考音频/ : /未就绪/)
  }
  assert.equal((await request('/api/voices', undefined, 'example.invalid')).status, 403)
  assert.equal((await request('/api/voices', {})).status, 404)
  assert.deepEqual((await request('/api/assets')).body.assets, [])
})

test('catalog rechecks markers, Qwen variant, tokenizer and Index reference before synthesis', async (t) => {
  const data = resolve(import.meta.dirname, '../data')
  fs.mkdirSync(data, { recursive: true })
  const root = fs.mkdtempSync(join(data, 'verify-catalog-'))
  t.diagnostic(root)
  process.chdir(root)
  // File discovery only. Never run a worker against these minimal file fixtures.
  function write(path, contents = 'x') {
    fs.mkdirSync(dirname(path), { recursive: true })
    fs.writeFileSync(path, contents)
  }
  function qwen({ dir, type }, size = '1b7', bits = 8) {
    const folder = join('data/tts/models', dir)
    write(join(folder, 'config.json'), JSON.stringify({
      tts_model_type: type, tts_model_size: size, quantization: { bits },
      speaker_encoder_config: { size: 1 }, talker_config: { spk_id: { serena: 3066 } },
    }))
    for (const file of catalog.qwenFiles) write(join(folder, file))
    write(join(folder, 'speech_tokenizer/config.json'), JSON.stringify({ encoder_config: { size: 1 } }))
    return folder
  }
  async function entry(id) {
    return (await request('/api/voices')).body.voices.find((v) => v.id === id)
  }
  const labels = { neutral: '自然', warm: '温暖', tense: '有张力' }
  write('tts/synthesize.py')
  fs.mkdirSync('data/tts/venv/bin', { recursive: true })
  fs.symlinkSync(process.execPath, 'data/tts/venv/bin/python3')
  qwen({ dir: 'Qwen3-TTS-12Hz-0.6B-CustomVoice-4bit', type: 'custom_voice' }, '0b6', 4)
  write('data/tts/qwen3_narrator.ready', '')
  const missing = await entry('qwen3_narrator')
  assert.equal(missing.available, false)
  for (const style of ['neutral', 'warm', 'tense']) {
    const response = await synth({ voice: missing.id, style })
    assert.equal(response.status, 400)
    assert.match(response.body.error, /未就绪.*1\.7B/)
  }
  const folder = qwen(catalog.qwen.qwen3_narrator)
  write(join(folder, '.cache/huggingface/download/model.safetensors.metadata'), 'a'.repeat(40))
  write('data/tts/qwen3_narrator.ready', 'model_revision=' + 'b'.repeat(40))
  assert.match((await entry('qwen3_narrator')).reason, /版本不匹配/)
  assert.match((await synth({ voice: 'qwen3_narrator' })).body.error, /版本不匹配/)
  write('data/tts/qwen3_narrator.ready', 'model_revision=' + 'a'.repeat(40))
  const full = await entry('qwen3_narrator')
  assert.deepEqual(full.styles, Object.keys(labels))
  assert.deepEqual(full.styleLabels, labels)
  const picker = await readVoiceCatalog(Response.json((await request('/api/voices')).body))
  const settings = { voice: full.id, style: 'tense', speed: 1 }
  assert.deepEqual(voiceRequest(picker.voices, settings), settings)
  write(join(folder, 'speech_tokenizer/model.safetensors'), '')
  assert.deepEqual(await entry('qwen3_narrator'), missing)
  assert.match((await synth({ voice: full.id, style: 'tense' })).body.error, /1\.7B/)
  const base = qwen(catalog.qwen.qwen3_clone)
  assert.match((await entry('qwen3_clone')).reason, /尚未完成本机验收/)
  write('data/tts/qwen3_clone.ready')
  const clone = await entry('qwen3_clone')
  assert.equal(clone.available, true)
  assert.match(clone.version, /1\.7B Base 8-bit/)
  assert.deepEqual(clone.styles, ['neutral'])
  write(join(base, 'speech_tokenizer/config.json'), '{}')
  assert.equal((await entry('qwen3_clone')).available, false)
  write('data/tts/indextts_narrator.ready')
  for (const name of catalog.indexFiles) write(join('data/tts/models', catalog.index, name))
  for (const name of catalog.indexAssets)
    if (name !== 'indextts_reference.wav') write(join('data/tts', name))
  assert.equal((await entry('indextts_narrator')).available, false)
  write('data/tts/indextts_reference.wav')
  const index = await entry('indextts_narrator')
  assert.equal(index.available, true)
  assert.match(index.license, /bilibili.*商用/)
  assert.deepEqual(index.styles, Object.keys(labels))
  assert.deepEqual(index.styleLabels, labels)
  assert.equal((await synth({ voice: index.id, style: 'unknown' })).status, 400)
  assert.equal(fs.existsSync('data/assets'), false)
})

test('asset metadata, readable names and worker timeout', async () => {
  const { voices } = (await request('/api/voices')).body
  for (const [id, style, prefix] of [
    ['chaowen', 'neutral', '超文 · Piper · 自然'],
    ['xiao_ya', 'neutral', '小雅 · Piper · 自然'],
    ['qwen3_narrator', 'warm', 'Qwen3 · 温暖'],
    ['indextts_narrator', 'tense', 'IndexTTS · 有张力'],
  ]) {
    const voice = voices.find((v) => v.id === id)
    assert.deepEqual(voiceAsset(voice, style, '雨停了。先听一听'), {
      name: prefix + ' · 雨停了。先听一听', engine: voice.engine, voiceId: id, style,
    })
  }
  assert.equal(neuralTimeoutMs('1200'), 1200000)
  for (const invalid of ['', '0', '1.2', '-1', '2147484', 'bad'])
    assert.equal(neuralTimeoutMs(invalid), 900000)
})

test('voice parameters are validated before running a worker', async () => {
  for (const [args, error] of [
    [{ text: '  ' }, /文案/], [{ text: '字'.repeat(301) }, /300/],
    [{ voice: '../worker' }, /音色/], [{ voice: ['chaowen'] }, /音色/],
    [{ style: '--output' }, /风格/], [{ style: 'warm' }, /风格/],
    [{ voice: 'xiao_ya', style: 'tense' }, /风格/], [{ style: ['neutral'] }, /风格/],
    [{ speed: '1' }, /0.75/], [{ speed: 0.74 }, /0.75/], [{ speed: 1.51 }, /1.5/],
    [{ output: '/tmp/other.wav' }, /只接受/], [{ command: 'echo' }, /只接受/],
    [{ voice: 'qwen3_narrator', args: [] }, /只接受/],
  ]) {
    const response = await synth(args)
    assert.equal(response.status, 400)
    assert.match(response.body.error, error)
  }
})

if (models) test('real Piper voices serialize, register WAVs and preserve earlier audio', async (t) => {
  const data = resolve(import.meta.dirname, '../data')
  fs.mkdirSync(data, { recursive: true })
  const root = fs.mkdtempSync(join(data, 'verify-voice-'))
  t.diagnostic(root)
  process.chdir(root)
  fs.mkdirSync('data/assets', { recursive: true })
  fs.symlinkSync(models, 'data/models')
  fs.symlinkSync(resolve(import.meta.dirname, '../voice.mjs'), 'voice.mjs')
  const { voices } = (await request('/api/voices')).body
  assert.deepEqual(voices.filter((v) => v.available).map((v) => v.id), ['chaowen', 'xiao_ya'])
  const [first, busy] = await Promise.all([synth({}), synth({ voice: 'xiao_ya' })])
  assert.equal(busy.status, 400)
  assert.match(busy.body.error, /正在生成/)
  function verify({ status, body }, id, label) {
    assert.equal(status, 200, body.error)
    assert.equal(body.name, label + ' · Piper · 自然 · ' + line.slice(0, 16))
    assert.equal(body.voiceId, id)
    assert.equal(body.engine, 'piper')
    assert.equal(body.style, 'neutral')
    assert.deepEqual(JSON.parse(fs.readFileSync('data/assets/' + body.id + '.json')), body)
    assert.equal(body.kind, 'audio')
    assert.ok(body.duration > 0)
    assert.equal(body.file, 'data/assets/' + body.id + '.wav')
    const wav = fs.readFileSync(body.file)
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE')
    assert.ok(wav.subarray(44).some((byte) => byte !== 0))
    t.diagnostic(`${id} ${body.duration}s ${body.file}`)
    return wav
  }
  const original = verify(first, 'chaowen', '超文')
  for (const voice of ['qwen3_narrator', 'indextts_narrator']) {
    const unavailable = await synth({ voice, style: 'neutral' })
    assert.equal(unavailable.status, 400)
    assert.match(unavailable.body.error, /未就绪/)
  }
  const second = await synth({ voice: 'xiao_ya', speed: 1.5, style: 'neutral' })
  verify(second, 'xiao_ya', '小雅')
  assert.notEqual(second.body.id, first.body.id)
  assert.deepEqual(fs.readFileSync(first.body.file), original)
  assert.deepEqual((await request('/api/assets')).body.assets, [second.body, first.body])
  assert.equal(fs.readdirSync('data/assets').length, 4)
  assert.equal(fs.existsSync('data/project.json'), false)
})

test('reference parameters reject missing IDs, paths, incompatible voices and missing transcripts', async () => {
  const clone = { voice: 'qwen3_clone', referenceAssetId: 'missing' }
  for (const [args, error] of [
    [{ voice: 'qwen3_clone' }, /参考音频/],
    [clone, /参考转写/], [{ ...clone, referenceText: '  ' }, /参考转写/],
    [{ ...clone, referenceText: '转写' }, /不存在/],
    [{ ...clone, referenceText: '转写', style: 'warm' }, /风格/],
    [{ referenceAssetId: 'ref' }, /不支持参考/],
    [{ voice: 'qwen3_narrator', referenceAssetId: 'ref' }, /不支持参考/],
    [{ voice: 'indextts_narrator', referenceText: '转写' }, /不接受参考转写/],
  ]) {
    const res = await synth(args)
    assert.equal(res.status, 400)
    assert.match(res.body.error, error)
  }
  for (const id of ['../ref', '/tmp/ref.wav', 'https://example.invalid', 'a%2fb', null, ['a']]) {
    const res = await synth({ voice: 'indextts_narrator', referenceAssetId: id })
    assert.match(res.body.error, /素材 ID/)
  }
})

test('local audio goes through registration and real decoding, only the resolved path reaches the worker', async (t) => {
  fs.mkdirSync(resolve(import.meta.dirname, '../data'), { recursive: true })
  const root = fs.mkdtempSync(resolve(import.meta.dirname, '../data/verify-reference-'))
  t.diagnostic(root)
  process.chdir(root)
  fs.mkdirSync('data/assets', { recursive: true })
  const wav = fs.readFileSync(resolve(import.meta.dirname, '../evidence/voice.wav'))
  const uploaded = await request('/api/assets?name=ref.wav', wav)
  assert.equal(uploaded.status, 200, uploaded.body.error)
  const { id, file } = uploaded.body
  assert.equal(await referenceFile(id), resolve(file))
  const image = await request('/api/assets?name=ref.jpg',
    fs.readFileSync(resolve(import.meta.dirname, '../evidence/scenes.jpg')))
  assert.equal(image.status, 200)
  assert.match((await synth({ voice: 'indextts_narrator', referenceAssetId: image.body.id })).body.error, /必须是音频/)
  const input = { voice: 'qwen3_clone', text: line, referenceAssetId: id, referenceText: '参考原文' }
  assert.match((await synth(input)).body.error, /未就绪/)
  const { voices } = (await request('/api/voices')).body
  const clone = voices.find((v) => v.id === input.voice)
  const { args, job } = voiceWorkerInput(clone, input, 'out.wav', await referenceFile(id))
  // Narration, transcript and paths stay out of the process list.
  assert.deepEqual(args, ['tts/synthesize.py', '--voice', 'qwen3_clone', '--serve'])
  assert.deepEqual(job, { text: line, style: 'neutral', speed: 1, output: resolve('out.wav'),
    referenceAudio: resolve(file), referenceText: input.referenceText })
  assert.deepEqual(voiceAsset(clone, 'neutral', '雨停了', id), {
    name: 'Qwen3 · 克隆 · 自然 · 雨停了', voiceId: clone.id, engine: 'qwen3',
    style: 'neutral', referenceAssetId: id,
  })
  const index = voices.find((v) => v.engine === 'indextts')
  assert.equal('referenceText' in voiceWorkerInput(index, input, 'out.wav', resolve(file)).job, false)
  assert.deepEqual(voiceWorkerInput(index, { text: line, style: 'warm', speed: 1.2 }, 'out.wav').job,
    { text: line, style: 'warm', speed: 1.2, output: resolve('out.wav') })
  assert.equal(voiceAsset(index, 'warm', line, id).referenceAssetId, id)
  assert.deepEqual(voiceWorkerInput(voices[0], { text: line }, 'out.wav'), {
    args: ['voice.mjs', 'chaowen', '1', 'out.wav'], stdin: line,
  })
  const checkFile = (patch) => referenceFile(id, new Map([[id, { ...uploaded.body, ...patch }]]))
  await assert.rejects(checkFile({ file: '../ref.wav' }), /超出素材库/)
  for (const duration of [2.99, 15.01]) await assert.rejects(checkFile({ duration }), /3–15/)
  // A valid registration can outlive its original file. Check the decoded samples as well.
  for (const [name, seconds] of [['short', 2.95], ['min', 3], ['max', 15], ['long', 15.1]]) {
    const audio = { ...uploaded.body, id: name, file: 'data/assets/' + name + '.wav' }
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-stream_loop', '-1',
      '-i', file, '-t', String(seconds), '-c:a', 'pcm_s16le', audio.file], { timeout: 10000 })
    const decoded = referenceFile(name, new Map([[name, audio]]))
    if (seconds < 3 || seconds > 15) await assert.rejects(decoded, /3–15/)
    else assert.equal(await decoded, resolve(audio.file))
  }
  const link = { id: 'link', file: 'data/assets/link.wav', kind: 'audio', duration: 4 }
  fs.symlinkSync(resolve(file), link.file)
  await assert.rejects(referenceFile(link.id, new Map([[link.id, link]])), /链接/)
  const invalid = { ...link, id: 'bad', file: 'data/assets/bad.wav' }
  fs.writeFileSync(invalid.file, 'invalid audio')
  await assert.rejects(referenceFile(invalid.id, new Map([[invalid.id, invalid]])), /无法解码/)
  assert.deepEqual(fs.readFileSync(file), wav)
  assert.equal(fs.existsSync('data/project.json'), false)
})

test('preset routes only expose registered WAVs and keep internal speaker parameters private', async (t) => {
  fs.mkdirSync(resolve(import.meta.dirname, '../data'), { recursive: true })
  const root = fs.mkdtempSync(resolve(import.meta.dirname, '../data/verify-presets-'))
  t.diagnostic(root)
  process.chdir(root)
  fs.mkdirSync('data/tts/presets', { recursive: true })
  const wav = resolve(import.meta.dirname, '../evidence/voice.wav')
  fs.symlinkSync(wav, 'data/tts/presets/original_01.wav')
  fs.copyFileSync(wav, 'data/tts/presets/genshin_00.wav')
  fs.copyFileSync(wav, 'data/tts/presets/mambo_zh.wav')
  fs.copyFileSync(wav, 'data/tts/presets/mambo_clear.wav')
  fs.writeFileSync('data/tts/presets/mambo_clear.txt', line)
  fs.symlinkSync(wav, 'data/tts/presets/mambo_clear.ref.wav')
  for (const id of ['mambo_clear.ref', 'original_01', 'genshin_53', 'constructor', 'genshin_00.wav', 'original_01.txt'])
    assert.equal((await request('/api/voice-samples/' + id)).status, 404)
  const { voices } = (await request('/api/voices')).body
  const original = voices.find((v) => v.id === 'original_01')
  const role = voices.find((v) => v.id === 'genshin_00')
  const mambo = voices.find((v) => v.id === 'mambo_zh')
  const clear = voices.find((v) => v.id === 'mambo_clear')
  assert.equal(clear.category, '热门配音')
  assert.equal(clear.engine, 'qwen3')
  assert.equal(clear.sampleUrl, '/api/voice-samples/mambo_clear')
  assert.match(clear.reason, /缺少音色参考音频/)
  assert.equal(clear.supportsReference, false)
  assert.equal(clear.seed, undefined)
  assert.equal(mambo.category, '热门配音')
  assert.equal(mambo.sampleUrl, '/api/voice-samples/mambo_zh')
  assert.equal(mambo.available, false)
  assert.match(mambo.reason, /本机/)
  assert.equal(original.sampleUrl, null)
  assert.equal(role.sampleUrl, '/api/voice-samples/genshin_00')
  assert.equal(role.available, false)
  // Audition remains available even when this machine has no synthesis model.
  const [client, peer] = duplexPair()
  server.emit('connection', peer)
  client.write(`GET ${role.sampleUrl} HTTP/1.0\r\nHost: 127.0.0.1:47831\r\nRange: bytes=0-3\r\n\r\n`)
  const [headers, signature] = (await text(client)).split('\r\n\r\n')
  assert.match(headers, /^HTTP\/1\.1 206 /)
  assert.match(headers, /Content-Type: audio\/wav/i)
  assert.equal(signature, 'RIFF')
  assert.equal(fs.existsSync('data/assets'), false)
  assert.equal(voices.filter((v) => v.category === '原创二次元').length, 7)
  assert.equal(voices.filter((v) => v.category === '原神角色').length, 55)
  assert.equal(voices.filter(v => v.engine === 'genshin').length, 53)
  for (const id of ['spark_paimon', 'spark_furina']) {
    const v = voices.find(item => item.id === id)
    const { job, worker } = voiceWorkerInput(v, {text: line}, 'out.wav')
    assert.equal(worker, 'spark')
    assert.equal(job.preset, id)
    assert.equal(v.available, false)
  }
  for (const [v, worker] of [[original, 'qwen3_clone'], [clear, 'qwen3_clone'], [role, 'genshin'], [mambo, 'mambo']]) {
    const { args, job } = voiceWorkerInput(v, { text: line }, 'out.wav')
    assert.equal(job.preset, v.id)
    assert.deepEqual(args, ['tts/synthesize.py', '--voice', worker, '--serve'])
    assert.ok(voiceAsset(v, 'neutral', line).name.includes(v.label))
    for (const fields of [{ referenceText: line }, { referenceAssetId: 'id' }, { speakerId: 7 }, { preset: 'x' }])
      assert.equal((await synth({ voice: v.id, ...fields })).status, 400)
  }
})
