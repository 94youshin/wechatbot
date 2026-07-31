export const ANALYTICS_RANGE_DAYS = [7, 14, 30]
export const DEFAULT_ANALYTICS_RANGE_DAYS = 7

export function normalizeAnalyticsRange(value, fallback = DEFAULT_ANALYTICS_RANGE_DAYS) {
  const raw = String(value ?? '').trim().toLowerCase()
  const match = raw.match(/^(\d+)\s*d?$/)
  const days = match ? Number(match[1]) : Number(fallback)

  return ANALYTICS_RANGE_DAYS.includes(days) ? days : DEFAULT_ANALYTICS_RANGE_DAYS
}

export function analyticsRangeParam(days) {
  return `${normalizeAnalyticsRange(days)}d`
}

export function analyticsRangeLabel(days) {
  return `近 ${normalizeAnalyticsRange(days)} 天`
}
