import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { duplexPair } from 'node:stream'
import { text } from 'node:stream/consumers'
import { test } from 'node:test'
import { plan } from '../render.mjs'
import { server } from '../server.mjs'
import { listProjectTemplates } from '../templates.mjs'
import { validate } from '../web/project.js'

test('downloadable JSON files match the catalog and open with an empty library', async () => {
  const dir = new URL('../templates/', import.meta.url)
  const { templates } = listProjectTemplates()
  const files = (await readdir(dir)).filter((file) => file.endsWith('.json'))
  assert.deepEqual(files.sort(), templates.map(({ id }) => id + '.json').sort())
  for (const { id, project } of templates) {
    const file = new URL(id + '.json', dir)
    const downloaded = JSON.parse(await readFile(file, 'utf8'))
    assert.deepEqual(downloaded, project, id)
    assert.deepEqual(validate(downloaded, new Map()), downloaded, id)
  }
})

test('signal-study is a complete, editable project without media dependencies', () => {
  const catalog = listProjectTemplates()
  const { id, name, description, project } = catalog.templates[0]
  assert.equal(id, 'signal-study')
  assert.equal(name, '信号之间 · 动效模板')
  assert.ok(description.trim())
  assert.equal(project.name, name)
  assert.equal(project.ratio, '16:9')
  assert.equal(project.music, '')
  assert.deepEqual(validate(project, new Map()), project)
  assert.deepEqual(project.scenes.map((s) => s.style), ['dune', 'wave', 'orbit'])
  assert.deepEqual(project.scenes.map((s) => s.effect), ['warm', 'zoom', 'fade'])
  for (const s of project.scenes) {
    assert.ok(s.title.trim() && s.caption.trim() && s.narration.trim())
    assert.equal(s.asset, '')
    assert.equal(s.audio, '')
  }
  const { frame, counts } = plan(project, new Map())
  assert.equal(frame, 11 * 30)
  assert.deepEqual(counts, [105, 105, 120])

  project.scenes[0].title = '改写'
  assert.notEqual(listProjectTemplates().templates[0].project.scenes[0].title, '改写')
})

// Run Node's HTTP parser and production handler in memory, without binding a port.
// HTTP/1.0 closes each response without chunk framing.
async function request(method, host = '127.0.0.1:47831') {
  assert.equal(server.listening, false)
  const [client, peer] = duplexPair()
  server.emit('connection', peer)
  client.write(`${method} /api/templates HTTP/1.0\r\nHost: ${host}\r\n\r\n`)
  const [headers, body] = (await text(client)).split('\r\n\r\n')
  return { headers, body: JSON.parse(body) }
}

test('GET /api/templates returns only the catalog through the JSON handler', async () => {
  const { headers, body } = await request('GET')
  assert.match(headers, /^HTTP\/1\.1 200 /)
  assert.match(headers, /Content-Type: application\/json; charset=utf-8/i)
  assert.match(headers, /Cache-Control: no-store/i)
  assert.deepEqual(body, listProjectTemplates())
})

test('templates retain the local host check and reject writes', async () => {
  assert.match((await request('GET', 'example.invalid')).headers, /^HTTP\/1\.1 403 /)
  for (const method of ['POST', 'PUT', 'DELETE'])
    assert.match((await request(method)).headers, /^HTTP\/1\.1 404 /)
})
