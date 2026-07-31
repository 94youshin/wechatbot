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

export function buildDailyQuestionTrend(items, generatedAt, days = 7, roomLimit = 5) {
  const generatedDayStart = startOfLocalDay(generatedAt)
  const buckets = []
  const bucketByDate = new Map()
  const roomCountsByDate = new Map()

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(generatedDayStart)
    date.setDate(date.getDate() - offset)
    const dateKey = localDateKey(date.getTime())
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
