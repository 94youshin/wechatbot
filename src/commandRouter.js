import { config } from './config.js'
import { askHermes } from './hermesClient.js'
import { isWeakAnswer, unknownReply } from './fallbackReply.js'
import { formatRoomMessages } from './messageStore.js'
import { ensureFriendlyPlainText } from './plainText.js'
import { buildUserPrompt } from './intentRouter.js'
import { formatAttachmentList } from './attachmentStore.js'
import { readBotMemory } from './botMemory.js'
import { buildKnowledgeContext } from './knowledgeContext.js'
import { handleKnowledgeMemoryCommand } from './knowledgeMemoryCommands.js'
import { requestTracker } from './requestTracker.js'
import { resolveTaskRoute } from './taskRouter.js'

function createTestToneBase64({ durationMs = 700, frequency = 660, sampleRate = 8000 } = {}) {
  const samples = Math.floor(sampleRate * durationMs / 1000)
  const dataSize = samples * 2
  const buffer = Buffer.alloc(44 + dataSize)

  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + dataSize, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(dataSize, 40)

  for (let index = 0; index < samples; index += 1) {
    const envelope = Math.sin(Math.PI * index / samples)
    const value = Math.round(Math.sin(2 * Math.PI * frequency * index / sampleRate) * 12000 * envelope)
    buffer.writeInt16LE(value, 44 + index * 2)
  }

  return buffer.toString('base64')
}

const HELP_TEXT = [
  '我是杨进(Bot)，可以在群里协助处理这些事项：',
  '1. @杨进(Bot) 总结群消息、提取会议纪要',
  '2. @杨进(Bot) 提取待办事项、跟踪后续动作',
  '3. @杨进(Bot) 生成日报、周报、项目进展材料',
  '4. @杨进(Bot) 管理和查询代码仓库、提交记录、分支状态',
  '5. @杨进(Bot) 辅助 Code Review，分析代码变更和潜在风险',
  '6. @杨进(Bot) 结合代码和数据库信息定位问题',
  '7. @杨进(Bot) 查询 Kubernetes 集群、Pod、服务和运行状态',
  '8. @杨进(Bot) 查阅 TAPD Wiki、Bug、需求和项目进展',
  '',
  '也可以发送 txt、md、docx、带文本层的 pdf 等文件，再 @ 我总结或提取重点。',
  '运行统计：http://100.127.27.117:9444/stats',
].join('\n')

function trimReply(text, meta = {}) {
  const value = ensureFriendlyPlainText(text)
  const reply = isWeakAnswer(value) ? unknownReply(meta) : value
  if (reply.length <= config.maxReplyChars) return reply
  return `${reply.slice(0, config.maxReplyChars)}\n\n⚠️ 内容较长，已截断`
}

function formatAnswer(answer, meta = {}) {
  if (typeof answer === 'string') return trimReply(answer, meta)
  return {
    ...answer,
    text: trimReply(answer?.text || '', meta),
  }
}

function isHelpCommand(text) {
  return /^(帮助|help|菜单|\/help)$/i.test(text)
}

function isAudioTestCommand(text) {
  return /^(测试语音|语音测试|voice test|audio test)$/i.test(text)
}

function isRecentFilesCommand(text) {
  return /^(最近文件|文件列表|\/recent-files|recent files)$/i.test(text)
}

export async function routeCommand({ text, roomTopic, speaker, metadata = {} }) {
  const cleanText = text.trim()
  const fallbackMeta = { speaker, text: cleanText }

  if (!cleanText || isHelpCommand(cleanText)) {
    return HELP_TEXT
  }

  if (isAudioTestCommand(cleanText)) {
    return {
      audioBase64: createTestToneBase64(),
      name: 'wechat-hermes-bot-test.wav',
      text: 'test audio',
    }
  }

  if (isRecentFilesCommand(cleanText)) {
    return formatAttachmentList(roomTopic)
  }

  const memoryCommandReply = handleKnowledgeMemoryCommand({
    text: cleanText,
    roomTopic,
    speaker,
  })
  if (memoryCommandReply) return memoryCommandReply

  const taskRoute = await resolveTaskRoute({
    text: cleanText,
    roomTopic,
    speaker,
    chatType: metadata.chatType,
    attachmentCount: metadata.attachmentCount,
  })
  requestTracker.update(metadata.correlationId, {
    intent: taskRoute.intent.name,
    complexity: taskRoute.complexity.level,
    route: taskRoute.complexity.name,
  })
  requestTracker.markStage(metadata.correlationId, 'routed', {
    eventType: 'routed',
    message: taskRoute.reasonCodes.join(','),
  })
  const context = [
    readBotMemory(),
    buildKnowledgeContext({ roomTopic, speaker }),
    formatRoomMessages(roomTopic, taskRoute.intent.contextLimit),
  ]
    .filter(Boolean)
    .join('\n\n')
  requestTracker.markStage(metadata.correlationId, config.hermes.style === 'webhook' ? 'queued' : 'running', {
    eventType: config.hermes.style === 'webhook' ? 'queued' : 'running',
    message: config.hermes.style,
  })
  const answer = await askHermes({
    mode: taskRoute.intent.mode,
    context,
    metadata: {
      ...metadata,
      intent: taskRoute.intent.name,
      complexity: taskRoute.complexity.level,
      complexityRoute: taskRoute.complexity,
      riskLevel: taskRoute.riskLevel,
      contextPolicy: taskRoute.contextPolicy,
      executionPolicy: taskRoute.executionPolicy,
      taskRoute: {
        source: taskRoute.source,
        intent: taskRoute.intent.name,
        complexity: taskRoute.complexity.level,
        route: taskRoute.complexity.name,
        riskLevel: taskRoute.riskLevel,
        contextPolicy: taskRoute.contextPolicy,
        executionPolicy: taskRoute.executionPolicy,
        reasonCodes: taskRoute.reasonCodes,
        aiRouter: taskRoute.aiRouter,
      },
      orchestration: taskRoute.orchestration,
    },
    userText: buildUserPrompt({
      speaker,
      text: cleanText,
      intent: taskRoute.intent,
    }),
  })

  return formatAnswer(answer, fallbackMeta)
}
