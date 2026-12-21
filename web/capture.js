import { paint } from './paint.js'
let media
window.openMedia = async (a) => {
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
window.drawFrame = async (s, t) => {
  if (
    media?.tagName === 'VIDEO' &&
    Math.abs(media.currentTime - s.start - t) > 0.0001
  ) {
    await new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(Error('视频定位超时')), 10000)
      media.onseeked = () => {
        clearTimeout(timer)
        ok()
      }
      media.currentTime = Math.min(s.start + t, media.duration - 0.001)
    })
  }
  paint(window.canvas, s, t, media)
  return window.canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
}
