import fs from 'node:fs'
import path from 'node:path'

import {
  buildKnowledgeContext,
  DEFAULT_KNOWLEDGE_ROOT,
  safeKnowledgeFileName,
} from './knowledgeContext.js'

function parseRememberCommand(text) {
  const value = String(text || '').trim()

  const person = value.match(/^记住人员\s+(.+?)\s*[：:]\s*(.+)$/)
  if (person) {
    return {
      type: 'person',
      target: person[1].trim(),
      content: person[2].trim(),
    }
  }

  const patterns = [
    ['global', /^记住全局\s*[：:]\s*(.+)$/],
    ['room', /^记住本群\s*[：:]\s*(.+)$/],
    ['glossary', /^记住术语\s*[：:]\s*(.+)$/],
    ['decision', /^记住决策\s*[：:]\s*(.+)$/],
  ]

  for (const [type, pattern] of patterns) {
    const match = value.match(pattern)
    if (match) return { type, content: match[1].trim() }
  }

  return null
}

function resolveMemoryFile({ knowledgeRoot, command, roomTopic }) {
  if (command.type === 'global') return path.join(knowledgeRoot, 'global.md')
  if (command.type === 'glossary') return path.join(knowledgeRoot, 'glossary.md')
  if (command.type === 'decision') return path.join(knowledgeRoot, 'decisions.md')
  if (command.type === 'room') {
    return path.join(knowledgeRoot, 'rooms', `${safeKnowledgeFileName(roomTopic || '未命名群')}.md`)
  }
  if (command.type === 'person') {
    return path.join(knowledgeRoot, 'people', `${safeKnowledgeFileName(command.target)}.md`)
  }
  throw new Error(`unknown memory type: ${command.type}`)
}

function memoryTypeLabel(type) {
  return {
    global: '全局知识',
    room: '本群记忆',
    person: '人员画像',
    glossary: '业务术语',
    decision: '长期决策',
  }[type] || '长期记忆'
}

function ensureMarkdownFile(file, title) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, `# ${title}\n\n`, 'utf8')
  }
}

function appendMemory({ file, command, roomTopic, speaker, now }) {
  const title = command.type === 'person' ? command.target : memoryTypeLabel(command.type)
  ensureMarkdownFile(file, title)

  const existing = fs.readFileSync(file, 'utf8')
  if (existing.includes(command.content)) return false

  const source = roomTopic ? `来源：${roomTopic}` : '来源：私聊'
  const author = speaker ? `记录人：${speaker}` : '记录人：未知'
  const timestamp = now.toISOString()
  const line = `- ${command.content}（${source}；${author}；时间：${timestamp}）\n`
  const prefix = existing.endsWith('\n') ? '' : '\n'
  fs.appendFileSync(file, `${prefix}${line}`, 'utf8')
  return true
}

function viewMemory({ knowledgeRoot, roomTopic, speaker }) {
  const context = buildKnowledgeContext({ knowledgeRoot, roomTopic, speaker })
  if (!context) return '当前还没有可用的长期记忆。'
  return context
}

export function handleKnowledgeMemoryCommand({
  text,
  roomTopic = '',
  speaker = '',
  knowledgeRoot = DEFAULT_KNOWLEDGE_ROOT,
  now = new Date(),
} = {}) {
  const cleanText = String(text || '').trim()
  if (/^(查看记忆|查看长期记忆|\/memory)$/i.test(cleanText)) {
    return viewMemory({ knowledgeRoot, roomTopic, speaker })
  }

  const command = parseRememberCommand(cleanText)
  if (!command) return null
  if (!command.content) return '要记住的内容不能为空。'
  if (command.type === 'person' && !safeKnowledgeFileName(command.target)) {
    return '人员名称不能为空。'
  }

  const file = resolveMemoryFile({ knowledgeRoot, command, roomTopic })
  const added = appendMemory({ file, command, roomTopic, speaker, now })
  const label = memoryTypeLabel(command.type)

  if (!added) return `这条${label}已经记过了。`
  return `已记住到${label}。`
}

