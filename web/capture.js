import { paint } from './paint.js'
let media
const frameDuration = 1 / 24 // Export cadence in render.mjs.

export function captureTime(s, t, duration) {
  const start = s.start + t
  // Sample inside the output frame's interval, clipped to the scene and media.
  const end = Math.min(start + frameDuration, s.start + s.duration, duration)
  const center = start + Math.max(0, end - start) / 2
  return Math.max(0, Math.min(center, duration - 0.001))
}

async function openMedia(a) {
  media = null
  if (!a) return
  if (a.kind === 'image') {
    media = new Image()
    media.src = a.url
    await media.decode()
    return
  }
  media = document.createElement('video')
  media.muted = true
  await new Promise((ok, fail) => {
    media.onloadeddata = ok
    media.onerror = () => fail(Error('无法解码视频，请使用 H.264 MP4'))
    media.src = a.url
  })
}
async function drawFrame(s, t) {
  if (media?.tagName === 'VIDEO') {
    const seek = captureTime(s, t, media.duration)
    if (Math.abs(media.currentTime - seek) > 0.0001)
      await new Promise((ok, fail) => {
        const timer = setTimeout(() => fail(Error('视频定位超时')), 10000)
        media.onseeked = () => {
          clearTimeout(timer)
          ok()
        }
        media.currentTime = seek
      })
  }
  paint(window.canvas, s, t, media)
  return window.canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
}

if (typeof window !== 'undefined') {
  window.openMedia = openMedia
  window.drawFrame = drawFrame
}
