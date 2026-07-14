import fs from 'node:fs'
import path from 'node:path'

const MEMORY_FILE = path.resolve(process.cwd(), 'bot-memory.md')

export function readBotMemory() {
  if (!fs.existsSync(MEMORY_FILE)) return ''

  const text = fs.readFileSync(MEMORY_FILE, 'utf8').trim()
  if (!text) return ''

  return `全局记忆：\n${text}`
}
