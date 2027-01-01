import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readdir, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { importGenerated } from '../server.mjs'

test('本地生成视频导入、媒体检查与重复导入', async () => {
  const original = process.cwd()
  const dir = await mkdtemp(join(tmpdir(), 'framebay-generated-'))
  try {
    process.chdir(dir)
    await assert.rejects(importGenerated(), /暂无生成视频/)
    await mkdir('data/assets', { recursive: true })
    await mkdir('data/generated')
    const sample = join(original, 'evidence/信号之间.mp4')
    await symlink(sample, 'data/generated/link.mp4')
    await assert.rejects(importGenerated(), /暂无生成视频/)
    await copyFile(sample, 'data/generated/clip.mp4')
    const [a, b] = await Promise.all([importGenerated(), importGenerated()])
    assert.equal(a.id, b.id)
    assert.equal(a.kind, 'video')
    assert.equal(a.generatedId, 'clip')
    assert.equal(a.duration, 5)
    assert.equal((await importGenerated()).id, a.id)
    assert.equal((await readdir('data/assets')).length, 2)
  } finally {
    process.chdir(original)
    await rm(dir, { recursive: true, force: true })
  }
})
