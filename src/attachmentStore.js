const attachments = new Map()
const ATTACHMENT_TTL_MS = 30 * 60 * 1000
const MAX_ATTACHMENTS_PER_TOPIC = 8

function cleanup(topic) {
  const now = Date.now()
  const list = attachments.get(topic) || []
  const alive = list.filter((item) => now - item.createdAt <= ATTACHMENT_TTL_MS)
  while (alive.length > MAX_ATTACHMENTS_PER_TOPIC) alive.shift()
  attachments.set(topic, alive)
  return alive
}

export function rememberAttachment({ topic, speaker, file }) {
  if (!topic || !file) return
  const list = cleanup(topic)
  list.push({
    speaker,
    file,
    createdAt: Date.now(),
  })
  attachments.set(topic, list)
}

export function formatRecentAttachments(topic, speaker, limit = 2) {
  const alive = cleanup(topic)
  const ownList = alive.filter((item) => !speaker || item.speaker === speaker)
  const list = (ownList.length > 0 ? ownList : alive).slice(-limit)

  if (list.length === 0) return ''

  return list
    .map((item, index) => {
      const file = item.file
      return [
        `附件${index + 1}：${file.name}`,
        `大小：${file.size} 字节`,
        `解析状态：${file.summary}`,
        file.text ? `正文摘录：\n${file.text}` : '',
      ].filter(Boolean).join('\n')
    })
    .join('\n\n')
}

export function formatAttachmentList(topic, limit = 8) {
  const alive = cleanup(topic).slice(-limit)
  if (alive.length === 0) return '当前会话还没有可引用的文件。'

  return alive
    .map((item, index) => {
      const file = item.file
      return `${index + 1}. ${file.name}，${file.summary}，发送人：${item.speaker}`
    })
    .join('\n')
}
