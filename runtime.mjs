import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
export const runtime =
  process.env.FRAME_RUNTIME ||
  join(homedir(), 'Library/Application Support/FrameBay')
const requireRuntime = createRequire(join(runtime, 'package.json'))
export function dep(name) {
  // Block ad hoc version probes as well as renders, before Puppeteer can spawn Chrome.
  if (name === 'puppeteer-core' && process.env.CODEX_SANDBOX === 'seatbelt')
    throw Error('Codex macOS 沙盒内禁止启动 Puppeteer，请停止重试并交由主脑协调复核')
  return requireRuntime(name)
}
export const chrome =
  process.env.CHROME_PATH ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
