import crypto from 'node:crypto'
import http from 'node:http'

import { config } from './config.js'
import { isWeakAnswer, unknownReply } from './fallbackReply.js'
import { ensureFriendlyPlainText } from './plainText.js'

const pending = new Map()

export function registerPendingRequest({ correlationId, target, room, roomTopic, speaker, commandText, chatType = 'room' }) {
  pending.set(correlationId, {
    target: target || room,
    room,
    roomTopic,
    speaker,
    commandText,
    chatType,
    createdAt: Date.now(),
  })
}

function cleanupPending() {
  const now = Date.now()
  for (const [key, value] of pending.entries()) {
    if (now - value.createdAt > 1000 * 60 * 60) {
      pending.delete(key)
    }
  }
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = ''
    request.on('data', (chunk) => {
      body += chunk
      if (body.length > 1024 * 1024) {
        request.destroy()
        reject(new Error('callback body too large'))
      }
    })
    request.on('end', () => resolve(body))
    request.on('error', reject)
  })
}

function verifySignature(request, body) {
  if (!config.callback.secret) return true

  const expected = crypto
    .createHmac('sha256', config.callback.secret)
    .update(body)
    .digest('hex')

  const githubStyle = request.headers['x-hub-signature-256']
  if (githubStyle === `sha256=${expected}`) return true

  const genericStyle = request.headers['x-webhook-signature'] || request.headers['x-signature-256']
  return genericStyle === expected
}

function stringifyPayload(payload) {
  if (typeof payload === 'string') return payload
  try {
    return JSON.stringify(payload)
  } catch {
    return String(payload || '')
  }
}

function pickReply(payload) {
  return (
    payload?.reply ||
    payload?.answer ||
    payload?.content ||
    payload?.text ||
    payload?.message?.content ||
    payload?.message ||
    payload?.data?.reply ||
    payload?.data?.answer ||
    payload?.data?.content ||
    payload?.data?.text ||
    payload?.choices?.[0]?.message?.content ||
    payload?.choices?.[0]?.text ||
    ''
  )
}

function extractCorrelationIdFromText(text) {
  const value = String(text || '')
  const marker = value.match(/CALLBACK_CORRELATION_ID\s*[:：]\s*([0-9a-fA-F-]{32,36})/)
  if (marker) return marker[1]

  const inline = value.match(/correlationId["'\s:=：]+([0-9a-fA-F-]{32,36})/)
  if (inline) return inline[1]

  return ''
}

function pickCorrelationId(payload, rawBody, reply) {
  return (
    payload?.correlationId ||
    payload?.correlation_id ||
    payload?.requestId ||
    payload?.request_id ||
    payload?.metadata?.correlationId ||
    payload?.metadata?.correlation_id ||
    payload?.data?.correlationId ||
    payload?.data?.correlation_id ||
    extractCorrelationIdFromText(reply) ||
    extractCorrelationIdFromText(rawBody) ||
    extractCorrelationIdFromText(stringifyPayload(payload)) ||
    ''
  )
}

function cleanReply(reply, correlationId) {
  const withoutCorrelationId = String(reply || '')
    .replace(/CALLBACK_CORRELATION_ID\s*[:：]\s*[0-9a-fA-F-]{32,36}/g, '')
    .replace(new RegExp(`correlationId["'\\s:=：]+${correlationId}`, 'g'), '')
    .trim()

  return ensureFriendlyPlainText(withoutCorrelationId)
}

export function getCallbackUrl() {
  if (!config.callback.publicUrl) return ''
  return `${config.callback.publicUrl.replace(/\/$/, '')}${config.callback.path}`
}

export function startCallbackServer() {
  if (!config.callback.enabled) return null

  const server = http.createServer(async (request, response) => {
    try {
      if (request.method !== 'POST' || request.url.split('?')[0] !== config.callback.path) {
        response.writeHead(404, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ error: 'not found' }))
        return
      }

      const body = await readBody(request)
      if (!verifySignature(request, body)) {
        response.writeHead(401, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ error: 'invalid signature' }))
        return
      }

      let payload
      try {
        payload = JSON.parse(body)
      } catch {
        payload = { text: body }
      }

      const rawReply = pickReply(payload) || body
      const correlationId = pickCorrelationId(payload, body, rawReply)
      const pendingRequest = pending.get(correlationId)

      if (!pendingRequest) {
        response.writeHead(404, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ error: 'unknown correlationId', correlationId }))
        return
      }

      const cleanedReply = cleanReply(rawReply, correlationId)
      const reply = isWeakAnswer(cleanedReply)
        ? unknownReply({ speaker: pendingRequest.speaker, text: pendingRequest.commandText })
        : cleanedReply
      if (reply) {
        await pendingRequest.target.say(reply)
      }
      pending.delete(correlationId)
      cleanupPending()

      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ ok: true, correlationId }))
    } catch (error) {
      console.error('Hermes callback failed:', error)
      response.writeHead(500, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ error: error.message }))
    }
  })

  server.listen(config.callback.port, config.callback.host, () => {
    console.log(`Hermes callback server listening on ${config.callback.host}:${config.callback.port}${config.callback.path}`)
  })

  return server
}
