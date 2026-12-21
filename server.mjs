import http from 'node:http'
import fs from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID, createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { extname, join, resolve } from 'node:path'
import { runtime } from './runtime.mjs'
import { render } from './render.mjs'
import { validate, demo, story, str, num, check } from './web/project.js'
import { listProjectTemplates } from './templates.mjs'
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
    'Content-Type': types[extname(file)] || 'application/octet-stream',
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
async function register(id, file, name, voiceInfo) {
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
        voiceInfo
          ? 'wav'
          : 'mov,matroska,webm,wav,ogg,mp3,aac,image2,jpeg_pipe,png_pipe,webp_pipe',
        '-show_entries',
        'stream=codec_type,codec_name,width,height:format=duration',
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
    id, name, kind, duration, url: '/assets/' + id, file, sound, ...voiceInfo,
  }
  save('data/assets/' + id + '.json', a)
  assets.set(id, a)
  return a
}
const voices = [
  { id: 'chaowen', label: '超文', engine: 'piper', styles: ['neutral'] },
  { id: 'xiao_ya', label: '小雅', engine: 'piper', styles: ['neutral'] },
  { id: 'qwen3_narrator', label: 'Qwen3 旁白', engine: 'qwen3', styles: ['neutral'] },
  { id: 'indextts_narrator', label: 'IndexTTS 旁白', engine: 'indextts', styles: ['neutral'] },
]
const python = 'data/tts/venv/bin/python3'
const synthesize = 'tts/synthesize.py'
const requireRuntime = createRequire(join(runtime, 'package.json'))

async function requireFile(path, mode = fs.constants.R_OK) {
  await fs.promises.access(path, mode)
  check((await fs.promises.stat(path)).isFile(), '缺少配音文件')
}

async function voiceAvailable({ id, engine }) {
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
      await Promise.all([
        requireFile('data/tts/' + id + '.ready'),
        requireFile(python, fs.constants.X_OK),
        requireFile(synthesize),
      ])
    }
    return true
  } catch {
    return false
  }
}

async function listVoices() {
  return {
    voices: await Promise.all(
      voices.map(async (v) => ({ ...v, available: await voiceAvailable(v) })),
    ),
  }
}

let activeVoice = false,
  queue = Promise.resolve()
async function voice(input) {
  check(
    input &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      Object.keys(input).every((k) =>
        ['text', 'voice', 'style', 'speed'].includes(k),
      ),
    '只接受 text、voice、style 和 speed',
  )
  const { text, voice = 'chaowen', style = 'neutral', speed = 1 } = input
  const selected = voices.find((v) => v.id === voice)
  check(str(text, 300).trim() && selected, '需要有效的文案与音色')
  num(speed, 0.75, 1.5)
  check(selected.styles.includes(style), selected.label + ' 不支持此配音风格')
  check(!activeVoice, '有配音正在生成，请稍后重试')
  activeVoice = true
  try {
    check(
      await voiceAvailable(selected),
      selected.label + ' 未就绪，请检查本地模型与运行环境',
    )
    const id = randomUUID(),
      file = 'data/assets/' + id + '.wav',
      piper = selected.engine === 'piper'
    const args = piper
      ? ['voice.mjs', voice, String(speed), file]
      : [
          synthesize,
          '--voice', voice,
          '--style', style,
          '--speed', String(speed),
          '--output', resolve(file),
        ]
    await new Promise((ok, fail) => {
      const proc = spawn(piper ? process.execPath : resolve(python), args, {
        timeout: piper ? 90000 : 600000,
        killSignal: 'SIGKILL',
        stdio: ['pipe', 'ignore', 'ignore'],
      })
      proc.on('error', () => fail(Error(selected.label + ' 启动失败')))
      proc.on('close', (code) => {
        if (code === 0) ok()
        else if (proc.killed) fail(Error(selected.label + ' 配音超时'))
        else fail(Error(selected.label + ' 配音失败，请检查中文文案与模型'))
      })
      proc.stdin.on('error', () => {})
      proc.stdin.end(text)
    })
    return await register(id, file, selected.label + ' · ' + text.slice(0, 16), {
      engine: selected.engine,
      voiceId: selected.id,
    })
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
    if (key === 'POST /api/story') return json(story(await body(req)))
    if (key === 'POST /api/voice') return json(await voice(await body(req)))
    if (key === 'POST /api/render')
      return json(enqueue(validate(await body(req), assets)))
    if (key.startsWith('GET /api/jobs/')) {
      const job = jobs.get(path.slice(10))
      if (job) return json(job)
    }
    if (key === 'GET /api/assets')
      return json({ assets: [...assets.values()].reverse() })
    if (key === 'POST /api/assets') {
      const name = str(url.searchParams.get('name'), 255),
        ext = extname(name).toLowerCase(),
        id = randomUUID()
      check(
        Object.hasOwn(formats, ext),
        '支持 MP4、MOV、WebM、PNG、JPG、WebP 以及常用音频',
      )
      num(Number(req.headers['content-length']), 1, 2 ** 31)
      const file = 'data/assets/' + id + ext
      await pipeline(req, fs.createWriteStream(file, { flags: 'wx' }))
      return json(await register(id, file, name))
    }
    if (['GET', 'HEAD'].includes(req.method)) {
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
