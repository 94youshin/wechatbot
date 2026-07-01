import { config } from './config.js'
import { askHermes } from './hermesClient.js'
import { formatRoomMessages } from './messageStore.js'

const HELP_TEXT = [
  '我可以做这些事：',
  '1. @助手 总结今天群消息',
  '2. @助手 提取最近待办',
  '3. @助手 生成本周项目周报',
  '4. @助手 直接提问或让我帮你润色材料',
].join('\n')

function trimReply(text) {
  const value = String(text || '').trim()
  if (value.length <= config.maxReplyChars) return value
  return `${value.slice(0, config.maxReplyChars)}\n\n[内容较长，已截断]`
}

function formatAnswer(answer) {
  if (typeof answer === 'string') return trimReply(answer)
  return {
    ...answer,
    text: trimReply(answer?.text || ''),
  }
}

export async function routeCommand({ text, roomTopic, speaker, metadata = {} }) {
  const cleanText = text.trim()

  if (!cleanText || /^(帮助|help|菜单)$/i.test(cleanText)) {
    return HELP_TEXT
  }

  if (/总结|汇总|回顾/.test(cleanText)) {
    const context = formatRoomMessages(roomTopic, 120)
    const answer = await askHermes({
      mode: 'summary',
      context,
      metadata,
      userText: `${speaker} 请求：${cleanText}\n请基于群上下文进行总结，按“主要结论、关键事项、风险问题、后续动作”输出。`,
    })
    return formatAnswer(answer)
  }

  if (/待办|todo|任务|行动项/.test(cleanText)) {
    const context = formatRoomMessages(roomTopic, 120)
    const answer = await askHermes({
      mode: 'todo',
      context,
      metadata,
      userText: `${speaker} 请求：${cleanText}\n请从群上下文中提取待办事项，表述要适合直接发群里。`,
    })
    return formatAnswer(answer)
  }

  if (/周报|日报|月报|进展/.test(cleanText)) {
    const context = formatRoomMessages(roomTopic, 120)
    const answer = await askHermes({
      mode: 'summary',
      context,
      metadata,
      userText: `${speaker} 请求：${cleanText}\n请结合群上下文生成工作材料，要求正式、简洁、有成果表达。`,
    })
    return formatAnswer(answer)
  }

  const context = formatRoomMessages(roomTopic, 40)
  const answer = await askHermes({
    mode: 'chat',
    context,
    metadata,
    userText: `${speaker} 提问：${cleanText}`,
  })
  return formatAnswer(answer)
}
