import fs from 'node:fs'
import path from 'node:path'

export const DEFAULT_KNOWLEDGE_ROOT = path.resolve(process.cwd(), 'knowledge')

export function safeKnowledgeFileName(value) {
  return String(value || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
}

function readMarkdown(file) {
  if (!fs.existsSync(file)) return ''
  return fs.readFileSync(file, 'utf8').trim()
}

function section(title, body) {
  if (!body) return ''
  return `${title}：\n${body}`
}

export function buildKnowledgeContext({
  knowledgeRoot = DEFAULT_KNOWLEDGE_ROOT,
  roomTopic = '',
  speaker = '',
} = {}) {
  const parts = [
    section('全局知识', readMarkdown(path.join(knowledgeRoot, 'global.md'))),
    section('长期决策', readMarkdown(path.join(knowledgeRoot, 'decisions.md'))),
    section('业务术语', readMarkdown(path.join(knowledgeRoot, 'glossary.md'))),
  ]

  const roomFileName = safeKnowledgeFileName(roomTopic)
  if (roomFileName) {
    parts.push(section('当前群画像', readMarkdown(path.join(knowledgeRoot, 'rooms', `${roomFileName}.md`))))
  }

  const personFileName = safeKnowledgeFileName(speaker)
  if (personFileName) {
    parts.push(section('当前提问人画像', readMarkdown(path.join(knowledgeRoot, 'people', `${personFileName}.md`))))
  }

  const context = parts.filter(Boolean).join('\n\n')
  if (!context) return ''

  return [
    '以下是机器人长期知识库内容。回答项目问题时应优先参考这些事实；如果长期知识与实时工具查询冲突，以实时工具查询结果为准。',
    context,
  ].join('\n\n')
}
