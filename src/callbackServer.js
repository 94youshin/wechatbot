import crypto from 'node:crypto'
import http from 'node:http'

import { FileBox } from 'file-box'

import { analyticsSnapshotOptionsFromQuery } from './analyticsRange.js'
import { config } from './config.js'
import { isWeakAnswer, unknownReply } from './fallbackReply.js'
import { ensureFriendlyPlainText } from './plainText.js'
import { renderAnalyticsPage } from './analyticsPage.js'
import { requestTracker } from './requestTracker.js'
import { logError, logInfo } from './logging.js'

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
  requestTracker.register(correlationId, {
    roomTopic,
    speaker,
    commandText,
    chatType,
  })
}

export function clearPendingRequest(correlationId) {
  if (!correlationId) return
  pending.delete(correlationId)
  cleanupPending()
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

function firstValue(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== '')
}

function normalizeAudioReply(value, fallbackName = 'hermes-reply.mp3') {
  if (!value) return null

  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value)) return { url: value, name: fallbackName }
    if (/^data:audio\//i.test(value)) return { dataUrl: value, name: fallbackName }
    if (/^[a-zA-Z]:[\\/]|^\//.test(value)) return { path: value, name: fallbackName }
    return { base64: value, name: fallbackName }
  }

  if (typeof value !== 'object') return null
  if (value.type || value.boxType) return { fileBox: value, name: fallbackName }

  return {
    url: firstValue(value.url, value.audioUrl, value.voiceUrl, value.fileUrl),
    dataUrl: firstValue(value.dataUrl, value.dataURL),
    base64: firstValue(value.base64, value.audioBase64, value.voiceBase64, value.data),
    path: firstValue(value.path, value.filePath, value.audioPath, value.voicePath),
    name: firstValue(value.name, value.filename, value.fileName, fallbackName),
    fileBox: value.fileBox,
  }
}

function pickAudioReply(payload) {
  const audio = firstValue(
    payload?.audio,
    payload?.voice,
    payload?.fileBox,
    payload?.audioUrl,
    payload?.voiceUrl,
    payload?.audioBase64,
    payload?.voiceBase64,
    payload?.audioPath,
    payload?.voicePath,
    payload?.message?.audio,
    payload?.message?.voice,
    payload?.message?.fileBox,
    payload?.data?.audio,
    payload?.data?.voice,
    payload?.data?.fileBox,
    payload?.data?.audioUrl,
    payload?.data?.voiceUrl,
    payload?.data?.audioBase64,
    payload?.data?.voiceBase64,
    payload?.data?.audioPath,
    payload?.data?.voicePath
  )

  return normalizeAudioReply(audio)
}

function createAudioFileBox(audioReply) {
  if (!audioReply) return null
  if (audioReply.fileBox) return FileBox.fromJSON(audioReply.fileBox)
  if (audioReply.url) return FileBox.fromUrl(audioReply.url, audioReply.name)
  if (audioReply.dataUrl) return FileBox.fromDataURL(audioReply.dataUrl, audioReply.name)
  if (audioReply.base64) return FileBox.fromBase64(audioReply.base64, audioReply.name)
  if (audioReply.path) return FileBox.fromFile(audioReply.path, audioReply.name)
  return null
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

export function isHermesProgressReply(reply) {
  const value = String(reply || '').trim()
  return [
    /Retrying in\s+[\d.]+s\s+\(attempt\s+\d+\/\d+\)/i,
    /API call failed\s+\(attempt\s+\d+\/\d+\)/i,
    /Working\s+[—-]\s+.+\s+[—-]\s+iteration\s+\d+\/\d+/i,
    /Codex\s+gpt-[\w.-]+\s+caps\s+context\s+at\s+\d+K/i,
    /auto-compaction\s+was\s+raised\s+to\s+\d+%/i,
    /Opt\s+back\s+out:\s+hermes\s+config\s+set\s+compression\./i,
  ].some((pattern) => pattern.test(value))
}

export function shouldForwardHermesProgressReply(reply) {
  const value = String(reply || '').trim()
  return /Working\s+[—-]\s+.+\s+[—-]\s+iteration\s+\d+\/\d+/i.test(value)
}

export function formatHermesProgressNotice(reply) {
  return String(reply || '').trim()
}

export function getCallbackUrl() {
  if (!config.callback.publicUrl) return ''
  return `${config.callback.publicUrl.replace(/\/$/, '')}${config.callback.path}`
}

export function getAnalyticsUrl() {
  if (!config.callback.publicUrl) return ''
  return `${config.callback.publicUrl.replace(/\/$/, '')}${config.callback.analyticsPath}`
}

function getJsonAnalyticsPath() {
  return `${config.callback.analyticsPath.replace(/\/$/, '')}.json`
}

function sendJson(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(payload))
}

function sendHtml(response, status, html) {
  response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' })
  response.end(html)
}

export function analyticsSnapshotOptionsFromUrl(requestUrl) {
  const url = new URL(requestUrl, 'http://127.0.0.1')
  return analyticsSnapshotOptionsFromQuery({
    range: url.searchParams.get('range'),
    start: url.searchParams.get('start'),
    end: url.searchParams.get('end'),
  })
}

export function startCallbackServer() {
  if (!config.callback.enabled) return null

  const server = http.createServer(async (request, response) => {
    let currentCorrelationId = ''
    try {
      const requestUrl = new URL(request.url, 'http://127.0.0.1')
      const pathname = requestUrl.pathname

      if (request.method === 'GET' && pathname === config.callback.analyticsPath) {
        const snapshotOptions = analyticsSnapshotOptionsFromUrl(request.url)
        sendHtml(response, 200, renderAnalyticsPage(requestTracker.getAnalyticsSnapshot(snapshotOptions)))
        return
      }

      if (request.method === 'GET' && pathname === getJsonAnalyticsPath()) {
        const snapshotOptions = analyticsSnapshotOptionsFromUrl(request.url)
        sendJson(response, 200, requestTracker.getAnalyticsSnapshot(snapshotOptions))
        return
      }

      if (request.method !== 'POST' || pathname !== config.callback.path) {
        sendJson(response, 404, { error: 'not found' })
        return
      }

      const body = await readBody(request)
      if (!verifySignature(request, body)) {
        sendJson(response, 401, { error: 'invalid signature' })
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
      currentCorrelationId = correlationId
      const pendingRequest = pending.get(correlationId)

      if (!pendingRequest) {
        sendJson(response, 404, { error: 'unknown correlationId', correlationId })
        return
      }

      const audioReply = pickAudioReply(payload)
      const audioFileBox = createAudioFileBox(audioReply)
      if (audioFileBox) {
        if (pendingRequest.delivering) {
          sendJson(response, 200, { ok: true, correlationId, duplicate: true })
          return
        }
        pendingRequest.delivering = true
        requestTracker.markStage(correlationId, 'delivering', { eventType: 'delivering', message: 'audio reply' })
        await pendingRequest.target.say(audioFileBox)
        pending.delete(correlationId)
        cleanupPending()
        logInfo(requestTracker.formatCompletion(requestTracker.complete(correlationId, 'audio delivered')))

        sendJson(response, 200, { ok: true, correlationId, type: 'audio' })
        return
      }

      const cleanedReply = cleanReply(rawReply, correlationId)
      if (isHermesProgressReply(cleanedReply)) {
        const progress = requestTracker.progress(correlationId, cleanedReply)
        if (progress) logInfo(requestTracker.formatProgress(progress))
        if (config.callbackProgressNoticeEnabled && shouldForwardHermesProgressReply(cleanedReply)) {
          await pendingRequest.target.say(formatHermesProgressNotice(cleanedReply))
        }
        sendJson(response, 200, { ok: true, correlationId, progress: true })
        return
      }

      const reply = isWeakAnswer(cleanedReply)
        ? unknownReply({ speaker: pendingRequest.speaker, text: pendingRequest.commandText })
        : cleanedReply
      if (pendingRequest.delivering) {
        sendJson(response, 200, { ok: true, correlationId, duplicate: true })
        return
      }
      pendingRequest.delivering = true
      requestTracker.markStage(correlationId, 'delivering', { eventType: 'delivering', message: 'text reply' })
      if (reply) {
        await pendingRequest.target.say(reply)
      }
      pending.delete(correlationId)
      cleanupPending()
      logInfo(requestTracker.formatCompletion(requestTracker.complete(correlationId, 'text delivered')))

      sendJson(response, 200, { ok: true, correlationId })
    } catch (error) {
      if (currentCorrelationId) {
        requestTracker.fail(currentCorrelationId, error.message || 'callback failed')
        pending.delete(currentCorrelationId)
        cleanupPending()
      }
      logError('Hermes callback failed:', error)
      sendJson(response, 500, { error: error.message })
    }
  })

  server.listen(config.callback.port, config.callback.host, () => {
    logInfo(`Hermes callback server listening on ${config.callback.host}:${config.callback.port}${config.callback.path}`)
  })

  return server
}
