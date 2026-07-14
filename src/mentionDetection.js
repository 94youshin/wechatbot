export function normalizeMentionName(value) {
  return String(value || '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\s+/g, '')
    .toLowerCase()
}

function getMentionScope(text, { lastLineOnly = false } = {}) {
  const value = String(text || '')
  if (!lastLineOnly) return value

  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  return lines.at(-1) || ''
}

export function isDirectBotMentionText(text, botNames = [], options = {}) {
  const scope = normalizeMentionName(getMentionScope(text, options))
  return botNames
    .map(normalizeMentionName)
    .filter(Boolean)
    .some((name) => scope.includes(`@${name}`))
}

