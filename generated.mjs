import { lstat, readdir, copyFile, unlink } from 'node:fs/promises'
import { constants } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

export async function importLatest(assets, register, root = 'data') {
  const dir = join(root, 'generated')
  let latest
  try {
    if ((await lstat(dir)).isDirectory()) {
      for (const name of await readdir(dir)) {
        if (!/^[\w-]{1,128}\.mp4$/.test(name)) continue
        const file = join(dir, name)
        const stat = await lstat(file)
        if (stat.isFile() && (!latest || stat.mtimeMs > latest.time))
          latest = { file, name, time: stat.mtimeMs }
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (!latest) throw Error('暂无生成视频，请先在 Codex 使用 $framebay-video 生成一个镜头')
  const generatedId = latest.name.slice(0, -4)
  for (const item of assets.values())
    if (item.generatedId === generatedId) return item
  const id = randomUUID()
  const dest = join(root, 'assets', id + '.mp4')
  await copyFile(latest.file, dest, constants.COPYFILE_EXCL)
  try {
    return await register(id, dest, '生成视频-' + latest.name, { generatedId })
  } catch (error) {
    await unlink(dest)
    throw error
  }
}
