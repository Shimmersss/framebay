// Build a single audio schedule relative to the playhead. No new play()
// calls are required at scene boundaries, even when a clip is reused.
export function audioPlan(project, assets, time) {
  let cursor = 0
  const clips = []
  for (const scene of project.scenes) {
    if (scene.audio) {
      const end =
        cursor + Math.min(scene.duration, assets.get(scene.audio).duration)
      const start = Math.max(cursor, time)
      if (end > start)
        clips.push({
          id: scene.audio,
          delay: start - time,
          offset: start - cursor,
          duration: end - start,
          volume: 1,
          loop: false,
        })
    }
    cursor += scene.duration
  }
  if (project.music && project.musicVolume && cursor > time)
    clips.push({
      id: project.music,
      delay: 0,
      offset: time % assets.get(project.music).duration,
      duration: cursor - time,
      volume: project.musicVolume,
      loop: true,
    })
  return clips
}

export class PreviewAudio {
  sources = []
  generation = 0

  stop() {
    this.generation++
    for (const source of this.sources) {
      source.stop()
      source.disconnect()
    }
    this.sources = []
    this.requests?.abort()
  }

  mute(value) {
    if (this.master) this.master.gain.value = value ? 0 : 1
  }

  level() {
    if (!this.analyser || !this.sources.length) return -60
    this.analyser.getFloatTimeDomainData(this.samples)
    let peak = 0.001
    for (const sample of this.samples) peak = Math.max(peak, Math.abs(sample))
    return Math.min(0, Math.round(20 * Math.log10(peak)))
  }

  async play(clips, assets) {
    this.stop()
    const generation = this.generation
    if (!clips.length) {
      const now = performance.now()
      return () => (performance.now() - now) / 1000
    }
    if (!this.context) {
      const ctx = (this.context = new AudioContext())
      this.master = ctx.createGain()
      this.analyser = ctx.createAnalyser()
      this.samples = new Float32Array(this.analyser.fftSize)
      this.master.connect(this.analyser).connect(ctx.destination)
    }
    // Resume synchronously from the tap/key gesture, before any network await.
    const ctx = this.context
    const resumed = ctx.resume()
    this.requests = new AbortController()
    const { signal } = this.requests
    const buffers = new Map()
    const load = async (id) => {
      const a = assets.get(id)
      const response = await fetch(a.url, { signal })
      if (!response.ok) throw Error('无法读取 ' + a.name)
      const data = await response.arrayBuffer()
      if (signal.aborted) return
      try {
        buffers.set(id, await ctx.decodeAudioData(data))
      } catch {
        throw Error('无法解码 ' + a.name + '，请使用 WAV 或 MP3')
      }
    }
    await Promise.all([
      resumed,
      ...Array.from(new Set(clips.map((c) => c.id)), load),
    ])
    if (this.generation !== generation) return
    if (ctx.state !== 'running') throw Error('请允许此网页播放声音')
    const origin = ctx.currentTime + 0.04
    for (const clip of clips) {
      const source = ctx.createBufferSource()
      source.buffer = buffers.get(clip.id)
      source.loop = clip.loop
      const gain = ctx.createGain()
      gain.gain.value = clip.volume
      source.connect(gain).connect(this.master)
      source.start(origin + clip.delay, clip.offset, clip.duration)
      this.sources.push(source)
    }
    return () => Math.max(0, ctx.currentTime - origin)
  }
}
