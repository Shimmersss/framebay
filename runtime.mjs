import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
export const runtime =
  process.env.FRAME_RUNTIME ||
  join(homedir(), 'Library/Application Support/FrameBay')
export const dep = createRequire(join(runtime, 'package.json'))
export const chrome =
  process.env.CHROME_PATH ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
