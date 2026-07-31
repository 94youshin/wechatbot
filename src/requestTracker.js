import { buildDailyQuestionTrend } from './analyticsTrend.js'
import { normalizeAnalyticsWindow } from './analyticsRange.js'
import { requestAnalyticsStore } from './requestAnalyticsStore.js'
import { logInfo } from './logging.js'

function toText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function preview(value, maxChars) {
  const text = toText(value)
  if (text.length <= maxChars) return text
  return `${text.slice(0, Math.max(0, maxChars - 3))}...`
}

function percentile(values, ratio) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((left, right) => left - right)
  const index = Math.ceil(sorted.length * ratio) - 1
  return sorted[Math.max(0, Math.min(sorted.length - 1, index))]
}

function summarizeItems(items) {
  const answered = items.filter((item) => item.completedAt && !['failed', 'cancelled'].includes(item.status))
  const failed = items.filter((item) => item.status === 'failed')
  const durations = answered
    .map((item) => Number(item.durationMs || 0))
    .filter((duration) => Number.isFinite(duration))
  const totalDuration = durations.reduce((total, duration) => total + duration, 0)

  return {
    answeredCount: answered.length,
    failedCount: failed.length,
    completedCount: items.filter((item) => item.completedAt).length,
    averageDurationMs: durations.length > 0 ? Math.round(totalDuration / durations.length) : 0,
    minDurationMs: durations.length > 0 ? Math.min(...durations) : 0,
    maxDurationMs: durations.length > 0 ? Math.max(...durations) : 0,
    p50DurationMs: percentile(durations, 0.5),
    p90DurationMs: percentile(durations, 0.9),
    failureRate: items.length > 0 ? failed.length / items.length : 0,
  }
}

function summarizeQuestions(items) {
  const answered = items.filter((item) => item.completedAt && !['failed', 'cancelled'].includes(item.status))
  const failed = items.filter((item) => item.status === 'failed')
  const active = items.filter((item) => !item.completedAt && !['failed', 'cancelled'].includes(item.status))
  const durations = answered
    .map((item) => Number(item.durationMs || 0))
    .filter((duration) => Number.isFinite(duration))
  const totalDuration = durations.reduce((total, duration) => total + duration, 0)

  return {
    questionCount: items.length,
    answeredCount: answered.length,
    failedCount: failed.length,
    activeCount: active.length,
    averageDurationMs: durations.length > 0 ? Math.round(totalDuration / durations.length) : 0,
  }
}

function groupSummary(items, key, fallback = 'unknown') {
  const groups = new Map()
  for (const item of items) {
    const name = String(item[key] ?? '').trim() || fallback
    groups.set(name, [...(groups.get(name) || []), item])
  }

  return [...groups.entries()]
    .map(([name, groupItems]) => ({
      name,
      ...summarizeItems(groupItems),
    }))
    .sort((left, right) => right.completedCount - left.completedCount || left.name.localeCompare(right.name))
}

function questionGroupSummary(items, key, fallback = 'unknown') {
  const groups = new Map()
  for (const item of items) {
    const name = String(item[key] ?? '').trim() || fallback
    groups.set(name, [...(groups.get(name) || []), item])
  }

  return [...groups.entries()]
    .map(([name, groupItems]) => ({
      name,
      ...summarizeQuestions(groupItems),
    }))
    .sort((left, right) => right.questionCount - left.questionCount || left.name.localeCompare(right.name))
}

function countDistinct(items, key) {
  return new Set(
    items
      .map((item) => String(item[key] || '').trim())
      .filter(Boolean)
  ).size
}

function listSlowRequests(items, limit = 10) {
  return [...items]
    .filter((item) => item.completedAt && Number(item.durationMs || 0) > 0)
    .sort((left, right) => Number(right.durationMs || 0) - Number(left.durationMs || 0))
    .slice(0, limit)
}

function buildEffectiveness({ summary, answeredItems, generatedAt, lastHourSince, lastDaySince }) {
  const complexAnsweredCount = answeredItems.filter((item) => item.complexity === 'complex').length

  return {
    successRate: summary.completedCount > 0 ? summary.answeredCount / summary.completedCount : 1,
    answeredCount: summary.answeredCount,
    failedCount: summary.failedCount,
    completedCount: summary.completedCount,
    lastHourAnsweredCount: answeredItems.filter((item) => item.completedAt >= lastHourSince).length,
    lastDayAnsweredCount: answeredItems.filter((item) => item.completedAt >= lastDaySince).length,
    complexAnsweredCount,
    complexShare: summary.answeredCount > 0 ? complexAnsweredCount / summary.answeredCount : 0,
    averageDurationMs: summary.averageDurationMs,
    p50DurationMs: summary.p50DurationMs,
    p90DurationMs: summary.p90DurationMs,
    generatedAt,
  }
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

export function createRequestTracker({
  now = () => Date.now(),
  previewChars = 80,
  completedLimit = 50,
  analyticsHistoryLimit = null,
  store = null,
} = {}) {
  const startedAt = now()
  const requests = new Map()
  const aliases = new Map()
  const completed = []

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
      intent: record.intent,
      complexity: record.complexity,
      route: record.route,
      status: record.status,
      stage: record.stage,
      progress: record.progress,
      progressCount: record.progressCount,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      elapsedMs: now() - record.createdAt,
    }
  }

  function persist(recordOrSnapshot, eventType, message = '') {
    if (!store?.saveRequest) return
    store.saveRequest(recordOrSnapshot, eventType, message)
  }

  function applyInfo(record, info = {}) {
    Object.assign(record, {
      chatType: info.chatType || record.chatType,
      topic: info.topic || info.roomTopic || record.topic,
      speaker: info.speaker || record.speaker,
      commandText: info.commandText || record.commandText,
      intent: info.intent || record.intent,
      complexity: info.complexity || record.complexity,
      route: info.route || info.complexityRoute?.name || record.route,
      stage: info.stage || record.stage,
      updatedAt: now(),
    })
  }

  function register(id, info = {}) {
    if (!id) return null

    const existing = findRecord(id)
    if (existing) {
      applyInfo(existing, info)
      addAlias(existing, id)
      const item = snapshot(existing)
      persist(item, 'register')
      return item
    }

    const record = {
      primaryId: id,
      deliveryId: '',
      ids: new Set([id]),
      chatType: info.chatType || 'unknown',
      topic: info.topic || info.roomTopic || '',
      speaker: info.speaker || '',
      commandText: info.commandText || '',
      intent: info.intent || '',
      complexity: info.complexity || '',
      route: info.route || info.complexityRoute?.name || '',
      status: 'queued',
      stage: info.stage || 'received',
      progress: '',
      progressCount: 0,
      createdAt: now(),
      updatedAt: now(),
    }

    requests.set(record.primaryId, record)
    aliases.set(id, record.primaryId)
    const item = snapshot(record)
    persist(item, 'register')
    return item
  }

  function update(id, info = {}) {
    const record = findRecord(id)
    if (!record) return null

    applyInfo(record, info)
    const item = snapshot(record)
    persist(item, 'route')
    return item
  }

  function markStage(id, stage, { status = '', eventType = '', message = '' } = {}) {
    const record = findRecord(id)
    if (!record) return null

    record.stage = stage || record.stage
    if (status) record.status = status
    record.updatedAt = now()

    const item = snapshot(record)
    persist(item, eventType || stage || 'stage', message || stage || '')
    return item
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
    record.stage = 'accepted'
    record.updatedAt = now()
    addAlias(record, deliveryId)
    const item = snapshot(record)
    persist(item, 'accepted', deliveryId)
    return item
  }

  function progress(id, text) {
    const record = findRecord(id)
    if (!record) return null

    record.status = 'progress'
    record.stage = 'running'
    record.progress = preview(text, previewChars)
    record.progressCount += 1
    record.updatedAt = now()
    const item = snapshot(record)
    persist(item, 'progress', item.progress)
    return item
  }

  function rememberCompletion(done) {
    completed.unshift(done)
    while (completed.length > completedLimit) completed.pop()
  }

  function analyticsItem(item) {
    const { commandText, ...safeItem } = item
    return safeItem
  }

  function finish(id, status, result) {
    const record = findRecord(id)
    if (!record) return null

    const finishedAt = now()
    const done = {
      ...snapshot(record),
      status,
      stage: status === 'completed' ? 'done' : status,
      result,
      durationMs: finishedAt - record.createdAt,
      completedAt: finishedAt,
    }

    for (const alias of record.ids) aliases.delete(alias)
    requests.delete(record.primaryId)
    rememberCompletion(done)
    persist(done, status === 'completed' ? 'done' : status, result)
    return done
  }

  function complete(id, result = 'done') {
    return finish(id, 'completed', result)
  }

  function fail(id, reason = 'failed') {
    return finish(id, 'failed', reason)
  }

  function cancel(id, reason = 'cancelled') {
    return finish(id, 'cancelled', reason)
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

  function getAnalyticsSnapshot({ trendDays = 7, trendStartDate = '', trendEndDate = '' } = {}) {
    const generatedAt = now()
    const trendWindow = normalizeAnalyticsWindow({
      range: trendDays,
      start: trendStartDate,
      end: trendEndDate,
    }, generatedAt)
    const lastHourSince = generatedAt - 60 * 60 * 1000
    const lastDaySince = generatedAt - 24 * 60 * 60 * 1000
    const managementStats = store?.getManagementStats?.({
      generatedAt,
      lastHourSince,
      lastDaySince,
    })
    const trendStoreOptions = {
      generatedAt,
      days: trendWindow.trendDays,
    }
    if (trendWindow.trendMode === 'custom') {
      trendStoreOptions.startDate = trendWindow.trendStartDate
      trendStoreOptions.endDate = trendWindow.trendEndDate
    }
    const persistedDailyQuestionTrend = store?.getDailyQuestionTrend?.(trendStoreOptions)
    const persistedCompleted = store?.listCompleted?.(
      analyticsHistoryLimit ? { limit: analyticsHistoryLimit } : undefined
    )
    const completedItems = Array.isArray(persistedCompleted)
      ? persistedCompleted
      : completed.map((item) => analyticsItem({ ...item }))
    const activeItems = listActive().map(analyticsItem)
    const questionStats = store?.getQuestionStats?.()
    const allKnownQuestionItems = [...completedItems, ...activeItems]
    const limitedSummary = summarizeItems(completedItems)
    const summary = managementStats
      ? {
          answeredCount: managementStats.answeredCount,
          failedCount: managementStats.failedCount,
          completedCount: managementStats.completedCount,
          averageDurationMs: managementStats.averageDurationMs,
          minDurationMs: managementStats.minDurationMs,
          maxDurationMs: managementStats.maxDurationMs,
          p50DurationMs: managementStats.p50DurationMs,
          p90DurationMs: managementStats.p90DurationMs,
          failureRate: managementStats.failureRate,
        }
      : limitedSummary
    const answeredItems = completedItems.filter((item) => item.completedAt && !['failed', 'cancelled'].includes(item.status))
    const lastHourAnsweredCount = answeredItems.filter((item) => item.completedAt >= lastHourSince).length
    const lastDayAnsweredCount = answeredItems.filter((item) => item.completedAt >= lastDaySince).length

    return {
      generatedAt,
      startedAt,
      uptimeMs: generatedAt - startedAt,
      trendMode: trendWindow.trendMode,
      trendDays: trendWindow.trendDays,
      trendStartDate: trendWindow.trendStartDate,
      trendEndDate: trendWindow.trendEndDate,
      activeCount: requests.size,
      totalQuestionCount: managementStats?.totalQuestionCount ?? questionStats?.totalQuestionCount ?? allKnownQuestionItems.length,
      ...summary,
      lastHourAnsweredCount: managementStats?.lastHourAnsweredCount ?? lastHourAnsweredCount,
      lastDayAnsweredCount: managementStats?.lastDayAnsweredCount ?? lastDayAnsweredCount,
      roomQuestionSummary: managementStats?.roomQuestionSummary ?? questionGroupSummary(allKnownQuestionItems, 'topic'),
      roomCount: managementStats?.roomCount ?? countDistinct(allKnownQuestionItems, 'topic'),
      speakerCount: managementStats?.speakerCount ?? countDistinct(allKnownQuestionItems, 'speaker'),
      dailyQuestionTrend: persistedDailyQuestionTrend ?? buildDailyQuestionTrend(
        allKnownQuestionItems,
        generatedAt,
        trendWindow.trendDays,
        5,
        trendWindow
      ),
      slowRequests: listSlowRequests(completedItems),
      effectiveness: managementStats?.effectiveness ?? buildEffectiveness({
        summary,
        answeredItems,
        generatedAt,
        lastHourSince,
        lastDaySince,
      }),
      intentSummary: groupSummary(completedItems, 'intent'),
      complexitySummary: groupSummary(completedItems, 'complexity'),
      chatTypeSummary: groupSummary(completedItems, 'chatType'),
      stageSummary: managementStats?.stageSummary ?? questionGroupSummary(allKnownQuestionItems, 'stage'),
      speakerQuestionSummary: managementStats?.speakerQuestionSummary ?? questionStats?.speakerQuestionSummary ?? questionGroupSummary(allKnownQuestionItems, 'speaker'),
      active: activeItems,
      recentCompleted: completedItems.slice(0, completedLimit),
      recentFailed: completedItems.filter((item) => item.status === 'failed').slice(0, 20),
      persistence: {
        enabled: Boolean(store),
        available: Boolean(store?.isAvailable?.()),
      },
    }
  }

  return {
    register,
    update,
    markStage,
    link,
    progress,
    complete,
    fail,
    cancel,
    listActive,
    formatActive,
    formatCompletion,
    formatProgress,
    getAnalyticsSnapshot,
  }
}

export const requestTracker = createRequestTracker({ store: requestAnalyticsStore })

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
