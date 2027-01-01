import { importLatest } from './generated.mjs'
import { collection, locate, include } from './library.mjs'
import { lessonAudio } from './lesson-audio.mjs'
import http from 'node:http'
import { homedir } from 'node:os'
import fs from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID, createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { extname, join, resolve } from 'node:path'
import { subtitleNodes } from './web/subtitles.js'
import { dep, runtime } from './runtime.mjs'
import { render } from './render.mjs'
import { validate, demo, story, str, num, check } from './web/project.js'
import presets from './tts/presets.json' with { type: 'json' }
import mamboFiles from './tts/mambo-files.json' with { type: 'json' }
import catalog from './tts/catalog.json' with { type: 'json' }
import { listProjectTemplates } from './templates.mjs'
import { createVoiceWorker } from './voice-worker.mjs'
const port = 47831,
  host = '127.0.0.1:' + port,
  origin = 'http://' + host
const assets = new Map(),
  jobs = new Map(),
  projectFile = 'data/project.json'
const formats = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
}
const types = {
  ...formats,
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.json': 'application/json',
}
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
function save(file, value) {
  fs.writeFileSync(file + '.next', JSON.stringify(value, null, 2))
  fs.renameSync(file + '.next', file)
}
function serve(req, res, file) {
  const size = fs.statSync(file).size
  let start = 0,
    end = size - 1
  const headers = {
    'Content-Type': types[extname(file).toLowerCase()] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': file.startsWith('data/')
      ? 'private, max-age=86400'
      : 'no-store',
  }
  if (req.headers.range) {
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range)
    if (!m || +m[1] >= size || (m[2] && +m[2] < +m[1])) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size })
      return res.end()
    }
    start = +m[1]
    end = m[2] ? Math.min(+m[2], end) : end
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size
  }
  res.writeHead(req.headers.range ? 206 : 200, {
    ...headers,
    'Content-Length': end - start + 1,
  })
  if (req.method === 'HEAD') return res.end()
  const stream = fs.createReadStream(file, { start, end })
  res.on('close', () => stream.destroy())
  stream.on('error', () => res.destroy()).pipe(res)
}
async function register(id, file, name, metadata) {
  const kind = formats[extname(file)].split('/')[0]
  let info
  try {
    const { stdout } = await promisify(execFile)(
      'ffprobe',
      [
        '-v',
        'error',
        '-protocol_whitelist',
        'file',
        '-format_whitelist',
        !metadata || metadata.libraryId || metadata.generatedId
          ? 'mov,matroska,webm,wav,ogg,mp3,aac,image2,jpeg_pipe,png_pipe,webp_pipe,gif'
          : 'wav',
        '-show_entries',
        'stream=codec_type,codec_name,width,height:format=duration'+(file.endsWith('.gif')?':frame=duration_time':''),
        '-of',
        'json',
        file,
      ],
      { timeout: 20000 },
    )
    info = JSON.parse(stdout)
  } catch {
    throw Error('无法识别媒体格式，请检查文件')
  }
  const video = info.streams.find((s) => s.codec_type === 'video'),
    sound = info.streams.some((s) => s.codec_type === 'audio')
  check(kind === 'audio' ? sound : video, '素材类型不符')
  if (kind === 'video')
    check(
      ['h264', 'vp8', 'vp9', 'av1'].includes(video.codec_name),
      '请转为 H.264 MP4 或 WebM 后导入',
    )
  const duration =
    kind === 'image' ? 0 : num(Number(info.format.duration), 0.01, 86400)
  const a = {
    id, name, kind, duration, url: '/assets/' + id, file, sound, ...metadata,
  }
  if (file.endsWith('.gif')) {
    check(video.codec_name==='gif' && info.frames?.length, '无法解码 GIF')
    a.gifDelays = info.frames.map(f=>Math.max(10,Math.round(Number(f.duration_time)*1000)||100))
  }
  save('data/assets/' + id + '.json', a)
  assets.set(id, a)
  return a
}
const voices = [
  { id: 'chaowen', label: '超文', engine: 'piper', version: 'medium INT8',
    license: '超文模型由小雅微调，商用前请复核模型卡和数据授权。' },
  { id: 'xiao_ya', label: '小雅', engine: 'piper', version: 'medium INT8',
    license: '小雅训练数据限非商业用途。' },
  { id: 'qwen3_narrator', label: catalog.qwen.qwen3_narrator.speaker + ' 旁白', speaker: catalog.qwen.qwen3_narrator.speaker, engine: 'qwen3', version: '1.7B CustomVoice 8-bit',
    license: 'Apache-2.0' },
  { id: 'qwen3_clone', label: '音色克隆', engine: 'qwen3', version: '1.7B Base 8-bit',
    license: 'Apache-2.0', supportsReference: true, requiresReference: true, requiresReferenceText: true },
  { id: 'indextts_narrator', label: '情绪旁白', engine: 'indextts', version: '2.0 Standard GPT 8-bit',
    license: '受 bilibili 模型许可约束，商用需复核。', supportsReference: true },
  ...Object.entries(presets).map(([id, preset]) => ({
    id, label: preset.label, tag: preset.tag, engine: preset.engine,
    category: preset.category ?? (preset.engine === 'mambo' ? '热门配音' : preset.engine !== 'qwen3' ? '原神角色' : '原创二次元'),
    version: { mambo: 'GPT-SoVITS v2', spark: 'Spark-TTS · 0.5B', genshin: 'VITS · G_809000',
      qwen3: 'Qwen3 Base · 1.7B 8-bit' }[preset.engine],
    license: preset.separateReference ? 'Qwen3 Base · Apache-2.0，参考声音商用前请复核授权。'
      : preset.engine !== 'qwen3' ? '角色声音商用授权未确认，商用前请复核。' : 'Apache-2.0',
  })),
].map((voice) => ({
  category: '常用配音', supportsReference: false, requiresReference: false, requiresReferenceText: false, ...voice,
}))
const python = 'data/tts/venv/bin/python3'
const synthesize = 'tts/synthesize.py'
const requireRuntime = createRequire(join(runtime, 'package.json'))

async function requireFile(path, mode = fs.constants.R_OK) {
  await fs.promises.access(path, mode)
  const stat = await fs.promises.stat(path)
  check(stat.isFile(), '缺少配音文件')
  return stat
}

async function requireWeights(root, files) {
  await Promise.all(files.map(async (file) => {
    check((await requireFile(join(root, file))).size > 0, '配音文件为空')
  }))
}

async function requireQwen(id) {
  const variant = catalog.qwen[id]
  const dir = join('data/tts/models', variant.dir)
  const config = JSON.parse(await fs.promises.readFile(join(dir, 'config.json'), 'utf8'))
  check(config.tts_model_type === variant.type && config.tts_model_size === '1b7' &&
    config.quantization?.bits === 8, 'Qwen3 型号不匹配')
  await requireWeights(dir, catalog.qwenFiles)
  if (id === 'qwen3_clone') {
    const tokenizer = JSON.parse(await fs.promises.readFile(join(dir, 'speech_tokenizer/config.json'), 'utf8'))
    check(config.speaker_encoder_config && tokenizer.encoder_config, '缺少克隆编码器')
  } else {
    check(Number.isInteger(config.talker_config?.spk_id?.[variant.speaker.toLowerCase()]), '缺少 ' + variant.speaker)
  }
}

async function checkQwenRevision(id, marker) {
  const record = await fs.promises.readFile(marker, 'utf8')
  const verified = /^model_revision=([0-9a-f]{40})$/m.exec(record)?.[1]
  if (!verified) return
  const metadata = join('data/tts/models', catalog.qwen[id].dir,
    '.cache/huggingface/download/model.safetensors.metadata')
  const info = await fs.promises.readFile(metadata, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return ''
    throw error
  })
  const actual = info.split(/\r?\n/, 1)[0]
  check(!/^[0-9a-f]{40}$/.test(actual) || actual === verified, '模型版本不匹配')
}

async function voiceDetails(voice) {
  const { id, engine } = voice
  let reason = '缺少 Piper 运行库或音色文件'
  try {
    if (engine === 'piper') {
      const dir = 'data/models/vits-piper-zh_CN-' + id + '-medium-int8'
      const files = [
        'zh_CN-' + id + '-medium.onnx', 'tokens.txt', 'lexicon.txt',
        'date.fst', 'phone.fst', 'number.fst',
      ]
      await Promise.all([
        requireFile('voice.mjs'),
        requireFile(requireRuntime.resolve('sherpa-onnx-node')),
        ...files.map((name) => requireFile(join(dir, name))),
      ])
    } else {
      reason = '缺少本地 Python 环境或配音适配器'
      await Promise.all([requireFile(python, fs.constants.X_OK), requireFile(synthesize)])
      if (engine === 'qwen3') {
        reason = voice.version + ' 权重、分词器或配置不完整'
        await requireQwen(id)
      } else {
        reason = '权重、辅助文件或默认参考音频不完整'
        await Promise.all([
          requireWeights(join('data/tts/models', catalog.index), catalog.indexFiles),
          requireWeights('data/tts', catalog.indexAssets),
        ])
      }
      reason = '尚未完成本机验收，验收后请刷新音色状态'
      const marker = 'data/tts/' + id + '.ready'
      await requireFile(marker)
      if (engine === 'qwen3') {
        reason = '验收记录与 ' + voice.version + ' 权重版本不匹配，请重新验收'
        await checkQwenRevision(id, marker)
      }
    }
    reason = ''
  } catch {
    // Return only the failed prerequisite, never local paths or raw OS errors.
  }
  const available = !reason
  const expressive = available && (id === 'qwen3_narrator' || engine === 'indextts')
  const styles = expressive ? Object.keys(catalog.styleLabels) : ['neutral']
  const styleLabels = Object.fromEntries(styles.map((s) => [s, catalog.styleLabels[s]]))
  return { ...voice, available, reason, styles, styleLabels }
}

// Only allow catalog IDs. Never serve arbitrary files from the local voice packs.
async function presetFile(id, ext) {
  if (!Object.hasOwn(presets, id)) return null
  const file = join('data/tts/presets', id + ext)
  try {
    const stat = await fs.promises.lstat(file)
    if (stat.isFile() && stat.size && await fs.promises.realpath(file) === resolve(file)) return file
  } catch { /* Optional local pack. */ }
  return null
}

async function genshinReason() {
  try {
    await requireFile(python, fs.constants.X_OK)
    await requireWeights('tts', ['genshin.py', 'synthesize.py'])
    await requireWeights('data/GenshinVoice', [
      'G_809000.pth', 'configs/genshin.json', 'models.py', 'commons.py', 'text/cleaners.py',
      'local-packages/cn2an/__init__.py', 'local-packages/pypinyin/__init__.py',
    ])
    return ''
  } catch {
    return '缺少 GenshinVoice 模型、代码或本地依赖'
  }
}

async function sparkReason(id) {
  const root = join(homedir(), 'Library/Application Support/FrameBay/tts-v1')
  if (process.env.FRAMEBAY_TTS_LOCAL === '0') return '本机模型已禁用'
  try {
    await requireFile(python, fs.constants.X_OK)
    await requireFile(join(root, 'venv/bin/python3'), fs.constants.X_OK)
    await requireWeights('tts', ['spark_voice.py', 'synthesize.py', 'local_runtime.py'])
    const folder = 'spark-zh/' + presets[id].label
    await requireWeights(root, ['spark.ready', 'spark-zh/BiCodec/config.yaml',
      'spark-zh/BiCodec/model.safetensors', folder + '/model.safetensors',
      folder + '/config.json', folder + '/tokenizer.json', folder + '/tokenizer_config.json'])
    return ''
  } catch {
    return '缺少本机 Spark-TTS 角色权重、解码器或验收记录'
  }
}

async function mamboReason() {
  if (process.env.FRAMEBAY_TTS_LOCAL === '0') return '本机模型已禁用'
  const root = join(homedir(), 'Library/Application Support/FrameBay/tts-v1/mambo')
  try {
    await requireFile(python, fs.constants.X_OK)
    await requireFile(join(root, 'venv/bin/python3'), fs.constants.X_OK)
    await requireWeights('tts', ['mambo.py', 'synthesize.py', 'local_runtime.py'])
    await requireWeights(root, ['mambo.ready', 'runtime/GPT-SoVITS/GPT_SoVITS/TTS_infer_pack/TTS.py',
      'nltk_data/corpora/cmudict.zip', 'nltk_data/taggers/averaged_perceptron_tagger.zip',
      'nltk_data/taggers/averaged_perceptron_tagger_eng.zip', ...Object.keys(mamboFiles)])
    return ''
  } catch {
    return '缺少本机曼波权重、GPT-SoVITS 环境或验收记录'
  }
}

const baseVoice = voices.find((v) => v.id === 'qwen3_clone')
async function presetDetails(voice, engineReason) {
  const { id, engine } = voice
  const sample = await presetFile(id, '.wav')
  let reason = engine === 'spark' ? await sparkReason(id)
    : engine === 'mambo' ? await mamboReason() : await engineReason
  if (engine === 'qwen3') {
    const reference = presets[id].separateReference ? await presetFile(id, '.ref.wav') : sample
    if (!reference || !await presetFile(id, '.txt')) reason = '缺少音色参考音频或转写'
  }
  return { ...voice, reason, available: !reason, styles: ['neutral'],
    styleLabels: { neutral: catalog.styleLabels.neutral },
    sampleUrl: sample ? '/api/voice-samples/' + id : null }
}

async function listVoices() {
  const base = voiceDetails(baseVoice)
  const reasons = { qwen3: base.then((v) => v.reason), genshin: genshinReason() }
  return { voices: await Promise.all(voices.map((v) => {
    if (Object.hasOwn(presets, v.id)) return presetDetails(v, reasons[v.engine])
    return v === baseVoice ? base : voiceDetails(v)
  })) }
}

export function neuralTimeoutMs(seconds = process.env.FRAMEBAY_TTS_TIMEOUT_SECONDS) {
  return /^[0-9]{1,7}$/.test(seconds) && +seconds > 0 && +seconds <= 2147483
    ? +seconds * 1000 : 900000
}

export function voiceAsset(selected, style, text, referenceAssetId) {
  const { engine, id: voiceId, label } = selected
  const prefix = Object.hasOwn(presets, voiceId) ? selected.category + ' · ' + label
    : engine === 'piper' ? label + ' · Piper'
    : engine === 'indextts' ? 'IndexTTS' : voiceId === 'qwen3_clone' ? 'Qwen3 · 克隆' : 'Qwen3'
  const name = [prefix, catalog.styleLabels[style], [...text.trim()].slice(0, 16).join('')].join(' · ')
  return { name, engine, voiceId, style, ...(referenceAssetId ? { referenceAssetId } : {}) }
}

export async function referenceFile(id, library = assets) {
  check(typeof id === 'string' && /^[A-Za-z0-9_~-][A-Za-z0-9_.~-]*$/.test(id),
    '参考音频必须使用素材 ID，不能使用路径或网址')
  const asset = library.get(id)
  check(asset && asset.id === id, '参考音频素材不存在，请先导入')
  check(asset.kind === 'audio', '参考素材必须是音频')
  const ext = typeof asset.file === 'string' ? extname(asset.file) : ''
  check(formats[ext]?.startsWith('audio/') && asset.file === 'data/assets/' + id + ext,
    '参考音频路径超出素材库')
  const path = resolve(asset.file)
  const real = await fs.promises.realpath(path).catch(() => null)
  check(real, '参考音频文件不存在或无法读取')
  check(real === path && (await fs.promises.lstat(path)).isFile(), '参考音频不能使用链接或素材库外的文件')
  const lengthError = '参考音频时长必须为 3–15 秒'
  check(Number.isFinite(asset.duration) && asset.duration >= 3 && asset.duration <= 15, lengthError)
  // Bound decode time and output. Validate samples too, independent of container metadata.
  let pcm
  try {
    const { stdout } = await promisify(execFile)('ffmpeg', [
      '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file',
      '-format_whitelist', 'wav,ogg,mp3,mov,aac', '-i', path, '-map', '0:a:0',
      '-t', '16', '-ac', '1', '-ar', '24000', '-f', 's16le', 'pipe:1',
    ], { timeout: 20000, encoding: 'buffer', maxBuffer: 1024 * 1024 })
    pcm = stdout
  } catch {
    throw Error('参考音频无法解码，请检查音频文件与本地 FFmpeg')
  }
  check(pcm.length, '参考音频没有可解码的采样')
  check(pcm.length >= 3 * 48000 && pcm.length <= 15 * 48000, lengthError)
  return path
}

export function voiceWorkerInput(selected, input, file, reference) {
  const { text, style = 'neutral', speed = 1, referenceText } = input
  if (selected.engine === 'piper')
    return { args: ['voice.mjs', selected.id, String(speed), file], stdin: text }
  const job = { text, style, speed, output: resolve(file) }
  if (Object.hasOwn(presets, selected.id)) {
    job.preset = selected.id
    const worker = selected.engine === 'qwen3' ? 'qwen3_clone' : selected.engine
    return { args: [synthesize, '--voice', worker, '--serve'], job, worker }
  }
  if (reference) job.referenceAudio = reference
  if (selected.requiresReferenceText) job.referenceText = referenceText
  return { args: [synthesize, '--voice', selected.id, '--serve'], job }
}

function piperVoice(args, stdin) {
  return new Promise((ok) => {
    const proc = spawn(process.execPath, args, {
      timeout: 90000,
      killSignal: 'SIGKILL',
      stdio: ['pipe', 'ignore', 'ignore'],
    })
    proc.on('error', () => ok('start'))
    proc.on('close', (code) => ok(code === 0 ? 'done' : proc.killed ? 'timeout' : 'failed'))
    proc.stdin.on('error', () => {})
    proc.stdin.end(stdin)
  })
}

const voiceWorker = createVoiceWorker()
let activeVoice = false,
  queue = Promise.resolve()
export async function voice(input) {
  check(
    input &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      Object.keys(input).every((k) =>
        ['text', 'voice', 'style', 'speed', 'referenceAssetId', 'referenceText'].includes(k),
      ),
    '只接受 text、voice、style、speed、referenceAssetId 和 referenceText',
  )
  const selected = voices.find((v) => v.id === (input.voice === undefined ? 'chaowen' : input.voice))
  check(selected, '需要有效的音色')
  const engine = { piper: 'Piper', qwen3: 'Qwen3', indextts: 'IndexTTS', genshin: 'GenshinVoice', spark: 'Spark-TTS', mambo: 'GPT-SoVITS' }[selected.engine]
  try {
    return await synthesizeVoice(selected, input)
  } catch (error) {
    const reason = error.code ? '本地文件读写失败，请检查工作站日志' : error.message
    throw Error(engine + ' ' + selected.label + ' · ' + reason)
  }
}

async function synthesizeVoice(selected, input) {
  const { text, style = 'neutral', speed = 1 } = input
  check(str(text, 300).trim(), '需要有效的文案')
  num(speed, 0.75, 1.5)
  check(typeof style === 'string' && Object.hasOwn(catalog.styleLabels, style), '无效的配音风格')
  if (selected.engine === 'piper' || selected.requiresReferenceText || Object.hasOwn(presets, selected.id))
    check(style === 'neutral', '不支持此配音风格，仅支持自然')
  const { referenceAssetId, referenceText } = input
  check(selected.supportsReference || referenceAssetId === undefined, '该音色不支持参考音频')
  check(!selected.requiresReference || referenceAssetId, '音色克隆需要参考音频素材 ID')
  if (selected.requiresReferenceText)
    check(typeof referenceText === 'string' && referenceText.trim() && !referenceText.includes('\0') &&
      [...referenceText].length <= 300, '请填写参考转写，须为参考音频的原文，最多 300 字')
  else check(referenceText === undefined, '该音色不接受参考转写')
  check(!activeVoice, '有配音正在生成，请稍后重试')
  activeVoice = true
  try {
    const reference = referenceAssetId === undefined ? null : await referenceFile(referenceAssetId)
    const { styles, available, reason } = Object.hasOwn(presets, selected.id)
      ? await presetDetails(selected, selected.engine === 'genshin' ? genshinReason()
        : selected.engine === 'qwen3' ? voiceDetails(baseVoice).then((v) => v.reason) : undefined)
      : await voiceDetails(selected)
    check(available, '未就绪，' + reason)
    check(styles.includes(style), '不支持此配音风格')
    const id = randomUUID(),
      file = 'data/assets/' + id + '.wav'
    const { args, stdin, job, worker = selected.id } = voiceWorkerInput(selected, input, file, reference)
    const result = job
      ? await voiceWorker.run(worker, resolve(python), args, job, neuralTimeoutMs())
      : await piperVoice(args, stdin)
    check(result !== 'start', '启动失败')
    check(result !== 'timeout', '配音超时')
    check(result === 'done', selected.version + ' 配音失败，请检查模型与工作站日志')
    const { name, ...metadata } = voiceAsset(selected, style, text, referenceAssetId)
    if (selected.engine === 'spark' && speed === 1)
      Object.assign(metadata, await lessonAudio(file, text))
    return await register(id, file, name, metadata)
  } finally {
    activeVoice = false
  }
}
function enqueue(p) {
  check(
    [...jobs.values()].filter((j) => ['queued', 'running'].includes(j.status))
      .length < 4,
    '渲染队列已满',
  )
  const id = randomUUID(),
    job = { id, status: 'queued', progress: 0 }
  jobs.set(id, job)
  // Rendering needs the memory more than an idle voice model does.
  if (!activeVoice) voiceWorker.release(true)
  queue = queue.then(async () => {
    job.status = 'running'
    try {
      await render(p, assets, origin, 'data/exports/' + id + '.mp4', job)
      Object.assign(job, {
        status: 'done',
        progress: 100,
        url: '/exports/' + id + '.mp4',
      })
    } catch (e) {
      console.error(e)
      Object.assign(job, { status: 'error', error: e.message })
    }
  })
  return job
}
async function body(req) {
  const buf = []
  let n = 0
  for await (const b of req) {
    n += b.length
    check(n <= 512000, '请求体过大')
    buf.push(b)
  }
  return JSON.parse(Buffer.concat(buf))
}
export const importFromLibrary = id => include(id, assets, register)
let pendingImport
export function importGenerated() {
  pendingImport ??= importLatest(assets, register).finally(() => { pendingImport = undefined })
  return pendingImport
}
export const server = http.createServer(async (req, res) => {
  const json = (v, status = 200) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(JSON.stringify(v))
  }
  try {
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== origin) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    )
      return json({ error: '仅限本机同源访问' }, 403)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'",
    )
    const url = new URL(req.url, origin),
      path = url.pathname,
      key = req.method + ' ' + path
    if (key === 'GET /api/voices') return json(await listVoices())
    if (key === 'GET /api/templates') return json(listProjectTemplates())
    if (key === 'GET /api/project')
      return json(fs.existsSync(projectFile) ? read(projectFile) : demo)
    if (key === 'PUT /api/project') {
      const p = validate(await body(req), assets)
      const tag = req.headers['if-match']
      if (tag) {
        const previous = fs.existsSync(projectFile) ? read(projectFile) : demo
        const hash = createHash('sha256')
          .update(JSON.stringify(previous))
          .digest('hex')
        if (tag !== '"' + hash + '"')
          return json(
            { error: '工程已在别处更新，请先备份当前 JSON，再载入最新工程' },
            412,
          )
      }
      save(projectFile, p)
      return json(p)
    }
    if (key === 'POST /api/subtitles') {
      const { project, format } = await body(req)
      check(['srt', 'vtt'].includes(format), '请选择 SRT 或 WebVTT')
      const nodes = subtitleNodes(validate(project, assets), assets)
      check(nodes.length, '请先填写字幕或旁白')
      if (format === 'vtt') nodes.unshift({ type: 'header', data: 'WEBVTT' })
      return json({ text: dep('subtitle').stringifySync(nodes, { format: format === 'srt' ? 'SRT' : 'WebVTT' }) })
    }
    if (key === 'POST /api/story') return json(story(await body(req)))
    if (key === 'POST /api/voice') return json(await voice(await body(req)))
    if (key === 'POST /api/render')
      return json(enqueue(validate(await body(req), assets)))
    if (key.startsWith('GET /api/jobs/')) {
      const job = jobs.get(path.slice(10))
      if (job) return json(job)
    }
    if (key === 'GET /api/library') return json(collection(url.searchParams))
    if (key === 'POST /api/library/import') {
      const {id} = await body(req)
      check(typeof id==='string' && /^[a-f0-9]{64}$/.test(id), '请选择素材库中的文件')
      return json(await importFromLibrary(id))
    }
    if (['GET','HEAD'].includes(req.method) && path.startsWith('/library/'))
      return serve(req,res,locate(path.slice(9)).file)
    if (key === 'GET /api/assets')
      return json({ assets: [...assets.values()].reverse() })
    if (key === 'POST /api/generated/import') return json(await importGenerated())
    if (key === 'POST /api/assets') {
      const name = str(url.searchParams.get('name'), 255),
        ext = extname(name).toLowerCase(),
        id = randomUUID()
      check(
        Object.hasOwn(formats, ext),
        '支持 MP4、MOV、WebM、GIF、PNG、JPG、WebP 以及常用音频',
      )
      num(Number(req.headers['content-length']), 1, 2 ** 31)
      const file = 'data/assets/' + id + ext
      await pipeline(req, fs.createWriteStream(file, { flags: 'wx' }))
      return json(await register(id, file, name))
    }
    if (['GET', 'HEAD'].includes(req.method)) {
      if (path.startsWith('/api/voice-samples/')) {
        const file = await presetFile(path.slice('/api/voice-samples/'.length), '.wav')
        if (!file) return json({ error: '没有该音色的试听样本' }, 404)
        return serve(req, res, file)
      }
      if (path === '/lucide.js')
        return serve(
          req,
          res,
          join(runtime, 'node_modules/lucide/dist/umd/lucide.min.js'),
        )
      if (path.startsWith('/assets/') && assets.has(path.slice(8)))
        return serve(req, res, assets.get(path.slice(8)).file)
      if (
        /^\/exports\/[a-f0-9-]+\.mp4$/.test(path) &&
        fs.existsSync('data' + path)
      )
        return serve(req, res, 'data' + path)
      const f = path === '/' ? 'index.html' : path.slice(1)
      if (/^[a-z]+\.(js|html|css)$/.test(f) && fs.existsSync('web/' + f))
        return serve(req, res, 'web/' + f)
    }
    json({ error: '地址不存在' }, 404)
  } catch (e) {
    if (!res.headersSent) json({ error: e.message }, 400)
  }
})
if (import.meta.main) {
  process.chdir(import.meta.dirname)
  for (const dir of ['data/assets', 'data/exports'])
    fs.mkdirSync(dir, { recursive: true })
  for (const f of fs.readdirSync('data/assets'))
    if (/^[a-f0-9-]+\.json$/.test(f)) {
      const a = read('data/assets/' + f)
      if (
        a.file === 'data/assets/' + a.id + extname(a.file) &&
        fs.existsSync(a.file)
      )
        assets.set(a.id, a)
    }
  server.listen(port, '127.0.0.1', () => console.log('FrameBay ' + origin))
}
