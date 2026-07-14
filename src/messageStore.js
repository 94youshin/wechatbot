import { config } from './config.js'

const roomMessages = new Map()

export function rememberRoomMessage({ roomTopic, speaker, text, timestamp = new Date() }) {
  if (!roomTopic || !text) return

  const messages = roomMessages.get(roomTopic) || []
  messages.push({
    speaker,
    text,
    time: timestamp.toISOString(),
  })

  while (messages.length > config.roomMemoryLimit) messages.shift()
  roomMessages.set(roomTopic, messages)
}

export function getRoomMessages(roomTopic, limit = 80) {
  const messages = roomMessages.get(roomTopic) || []
  return messages.slice(-limit)
}

export function formatRoomMessages(roomTopic, limit = 80, maxChars = config.roomContextMaxChars) {
  const text = getRoomMessages(roomTopic, limit)
    .map((item) => `[${item.time}] ${item.speaker}: ${item.text}`)
    .join('\n')

  if (!maxChars || text.length <= maxChars) return text
  return text.slice(-maxChars)
}
