import crypto from 'node:crypto'

import { config } from './config.js'
import { getCallbackUrl, registerPendingRequest, startCallbackServer } from './callbackServer.js'
import { rememberRoomMessage } from './messageStore.js'
import { routeCommand } from './commandRouter.js'

function isAllowedRoom(roomTopic) {
  return config.allowedRoomTopics.length === 0 || config.allowedRoomTopics.includes(roomTopic)
}

function isAllowedUser(name) {
  return config.allowedUsers.length === 0 || config.allowedUsers.includes(name)
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function getCleanCommandText(message, bot) {
  const text = message.text().trim()
  const room = message.room()

  if (!room) return text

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
  try {
    if (message.self()) return
    if (message.type() !== bot.Message.Type.Text) return

    const room = message.room()
    const talker = message.talker()
    const speaker = talker.name()
    const rawText = message.text().trim()

    if (!room) return

    const roomTopic = await room.topic()
    if (!isAllowedRoom(roomTopic)) return

    rememberRoomMessage({
      roomTopic,
      speaker,
      text: rawText,
    })

    if (!isAllowedUser(speaker)) {
      console.log(`Ignore unauthorized user: ${speaker}`)
      return
    }

    const commandText = await getCleanCommandText(message, bot)
    if (!commandText) return

    const correlationId = crypto.randomUUID()
    registerPendingRequest({
      correlationId,
      room,
      roomTopic,
      speaker,
      commandText,
    })

    console.log(`[${roomTopic}] ${speaker}: ${commandText}`)
    const reply = await routeCommand({
      text: commandText,
      roomTopic,
      speaker,
      metadata: {
        correlationId,
        callbackUrl: getCallbackUrl(),
        roomTopic,
        speaker,
      },
    })

    if (reply && typeof reply === 'object' && reply.async) {
      console.log(`Hermes accepted async request: ${reply.deliveryId}`)
      return
    }

    if (reply && typeof reply === 'object') {
      await room.say(reply.text)
      return
    }

    if (reply) {
      await room.say(reply)
    }
  } catch (error) {
    console.error(error)
    const room = message.room()
    if (room) {
      await room.say(`处理失败：${error.message}`)
    }
  }
})

startCallbackServer()

bot.start().catch((error) => {
  console.error('Bot start failed:', error)
  process.exit(1)
})
