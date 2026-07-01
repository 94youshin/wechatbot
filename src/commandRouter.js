import { config } from './config.js'
import { askHermes } from './hermesClient.js'
import { formatRoomMessages } from './messageStore.js'

const HELP_TEXT = [
  '我是杨进(Bot)，可以在群里协助处理这些事项：',
  '1. @杨进(Bot) 总结今天群消息',
  '2. @杨进(Bot) 提取最近待办',
  '3. @杨进(Bot) 生成本周项目周报',
  '4. @杨进(Bot) 梳理项目风险和后续动作',
  '5. @杨进(Bot) 直接提问、润色材料或生成汇报口径',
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
      userText: `${speaker} 请求：${cleanText}\n请从群上下文中提取待办事项，表述要适合直接发到群里。`,
    })
    return formatAnswer(answer)
  }

  if (/周报|日报|月报|进展|汇报/.test(cleanText)) {
    const context = formatRoomMessages(roomTopic, 120)
    const answer = await askHermes({
      mode: 'summary',
      context,
      metadata,
      userText: `${speaker} 请求：${cleanText}\n请结合群上下文生成工作材料，要求正式、简洁，并突出进展、成果、问题和计划。`,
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
