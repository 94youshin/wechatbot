import crypto from 'node:crypto'
import http from 'node:http'

import { config } from './config.js'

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

function pickReply(payload) {
  return (
    payload?.reply ||
    payload?.answer ||
    payload?.content ||
    payload?.text ||
    payload?.message?.content ||
    payload?.data?.reply ||
    payload?.data?.answer ||
    payload?.data?.content ||
    payload?.choices?.[0]?.message?.content ||
    ''
  )
}

function pickCorrelationId(payload) {
  return (
    payload?.correlationId ||
    payload?.correlation_id ||
    payload?.requestId ||
    payload?.request_id ||
    payload?.metadata?.correlationId ||
    payload?.data?.correlationId ||
    ''
  )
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

      const correlationId = pickCorrelationId(payload)
      const reply = pickReply(payload)
      const pendingRequest = pending.get(correlationId)

      if (!pendingRequest) {
        response.writeHead(404, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ error: 'unknown correlationId', correlationId }))
        return
      }

      if (reply) {
        await pendingRequest.target.say(String(reply))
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
