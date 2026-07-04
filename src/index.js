import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { FileBox } from 'file-box'

import { config } from './config.js'
import { errorReply } from './fallbackReply.js'
import { getCallbackUrl, registerPendingRequest, startCallbackServer } from './callbackServer.js'
import { rememberRoomMessage } from './messageStore.js'
import { routeCommand } from './commandRouter.js'
import { parseWechatFileMessage } from './fileParser.js'
import { formatRecentAttachments, rememberAttachment } from './attachmentStore.js'

function isWechat4uTransientError(error) {
  const details = `${error?.message || ''}\n${error?.details || ''}\n${error?.stack || ''}`
  return (
    error?.name === 'AssertionError' &&
    error?.code === 2 &&
    /wechat4u[\\/]+lib[\\/]+core\.js/.test(details) &&
    /3 == 0/.test(details)
  )
}

function isWechat4uSessionError(error) {
  const details = `${error?.message || ''}\n${error?.details || ''}\n${error?.stack || ''}`
  return (
    error?.name === 'AssertionError' &&
    error?.code === 2 &&
    /wechat4u[\\/]+lib[\\/]+core\.js/.test(details) &&
    /(1101|1102) == 0/.test(details)
  )
}

function getLoginRetryStateFile() {
  return path.resolve(process.cwd(), `${config.botName}.login-retry-state.json`)
}

function readLoginRetryState() {
  const file = getLoginRetryStateFile()
  if (!fs.existsSync(file)) return { failures: 0 }

  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return { failures: 0 }
  }
}

function writeLoginRetryState(state) {
  fs.writeFileSync(getLoginRetryStateFile(), JSON.stringify(state, null, 2))
}

function clearLoginRetryState() {
  const file = getLoginRetryStateFile()
  if (fs.existsSync(file)) fs.rmSync(file, { force: true })
}

function cleanupWechatLoginState() {
  const candidates = [
    path.resolve(process.cwd(), `${config.botName}.memory-card.json`),
    path.resolve(process.cwd(), 'wechat-hermes-bot.memory-card.json'),
  ]

  for (const file of new Set(candidates)) {
    if (!fs.existsSync(file)) continue
    try {
      fs.renameSync(file, `${file}.invalid-${Date.now()}`)
      console.warn(`Moved invalid WeChat login state: ${file}`)
    } catch (error) {
      console.warn(`Failed to move invalid WeChat login state ${file}:`, error.message)
    }
  }
}

function handleWechatSessionError() {
  const state = readLoginRetryState()
  const failures = Number(state.failures || 0) + 1
  const retryLimit = Math.max(1, Number(config.loginStateRetryLimit || 3))

  writeLoginRetryState({
    failures,
    retryLimit,
    updatedAt: new Date().toISOString(),
  })

  if (failures < retryLimit) {
    console.error(
      `WeChat login session check failed (${failures}/${retryLimit}). Keeping local login state for retry, then exiting.`
    )
    return
  }

  console.error(
    `WeChat login session failed ${failures} times. Moving local login state aside for QR re-login.`
  )
  cleanupWechatLoginState()
  clearLoginRetryState()
}

function installProcessErrorGuards() {
  process.on('uncaughtException', (error) => {
    if (isWechat4uTransientError(error)) {
      console.warn('Ignore transient wechat4u assertion:', error.message)
      return
    }

    if (isWechat4uSessionError(error)) {
      handleWechatSessionError()
      setTimeout(() => process.exit(20), 100)
      return
    }

    console.error('uncaughtException:', error)
    setTimeout(() => process.exit(1), 100)
  })

  process.on('unhandledRejection', (reason) => {
    if (isWechat4uTransientError(reason)) {
      console.warn('Ignore transient wechat4u rejection:', reason.message)
      return
    }

    if (isWechat4uSessionError(reason)) {
      handleWechatSessionError()
      setTimeout(() => process.exit(20), 100)
      return
    }

    console.error('unhandledRejection:', reason)
  })
}

installProcessErrorGuards()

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

function withAttachmentContext(commandText, attachmentContext) {
  if (!attachmentContext) return commandText
  return [
    commandText || '请解析并总结这个文件，提取关键信息、待办事项和可能需要关注的问题。',
    '',
    '以下是最近发送的附件解析内容：',
    attachmentContext,
  ].join('\n')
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

async function handleFileMessage({ message, target, chatType, topic, speaker, shouldDispatch }) {
  let file
  try {
    file = await parseWechatFileMessage(message)
  } catch (error) {
    console.error('Parse wechat file failed:', error)
    await target.say(`收到文件了，但微信侧下载或解析失败：${error.message || '未知错误'}。可以稍后重发，或换成 txt、md、docx、带文本层的 pdf 再试。`)
    return
  }

  rememberAttachment({ topic, speaker, file })
  rememberRoomMessage({
    roomTopic: topic,
    speaker,
    text: `[文件] ${file.name}：${file.summary}`,
  })

  console.log(`[${chatType}:${topic}] ${speaker} uploaded file: ${file.name}`)

  if (!shouldDispatch) return

  const attachmentContext = formatRecentAttachments(topic, speaker, 1)
  await dispatchCommand({
    target,
    chatType,
    topic,
    speaker,
    commandText: withAttachmentContext('', attachmentContext),
  })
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
  clearLoginRetryState()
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

    const room = message.room()
    const talker = message.talker()
    speaker = talker.name()
    const messageType = message.type()
    const isTextMessage = messageType === bot.Message.Type.Text
    const rawText = isTextMessage ? message.text().trim() : ''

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

      if (!isTextMessage) {
        await handleFileMessage({
          message,
          target: room,
          chatType: 'room',
          topic: roomTopic,
          speaker,
          shouldDispatch: false,
        })
        return
      }

      const commandText = await getCleanRoomCommandText(message, bot)
      if (!commandText) return
      const attachmentContext = formatRecentAttachments(roomTopic, speaker)

      await dispatchCommand({
        target: room,
        chatType: 'room',
        topic: roomTopic,
        speaker,
        commandText: withAttachmentContext(commandText, attachmentContext),
      })
      return
    }

    replyTarget = talker
    if (!isAllowedPrivateUser(speaker)) {
      console.log(`Ignore unauthorized private user: ${speaker}`)
      return
    }

    const privateTopic = `私聊:${speaker}`
    if (!isTextMessage) {
      await handleFileMessage({
        message,
        target: talker,
        chatType: 'private',
        topic: privateTopic,
        speaker,
        shouldDispatch: true,
      })
      return
    }

    rememberRoomMessage({
      roomTopic: privateTopic,
      speaker,
      text: rawText,
    })

    const commandText = getPrivateCommandText(message)
    if (!commandText) return
    const attachmentContext = formatRecentAttachments(privateTopic, speaker)

    await dispatchCommand({
      target: talker,
      chatType: 'private',
      topic: privateTopic,
      speaker,
      commandText: withAttachmentContext(commandText, attachmentContext),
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
