import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { plan } from '../render.mjs'
import { captureTime } from '../web/capture.js'

const scenes = [{ start: 0.4, duration: 4.5 }, { start: 4, duration: 3.5 }]
const sequence = (first, count) => Array.from({ length: count }, (_, i) => first + i)
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9)

test('the live cut samples inside all 84 second-shot frame intervals', () => {
  const { counts, frame } = plan({ scenes, fps: 24 }, new Map())
  assert.deepEqual(counts, [108, 84])
  assert.equal(frame, 192)
  const samples = sequence(0, counts[1]).map((i) => captureTime(scenes[1], i / 24, 12, 24))
  assert.deepEqual(samples.map((t) => Math.floor(t * 24)), sequence(96, 84))
  samples.forEach((t, i) => near(t, (96 + i + 0.5) / 24))
})

test('the sample uses the exact trim and stays within the scene and media ends', () => {
  near(captureTime(scenes[0], 0, 5, 24), 0.4 + 1 / 48)
  near(captureTime({ start: 0, duration: 1.01 }, 1, 2, 24), 1.005)
  const tail = { start: 0, duration: 1.04 }
  near(captureTime(tail, 1, 1.01, 24), 1.005)
  near(captureTime(tail, 1, 1, 24), 0.999)
  assert.equal(captureTime({ start: 0, duration: 1 }, 0, 0, 24), 0)
  // Faster output samples the middle of its own shorter interval.
  near(captureTime(scenes[0], 0.5, 5, 60), 0.9 + 1 / 120)
})

const exported = process.env.FRAMEBAY_VERIFY_EXPORT
if (exported) test('the exported MP4 contains every second-shot source frame', (t) => {
  const clip = fileURLToPath(new URL('../evidence/远方的回声.mp4', import.meta.url))
  const pixels = 160 * 90
  function decode(file) {
    const raw = execFileSync('ffmpeg', [
      '-nostdin', '-v', 'error', '-i', file, '-map', '0:v:0',
      '-vf', 'scale=160:90,format=gray', '-fps_mode', 'passthrough',
      '-f', 'rawvideo', 'pipe:1',
    ], { maxBuffer: 8 * 1024 * 1024 })
    return Array.from({ length: raw.length / pixels }, (_, i) => {
      // Normalize luma to account for the warm overlay and lossy transcodes.
      const image = raw.subarray(i * pixels, (i + 1) * pixels)
      const mean = image.reduce((sum, value) => sum + value, 0) / pixels
      const norm = Math.sqrt(image.reduce((sum, value) => sum + (value - mean) ** 2, 0))
      return Float32Array.from(image, (value) => (value - mean) / (norm || 1))
    })
  }
  const output = decode(exported)
  const source = decode(clip).slice(96, 180)
  assert.equal(output.length, 192)
  const matched = output.slice(108).map((image) => {
    let best = Infinity, nearest
    for (const [i, candidate] of source.entries()) {
      let error = 0
      for (let j = 0; j < pixels; j++) error += (image[j] - candidate[j]) ** 2
      if (error < best) {
        best = error
        nearest = 96 + i
      }
    }
    return nearest
  })
  t.diagnostic(`108–112 → ${matched.slice(0, 5).join(', ')}; distinct: ${new Set(matched).size}/84`)
  assert.deepEqual(matched, sequence(96, 84))
})
