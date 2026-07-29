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

function formatAttachment(file, index) {
  const lines = [
    `附件${index + 1}：${file.name}`,
    `大小：${file.size} 字节`,
    `解析状态：${file.summary}`,
  ]

  if (file.kind === 'image' && file.localPath) {
    lines.push(`图片本地路径：${file.localPath}`)
    if (file.mimeType) lines.push(`图片 MIME 类型：${file.mimeType}`)
    lines.push('请使用 Hermes vision/file 工具读取该图片文件，识别图片内容并结合用户问题回答。不要只根据文件名或解析状态猜测。')
  } else if (file.localPath) {
    lines.push(`文件本地路径：${file.localPath}`)
    lines.push('请使用 Hermes 文件/表格/代码工具读取该文件路径，结合文件真实内容回答。不要只根据文件名或解析状态猜测。')
  }

  if (file.text) lines.push(`正文摘录：\n${file.text}`)

  return lines.join('\n')
}

export function formatRecentAttachments(topic, speaker, limit = 2) {
  const alive = cleanup(topic)
  const ownList = alive.filter((item) => !speaker || item.speaker === speaker)
  const list = (ownList.length > 0 ? ownList : alive).slice(-limit)

  if (list.length === 0) return ''

  return list
    .map((item, index) => formatAttachment(item.file, index))
    .join('\n\n')
}

export function formatAttachmentList(topic, limit = 8) {
  const alive = cleanup(topic).slice(-limit)
  if (alive.length === 0) return '当前会话还没有可引用的文件。'

  return alive
    .map((item, index) => {
      const file = item.file
      const location = file.localPath ? `，路径：${file.localPath}` : ''
      return `${index + 1}. ${file.name}，${file.summary}${location}，发送人：${item.speaker}`
    })
    .join('\n')
}
