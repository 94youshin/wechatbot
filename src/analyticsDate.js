export const DAY_MS = 24 * 60 * 60 * 1000

function padDatePart(value) {
  return String(value).padStart(2, '0')
}

export function localDateKey(timestamp) {
  const date = new Date(Number(timestamp || 0))
  return `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(date.getDate())}`
}

export function startOfLocalDay(timestamp) {
  const date = new Date(Number(timestamp || 0))
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

export function addLocalDays(timestamp, days) {
  const date = new Date(Number(timestamp || 0))
  date.setDate(date.getDate() + Number(days || 0))
  return date.getTime()
}

export function parseLocalDateKey(value) {
  const raw = String(value ?? '').trim()
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null
  }

  const key = `${year}-${padDatePart(month)}-${padDatePart(day)}`
  return {
    key,
    timestamp: date.getTime(),
    dayIndex: Math.floor(Date.UTC(year, month - 1, day) / DAY_MS),
  }
}

export function dateKeyToLocalTimestamp(value) {
  return parseLocalDateKey(value)?.timestamp ?? null
}

export function dateSpanDays(start, end) {
  const parsedStart = parseLocalDateKey(start)
  const parsedEnd = parseLocalDateKey(end)
  if (!parsedStart || !parsedEnd) return 0

  return parsedEnd.dayIndex - parsedStart.dayIndex + 1
}
