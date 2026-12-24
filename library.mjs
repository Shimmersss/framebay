import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { extname, resolve, sep } from 'node:path'

const config = 'data/library.json'
let cached
const pending = new Map()
function catalog() {
  if (!fs.existsSync(config)) return {items: new Map()}
  const {mtimeMs, ino} = fs.statSync(config)
  if (!cached || cached.mtimeMs !== mtimeMs || cached.ino !== ino || cached.cwd !== process.cwd()) {
    const {root,items} = JSON.parse(fs.readFileSync(config,'utf8'))
    cached = {root, mtimeMs, ino, cwd:process.cwd(), items:new Map(items.map(x=>[x.id,x]))}
  }
  return cached
}
export function collection(params) {
  const {root,items} = catalog()
  const group = params.get('group'), sub = params.get('sub'), kind = params.get('kind')
  const query = (params.get('q')||'').trim().toLowerCase().split(/\s+/).slice(0,12)
  const groups = new Map(), sections = new Set(), matches = []
  for (const x of items.values()) {
    groups.set(x.group,(groups.get(x.group)||0)+1)
    if (group && x.group !== group) continue
    sections.add(x.sub)
    if (sub && x.sub !== sub || kind && x.kind !== kind) continue
    const search = [x.name,x.group,x.sub,x.keywords,extname(x.file)].join(' ').toLowerCase()
    if (query.every(term=>search.includes(term))) matches.push(x)
  }
  const count = matches.length
  const pages = Math.max(1,Math.ceil(count/20))
  const page = Math.min(pages,Math.max(1,parseInt(params.get('page'),10)||1))
  return {online:!!root && fs.existsSync(root), total:items.size, groups:Object.fromEntries(groups),
    sections:[...sections], count, pages, page,
    items:matches.slice((page-1)*20,page*20).map(({id,name,group,sub,kind,source,license})=>
      ({id,name,group,sub,kind,source:/^https:\/\//i.test(source)?source:'',license,url:'/library/'+id}))}
}
export function locate(id) {
  const {root,items} = catalog()
  const item = items.get(id)
  if (!item || !/^[0-9a-f]{64}$/.test(id)) throw Error('未登记的素材')
  try {
    const base = fs.realpathSync(root), file = fs.realpathSync(resolve(base,item.file))
    if (!file.startsWith(base+sep) || !/^\.(gif|png|jpeg|jpg|webp|mp4)$/i.test(extname(file))) throw Error()
    const stat=fs.statSync(file)
    if (!stat.isFile() || stat.size!==item.size) throw Error()
    return {file,item}
  } catch {
    throw Error('素材已变更或扩展盘未连接，请检查素材库')
  }
}
export async function include(id, assets, register) {
  if (pending.has(id)) return pending.get(id)
  const run = async () => {
    const found = [...assets.values()].find(a=>a.libraryId===id && fs.existsSync(a.file))
    if (found) return found
    const {file,item} = locate(id)
    const hex = id.slice(0,32)
    const key = [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')
    const ext = extname(file).toLowerCase(), dest = 'data/assets/'+key+ext
    const bytes = await fs.promises.readFile(file)
    const digest = b=>createHash('sha256').update(b).digest('hex')
    if (digest(bytes)!==id) throw Error('素材校验失败，请更新索引')
    if (!fs.existsSync(dest)) await fs.promises.writeFile(dest,bytes,{flag:'wx'})
    else if (digest(await fs.promises.readFile(dest))!==id) throw Error('素材 ID 已占用')
    return register(key,dest,item.name+ext,{libraryId:id})
  }
  pending.set(id,run())
  try { return await pending.get(id) } finally { pending.delete(id) }
}
