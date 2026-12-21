import { dep } from './runtime.mjs'
import { resolve } from 'node:path'
const sherpa = dep('sherpa-onnx-node')
const [voice, speed, file] = process.argv.slice(2)
const dir = resolve('data/models/vits-piper-zh_CN-' + voice + '-medium-int8')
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
