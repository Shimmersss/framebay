// An original 16-second ambient loop at 90 BPM. PCM samples go straight to FFmpeg.
import { spawnSync } from 'node:child_process'
const sr = 48000,
  length = sr * 16,
  mix = new Float32Array(length * 2)
function note(midi, start, duration, volume, pan, attack) {
  const f = 440 * 2 ** ((midi - 69) / 12)
  for (let j = 0; j < duration * sr; j++) {
    const t = j / sr,
      p = 2 * Math.PI * f * t,
      k = 2 * ((Math.round(start * sr) + j) % length)
    const env =
      (1 - Math.exp(-t / attack)) *
      Math.exp((-3 * t) / duration) *
      Math.min(1, (duration - t) * 8)
    const a =
      volume *
      env *
      (Math.sin(p) + 0.25 * Math.sin(p * 2.002) + 0.12 * Math.sin(p * 3))
    mix[k] += a * (1 - pan)
    mix[k + 1] += a * pan
  }
}
const chords = [
  [38, 50, 57, 64, 65],
  [34, 46, 53, 57, 62],
  [41, 48, 57, 60, 64],
  [36, 48, 55, 62, 64],
]
chords.forEach((ch, i) => {
  ch.forEach((n, j) => note(n, i * 4, 6, 0.2, 0.3 + j * 0.09, 0.55))
  ;[2, 3, 4, 3, 1, 2].forEach((j, k) =>
    note(
      ch[j] + 12,
      i * 4 + (k * 2) / 3,
      2.2,
      k === 0 ? 0.28 : 0.17,
      k % 2 ? 0.7 : 0.3,
      0.018,
    ),
  )
})
const r = spawnSync(
  'ffmpeg',
  [
    '-v',
    'error',
    '-f',
    'f32le',
    '-ar',
    String(sr),
    '-ac',
    '2',
    '-i',
    '-',
    '-c:a',
    'pcm_s16le',
    'evidence/晚风.wav',
  ],
  { input: Buffer.from(mix.buffer) },
)
if (r.status) throw Error(r.stderr)
