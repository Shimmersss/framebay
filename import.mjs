import { createReadStream, statSync } from 'node:fs'
import { basename } from 'node:path'
for (const file of process.argv.slice(2)) {
  const result = await fetch(
    'http://127.0.0.1:47831/api/assets?name=' +
      encodeURIComponent(basename(file)),
    {
      method: 'POST',
      body: createReadStream(file),
      duplex: 'half',
      headers: { 'content-length': String(statSync(file).size) },
    },
  )
  const a = await result.json()
  if (!result.ok) throw Error(a.error)
  console.log(a)
}
