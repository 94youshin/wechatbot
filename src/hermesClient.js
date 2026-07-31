import crypto from 'node:crypto'

import { askHermesCli } from './hermesCliClient.js'
import { config } from './config.js'
import { buildOrchestration } from './complexityRouter.js'

function buildAgentMessage({ latest, context, metadata, mode, transport = config.hermes.style }) {
  const sourceLabel = metadata?.chatType === 'private' ? '微信私聊' : '微信群'
  const orchestration = metadata?.orchestration
  const lines = [
    `你是杨进(Bot)，正在处理来自${sourceLabel}的请求。`,
    '请以 agent 方式处理任务：如果已加载相关 skills 或工具，应优先判断是否需要调用工具完成任务，不要只做普通聊天回答。',
    `输出内容要简洁、准确，适合直接发回${sourceLabel}。`,
    '输出格式要求：只使用普通文本，不要使用 Markdown，不要使用 #、**、```、表格、引用块或链接语法。',
    '可以使用少量表情符号增强可读性，例如 ✅、📌、🔎、⚠️、🛠️。',
    '遇到无法回答、工具不可用、信息不足时，不要冷冰冰地拒绝；可以幽默风趣地 @ 提问人，并说明还需要哪些信息。',
    '幽默要克制，不要油腻，不要冒犯，不要编造事实。',
    '不要自行调用 HTTP POST 或 webhook 回调工具。最终结果会由 Hermes Gateway 的 deliver 机制投递给机器人。',
  ]

  if (mode === 'summary') {
    lines.push('当前任务偏向消息总结，请用普通文本按“主要结论、关键事项、风险问题、后续动作”组织。')
  }
  if (mode === 'todo') {
    lines.push('当前任务偏向待办提取，请尽量包含事项、负责人、时间、状态。')
  }
  if (config.hermes.skills.length > 0) {
    lines.push(`可用 skills 范围：${config.hermes.skills.join(', ')}。`)
  }
  if (orchestration?.complexity === 'complex') {
    lines.push('当前请求可能涉及多步骤复杂处理；请先规划，再调用必要工具，并在回答前核对关键事实。')
  }
  if (metadata?.correlationId) {
    lines.push(`最终回答末尾必须保留单独一行：CALLBACK_CORRELATION_ID: ${metadata.correlationId}`)
  }
  if (context) {
    lines.push(`\n${sourceLabel}上下文：\n${context}`)
  }
  lines.push(`\n用户请求：\n${latest?.content || ''}`)

  return lines.join('\n')
}

function buildWebhookPayload({ messages, metadata, mode }) {
  const latest = messages.at(-1)
  const contextMessage = messages.find((message) => message.content.startsWith('以下是上下文：'))
  const context = contextMessage?.content.replace(/^以下是上下文：\n?/, '') || ''
  const orchestration = metadata?.orchestration || buildOrchestration(metadata?.complexityRoute, {
    multiAgentEnabled: config.hermes.multiAgentEnabled,
  })
  const enrichedMetadata = {
    ...metadata,
    orchestration,
  }
  const agentMessage = buildAgentMessage({ latest, context, metadata: enrichedMetadata, mode })

  return {
    event: 'wechat.message',
    event_type: 'wechat.message',
    source: 'wechat-hermes-bot',
    createdAt: new Date().toISOString(),
    message: agentMessage,
    userMessage: latest?.content || '',
    context,
    messages,
    mode,
    outputFormat: 'plain_text_with_emoji',
    orchestration,
    agent: {
      enabled: config.hermes.agentEnabled,
      skills: config.hermes.skills,
      toolUse: 'auto',
      responseMode: 'callback',
    },
    ...enrichedMetadata,
  }
}

function buildPayload(messages, metadata, mode) {
  if (config.hermes.style === 'webhook') {
    return buildWebhookPayload({ messages, metadata, mode })
  }

  if (config.hermes.style === 'simple') {
    return {
      model: config.hermes.model,
      prompt: messages.map((message) => `${message.role}: ${message.content}`).join('\n\n'),
      messages,
      metadata,
    }
  }

  return {
    model: config.hermes.model,
    messages,
    temperature: 0.2,
    metadata,
  }
}

function extractText(data) {
  if (config.hermes.style === 'webhook' && data?.status === 'accepted') {
    return {
      async: true,
      deliveryId: data.delivery_id || 'unknown',
      text: `已提交 Hermes 处理，delivery_id：${data.delivery_id || 'unknown'}`,
    }
  }

  return {
    async: false,
    text:
      data?.choices?.[0]?.message?.content ||
      data?.choices?.[0]?.text ||
      data?.data?.content ||
      data?.data?.answer ||
      data?.answer ||
      data?.content ||
      data?.text ||
      JSON.stringify(data),
  }
}

function signHeaders(headers, body) {
  if (config.hermes.style === 'webhook' && config.hermes.webhookSecret) {
    const signature = crypto
      .createHmac('sha256', config.hermes.webhookSecret)
      .update(body)
      .digest('hex')
    headers['X-Hub-Signature-256'] = `sha256=${signature}`
    headers['X-Webhook-Signature'] = signature
    return
  }

  if (config.hermes.apiKey) {
    headers.Authorization = `Bearer ${config.hermes.apiKey}`
  }
}

export async function askHermes({ userText, context = '', mode = 'chat', metadata = {} }) {
  const orchestration = metadata?.orchestration || buildOrchestration(metadata?.complexityRoute, {
    multiAgentEnabled: config.hermes.multiAgentEnabled,
  })
  const enrichedMetadata = {
    ...metadata,
    orchestration,
  }
  const systemPrompt = [
    '你是一个微信工具助手，回答要简洁、准确、可直接发回微信。',
    '输出格式要求：只使用普通文本，不要使用 Markdown，不要使用 #、**、```、表格、引用块或链接语法。',
    '可以使用少量表情符号增强可读性，例如 ✅、📌、🔎、⚠️、🛠️。',
    '如果问题无法回答、工具不可用或缺少信息，可以幽默风趣地回应提问人，但必须说明下一步需要什么。',
    '幽默要克制，不要油腻，不要冒犯，不要编造事实。',
    '如需完成查询、生成文档、处理文件、数据库检索等任务，应优先使用已加载的 agent skills 或工具。',
    '不要自行调用 HTTP POST 或 webhook 回调工具，最终投递由 Hermes Gateway deliver 负责。',
    mode === 'summary' ? '当前任务是总结消息，输出要有条理。' : '',
    mode === 'todo' ? '当前任务是提取待办，尽量包含事项、负责人、时间、状态。' : '',
  ].filter(Boolean).join('\n')

  const messages = [
    { role: 'system', content: systemPrompt },
    context ? { role: 'user', content: `以下是上下文：\n${context}` } : null,
    { role: 'user', content: userText },
  ].filter(Boolean)

  if (config.hermes.style === 'cli') {
    const latest = messages.at(-1)
    const cliPrompt = buildAgentMessage({ latest, context, metadata: enrichedMetadata, mode, transport: 'cli' })
    return {
      async: false,
      text: await askHermesCli(cliPrompt),
    }
  }

  if (!config.hermes.apiUrl) {
    throw new Error('未配置 HERMES_API_URL')
  }

  const headers = {
    'Content-Type': 'application/json',
  }
  const body = JSON.stringify(buildPayload(messages, enrichedMetadata, mode))
  signHeaders(headers, body)

  const response = await fetch(config.hermes.apiUrl, {
    method: 'POST',
    headers,
    body,
  })

  const raw = await response.text()
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    data = { text: raw }
  }

  if (!response.ok) {
    throw new Error(`Hermes 调用失败：HTTP ${response.status} ${raw}`)
  }

  return extractText(data)
}
