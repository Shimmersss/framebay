import { gifIndex, reactionAt } from './reactions.js'

// HTMLImageElement draws frame zero on canvas. Seek each GIF on the project clock.
export function gifPlayer(asset) {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=0
  let decoder, stopped=false, index=-1, wanted=-1, running
  async function decode() {
    if (!globalThis.ImageDecoder) throw Error('当前浏览器不支持动图逐帧解码')
    if (!decoder) {
      const res=await fetch(asset.url)
      if (!res.ok) throw Error('无法读取 GIF')
      const data=await res.arrayBuffer()
      if (stopped) return
      decoder=new ImageDecoder({type:'image/gif',data})
      await decoder.tracks.ready
    }
    while (!stopped && index!==wanted) {
      const next=wanted
      const {image}=await decoder.decode({frameIndex:next})
      try {
        if (stopped) return
        canvas.width=image.displayWidth
        canvas.height=image.displayHeight
        canvas.getContext('2d').drawImage(image,0,0)
        index=next
      } finally { image.close() }
    }
  }
  return {
    canvas,
    seek(t) {
      wanted=gifIndex(asset.gifDelays,t)
      if (!running && !stopped && index!==wanted)
        running=decode().finally(()=>{running=null})
      return running
    },
    close(){stopped=true;decoder?.close()},
  }
}
export function stickerClock(s, context, t, index) {
  if (!s.teach) return t
  const active=reactionAt(s,context.seconds,t)
  return index===active.slot ? active.elapsed : null
}
