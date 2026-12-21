import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { duplexPair } from 'node:stream'
import { text } from 'node:stream/consumers'
import { beforeEach, test } from 'node:test'
import { server } from '../server.mjs'

const line = '雨停了。先听一听，屋檐还在滴水。别急——等那盏灯亮起来，我们就出发。'
const models = process.env.FRAMEBAY_VERIFY_PIPER && resolve(process.env.FRAMEBAY_VERIFY_PIPER)

// Route real HTTP messages through Node's parser without listening on a port.
async function request(path, data, host = '127.0.0.1:47831') {
  assert.equal(server.listening, false)
  const [client, peer] = duplexPair()
  server.emit('connection', peer)
  const payload = data === undefined ? '' : JSON.stringify(data)
  client.write(
    `${payload ? 'POST' : 'GET'} ${path} HTTP/1.0\r\nHost: ${host}\r\n` +
    `Content-Type: application/json\r\nContent-Length: ${Buffer.byteLength(payload)}\r\n\r\n${payload}`,
  )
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
    ['qwen3_narrator', 'qwen3'], ['indextts_narrator', 'indextts'],
  ])
  for (const v of body.voices) {
    assert.ok(v.label.trim())
    assert.equal(v.available, false)
    assert.deepEqual(v.styles, ['neutral'])
    const rejected = await synth({ voice: v.id, style: 'warm' })
    assert.equal(rejected.status, 400)
    assert.match(rejected.body.error, /风格/)
    const response = await synth({ voice: v.id, style: 'neutral' })
    assert.equal(response.status, 400)
    assert.match(response.body.error, /未就绪/)
  }
  assert.equal((await request('/api/voices', undefined, 'example.invalid')).status, 403)
  assert.equal((await request('/api/voices', {})).status, 404)
  assert.deepEqual((await request('/api/assets')).body.assets, [])
})

test('voice parameters are validated before running a worker', async () => {
  for (const [args, error] of [
    [{ text: '  ' }, /文案/], [{ text: '字'.repeat(301) }, /300/],
    [{ voice: '../worker' }, /音色/], [{ voice: ['chaowen'] }, /音色/],
    [{ style: '--output' }, /风格/], [{ style: 'warm' }, /风格/],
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
  assert.deepEqual(voices.map((v) => v.available), [true, true, false, false])
  const [first, busy] = await Promise.all([synth({}), synth({ voice: 'xiao_ya' })])
  assert.equal(busy.status, 400)
  assert.match(busy.body.error, /正在生成/)
  function verify({ status, body }, id, label) {
    assert.equal(status, 200, body.error)
    assert.equal(body.name, label + ' · ' + line.slice(0, 16))
    assert.equal(body.voiceId, id)
    assert.equal(body.engine, 'piper')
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
