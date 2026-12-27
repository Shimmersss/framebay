const legacyVoices = [
  { id: 'chaowen', label: '超文', license: '超文由小雅微调，商用前请复核模型卡和数据授权。', engine: 'Piper', available: true, styles: [] },
  { id: 'xiao_ya', label: '小雅', license: '小雅训练数据限非商业用途。', engine: 'Piper', available: true, styles: [] },
]
const voiceEngines = new Map([
  ['mambo_zh', 'mambo'],
  ['mambo_clear', 'qwen3'],
  ['spark_paimon', 'spark'],
  ['spark_furina', 'spark'],
  ['chaowen', 'piper'],
  ['xiao_ya', 'piper'],
  ['qwen3_narrator', 'qwen3'],
  ['qwen3_clone', 'qwen3'],
  ['indextts_narrator', 'indextts'],
])

function isVoiceAsset(asset) {
  if (asset?.kind !== 'audio') return false
  const { engine, voiceId, name } = asset
  if (engine != null || voiceId != null)
    return typeof engine === 'string' && (
      voiceEngines.get(voiceId) === engine.toLowerCase() ||
      (engine === 'qwen3' && /^original_0[1-7]$/.test(voiceId)) ||
      (engine === 'genshin' && /^genshin_([0-4]\d|5[0-2])$/.test(voiceId))
    )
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

const engineNames = new Map([['piper', 'Piper'], ['qwen3', 'Qwen3'], ['indextts', 'IndexTTS'], ['genshin', 'GenshinVoice'], ['spark', 'Spark-TTS']])
engineNames.set('mambo', 'GPT-SoVITS')

function voiceName(voice) {
  return (engineNames.get(voice.engine.toLowerCase()) ?? voice.engine) + ' · ' + voice.label
}

function validReference(asset) {
  return asset?.kind === 'audio' && Number.isFinite(asset.duration) &&
    asset.duration >= 3 && asset.duration <= 15
}

export function referenceTranscript(asset) {
  const text = asset?.referenceText
  if (!validReference(asset) || typeof text !== 'string' || text.includes('\0') || [...text].length > 300)
    return ''
  return text.trim()
}

export function voiceGroups(voices) {
  const groups = new Map()
  for (const voice of voices) {
    const name = voice.category || '常用配音'
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(voice)
  }
  return groups
}

export function voicePickerView(voices, settings, assets) {
  const voice = voices.find((v) => v.id === settings.voice)
  const choices = voices.map((v) => {
    const short = v.engine === 'genshin' || v.id === 'mambo_clear' ? v.label
      : v.tag ? v.label + ' · ' + v.tag : voiceName(v)
    const name = [short, v.version].filter(Boolean).join(' · ')
    const reason = v.available ? '' : v.reason || '请检查本地模型与运行环境'
    return { id: v.id, disabled: !v.available, reason, name,
      label: v.available ? short : '未就绪 · ' + short }
  })
  const showReference = !!voice?.supportsReference
  const references = showReference ? [...assets.values()].reverse()
    .filter((a) => a.kind === 'audio')
    .map((a) => ({
      id: a.id, disabled: !validReference(a),
      label: (validReference(a) ? '' : '时长不符 · ') +
        (Number.isFinite(a.duration) ? a.duration.toFixed(1) + ' 秒 · ' : '') + a.name,
    })) : []
  const selected = showReference && assets.get(settings.referenceAssetId)
  return {
    voice, choices, showReference, references,
    sample: voice?.sampleUrl && voice.sampleUrl === '/api/voice-samples/' + voice.id
      ? { name: '试听 · ' + voice.label, url: voice.sampleUrl } : null,
    license: voice?.license ? '模型许可：' + voice.license : '',
    reviewLicense: /非商业|商用.*复核/.test(voice?.license),
    defaultReference: voice?.id === 'indextts_narrator' && !settings.referenceAssetId,
    showTranscript: !!voice?.requiresReferenceText,
    reference: validReference(selected) ? selected : null,
    referencePrompt: voice?.requiresReference ? '请选择参考音频' : '默认 · Piper 超文',
  }
}

export function voiceStatus(voice, settings, assets, legacy = false) {
  const { speed, referenceAssetId } = settings
  const text = settings.referenceText?.trim()
  const invalidSpeed = !Number.isFinite(speed) || speed < 0.75 || speed > 1.5
  const invalidTranscript = !!voice?.requiresReferenceText && (!text || text.includes('\0') || [...text].length > 300)
  const errors = []
  if (!voice?.available) errors.push('未就绪 · ' + (voice?.reason || '暂无法生成'))
  else {
    if (voice.supportsReference && referenceAssetId && !validReference(assets?.get(referenceAssetId)))
      errors.push('参考音频已失效，请重新选择 3–15 秒的音频。')
    else if (voice.requiresReference && !referenceAssetId)
      errors.push('请选择 3–15 秒的参考音频。')
    if (invalidTranscript) errors.push('请填写参考音频的逐字转写（1–300 字）。')
    if (invalidSpeed) errors.push('语速须在 0.75–1.5 之间。')
  }
  if (errors.length) return { invalidSpeed, invalidTranscript, message: errors.join(''), request: null }
  const style = voiceStyle(voice, settings.style)
  const request = { voice: voice.id, speed, ...(style ? { style } : {}) }
  if (voice.supportsReference && referenceAssetId) request.referenceAssetId = referenceAssetId
  if (voice.requiresReferenceText) request.referenceText = text
  const wait = voice.engine.toLowerCase() === 'piper' ? '约 1–2 秒'
    : voice.engine === 'genshin' ? '首次需加载角色模型，后续可复用' : '首次需加载模型，后续可复用'
  const message = legacy ? '旧版 Piper 接口可用，模型状态在合成时确认。'
    : [voice.version, '已就绪', wait].filter(Boolean).join(' · ')
  return { invalidSpeed, invalidTranscript, message, request }
}

export function voiceRequest(voices, settings, assets) {
  return voiceStatus(voices.find((v) => v.id === settings.voice), settings, assets).request
}

export function voiceProgress(voice, style, current, total, seconds) {
  const neural = voice.engine.toLowerCase() !== 'piper'
  const mood = voice.styleLabels?.[style]
  const title = '正在生成配音 · ' + voiceName(voice) + (mood ? '（' + mood + '）' : '')
  const time = [Math.floor(seconds / 60), seconds % 60].map((v) => String(v).padStart(2, '0')).join(':')
  const phase = neural && seconds >= 420 ? '等待时间较长，仍在等待本机返回结果'
    : neural && seconds < 5 ? '正在启动本地引擎' : '正在本机合成语音'
  const message = phase + '（第 ' + current + '/' + total + ' 镜）'
  let hint = voice.engine === 'genshin' ? '首次需加载本地角色模型。'
    : neural ? '首次加载耗时取决于模型和存储位置。' : ''
  if (neural && total > 1) hint += '共 ' + total + ' 镜，后续每镜几秒到半分钟。'
  return { title, message, elapsed: '本镜已等待 ' + time, hint: hint + '合成期间请勿关闭页面。' }
}
