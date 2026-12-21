import { validate } from './project.js'

export function readTemplates(payload, assets) {
  if (!Array.isArray(payload?.templates)) throw Error('工程模板列表格式错误')
  return payload.templates.map((entry) => {
    if (
      typeof entry?.id !== 'string' ||
      !entry.id.trim() ||
      typeof entry.name !== 'string' ||
      !entry.name.trim() ||
      typeof entry.description !== 'string'
    )
      throw Error('工程模板信息格式错误')
    return {
      id: entry.id,
      name: entry.name,
      description: entry.description,
      project: validate(entry.project, assets),
    }
  })
}
