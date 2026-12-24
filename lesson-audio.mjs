// Low-resolution syllable envelope for deterministic previews and exports.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

export async function lessonAudio(file, voiceText) {
  const { stdout } = await promisify(execFile)(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-f',
      'wav',
      '-i',
      file,
      '-t',
      '60',
      '-ac',
      '1',
      '-ar',
      '6000',
      '-f',
      's16le',
      '-',
    ],
    { encoding: 'buffer', timeout: 20000, maxBuffer: 800000 },
  )
  const levels = []
  for (let i = 0; i < stdout.length; i += 400) {
    let energy = 0
    for (let j = i; j < Math.min(stdout.length, i + 400); j += 2)
      energy += (stdout.readInt16LE(j) / 32768) ** 2
    levels.push(Math.round(100 * Math.min(1, Math.sqrt(energy / 200) / 0.17) ** 0.62))
  }
  return { voiceText, levels }
}
