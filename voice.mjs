import { dep } from './runtime.mjs'
import { basename, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { readFileSync, statSync } from 'node:fs'

function matches(path, [size, mtime]) {
  const stat = statSync(path, { bigint: true })
  return Number(stat.size) === size && Number(stat.mtimeNs) === mtime
}

function localModel(source) {
  if (process.env.FRAMEBAY_TTS_LOCAL === '0') return source
  const target = join(homedir(), 'Library/Application Support/FrameBay/tts-v1/models', basename(source))
  try {
    const manifest = JSON.parse(readFileSync(join(target, '.verified.json'), 'utf8'))
    const files = Object.entries(manifest.files)
    if (manifest.source === source && files.length && files.every(([name, [src, dst]]) =>
      matches(join(source, name), src) && matches(join(target, name), dst)
    )) return target
  } catch {
    // The external volume or its verified copy may be unavailable.
  }
  return source
}

const sherpa = dep('sherpa-onnx-node')
const [voice, speed, file] = process.argv.slice(2)
const dir = localModel(resolve('data/models/vits-piper-zh_CN-' + voice + '-medium-int8'))
if (process.env.FRAMEBAY_TTS_TRACE === '1') console.error('weights=' + dir)
const tts = new sherpa.OfflineTts({
  model: {
    vits: {
      model: dir + '/zh_CN-' + voice + '-medium.onnx',
      tokens: dir + '/tokens.txt',
      lexicon: dir + '/lexicon.txt',
    },
    numThreads: 3,
    provider: 'cpu',
    debug: 0,
  },
  ruleFsts: ['date', 'phone', 'number']
    .map((x) => dir + '/' + x + '.fst')
    .join(','),
  maxNumSentences: 1,
})
let text = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) text += chunk
const wav = tts.generate({ text, sid: 0, speed: Number(speed) })
if (!wav.samples.length || !sherpa.writeWave(file, wav))
  throw Error('未生成语音')
