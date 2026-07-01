import { config } from './config.js'
import { askHermes } from './hermesClient.js'
import { isWeakAnswer, unknownReply } from './fallbackReply.js'
import { formatRoomMessages } from './messageStore.js'
import { ensureFriendlyPlainText } from './plainText.js'

const HELP_TEXT = [
  '我是杨进(Bot)，可以协助处理这些事项：',
  '1. @杨进(Bot) 总结群消息、提取会议纪要',
  '2. @杨进(Bot) 提取待办事项、跟踪后续动作',
  '3. @杨进(Bot) 生成日报、周报、项目进展材料',
  '4. @杨进(Bot) 管理和查询代码仓库、提交记录、分支状态',
  '5. @杨进(Bot) 辅助 Code Review，分析代码变更和潜在风险',
  '6. @杨进(Bot) 结合代码和数据库信息定位问题',
  '7. @杨进(Bot) 查询 Kubernetes 集群、Pod、服务和运行状态',
  '8. @杨进(Bot) 查阅 TAPD Wiki、Bug、需求和项目进展',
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

export async function routeCommand({ text, roomTopic, speaker, metadata = {} }) {
  const cleanText = text.trim()
  const fallbackMeta = { speaker, text: cleanText }

  if (!cleanText || /^(帮助|help|菜单)$/i.test(cleanText)) {
    return HELP_TEXT
  }

  if (/总结|汇总|回顾|纪要/.test(cleanText)) {
    const context = formatRoomMessages(roomTopic, 120)
    const answer = await askHermes({
      mode: 'summary',
      context,
      metadata,
      userText: `${speaker} 请求：${cleanText}\n请基于上下文进行总结，用普通文本输出，不要使用 Markdown。建议用 ✅、📌、⚠️ 等少量表情符号增强可读性。`,
    })
    return formatAnswer(answer, fallbackMeta)
  }

  if (/待办|todo|任务|行动项|后续动作/.test(cleanText)) {
    const context = formatRoomMessages(roomTopic, 120)
    const answer = await askHermes({
      mode: 'todo',
      context,
      metadata,
      userText: `${speaker} 请求：${cleanText}\n请从上下文中提取待办事项，尽量包含事项、负责人、时间、状态。用普通文本输出，不要使用 Markdown。`,
    })
    return formatAnswer(answer, fallbackMeta)
  }

  if (/周报|日报|月报|进展|汇报|材料/.test(cleanText)) {
    const context = formatRoomMessages(roomTopic, 120)
    const answer = await askHermes({
      mode: 'summary',
      context,
      metadata,
      userText: `${speaker} 请求：${cleanText}\n请结合上下文生成工作材料，要求正式、简洁，突出进展、成果、问题和计划。用普通文本输出，不要使用 Markdown。`,
    })
    return formatAnswer(answer, fallbackMeta)
  }

  if (/代码|仓库|git|分支|提交|commit|merge|review|cr|数据库|sql|达梦|问题定位|排查|k8s|kubernetes|pod|集群|服务|tapd|wiki|bug|缺陷|需求|故事|story|迭代|项目进展/.test(cleanText)) {
    const context = formatRoomMessages(roomTopic, 80)
    const answer = await askHermes({
      mode: 'chat',
      context,
      metadata,
      userText: `${speaker} 请求：${cleanText}\n请优先判断是否需要使用 TAPD、代码仓库、Code Review、数据库、Kubernetes 或其他已授权 skills/tools 完成任务。结果请整理成适合微信阅读的普通文本，不要使用 Markdown，可使用少量表情符号。`,
    })
    return formatAnswer(answer, fallbackMeta)
  }

  const context = formatRoomMessages(roomTopic, 40)
  const answer = await askHermes({
    mode: 'chat',
    context,
    metadata,
    userText: `${speaker} 提问：${cleanText}\n请用普通文本回答，不要使用 Markdown，可使用少量表情符号。若无法确定，不要生硬回答，可以幽默地说明缺少哪些信息。`,
  })
  return formatAnswer(answer, fallbackMeta)
}
