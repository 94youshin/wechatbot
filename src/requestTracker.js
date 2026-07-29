import { logInfo } from './logging.js'

function toText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function preview(value, maxChars) {
  const text = toText(value)
  if (text.length <= maxChars) return text
  return `${text.slice(0, Math.max(0, maxChars - 3))}...`
}

export function formatDuration(ms) {
  const seconds = Math.max(0, Math.floor(Number(ms || 0) / 1000))
  if (seconds < 60) return `${seconds}s`

  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  if (minutes < 60) return `${minutes}m${String(remainingSeconds).padStart(2, '0')}s`

  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return `${hours}h${String(remainingMinutes).padStart(2, '0')}m`
}

export function createRequestTracker({ now = () => Date.now(), previewChars = 80 } = {}) {
  const requests = new Map()
  const aliases = new Map()

  function findRecord(id) {
    const key = aliases.get(id) || id
    return requests.get(key) || null
  }

  function addAlias(record, id) {
    if (!id) return
    record.ids.add(id)
    aliases.set(id, record.primaryId)
  }

  function snapshot(record) {
    return {
      id: record.deliveryId || record.primaryId,
      primaryId: record.primaryId,
      deliveryId: record.deliveryId || '',
      chatType: record.chatType,
      topic: record.topic,
      speaker: record.speaker,
      commandText: record.commandText,
      preview: preview(record.commandText, previewChars),
      status: record.status,
      progress: record.progress,
      progressCount: record.progressCount,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      elapsedMs: now() - record.createdAt,
    }
  }

  function register(id, info = {}) {
    if (!id) return null

    const existing = findRecord(id)
    if (existing) {
      Object.assign(existing, {
        chatType: info.chatType || existing.chatType,
        topic: info.topic || info.roomTopic || existing.topic,
        speaker: info.speaker || existing.speaker,
        commandText: info.commandText || existing.commandText,
        updatedAt: now(),
      })
      addAlias(existing, id)
      return snapshot(existing)
    }

    const record = {
      primaryId: id,
      deliveryId: '',
      ids: new Set([id]),
      chatType: info.chatType || 'unknown',
      topic: info.topic || info.roomTopic || '',
      speaker: info.speaker || '',
      commandText: info.commandText || '',
      status: 'queued',
      progress: '',
      progressCount: 0,
      createdAt: now(),
      updatedAt: now(),
    }

    requests.set(record.primaryId, record)
    aliases.set(id, record.primaryId)
    return snapshot(record)
  }

  function link(sourceId, deliveryId) {
    if (!deliveryId) return findRecord(sourceId) ? snapshot(findRecord(sourceId)) : null

    let record = findRecord(sourceId)
    if (!record) {
      register(sourceId || deliveryId, {})
      record = findRecord(sourceId || deliveryId)
    }

    record.deliveryId = deliveryId
    record.status = 'accepted'
    record.updatedAt = now()
    addAlias(record, deliveryId)
    return snapshot(record)
  }

  function progress(id, text) {
    const record = findRecord(id)
    if (!record) return null

    record.status = 'progress'
    record.progress = preview(text, previewChars)
    record.progressCount += 1
    record.updatedAt = now()
    return snapshot(record)
  }

  function complete(id, result = 'done') {
    const record = findRecord(id)
    if (!record) return null

    const done = {
      ...snapshot(record),
      result,
      durationMs: now() - record.createdAt,
    }

    for (const alias of record.ids) aliases.delete(alias)
    requests.delete(record.primaryId)
    return done
  }

  function fail(id, reason = 'failed') {
    const done = complete(id, reason)
    if (done) done.status = 'failed'
    return done
  }

  function listActive() {
    return [...requests.values()]
      .sort((left, right) => left.createdAt - right.createdAt)
      .map(snapshot)
  }

  function formatLine(item, index) {
    const scope = `${item.chatType}:${item.topic || '-'}`
    const elapsed = formatDuration(item.elapsedMs)
    const progressText = item.progress ? ` | ${item.progress}` : ''
    return `${index + 1}. ${item.id} | ${scope} | ${item.speaker || '-'} | ${elapsed} | ${item.status} | ${item.preview}${progressText}`
  }

  function formatActive() {
    const active = listActive()
    if (active.length === 0) return ''
    return [`[Hermes Active] ${active.length} request(s)`, ...active.map(formatLine)].join('\n')
  }

  function formatCompletion(done) {
    if (!done) return ''
    const scope = `${done.chatType}:${done.topic || '-'}`
    return `[Hermes Done] ${done.id} | ${scope} | ${done.speaker || '-'} | ${formatDuration(done.durationMs)} | ${done.result}`
  }

  function formatProgress(item) {
    if (!item) return ''
    const scope = `${item.chatType}:${item.topic || '-'}`
    return `[Hermes Progress] ${item.id} | ${scope} | ${item.speaker || '-'} | ${formatDuration(item.elapsedMs)} | ${item.progress || item.status}`
  }

  return {
    register,
    link,
    progress,
    complete,
    fail,
    listActive,
    formatActive,
    formatCompletion,
    formatProgress,
  }
}

export const requestTracker = createRequestTracker()

let reporter = null

export function startRequestTrackerConsoleReporter({ enabled = true, intervalMs = 30_000 } = {}) {
  if (!enabled || reporter) return reporter

  reporter = setInterval(() => {
    const summary = requestTracker.formatActive()
    if (summary) logInfo(summary)
  }, Math.max(5_000, Number(intervalMs || 30_000)))

  if (typeof reporter.unref === 'function') reporter.unref()
  return reporter
}
