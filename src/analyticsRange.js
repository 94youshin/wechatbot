import { addLocalDays, dateSpanDays, localDateKey, parseLocalDateKey, startOfLocalDay } from './analyticsDate.js'

export const ANALYTICS_RANGE_DAYS = [7, 15, 30]
export const DEFAULT_ANALYTICS_RANGE_DAYS = 7
export const MAX_ANALYTICS_RANGE_DAYS = 30

export function normalizeAnalyticsRange(value, fallback = DEFAULT_ANALYTICS_RANGE_DAYS) {
  const raw = String(value ?? '').trim().toLowerCase()
  const match = raw.match(/^(\d+)\s*d?$/)
  const days = match ? Number(match[1]) : Number(fallback)

  if (Number.isInteger(days) && days >= 1 && days <= MAX_ANALYTICS_RANGE_DAYS) return days

  const fallbackDays = Number(fallback)
  return Number.isInteger(fallbackDays) && fallbackDays >= 1 && fallbackDays <= MAX_ANALYTICS_RANGE_DAYS
    ? fallbackDays
    : DEFAULT_ANALYTICS_RANGE_DAYS
}

function customDateWindow(start, end) {
  const parsedStart = parseLocalDateKey(start)
  const parsedEnd = parseLocalDateKey(end)
  if (!parsedStart || !parsedEnd) return null

  const spanDays = dateSpanDays(parsedStart.key, parsedEnd.key)
  if (spanDays < 1 || spanDays > MAX_ANALYTICS_RANGE_DAYS) return null

  return {
    trendMode: 'custom',
    trendDays: spanDays,
    trendStartDate: parsedStart.key,
    trendEndDate: parsedEnd.key,
  }
}

export function normalizeAnalyticsWindow({ range = '', start = '', end = '' } = {}, generatedAt = Date.now()) {
  const hasCustomDate = Boolean(String(start ?? '').trim() || String(end ?? '').trim())
  if (hasCustomDate) {
    const customWindow = customDateWindow(start, end)
    if (customWindow) return customWindow

    range = DEFAULT_ANALYTICS_RANGE_DAYS
  }

  const trendDays = normalizeAnalyticsRange(range)
  const endTimestamp = startOfLocalDay(generatedAt)
  const startTimestamp = addLocalDays(endTimestamp, -(trendDays - 1))

  return {
    trendMode: 'preset',
    trendDays,
    trendStartDate: localDateKey(startTimestamp),
    trendEndDate: localDateKey(endTimestamp),
  }
}

export function analyticsSnapshotOptionsFromQuery({ range = '', start = '', end = '' } = {}) {
  const hasCustomDate = Boolean(String(start ?? '').trim() || String(end ?? '').trim())
  if (hasCustomDate) {
    const customWindow = customDateWindow(start, end)
    if (customWindow) {
      return {
        trendStartDate: customWindow.trendStartDate,
        trendEndDate: customWindow.trendEndDate,
      }
    }

    return {
      trendDays: DEFAULT_ANALYTICS_RANGE_DAYS,
    }
  }

  return {
    trendDays: normalizeAnalyticsRange(range),
  }
}

export function analyticsRangeParam(days) {
  return `${normalizeAnalyticsRange(days)}d`
}

export function analyticsRangeLabel(days) {
  return `近 ${normalizeAnalyticsRange(days)} 天`
}

export function analyticsWindowLabel(window) {
  if (window?.trendMode === 'custom' && window.trendStartDate && window.trendEndDate) {
    return `${window.trendStartDate} 至 ${window.trendEndDate}`
  }

  return analyticsRangeLabel(window?.trendDays)
}
