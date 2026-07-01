import crypto from 'node:crypto'

import { FileBox } from 'file-box'

import { config } from './config.js'
import { errorReply } from './fallbackReply.js'
import { getCallbackUrl, registerPendingRequest, startCallbackServer } from './callbackServer.js'
import { rememberRoomMessage } from './messageStore.js'
import { routeCommand } from './commandRouter.js'

function normalizeName(value) {
  return String(value || '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\s+/g, '')
    .toLowerCase()
}

function listIncludesName(list, name) {
  const normalizedName = normalizeName(name)
  return list.some((item) => normalizeName(item) === normalizedName)
}

function isAllowedRoom(roomTopic) {
  return config.allowedRoomTopics.length === 0 || config.allowedRoomTopics.includes(roomTopic)
}

function isAllowedUser(name) {
  return config.allowedUsers.length === 0 || listIncludesName(config.allowedUsers, name)
}

function isAllowedPrivateUser(name) {
  if (!config.privateChatEnabled) return false
  if (config.allowedPrivateUsers.length > 0) return listIncludesName(config.allowedPrivateUsers, name)
  return isAllowedUser(name)
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function getCleanRoomCommandText(message, bot) {
  const text = message.text().trim()

  let mentioned = false
  try {
    mentioned = await message.mentionSelf()
  } catch {
    mentioned = text.includes(`@${config.botAlias}`) || text.includes(`@${bot.currentUser.name()}`)
  }

  if (config.requireMention && !mentioned) return ''

  try {
    if (mentioned && typeof message.mentionText === 'function') {
      const mentionText = await message.mentionText()
      if (mentionText) return mentionText.trim()
    }
  } catch {
    // Some puppets do not support mentionText. Fall back to simple cleanup.
  }

  const botAlias = escapeRegExp(config.botAlias)
  const currentUserName = escapeRegExp(bot.currentUser.name())

  return text
    .replace(new RegExp(`@${botAlias}\\s*`, 'g'), '')
    .replace(new RegExp(`@${currentUserName}\\s*`, 'g'), '')
    .trim()
}

function getPrivateCommandText(message) {
  return message.text().trim()
}

function firstValue(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== '')
}

function createReplyFileBox(reply) {
  if (!reply || typeof reply !== 'object') return null

  const fileBox = firstValue(reply.fileBox, reply.audio?.fileBox, reply.voice?.fileBox)
  if (fileBox) return FileBox.fromJSON(fileBox)

  const name = firstValue(
    reply.name,
    reply.filename,
    reply.fileName,
    reply.audio?.name,
    reply.audio?.filename,
    reply.audio?.fileName,
    reply.voice?.name,
    reply.voice?.filename,
    reply.voice?.fileName,
    'hermes-reply.mp3'
  )
  const url = firstValue(reply.audioUrl, reply.voiceUrl, reply.audio?.url, reply.voice?.url)
  if (url) return FileBox.fromUrl(url, name)

  const dataUrl = firstValue(reply.dataUrl, reply.dataURL, reply.audio?.dataUrl, reply.audio?.dataURL, reply.voice?.dataUrl, reply.voice?.dataURL)
  if (dataUrl) return FileBox.fromDataURL(dataUrl, name)

  const base64 = firstValue(reply.audioBase64, reply.voiceBase64, reply.base64, reply.audio?.base64, reply.voice?.base64)
  if (base64) return FileBox.fromBase64(base64, name)

  const filePath = firstValue(reply.audioPath, reply.voicePath, reply.path, reply.filePath, reply.audio?.path, reply.voice?.path)
  if (filePath) return FileBox.fromFile(filePath, name)

  return null
}

async function dispatchCommand({ target, chatType, topic, speaker, commandText }) {
  const correlationId = crypto.randomUUID()

  registerPendingRequest({
    correlationId,
    target,
    roomTopic: topic,
    speaker,
    commandText,
    chatType,
  })

  console.log(`[${chatType}:${topic}] ${speaker}: ${commandText}`)

  const reply = await routeCommand({
    text: commandText,
    roomTopic: topic,
    speaker,
    metadata: {
      correlationId,
      callbackUrl: getCallbackUrl(),
      roomTopic: topic,
      speaker,
      chatType,
    },
  })

  if (reply && typeof reply === 'object' && reply.async) {
    console.log(`Hermes accepted async request: ${reply.deliveryId}`)
    return
  }

  if (reply && typeof reply === 'object') {
    const fileBox = createReplyFileBox(reply)
    if (fileBox) {
      await target.say(fileBox)
      return
    }

    await target.say(reply.text)
    return
  }

  if (reply) {
    await target.say(reply)
  }
}

let WechatyBuilder
try {
  ;({ WechatyBuilder } = await import('wechaty'))
} catch {
  console.error('未安装 wechaty 依赖。请先执行 npm install，或运行 npm run mock 测试后台逻辑。')
  process.exit(1)
}

const bot = WechatyBuilder.build({
  name: config.botName,
})

bot.on('scan', (qrcode, status) => {
  console.log(`Scan QR Code to login: ${status}`)
  console.log(`Open QR Code: https://wechaty.js.org/qrcode/${encodeURIComponent(qrcode)}`)
})

bot.on('login', (user) => {
  console.log(`${user.name()} logged in`)
})

bot.on('logout', (user) => {
  console.log(`${user.name()} logged out`)
})

bot.on('message', async (message) => {
  let replyTarget = null
  let speaker = ''

  try {
    if (message.self()) return
    if (message.type() !== bot.Message.Type.Text) return

    const room = message.room()
    const talker = message.talker()
    speaker = talker.name()
    const rawText = message.text().trim()

    if (room) {
      const roomTopic = await room.topic()
      replyTarget = room

      if (!isAllowedRoom(roomTopic)) return

      rememberRoomMessage({
        roomTopic,
        speaker,
        text: rawText,
      })

      if (!isAllowedUser(speaker)) {
        console.log(`Ignore unauthorized room user: ${speaker}`)
        return
      }

      const commandText = await getCleanRoomCommandText(message, bot)
      if (!commandText) return

      await dispatchCommand({
        target: room,
        chatType: 'room',
        topic: roomTopic,
        speaker,
        commandText,
      })
      return
    }

    replyTarget = talker
    if (!isAllowedPrivateUser(speaker)) {
      console.log(`Ignore unauthorized private user: ${speaker}`)
      return
    }

    const privateTopic = `私聊:${speaker}`
    rememberRoomMessage({
      roomTopic: privateTopic,
      speaker,
      text: rawText,
    })

    const commandText = getPrivateCommandText(message)
    if (!commandText) return

    await dispatchCommand({
      target: talker,
      chatType: 'private',
      topic: privateTopic,
      speaker,
      commandText,
    })
  } catch (error) {
    console.error(error)
    if (replyTarget) {
      await replyTarget.say(errorReply({ speaker, error }))
    }
  }
})

startCallbackServer()

bot.start().catch((error) => {
  console.error('Bot start failed:', error)
  process.exit(1)
})
