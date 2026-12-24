import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { dep, chrome } from './runtime.mjs'
import { frameSize, chatFrame, chatImageIds } from './web/project.js'
// Quantize the absolute scene boundaries once, then use the same clock for sound and video.
export function plan(p, assets) {
  const { fps } = p
  const inputs = [],
    filters = [],
    tracks = []
  let sec = 0,
    frame = 0
  function track(id, start, duration, volume, loop = false) {
    if (!id || !volume || !assets.get(id).sound) return
    const n = tracks.length + 1
    inputs.push(
      ...(loop ? ['-stream_loop', '-1'] : []),
      '-ss',
      String(start),
      '-t',
      String(duration),
      '-i',
      assets.get(id).file,
    )
    filters.push(
      '[' +
        n +
        ':a:0]aresample=48000,asetpts=PTS-STARTPTS,volume=' +
        volume +
        ',adelay=' +
        Math.round((frame * 1000) / fps) +
        ':all=1[a' +
        n +
        ']',
    )
    tracks.push('[a' + n + ']')
  }
  track(
    p.music,
    0,
    p.scenes.reduce((n, s) => n + s.duration, 0),
    p.musicVolume,
    true,
  )
  const counts = p.scenes.map((s) => {
    sec += s.duration
    const end = Math.round(sec * fps),
      count = end - frame
    track(s.audio, 0, count / fps, 1)
    track(s.asset, s.start, count / fps, s.volume)
    frame = end
    return count
  })
  const duration = frame / fps
  if (!tracks.length)
    filters.push('anullsrc=r=48000:cl=stereo:d=' + duration + '[mix]')
  else
    filters.push(
      tracks.join('') +
        'amix=inputs=' +
        tracks.length +
        ':normalize=0,alimiter=limit=0.76:level=false:latency=1,apad,atrim=duration=' +
        duration +
        '[mix]',
    )
  return {
    counts,
    frame,
    args: [
      '-nostdin',
      '-v',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-c:v',
      'mjpeg',
      '-i',
      'pipe:0',
      ...inputs,
      '-filter_complex',
      filters.join(';'),
      '-map',
      '0:v',
      '-map',
      '[mix]',
      // Canvas JPEGs are full-range BT.601. Players expect limited-range BT.709.
      '-vf',
      'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,' +
        'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '17',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
    ],
  }
}
export async function render(p, assets, origin, file, job) {
  const { fps } = p,
    { counts, frame, args } = plan(p, assets)
  const browser = await dep('puppeteer-core').launch({
    executablePath: chrome,
    headless: true,
    args: [
      '--disable-background-networking',
      '--autoplay-policy=no-user-gesture-required',
    ],
  })
  let enc
  try {
    const page = await browser.newPage()
    await page.goto(origin + '/render.html')
    await page.waitForFunction('window.drawFrame !== undefined')
    await page.evaluate(([w, h]) => {
      window.canvas.width = w
      window.canvas.height = h
    }, frameSize(p.ratio, p.resolution))
    enc = spawn('ffmpeg', [...args, file])
    let stderr = '',
      ended = false,
      done = 0
    enc.stderr.on('data', (buf) => (stderr = (stderr + buf).slice(-1500)))
    enc.stdin.on('error', () => {})
    const result = once(enc, 'close')
      .then(([code]) => {
        ended = true
        return code
      })
      .catch((e) => {
        ended = true
        stderr = e.message
        return 1
      })
    result.then(() => {
      if (!enc.stdin.destroyed) enc.stdin.destroy()
    })
    for (const [i, s] of p.scenes.entries()) {
      const chat = chatFrame(p, i, assets)
      await page.evaluate(
        (a, context, images) => window.openMedia(a, context, images),
        assets.get(s.asset), chat, chatImageIds(s, chat).map(id => assets.get(id)),
      )
      for (let j = 0; j < counts[i]; j++) {
        const data = await page.evaluate(
          async (s, t, fps) => window.drawFrame(s, t, fps),
          s,
          j / fps,
          fps,
        )
        if (ended || enc.stdin.destroyed) throw Error(stderr || '编码进程中断')
        if (!enc.stdin.write(Buffer.from(data, 'base64')))
          await new Promise((resolve) => {
            function resume() {
              enc.stdin.off('drain', resume)
              enc.stdin.off('close', resume)
              resolve()
            }
            enc.stdin.once('drain', resume)
            enc.stdin.once('close', resume)
          })
        job.progress = Math.floor((++done / frame) * 99)
      }
    }
    enc.stdin.end()
    if (await result) throw Error(stderr || '编码失败')
  } finally {
    if (enc && enc.exitCode === null) enc.kill()
    await browser.close()
  }
}
