import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { config } from './config.js'
import { errorReply } from './fallbackReply.js'
import { clearPendingRequest, getAnalyticsUrl, getCallbackUrl, registerPendingRequest, startCallbackServer } from './callbackServer.js'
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

const messageDiagnostics = {
  total: 0,
  selfIgnored: 0,
  room: 0,
  private: 0,
  dispatched: 0,
  ignoredRoom: 0,
  ignoredUser: 0,
  ignoredMention: 0,
  ignoredEmpty: 0,
  file: 0,
  errors: 0,
  lastEventAt: 0,
  lastDispatchAt: 0,
}

function debugLog(message, ...args) {
  if (!config.wechatMessageDebugEnabled) return
  logInfo(message, ...args)
}

function formatListForLog(list) {
  return list.length > 0 ? list.join('|') : '(none)'
}

function boolForLog(value) {
  return value ? 'true' : 'false'
}

function truncateForLog(value, maxChars = config.wechatMessagePreviewChars) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  if (text.length <= maxChars) return text
  return `${text.slice(0, maxChars)}...`
}

function elapsedForLog(timestamp) {
  if (!timestamp) return 'never'
  return `${Math.round((Date.now() - timestamp) / 1000)}s ago`
}

function getContactName(contact) {
  try {
    if (typeof contact?.name === 'function') return contact.name()
  } catch {
    return ''
  }
  return ''
}

function getContactId(contact) {
  if (!contact) return ''
  if (typeof contact.id === 'string') return contact.id
  if (typeof contact.id === 'function') {
    try {
      return contact.id()
    } catch {
      return ''
    }
  }
  return ''
}

function getMessageTypeName(bot, type) {
  const types = bot?.Message?.Type || {}
  for (const [name, value] of Object.entries(types)) {
    if (value === type) return name
  }
  return 'Unknown'
}

function logStartupDiagnostics() {
  logInfo(
    [
      '[Startup Config]',
      `pid=${process.pid}`,
      `cwd=${process.cwd()}`,
      `botName=${config.botName}`,
      `botAlias=${config.botAlias}`,
      `requireMention=${boolForLog(config.requireMention)}`,
      `privateChatEnabled=${boolForLog(config.privateChatEnabled)}`,
      `allowedRooms=${formatListForLog(config.allowedRoomTopics)}`,
      `allowedUsers=${formatListForLog(config.allowedUsers)}`,
      `allowedPrivateUsers=${formatListForLog(config.allowedPrivateUsers)}`,
      `messageDebug=${boolForLog(config.wechatMessageDebugEnabled)}`,
      `messageStatsIntervalMs=${config.wechatMessageStatsIntervalMs}`,
    ].join(' | ')
  )
  logInfo(
    [
      '[Hermes Config]',
      `style=${config.hermes.style}`,
      `apiUrl=${config.hermes.apiUrl}`,
      `agentEnabled=${boolForLog(config.hermes.agentEnabled)}`,
      `skills=${formatListForLog(config.hermes.skills)}`,
      `webhookSecret=${config.hermes.webhookSecret ? `set:${config.hermes.webhookSecret.length}` : 'empty'}`,
      `callback=${config.callback.enabled ? getCallbackUrl() || '(enabled:no-public-url)' : 'disabled'}`,
      `analytics=${config.callback.enabled ? getAnalyticsUrl() || config.callback.analyticsPath : 'disabled'}`,
    ].join(' | ')
  )
}

function logMessageDiagnostics(reason = 'interval') {
  if (!config.wechatMessageDebugEnabled) return
  logInfo(
    [
      '[WeChat Message Stats]',
      `reason=${reason}`,
      `total=${messageDiagnostics.total}`,
      `room=${messageDiagnostics.room}`,
      `private=${messageDiagnostics.private}`,
      `selfIgnored=${messageDiagnostics.selfIgnored}`,
      `ignoredRoom=${messageDiagnostics.ignoredRoom}`,
      `ignoredUser=${messageDiagnostics.ignoredUser}`,
      `ignoredMention=${messageDiagnostics.ignoredMention}`,
      `ignoredEmpty=${messageDiagnostics.ignoredEmpty}`,
      `file=${messageDiagnostics.file}`,
      `dispatched=${messageDiagnostics.dispatched}`,
      `errors=${messageDiagnostics.errors}`,
      `lastEvent=${elapsedForLog(messageDiagnostics.lastEventAt)}`,
      `lastDispatch=${elapsedForLog(messageDiagnostics.lastDispatchAt)}`,
    ].join(' | ')
  )
}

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

async function analyzeRoomCommandText(message, bot) {
  const text = message.text().trim()
  const botNames = [config.botAlias, bot.currentUser.name()].filter(Boolean)
  const directMention = isDirectBotMentionText(text, botNames, {
    lastLineOnly: true,
  })

  let mentioned = false
  let mentionSelfError = ''
  try {
    mentioned = await message.mentionSelf()
  } catch (error) {
    mentionSelfError = error.message || String(error)
    mentioned = directMention
  }

  if (config.requireMention && (!mentioned || !directMention)) {
    return {
      commandText: '',
      directMention,
      mentioned,
      mentionSelfError,
      mentionText: '',
      source: 'ignored',
      reason: `requireMention=true but mentionSelf=${boolForLog(mentioned)} directMention=${boolForLog(directMention)}`,
      botNames,
      textPreview: truncateForLog(text),
    }
  }

  let mentionText = ''
  let mentionTextError = ''
  try {
    if (mentioned && typeof message.mentionText === 'function') {
      mentionText = await message.mentionText()
      if (mentionText) {
        return {
          commandText: mentionText.trim(),
          directMention,
          mentioned,
          mentionSelfError,
          mentionText: truncateForLog(mentionText),
          mentionTextError,
          source: 'mentionText',
          reason: '',
          botNames,
          textPreview: truncateForLog(text),
        }
      }
    }
  } catch (error) {
    mentionTextError = error.message || String(error)
    // Some puppets do not support mentionText. Fall back to simple cleanup.
  }

  const botAlias = escapeRegExp(config.botAlias)
  const currentUserName = escapeRegExp(bot.currentUser.name())

  const commandText = text
    .replace(new RegExp(`@${botAlias}\\s*`, 'g'), '')
    .replace(new RegExp(`@${currentUserName}\\s*`, 'g'), '')
    .trim()

  return {
    commandText,
    directMention,
    mentioned,
    mentionSelfError,
    mentionText: truncateForLog(mentionText),
    mentionTextError,
    source: 'fallback-cleanup',
    reason: commandText ? '' : 'command text empty after mention cleanup',
    botNames,
    textPreview: truncateForLog(text),
  }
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
  } else {
    requestTracker.register(correlationId, {
      roomTopic: requestContext.topic,
      speaker: requestContext.speaker,
      commandText,
      chatType: requestContext.chatType,
    })
  }

  logInfo(`[${requestContext.chatType}:${requestContext.topic}] ${requestContext.speaker}: ${commandText}`)

  if (config.progressNoticeEnabled) {
    await sendProgress(target, '收到，我正在处理，请稍等一下。')
  }

  try {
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

    requestTracker.markStage(correlationId, 'delivering', { eventType: 'delivering', message: 'direct reply' })
    await dispatchReply(target, reply)
    requestTracker.complete(correlationId, 'text delivered')
    clearPendingRequest(correlationId)
  } catch (error) {
    requestTracker.fail(correlationId, error.message || 'failed')
    clearPendingRequest(correlationId)
    throw error
  }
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

logStartupDiagnostics()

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
  const messageId = getMessageId(message)

  try {
    messageDiagnostics.total += 1
    messageDiagnostics.lastEventAt = Date.now()

    const selfMessage = message.self()
    const messageType = message.type()
    const messageTypeName = getMessageTypeName(bot, messageType)
    debugLog(
      `[WeChat Message Event] id=${messageId || '-'} type=${messageTypeName}(${messageType}) self=${boolForLog(selfMessage)}`
    )

    if (selfMessage) {
      messageDiagnostics.selfIgnored += 1
      debugLog(`[WeChat Message Ignored] id=${messageId || '-'} reason=self-message`)
      return
    }

    const room = message.room()
    const talker = message.talker()
    speaker = getContactName(talker)
    const talkerId = getContactId(talker)
    const isTextMessage = messageType === bot.Message.Type.Text
    const rawText = isTextMessage ? message.text().trim() : ''

    if (room) {
      messageDiagnostics.room += 1
      const roomTopic = await room.topic()
      replyTarget = room
      debugLog(
        [
          '[WeChat Room Message]',
          `id=${messageId || '-'}`,
          `room=${roomTopic || '-'}`,
          `speaker=${speaker || '-'}`,
          `talkerId=${talkerId || '-'}`,
          `type=${messageTypeName}`,
          `text="${truncateForLog(rawText)}"`,
        ].join(' | ')
      )

      if (!isAllowedRoom(roomTopic)) {
        messageDiagnostics.ignoredRoom += 1
        debugLog(
          `[WeChat Message Ignored] id=${messageId || '-'} reason=room-not-allowed room=${roomTopic || '-'} allowedRooms=${formatListForLog(config.allowedRoomTopics)}`
        )
        return
      }

      rememberRoomMessage({
        roomTopic,
        speaker,
        text: rawText,
      })

      if (!isAllowedUser(speaker)) {
        messageDiagnostics.ignoredUser += 1
        logInfo(
          `Ignore unauthorized room user: ${speaker} | id=${messageId || '-'} | room=${roomTopic || '-'} | allowedUsers=${formatListForLog(config.allowedUsers)}`
        )
        return
      }

      if (!isTextMessage) {
        messageDiagnostics.file += 1
        debugLog(
          `[WeChat Room File] id=${messageId || '-'} room=${roomTopic || '-'} speaker=${speaker || '-'} dispatch=false type=${messageTypeName}`
        )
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

      const roomCommand = await analyzeRoomCommandText(message, bot)
      debugLog(
        [
          '[WeChat Room Mention Check]',
          `id=${messageId || '-'}`,
          `room=${roomTopic || '-'}`,
          `speaker=${speaker || '-'}`,
          `requireMention=${boolForLog(config.requireMention)}`,
          `mentionSelf=${boolForLog(roomCommand.mentioned)}`,
          `directMention=${boolForLog(roomCommand.directMention)}`,
          `source=${roomCommand.source}`,
          `botNames=${formatListForLog(roomCommand.botNames)}`,
          roomCommand.mentionSelfError ? `mentionSelfError=${truncateForLog(roomCommand.mentionSelfError)}` : '',
          roomCommand.mentionTextError ? `mentionTextError=${truncateForLog(roomCommand.mentionTextError)}` : '',
          `commandLen=${roomCommand.commandText.length}`,
          `text="${roomCommand.textPreview}"`,
        ].filter(Boolean).join(' | ')
      )
      const commandText = roomCommand.commandText
      if (!commandText) {
        messageDiagnostics.ignoredMention += 1
        debugLog(
          `[WeChat Message Ignored] id=${messageId || '-'} reason=${roomCommand.reason || 'empty-room-command'} room=${roomTopic || '-'} speaker=${speaker || '-'}`
        )
        return
      }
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
      messageDiagnostics.dispatched += 1
      messageDiagnostics.lastDispatchAt = Date.now()
      return
    }

    messageDiagnostics.private += 1
    replyTarget = talker
    debugLog(
      [
        '[WeChat Private Message]',
        `id=${messageId || '-'}`,
        `speaker=${speaker || '-'}`,
        `talkerId=${talkerId || '-'}`,
        `type=${messageTypeName}`,
        `privateChatEnabled=${boolForLog(config.privateChatEnabled)}`,
        `text="${truncateForLog(rawText)}"`,
      ].join(' | ')
    )

    if (!isAllowedPrivateUser(speaker)) {
      messageDiagnostics.ignoredUser += 1
      logInfo(
        `Ignore unauthorized private user: ${speaker} | id=${messageId || '-'} | allowedPrivateUsers=${formatListForLog(config.allowedPrivateUsers)}`
      )
      return
    }

    const privateTopic = `私聊:${speaker}`
    if (!isTextMessage) {
      messageDiagnostics.file += 1
      debugLog(
        `[WeChat Private File] id=${messageId || '-'} speaker=${speaker || '-'} dispatch=true type=${messageTypeName}`
      )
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
    if (!commandText) {
      messageDiagnostics.ignoredEmpty += 1
      debugLog(`[WeChat Message Ignored] id=${messageId || '-'} reason=empty-private-text speaker=${speaker || '-'}`)
      return
    }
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
    messageDiagnostics.dispatched += 1
    messageDiagnostics.lastDispatchAt = Date.now()
  } catch (error) {
    messageDiagnostics.errors += 1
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

if (config.wechatMessageDebugEnabled && config.wechatMessageStatsIntervalMs > 0) {
  const diagnosticsTimer = setInterval(
    () => logMessageDiagnostics(),
    config.wechatMessageStatsIntervalMs
  )
  diagnosticsTimer.unref?.()
}

bot.start().catch((error) => {
  logError('Bot start failed:', error)
  process.exit(1)
})
