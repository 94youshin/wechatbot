export function toPlainText(input) {
  let text = String(input || '')

  text = text.replace(/```[\s\S]*?```/g, (block) =>
    block
      .replace(/^```[a-zA-Z0-9_-]*\s*/, '')
      .replace(/```$/, '')
      .trim()
  )
  text = text.replace(/`([^`]+)`/g, '$1')
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 $2')
  text = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '$1 $2')
  text = text.replace(/^#{1,6}\s+/gm, '')
  text = text.replace(/^>\s?/gm, '')
  text = text.replace(/^\s*[-*+]\s+/gm, '• ')
  text = text.replace(/^\s*\|(.+)\|\s*$/gm, (_, row) =>
    row
      .split('|')
      .map((cell) => cell.trim())
      .filter(Boolean)
      .join('  ')
  )
  text = text.replace(/^\s*:?-{3,}:?\s*(\s+:?-{3,}:?\s*)+$/gm, '')
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1')
  text = text.replace(/\*([^*]+)\*/g, '$1')
  text = text.replace(/__([^_]+)__/g, '$1')
  text = text.replace(/_([^_]+)_/g, '$1')
  text = text.replace(/~~([^~]+)~~/g, '$1')
  text = text.replace(/\n{3,}/g, '\n\n')

  return text.trim()
}

export function ensureFriendlyPlainText(input) {
  const text = toPlainText(input)
  if (!text) return text
  if (/^[✅❌⚠️ℹ️🔎📌📋🛠️🚀]/u.test(text)) return text
  return `✅ ${text}`
}
