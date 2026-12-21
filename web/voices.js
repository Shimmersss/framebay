const legacyVoices = [
  { id: 'chaowen', label: '超文', engine: 'Piper', available: true, styles: [] },
  { id: 'xiao_ya', label: '小雅', engine: 'Piper', available: true, styles: [] },
]
const voiceEngines = new Map([
  ['chaowen', 'piper'],
  ['xiao_ya', 'piper'],
  ['qwen3_narrator', 'qwen3'],
  ['indextts_narrator', 'indextts'],
])

function isVoiceAsset(asset) {
  if (asset?.kind !== 'audio') return false
  const { engine, voiceId, name } = asset
  if (engine != null || voiceId != null)
    return typeof engine === 'string' && voiceEngines.get(voiceId) === engine.toLowerCase()
  return typeof name === 'string' && (name.startsWith('小雅 · ') || name.startsWith('超文 · '))
}

export async function readVoiceWaveformAudio(asset, fetchAudio = fetch) {
  if (!isVoiceAsset(asset)) return null
  const response = await fetchAudio(asset.url)
  const bytes = Number(response.headers.get('Content-Length'))
  // The asset route sends Content-Length. Bound reads even if an upload has a legacy voice name.
  const maxWaveformBytes = 32 * 1024 ** 2
  if (!response.ok || !Number.isSafeInteger(bytes) || bytes <= 0 || bytes > maxWaveformBytes) {
    await response.body?.cancel()
    return null
  }
  return response.arrayBuffer()
}

export async function readVoiceCatalog(response) {
  if (response.status === 404) return { voices: legacyVoices, legacy: true }
  if (!response.ok) throw Error('暂时无法读取音色目录')
  const { voices } = (await response.json()) ?? {}
  const hasText = (value) => typeof value === 'string' && !!value.trim()
  if (
    !Array.isArray(voices) ||
    voices.some((v) =>
      !v ||
      !hasText(v.id) ||
      !hasText(v.label) ||
      !hasText(v.engine) ||
      typeof v.available !== 'boolean' ||
      !Array.isArray(v.styles) ||
      !v.styles.every(hasText)
    ) ||
    new Set(voices.map((v) => v.id)).size !== voices.length
  ) throw Error('音色目录格式错误')
  return { voices, legacy: false }
}

export function voiceStyle(voice, preferred) {
  const styles = voice?.styles ?? []
  if (styles.includes(preferred)) return preferred
  return styles.includes('neutral') ? 'neutral' : styles[0]
}

export function voiceRequest(voices, settings) {
  const voice = voices.find((v) => v.id === settings.voice)
  const { speed } = settings
  if (!voice?.available || !Number.isFinite(speed) || speed < 0.75 || speed > 1.5)
    return null
  const style = voiceStyle(voice, settings.style)
  return { voice: voice.id, speed, ...(style ? { style } : {}) }
}
