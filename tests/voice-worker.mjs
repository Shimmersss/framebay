import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createVoiceWorker, voiceIdleMs } from '../voice-worker.mjs'

// These cover process handling only: a small real child process follows the line
// protocol. Model output is verified separately with the real engines.
const child = `
  const { createInterface } = require('node:readline')
  require('node:fs').appendFileSync(process.argv[1], process.pid + '\\n')
  createInterface({ input: process.stdin }).on('line', (line) => {
    const job = JSON.parse(line)
    if (job.fail) process.exit(1)
    if (!job.hang) console.log(JSON.stringify({ ok: true }))
  })`
const args = ['-e', child]
const alive = (pid) => {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

// Every child appends its pid once, which shows how many processes were started.
function tracked(t, idleMs) {
  const folder = mkdtempSync(join(tmpdir(), 'framebay-worker-'))
  const log = join(folder, 'pids')
  const worker = createVoiceWorker(idleMs)
  const pids = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(Number) : [])
  t.after(async () => {
    await worker.release()
    rmSync(folder, { recursive: true })
  })
  return {
    release: worker.release,
    async run(voice, job = {}, timeout = 5000) {
      const before = pids().length
      const result = await worker.run(voice, process.execPath, [...args, log], job, timeout)
      return { result, started: pids().slice(before) }
    },
  }
}

test('consecutive clips reuse one process, another voice replaces it', async (t) => {
  const worker = tracked(t, 60000)
  const first = await worker.run('a')
  assert.equal(first.result, 'done')
  assert.equal(first.started.length, 1)
  for (let i = 0; i < 3; i++) assert.deepEqual(await worker.run('a'), { result: 'done', started: [] })
  const other = await worker.run('b')
  assert.equal(other.started.length, 1)
  assert.equal(alive(first.started[0]), false)
  await worker.release()
  assert.equal(alive(other.started[0]), false)
  assert.equal((await worker.run('b')).started.length, 1)
})

test('failures and timeouts drop the process, the next clip starts fresh', async (t) => {
  const worker = tracked(t, 60000)
  const { started: [pid] } = await worker.run('a')
  assert.equal((await worker.run('a', { fail: true })).result, 'failed')
  assert.equal(alive(pid), false)
  const again = await worker.run('a')
  assert.equal(again.result, 'done')
  assert.equal(again.started.length, 1)
  assert.equal((await worker.run('a', { hang: true }, 100)).result, 'timeout')
  assert.equal(alive(again.started[0]), false)
  assert.equal((await worker.run('a')).result, 'done')
  const missing = createVoiceWorker(60000)
  assert.equal(await missing.run('a', '/nonexistent/python3', [], {}, 1000), 'start')
})

test('an idle process is released, activity postpones it', async (t) => {
  const worker = tracked(t, 400)
  const { started: [pid] } = await worker.run('a')
  for (let i = 0; i < 3; i++) {
    await new Promise((ok) => setTimeout(ok, 200))
    assert.deepEqual((await worker.run('a')).started, [])
  }
  assert.equal(alive(pid), true)
  await new Promise((ok) => setTimeout(ok, 800))
  assert.equal(alive(pid), false)
})

test('idle seconds accept whole numbers only', () => {
  assert.equal(voiceIdleMs('30'), 30000)
  assert.equal(voiceIdleMs('0'), 0)
  for (const invalid of [undefined, '', '-1', '1.5', 'bad', '100000']) assert.equal(voiceIdleMs(invalid), 180000)
})
