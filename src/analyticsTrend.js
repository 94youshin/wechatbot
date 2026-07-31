import {
  addLocalDays,
  dateKeyToLocalTimestamp,
  dateSpanDays,
  localDateKey,
  startOfLocalDay,
} from './analyticsDate.js'

export { DAY_MS, dateKeyToLocalTimestamp, localDateKey, startOfLocalDay } from './analyticsDate.js'

const MAX_TREND_DAYS = 30

function safeDayCount(value, fallback = 7) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return fallback
  return Math.min(MAX_TREND_DAYS, Math.trunc(number))
}

function resolveTrendWindow(generatedAt, days, dateWindow = {}) {
  const startDate = dateWindow.trendStartDate || dateWindow.startDate
  const endDate = dateWindow.trendEndDate || dateWindow.endDate
  const customStart = dateKeyToLocalTimestamp(startDate)
  const customEnd = dateKeyToLocalTimestamp(endDate)
  const customDays = dateSpanDays(startDate, endDate)

  if (customStart !== null && customEnd !== null && customDays > 0 && customDays <= MAX_TREND_DAYS) {
    return {
      days: customDays,
      startTimestamp: customStart,
      endTimestamp: customEnd,
    }
  }

  const safeDays = safeDayCount(days)
  const endTimestamp = startOfLocalDay(generatedAt)
  return {
    days: safeDays,
    startTimestamp: addLocalDays(endTimestamp, -(safeDays - 1)),
    endTimestamp,
  }
}

export function buildDailyQuestionTrend(items, generatedAt, days = 7, roomLimit = 5, dateWindow = {}) {
  const trendWindow = resolveTrendWindow(generatedAt, days, dateWindow)
  const buckets = []
  const bucketByDate = new Map()
  const roomCountsByDate = new Map()

  for (
    let timestamp = trendWindow.startTimestamp;
    timestamp <= trendWindow.endTimestamp;
    timestamp = addLocalDays(timestamp, 1)
  ) {
    const dateKey = localDateKey(timestamp)
    const bucket = {
      date: dateKey,
      label: dateKey.slice(5),
      questionCount: 0,
      answeredCount: 0,
      failedCount: 0,
      activeCount: 0,
    }

    buckets.push(bucket)
    bucketByDate.set(dateKey, bucket)
    roomCountsByDate.set(dateKey, new Map())
  }

  for (const item of items) {
    const timestamp = Number(item.createdAt || item.completedAt || item.updatedAt || 0)
    if (!Number.isFinite(timestamp) || timestamp <= 0) continue

    const dateKey = localDateKey(timestamp)
    const bucket = bucketByDate.get(dateKey)
    if (!bucket) continue

    bucket.questionCount += 1
    if (item.status === 'failed') {
      bucket.failedCount += 1
    } else if (item.completedAt && item.status !== 'cancelled') {
      bucket.answeredCount += 1
    } else if (!item.completedAt && item.status !== 'cancelled') {
      bucket.activeCount += 1
    }

    const roomName = String(item.topic || '').trim() || 'unknown'
    const roomCounts = roomCountsByDate.get(dateKey)
    roomCounts.set(roomName, (roomCounts.get(roomName) || 0) + 1)
  }

  return buckets.map((bucket) => ({
    ...bucket,
    rooms: [...roomCountsByDate.get(bucket.date).entries()]
      .map(([name, questionCount]) => ({ name, questionCount }))
      .sort((left, right) => right.questionCount - left.questionCount || left.name.localeCompare(right.name))
      .slice(0, roomLimit),
  }))
}
