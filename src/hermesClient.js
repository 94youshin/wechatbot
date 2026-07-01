import crypto from 'node:crypto'

import { config } from './config.js'

function buildWebhookPayload({ messages, metadata }) {
  const latest = messages.at(-1)
  const context = messages.find((message) => message.content.startsWith('以下是群上下文：'))?.content || ''

  return {
    event: 'wechat.message',
    event_type: 'wechat.message',
    message: latest?.content || '',
    context,
    messages,
    source: 'wechat-hermes-bot',
    createdAt: new Date().toISOString(),
    ...metadata,
  }
}

function buildPayload(messages, metadata) {
  if (config.hermes.style === 'webhook') {
    return buildWebhookPayload({ messages, metadata })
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
  if (!config.hermes.apiUrl) {
    throw new Error('未配置 HERMES_API_URL')
  }

  const systemPrompt = [
    '你是一个微信群工具助手，回答要简洁、准确、可直接发到群里。',
    '不要编造事实；如果上下文不足，请明确说明需要补充的信息。',
    mode === 'summary' ? '当前任务是总结群消息，输出要有条理。' : '',
    mode === 'todo' ? '当前任务是提取待办，尽量包含事项、负责人、时间、状态。' : '',
  ].filter(Boolean).join('\n')

  const messages = [
    { role: 'system', content: systemPrompt },
    context ? { role: 'user', content: `以下是群上下文：\n${context}` } : null,
    { role: 'user', content: userText },
  ].filter(Boolean)

  const headers = {
    'Content-Type': 'application/json',
  }
  const body = JSON.stringify(buildPayload(messages, metadata))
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
