import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { config } from './config.js'
import { errorReply } from './fallbackReply.js'
import { getCallbackUrl, registerPendingRequest, startCallbackServer } from './callbackServer.js'
import { rememberRoomMessage } from './messageStore.js'
import { routeCommand } from './commandRouter.js'
import { parseWechatFileMessage } from './fileParser.js'
import { formatRecentAttachments, rememberAttachment } from './attachmentStore.js'
import { shouldAttachRecentFiles } from './attachmentContextPolicy.js'
import { createHermesMetadata, createMessageContext } from './messageContext.js'
import { dispatchReply, sendProgress } from './replyDispatcher.js'
import { isDirectBotMentionText } from './mentionDetection.js'
import { classifyWechatRuntimeError, createWechatHealthMonitor } from './wechatHealthMonitor.js'
import { requestTracker, startRequestTrackerConsoleReporter } from './requestTracker.js'
import { logError, logInfo, logWarn } from './logging.js'

function isWechat4uTransientError(error) {
  return classifyWechatRuntimeError(error) === 'transient'
}

function isWechat4uSessionError(error) {
  return classifyWechatRuntimeError(error) === 'session'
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
      logWarn(`Moved invalid WeChat login state: ${file}`)
    } catch (error) {
      logWarn(`Failed to move invalid WeChat login state ${file}:`, error.message)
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
    logError(
      `WeChat login session check failed (${failures}/${retryLimit}). Keeping local login state for retry, then exiting.`
    )
    return
  }

  logError(
    `WeChat login session failed ${failures} times. Moving local login state aside for QR re-login.`
  )
  cleanupWechatLoginState()
  clearLoginRetryState()
}

function installProcessErrorGuards() {
  process.on('uncaughtException', (error) => {
    if (isWechat4uTransientError(error)) {
      logWarn('Ignore transient wechat4u assertion:', error.message)
      return
    }

    if (isWechat4uSessionError(error)) {
      handleWechatSessionError()
      setTimeout(() => process.exit(20), 100)
      return
    }

    logError('uncaughtException:', error)
    setTimeout(() => process.exit(1), 100)
  })

  process.on('unhandledRejection', (reason) => {
    if (isWechat4uTransientError(reason)) {
      logWarn('Ignore transient wechat4u rejection:', reason.message)
      return
    }

    if (isWechat4uSessionError(reason)) {
      handleWechatSessionError()
      setTimeout(() => process.exit(20), 100)
      return
    }

    logError('unhandledRejection:', reason)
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
  const directMention = isDirectBotMentionText(text, [config.botAlias, bot.currentUser.name()], {
    lastLineOnly: true,
  })

  let mentioned = false
  try {
    mentioned = await message.mentionSelf()
  } catch {
    mentioned = directMention
  }

  if (config.requireMention && (!mentioned || !directMention)) return ''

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

function getMessageId(message) {
  if (!message) return ''
  if (typeof message.id === 'string') return message.id
  if (typeof message.id === 'function') return message.id()
  return ''
}

function isUnsupportedWechatFileError(error) {
  return /unsupported message/i.test(error?.message || String(error || ''))
}

async function dispatchCommand({ target, context, commandText }) {
  const correlationId = context.correlationId || crypto.randomUUID()
  const requestContext = {
    ...context,
    text: commandText,
    correlationId,
  }

  if (config.hermes.style === 'webhook') {
    registerPendingRequest({
      correlationId,
      target,
      roomTopic: requestContext.topic,
      speaker: requestContext.speaker,
      commandText,
      chatType: requestContext.chatType,
    })
    logInfo(`[Hermes Queued] ${correlationId} | ${requestContext.chatType}:${requestContext.topic} | ${requestContext.speaker}`)
  }

  logInfo(`[${requestContext.chatType}:${requestContext.topic}] ${requestContext.speaker}: ${commandText}`)

  if (config.progressNoticeEnabled) {
    await sendProgress(target, '收到，我正在处理，请稍等一下。')
  }

  const reply = await routeCommand({
    text: commandText,
    roomTopic: requestContext.topic,
    speaker: requestContext.speaker,
    metadata: createHermesMetadata(requestContext, {
      callbackUrl: getCallbackUrl(),
    }),
  })

  if (reply && typeof reply === 'object' && reply.async) {
    if (reply.deliveryId) {
      const accepted = requestTracker.link(correlationId, reply.deliveryId)
      registerPendingRequest({
        correlationId: reply.deliveryId,
        target,
        roomTopic: requestContext.topic,
        speaker: requestContext.speaker,
        commandText,
        chatType: requestContext.chatType,
      })
      if (accepted) {
        logInfo(`[Hermes Accepted] ${accepted.id} | ${requestContext.chatType}:${requestContext.topic} | ${requestContext.speaker}`)
      }
    }
    logInfo(`Hermes accepted async request: ${reply.deliveryId}`)
    return
  }

  await dispatchReply(target, reply)
}

async function handleFileMessage({ message, target, chatType, topic, speaker, shouldDispatch }) {
  let file
  try {
    file = await parseWechatFileMessage(message)
  } catch (error) {
    if (isUnsupportedWechatFileError(error)) {
      logWarn(`[${chatType}:${topic}] Ignore unsupported wechat file message from ${speaker}: ${getMessageId(message)}`)
      if (shouldDispatch) {
        await target.say('收到附件了，但当前微信通道没有提供可下载的文件内容。可以转发原图/原文件再试，或改发 txt、md、docx、带文本层的 pdf。')
      }
      return
    }

    logError('Parse wechat file failed:', error)
    if (shouldDispatch) {
      await target.say(`收到文件了，但微信侧下载或解析失败：${error.message || '未知错误'}。可以稍后重发，或换成 txt、md、docx、带文本层的 pdf 再试。`)
    }
    return
  }

  rememberAttachment({ topic, speaker, file })
  rememberRoomMessage({
    roomTopic: topic,
    speaker,
    text: `[文件] ${file.name}：${file.summary}`,
  })

  logInfo(`[${chatType}:${topic}] ${speaker} uploaded file: ${file.name}`)

  if (!shouldDispatch) return

  const attachmentContext = formatRecentAttachments(topic, speaker, 1)
  const context = createMessageContext({
    messageId: getMessageId(message),
    chatType,
    topic,
    speaker,
    text: '',
    messageType: 'file',
    rawMessage: message,
    attachments: [file],
  })

  await dispatchCommand({
    target,
    context,
    commandText: withAttachmentContext('', attachmentContext),
  })
}
let WechatyBuilder
try {
  ;({ WechatyBuilder } = await import('wechaty'))
} catch {
  logError('未安装 wechaty 依赖。请先执行 npm install，或运行 npm run mock 测试后台逻辑。')
  process.exit(1)
}

const bot = WechatyBuilder.build({
  name: config.botName,
})

createWechatHealthMonitor(bot, {
  onSessionError: handleWechatSessionError,
})

bot.on('scan', (qrcode, status) => {
  logInfo(`Scan QR Code to login: ${status}`)
  logInfo(`Open QR Code: https://wechaty.js.org/qrcode/${encodeURIComponent(qrcode)}`)
})

bot.on('login', (user) => {
  clearLoginRetryState()
  logInfo(`${user.name()} logged in`)
})

bot.on('logout', (user) => {
  logInfo(`${user.name()} logged out`)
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
        logInfo(`Ignore unauthorized room user: ${speaker}`)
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
      const attachmentContext = shouldAttachRecentFiles(commandText)
        ? formatRecentAttachments(roomTopic, speaker)
        : ''
      const context = createMessageContext({
        messageId: getMessageId(message),
        chatType: 'room',
        topic: roomTopic,
        speaker,
        text: commandText,
        mentionSelf: true,
        messageType: 'text',
        rawMessage: message,
      })

      await dispatchCommand({
        target: room,
        context,
        commandText: withAttachmentContext(commandText, attachmentContext),
      })
      return
    }

    replyTarget = talker
    if (!isAllowedPrivateUser(speaker)) {
      logInfo(`Ignore unauthorized private user: ${speaker}`)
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
    const attachmentContext = shouldAttachRecentFiles(commandText)
      ? formatRecentAttachments(privateTopic, speaker)
      : ''
    const context = createMessageContext({
      messageId: getMessageId(message),
      chatType: 'private',
      topic: privateTopic,
      speaker,
      text: commandText,
      messageType: 'text',
      rawMessage: message,
    })

    await dispatchCommand({
      target: talker,
      context,
      commandText: withAttachmentContext(commandText, attachmentContext),
    })
  } catch (error) {
    logError('Message handling failed:', error)
    if (replyTarget) {
      await replyTarget.say(errorReply({ speaker, error }))
    }
  }
})

startCallbackServer()
startRequestTrackerConsoleReporter({
  enabled: config.requestStatusEnabled,
  intervalMs: config.requestStatusIntervalMs,
})

bot.start().catch((error) => {
  logError('Bot start failed:', error)
  process.exit(1)
})

