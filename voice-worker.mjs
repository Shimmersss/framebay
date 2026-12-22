import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

export function voiceIdleMs(seconds = process.env.FRAMEBAY_TTS_IDLE_SECONDS) {
  return /^[0-9]{1,5}$/.test(seconds) ? +seconds * 1000 : 180000
}

// Keep one neural model loaded between consecutive clips. A worker serves a single
// voice, reads one JSON job per stdin line and answers with one stdout line. Any
// failure ends the process, so the next clip always starts from a fresh model.
export function createVoiceWorker(idleMs = voiceIdleMs()) {
  let current = null

  async function release() {
    const worker = current
    if (!worker) return
    current = null
    clearTimeout(worker.idle)
    worker.proc.kill('SIGKILL')
    // Two models do not fit in memory. Wait until the old one is gone.
    await worker.closed
  }

  function start(voice, command, args) {
    const proc = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'] })
    const worker = { voice, proc, idle: null, settle: null }
    worker.closed = new Promise((ok) => {
      const end = (reason) => {
        if (current === worker) current = null
        clearTimeout(worker.idle)
        worker.settle?.(reason)
        ok()
      }
      proc.on('error', () => end('start'))
      proc.on('close', () => end('failed'))
    })
    proc.stdin.on('error', () => {})
    createInterface({ input: proc.stdout }).on('line', () => worker.settle?.('done'))
    return worker
  }

  // Callers serialize jobs. Resolves to done, start, failed or timeout.
  async function run(voice, command, args, job, timeoutMs) {
    if (current?.voice !== voice) {
      await release()
      current = start(voice, command, args)
    }
    const worker = current
    clearTimeout(worker.idle)
    let timer
    const result = await new Promise((ok) => {
      worker.settle = ok
      timer = setTimeout(() => ok('timeout'), timeoutMs)
      worker.proc.stdin.write(JSON.stringify(job) + '\n')
    })
    clearTimeout(timer)
    worker.settle = null
    if (current === worker) {
      if (result === 'done') worker.idle = setTimeout(release, idleMs)
      else await release()
    }
    return result
  }

  return { run, release }
}
