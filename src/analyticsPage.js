import {
  ANALYTICS_RANGE_DAYS,
  analyticsRangeLabel,
  analyticsRangeParam,
  analyticsWindowLabel,
  normalizeAnalyticsRange,
  normalizeAnalyticsWindow,
} from './analyticsRange.js'
import { addLocalDays, dateKeyToLocalTimestamp, localDateKey, startOfLocalDay } from './analyticsDate.js'
import { formatTimestamp } from './logging.js'
import { formatDuration } from './requestTracker.js'

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function toNumber(value) {
  const number = Number(value || 0)
  return Number.isFinite(number) ? number : 0
}

function formatTime(value) {
  if (!value) return '-'
  return formatTimestamp(new Date(value))
}

function numberText(value) {
  return toNumber(value).toLocaleString('zh-CN')
}

function formatPercent(value) {
  return `${Math.round(toNumber(value) * 100)}%`
}

function safeItems(items) {
  return Array.isArray(items) ? items : []
}

function compactName(value, fallback = 'unknown') {
  return String(value ?? '').trim() || fallback
}

function itemQuestionCount(item) {
  return toNumber(item.questionCount ?? item.completedCount ?? item.answeredCount)
}

function itemCompletedCount(item) {
  return toNumber(item.completedCount ?? item.answeredCount + item.failedCount)
}

function statusBadge(label, tone = 'neutral') {
  return `<span class="badge ${escapeHtml(tone)}">${escapeHtml(label)}</span>`
}

function kpi(label, value, hint = '', tone = 'blue') {
  return `
    <section class="kpi ${escapeHtml(tone)}">
      <div class="kpi-label">${escapeHtml(label)}</div>
      <div class="kpi-value">${escapeHtml(value)}</div>
      ${hint ? `<div class="kpi-hint">${escapeHtml(hint)}</div>` : ''}
    </section>
  `
}

function progressBar(value, max, className = '') {
  const width = max > 0 ? Math.max(3, Math.min(100, Math.round((toNumber(value) / max) * 100))) : 0
  return `<span class="bar ${escapeHtml(className)}"><span style="width:${width}%"></span></span>`
}

function emptyTrendBucket(dateText) {
  return {
    date: dateText,
    label: dateText.slice(5),
    questionCount: 0,
    answeredCount: 0,
    failedCount: 0,
    activeCount: 0,
    rooms: [],
  }
}

function defaultTrend(generatedAt, trendWindow) {
  const startTimestamp = dateKeyToLocalTimestamp(trendWindow.trendStartDate)
  const endTimestamp = dateKeyToLocalTimestamp(trendWindow.trendEndDate)
  if (startTimestamp !== null && endTimestamp !== null && startTimestamp <= endTimestamp) {
    const buckets = []
    for (let timestamp = startTimestamp; timestamp <= endTimestamp; timestamp = addLocalDays(timestamp, 1)) {
      buckets.push(emptyTrendBucket(localDateKey(timestamp)))
    }

    return buckets
  }

  const days = normalizeAnalyticsRange(trendWindow.trendDays)
  const endDay = startOfLocalDay(toNumber(generatedAt) || Date.now())
  return Array.from({ length: days }, (_, index) => {
    const timestamp = addLocalDays(endDay, -(days - 1 - index))
    return emptyTrendBucket(localDateKey(timestamp))
  })
}

function trendItems(snapshot, trendWindow) {
  const items = safeItems(snapshot.dailyQuestionTrend)
  return items.length ? items : defaultTrend(snapshot.generatedAt, trendWindow)
}

function sum(items, selector) {
  return items.reduce((total, item) => total + selector(item), 0)
}

function renderEmpty(message) {
  return `<div class="empty">${escapeHtml(message)}</div>`
}

function renderRangeLinks(selectedDays, trendMode) {
  return ANALYTICS_RANGE_DAYS.map((days) => {
    const className = trendMode !== 'custom' && days === selectedDays ? 'chip active' : 'chip'
    return `<a class="${className}" href="?range=${escapeHtml(analyticsRangeParam(days))}">${escapeHtml(analyticsRangeLabel(days))}</a>`
  }).join('')
}

function renderDateRangeForm(trendWindow) {
  return `
    <form class="date-range-form" method="get" aria-label="自定义日期范围">
      <label class="date-field">
        <span>开始</span>
        <input class="date-input" type="date" name="start" value="${escapeHtml(trendWindow.trendStartDate)}" required>
      </label>
      <label class="date-field">
        <span>结束</span>
        <input class="date-input" type="date" name="end" value="${escapeHtml(trendWindow.trendEndDate)}" required>
      </label>
      <button class="date-apply" type="submit">应用</button>
    </form>
  `
}

function renderTrendChart(items) {
  const width = 760
  const height = 286
  const left = 48
  const right = 22
  const top = 24
  const bottom = 42
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const baseline = top + plotHeight
  const maxQuestions = Math.max(1, ...items.map((item) => toNumber(item.questionCount)))
  const divisor = Math.max(1, items.length - 1)
  const labelStride = Math.max(1, Math.ceil(items.length / 10))
  const points = items.map((item, index) => {
    const x = left + (plotWidth / divisor) * index
    const y = baseline - (toNumber(item.questionCount) / maxQuestions) * plotHeight
    return { x, y, item }
  })
  const polyline = points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')
  const area = `${left},${baseline} ${polyline} ${points.at(-1)?.x.toFixed(1) ?? left},${baseline}`
  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
    const y = baseline - plotHeight * ratio
    const value = Math.round(maxQuestions * ratio)
    return `
      <line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" class="grid-line"></line>
      <text x="12" y="${(y + 4).toFixed(1)}" class="axis-text">${escapeHtml(value)}</text>
    `
  }).join('')
  const xLabels = points.map((point, index) => {
    const shouldShow = index === 0 || index === points.length - 1 || index % labelStride === 0
    return shouldShow
      ? `<text x="${point.x.toFixed(1)}" y="${height - 14}" text-anchor="middle" class="axis-text">${escapeHtml(point.item.label)}</text>`
      : ''
  }).join('')
  const markers = points.map((point) => `
    <circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="4.5" class="line-point">
      <title>${escapeHtml(`${point.item.label}：${point.item.questionCount} 个问题`)}</title>
    </circle>
  `).join('')
  const failureBars = points.map((point) => {
    const barHeight = Math.max(0, (toNumber(point.item.failedCount) / maxQuestions) * 44)
    return `
      <rect x="${(point.x - 8).toFixed(1)}" y="${(baseline - barHeight).toFixed(1)}" width="16" height="${barHeight.toFixed(1)}" rx="3" class="failure-bar">
        <title>${escapeHtml(`${point.item.label}：失败 ${point.item.failedCount || 0}`)}</title>
      </rect>
    `
  }).join('')

  return `
    <svg class="trend-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="群提问趋势图">
      <defs>
        <linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stop-color="#1d8cf8" stop-opacity="0.26"></stop>
          <stop offset="100%" stop-color="#54d66b" stop-opacity="0.04"></stop>
        </linearGradient>
      </defs>
      ${gridLines}
      ${failureBars}
      <polygon points="${area}" fill="url(#trendFill)"></polygon>
      <polyline points="${polyline}" class="trend-line"></polyline>
      ${markers}
      ${xLabels}
    </svg>
  `
}

function renderRoomRank(items) {
  if (!items.length) return renderEmpty('暂无群使用数据')

  const topRooms = items.slice(0, 6)
  const maxQuestions = Math.max(1, ...topRooms.map(itemQuestionCount))

  return topRooms.map((item, index) => `
    <button type="button" class="rank-row room-rank" data-modal="room-${index}">
      <span class="rank-index">${index + 1}</span>
      <span class="rank-main">
        <span class="rank-name">${escapeHtml(compactName(item.name))}</span>
        ${progressBar(itemQuestionCount(item), maxQuestions, 'room')}
      </span>
      <span class="rank-value">${escapeHtml(numberText(itemQuestionCount(item)))}</span>
    </button>
  `).join('')
}

function renderMemberRank(items) {
  if (!items.length) return renderEmpty('暂无成员使用数据')

  const topMembers = items.slice(0, 8)
  const maxQuestions = Math.max(1, ...topMembers.map(itemQuestionCount))

  return topMembers.map((item, index) => `
    <div class="rank-row">
      <span class="rank-index">${index + 1}</span>
      <span class="rank-main">
        <span class="rank-name">${escapeHtml(compactName(item.name))}</span>
        ${progressBar(itemQuestionCount(item), maxQuestions, 'member')}
      </span>
      <span class="rank-value">${escapeHtml(numberText(itemQuestionCount(item)))}</span>
    </div>
  `).join('')
}

function renderRoomTable(items) {
  if (!items.length) {
    return '<tr><td colspan="7" class="empty-cell">暂无群使用数据</td></tr>'
  }

  const maxQuestions = Math.max(1, ...items.map(itemQuestionCount))
  return items.slice(0, 12).map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td class="strong">${escapeHtml(compactName(item.name))}</td>
      <td>${escapeHtml(numberText(itemQuestionCount(item)))}</td>
      <td>${escapeHtml(numberText(item.answeredCount))}</td>
      <td>${escapeHtml(numberText(item.activeCount))}</td>
      <td>${escapeHtml(numberText(item.failedCount))}</td>
      <td>${progressBar(itemQuestionCount(item), maxQuestions, 'room')}</td>
    </tr>
  `).join('')
}

function renderMemberTable(items) {
  if (!items.length) {
    return '<tr><td colspan="7" class="empty-cell">暂无成员使用数据</td></tr>'
  }

  const maxQuestions = Math.max(1, ...items.map(itemQuestionCount))
  return items.slice(0, 14).map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td class="strong">${escapeHtml(compactName(item.name))}</td>
      <td>${escapeHtml(numberText(itemQuestionCount(item)))}</td>
      <td>${escapeHtml(numberText(item.answeredCount))}</td>
      <td>${escapeHtml(numberText(item.activeCount))}</td>
      <td>${escapeHtml(formatDuration(item.averageDurationMs))}</td>
      <td>${progressBar(itemQuestionCount(item), maxQuestions, 'member')}</td>
    </tr>
  `).join('')
}

function renderSummaryTable(label, items) {
  if (!items.length) {
    return `<tr><td>${escapeHtml(label)}</td><td colspan="7" class="empty-cell">暂无数据</td></tr>`
  }

  return items.slice(0, 12).map((item) => {
    const completedCount = itemCompletedCount(item)
    const failureRate = Number.isFinite(Number(item.failureRate))
      ? Number(item.failureRate)
      : completedCount > 0 ? toNumber(item.failedCount) / completedCount : 0

    return `
      <tr>
        <td>${escapeHtml(label)}</td>
        <td class="strong">${escapeHtml(compactName(item.name))}</td>
        <td>${escapeHtml(numberText(completedCount))}</td>
        <td>${escapeHtml(numberText(item.answeredCount))}</td>
        <td>${escapeHtml(numberText(item.failedCount))}</td>
        <td>${escapeHtml(formatPercent(failureRate))}</td>
        <td>${escapeHtml(formatDuration(item.averageDurationMs))}</td>
        <td>${escapeHtml(formatDuration(item.p90DurationMs))}</td>
      </tr>
    `
  }).join('')
}

function renderDonutChart(items) {
  const colors = ['#1d8cf8', '#54d66b', '#ffb020', '#8b5cf6', '#11c5d9']
  const entries = items
    .map((item, index) => ({
      name: compactName(item.name),
      count: itemCompletedCount(item),
      color: colors[index % colors.length],
    }))
    .filter((item) => item.count > 0)
    .slice(0, 5)
  const total = Math.max(1, sum(entries, (item) => item.count))
  const circumference = 2 * Math.PI * 52
  let offset = 0
  const circles = entries.length
    ? entries.map((item) => {
        const dash = (item.count / total) * circumference
        const circle = `
          <circle cx="70" cy="70" r="52" fill="none" stroke="${item.color}" stroke-width="18"
            stroke-dasharray="${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}"
            stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 70 70)">
            <title>${escapeHtml(`${item.name}：${item.count}`)}</title>
          </circle>
        `
        offset += dash
        return circle
      }).join('')
    : '<circle cx="70" cy="70" r="52" fill="none" stroke="#d8e0ea" stroke-width="18"></circle>'
  const legend = entries.length
    ? entries.map((item) => `
      <div class="legend-row">
        <span class="legend-dot" style="background:${item.color}"></span>
        <span>${escapeHtml(item.name)}</span>
        <strong>${escapeHtml(numberText(item.count))}</strong>
      </div>
    `).join('')
    : renderEmpty('暂无问题类型数据')

  return `
    <div class="donut-wrap">
      <svg class="donut-chart" viewBox="0 0 140 140" role="img" aria-label="问题类型分布">
        ${circles}
        <text x="70" y="66" text-anchor="middle" class="donut-number">${escapeHtml(numberText(total === 1 && !entries.length ? 0 : total))}</text>
        <text x="70" y="86" text-anchor="middle" class="donut-label">问题</text>
      </svg>
      <div class="legend">${legend}</div>
    </div>
  `
}

function renderDistributionBars(items, className = '') {
  if (!items.length) return renderEmpty('暂无分布数据')

  const maxCount = Math.max(1, ...items.map(itemCompletedCount))
  return items.slice(0, 8).map((item) => {
    const count = itemCompletedCount(item)
    return `
      <div class="distribution-row">
        <span class="distribution-name">${escapeHtml(compactName(item.name))}</span>
        ${progressBar(count, maxCount, className)}
        <strong>${escapeHtml(numberText(count))}</strong>
      </div>
    `
  }).join('')
}

function roomCountForDay(day, roomName) {
  const room = safeItems(day.rooms).find((item) => compactName(item.name) === roomName)
  return toNumber(room?.questionCount)
}

function renderHeatmap(trend, roomItems) {
  const rooms = roomItems.slice(0, 5).map((item) => compactName(item.name))
  if (!rooms.length) return renderEmpty('暂无群热力数据')

  const trendColumnCount = Math.max(1, trend.length)
  const maxCount = Math.max(
    1,
    ...trend.flatMap((day) => rooms.map((roomName) => roomCountForDay(day, roomName)))
  )
  const header = `
    <span class="heat-label"></span>
    ${trend.map((day) => `<span class="heat-head">${escapeHtml(day.label)}</span>`).join('')}
  `
  const rows = rooms.map((roomName) => `
    <span class="heat-label">${escapeHtml(roomName)}</span>
    ${trend.map((day) => {
      const count = roomCountForDay(day, roomName)
      const alpha = count > 0 ? 0.16 + 0.72 * (count / maxCount) : 0.04
      return `
        <span class="heat-cell" style="background:rgba(84, 214, 107, ${alpha.toFixed(2)})" title="${escapeHtml(`${day.label} ${roomName}：${count}`)}">
          ${count > 0 ? escapeHtml(count) : ''}
        </span>
      `
    }).join('')}
  `).join('')

  return `<div class="heatmap" style="grid-template-columns:minmax(124px, 1.2fr) repeat(${trendColumnCount}, minmax(42px, 1fr))" role="img" aria-label="群提问热力图">${header}${rows}</div>`
}

function countByTrendDate(items, trend, predicate) {
  const counts = new Map(trend.map((day) => [day.date, 0]))

  for (const item of items) {
    if (!predicate(item)) continue

    const timestamp = toNumber(item.completedAt || item.createdAt || item.updatedAt)
    if (!timestamp) continue

    const date = new Date(timestamp)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    if (counts.has(key)) counts.set(key, counts.get(key) + 1)
  }

  return trend.map((day) => counts.get(day.date) || 0)
}

function renderMonitorChart(trend, slowRequests, recentFailed) {
  const width = 520
  const height = 210
  const left = 34
  const right = 16
  const top = 18
  const bottom = 34
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const baseline = top + plotHeight
  const failedCounts = trend.map((day) => toNumber(day.failedCount))
  const slowCounts = countByTrendDate(slowRequests, trend, () => true)
  const maxCount = Math.max(1, ...failedCounts, ...slowCounts)
  const step = plotWidth / Math.max(1, trend.length - 1)
  const labelStride = Math.max(1, Math.ceil(trend.length / 8))
  const slowPoints = trend.map((day, index) => {
    const x = left + step * index
    const y = baseline - (slowCounts[index] / maxCount) * plotHeight
    return { x, y, day }
  })
  const slowLine = slowPoints.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')
  const failedBars = trend.map((day, index) => {
    const x = left + step * index - 8
    const barHeight = (failedCounts[index] / maxCount) * plotHeight
    return `
      <rect x="${x.toFixed(1)}" y="${(baseline - barHeight).toFixed(1)}" width="16" height="${barHeight.toFixed(1)}" rx="3" class="failure-bar">
        <title>${escapeHtml(`${day.label}：失败 ${failedCounts[index]}`)}</title>
      </rect>
    `
  }).join('')
  const points = slowPoints.map((point, index) => `
    <circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="3.5" class="slow-point">
      <title>${escapeHtml(`${point.day.label}：慢请求 ${slowCounts[index]}`)}</title>
    </circle>
  `).join('')
  const labels = slowPoints.map((point, index) => {
    const shouldShow = index === 0 || index === slowPoints.length - 1 || index % labelStride === 0
    return shouldShow
      ? `<text x="${point.x.toFixed(1)}" y="${height - 12}" text-anchor="middle" class="axis-text">${escapeHtml(point.day.label)}</text>`
      : ''
  }).join('')

  return `
    <div class="monitor-chart-wrap">
      <svg class="monitor-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="失败慢请求趋势图">
        <line x1="${left}" y1="${baseline}" x2="${width - right}" y2="${baseline}" class="grid-line"></line>
        ${failedBars}
        <polyline points="${slowLine}" class="slow-line"></polyline>
        ${points}
        ${labels}
      </svg>
      <div class="monitor-legend">
        <span><i class="legend-dot red-dot"></i>失败 ${escapeHtml(numberText(recentFailed.length))}</span>
        <span><i class="legend-dot amber-dot"></i>慢请求样本 ${escapeHtml(numberText(slowRequests.length))}</span>
      </div>
    </div>
  `
}

function renderRecentRows(items, emptyMessage = '暂无记录') {
  if (!items.length) {
    return `<tr><td colspan="6" class="empty-cell">${escapeHtml(emptyMessage)}</td></tr>`
  }

  return items.slice(0, 10).map((item) => `
    <tr>
      <td>${escapeHtml(formatTime(item.completedAt))}</td>
      <td class="strong">${escapeHtml(compactName(item.topic, '-'))}</td>
      <td>${escapeHtml(compactName(item.speaker, '-'))}</td>
      <td>${escapeHtml(compactName(item.intent, '-'))}</td>
      <td>${escapeHtml(formatDuration(item.durationMs))}</td>
      <td class="preview">${escapeHtml(compactName(item.preview, '-'))}</td>
    </tr>
  `).join('')
}

function renderFailureRows(items) {
  if (!items.length) {
    return '<tr><td colspan="6" class="empty-cell">暂无失败记录</td></tr>'
  }

  return items.slice(0, 10).map((item) => `
    <tr>
      <td>${escapeHtml(formatTime(item.completedAt))}</td>
      <td class="strong">${escapeHtml(compactName(item.topic, '-'))}</td>
      <td>${escapeHtml(compactName(item.speaker, '-'))}</td>
      <td>${escapeHtml(compactName(item.intent, '-'))}</td>
      <td>${escapeHtml(compactName(item.result, '-'))}</td>
      <td class="preview">${escapeHtml(compactName(item.preview, '-'))}</td>
    </tr>
  `).join('')
}

function renderActiveRows(items) {
  if (!items.length) {
    return '<tr><td colspan="6" class="empty-cell">暂无处理中请求</td></tr>'
  }

  return items.slice(0, 10).map((item) => `
    <tr>
      <td>${statusBadge(compactName(item.stage, '-'), 'active')}</td>
      <td class="strong">${escapeHtml(compactName(item.topic, '-'))}</td>
      <td>${escapeHtml(compactName(item.speaker, '-'))}</td>
      <td>${escapeHtml(compactName(item.intent, '-'))}</td>
      <td>${escapeHtml(formatDuration(item.elapsedMs))}</td>
      <td class="preview">${escapeHtml(compactName(item.preview, '-'))}</td>
    </tr>
  `).join('')
}

function renderStageRows(items) {
  if (!items.length) {
    return '<tr><td colspan="5" class="empty-cell">暂无生命周期数据</td></tr>'
  }

  return items.slice(0, 8).map((item) => `
    <tr>
      <td class="strong">${escapeHtml(compactName(item.name))}</td>
      <td>${escapeHtml(numberText(itemQuestionCount(item)))}</td>
      <td>${escapeHtml(numberText(item.answeredCount))}</td>
      <td>${escapeHtml(numberText(item.activeCount))}</td>
      <td>${escapeHtml(numberText(item.failedCount))}</td>
    </tr>
  `).join('')
}

function renderRoomModalRows(roomName, recentCompleted) {
  const rows = recentCompleted
    .filter((item) => compactName(item.topic, '-') === roomName)
    .slice(0, 6)

  if (!rows.length) {
    return '<tr><td colspan="5" class="empty-cell">暂无该群最近完成样本</td></tr>'
  }

  return rows.map((item) => `
    <tr>
      <td>${escapeHtml(formatTime(item.completedAt))}</td>
      <td>${escapeHtml(compactName(item.speaker, '-'))}</td>
      <td>${escapeHtml(compactName(item.intent, '-'))}</td>
      <td>${escapeHtml(formatDuration(item.durationMs))}</td>
      <td class="preview">${escapeHtml(compactName(item.preview, '-'))}</td>
    </tr>
  `).join('')
}

function renderRoomModals(roomItems, recentCompleted) {
  return roomItems.slice(0, 6).map((item, index) => {
    const roomName = compactName(item.name)
    const completedCount = toNumber(item.answeredCount)
    const failedCount = toNumber(item.failedCount)
    const activeCount = toNumber(item.activeCount)
    const questionCount = itemQuestionCount(item)
    const successRate = completedCount + failedCount > 0 ? completedCount / (completedCount + failedCount) : 1

    return `
      <div class="modal" id="modal-room-${index}" role="dialog" aria-modal="true" aria-labelledby="modal-title-room-${index}">
        <div class="modal-backdrop" data-close-modal></div>
        <section class="modal-card">
          <div class="modal-head">
            <div>
              <h2 id="modal-title-room-${index}">${escapeHtml(roomName)}</h2>
              <p>历史累计处理状态和最近完成样本</p>
            </div>
            <button type="button" class="modal-close" data-close-modal aria-label="关闭">x</button>
          </div>
          <div class="modal-kpis">
            ${kpi('提问数', numberText(questionCount), '群内使用量', 'blue')}
            ${kpi('已解答', numberText(completedCount), `成功率 ${formatPercent(successRate)}`, 'green')}
            ${kpi('处理中', numberText(activeCount), '当前排队或运行中', 'amber')}
            ${kpi('失败', numberText(failedCount), `平均响应 ${formatDuration(item.averageDurationMs)}`, failedCount > 0 ? 'red' : 'green')}
          </div>
          <div class="table-wrap modal-table">
            <table>
              <thead>
                <tr>
                  <th>时间</th>
                  <th>成员</th>
                  <th>类型</th>
                  <th>耗时</th>
                  <th>问题预览</th>
                </tr>
              </thead>
              <tbody>${renderRoomModalRows(roomName, recentCompleted)}</tbody>
            </table>
          </div>
        </section>
      </div>
    `
  }).join('')
}

export function renderAnalyticsPage(snapshot = {}) {
  const generatedAt = formatTime(snapshot.generatedAt)
  const useCustomWindow = snapshot.trendMode === 'custom'
  const trendWindow = normalizeAnalyticsWindow({
    range: snapshot.trendDays,
    start: useCustomWindow ? snapshot.trendStartDate : '',
    end: useCustomWindow ? snapshot.trendEndDate : '',
  }, snapshot.generatedAt)
  const selectedTrendDays = trendWindow.trendDays
  const trendRangeLabel = analyticsWindowLabel(trendWindow)
  const compactTrendLabel = trendWindow.trendMode === 'custom' ? '自定义区间' : analyticsRangeLabel(selectedTrendDays)
  const trend = trendItems(snapshot, trendWindow)
  const roomItems = safeItems(snapshot.roomQuestionSummary)
  const speakerItems = safeItems(snapshot.speakerQuestionSummary)
  const intentItems = safeItems(snapshot.intentSummary)
  const complexityItems = safeItems(snapshot.complexitySummary)
  const chatTypeItems = safeItems(snapshot.chatTypeSummary)
  const stageItems = safeItems(snapshot.stageSummary)
  const recentCompleted = safeItems(snapshot.recentCompleted)
  const recentFailed = safeItems(snapshot.recentFailed)
  const slowRequests = safeItems(snapshot.slowRequests)
  const activeItems = safeItems(snapshot.active)
  const effectiveness = snapshot.effectiveness || {}
  const totalQuestionCount = toNumber(snapshot.totalQuestionCount ?? snapshot.completedCount)
  const rangeQuestionCount = sum(trend, (item) => toNumber(item.questionCount))
  const completedCount = toNumber(snapshot.completedCount)
  const answeredCount = toNumber(effectiveness.answeredCount ?? snapshot.answeredCount)
  const failedCount = toNumber(effectiveness.failedCount ?? snapshot.failedCount)
  const successRate = Number.isFinite(Number(effectiveness.successRate))
    ? Number(effectiveness.successRate)
    : completedCount > 0 ? answeredCount / completedCount : 1
  const rangeText = trendWindow.trendMode === 'custom'
    ? trendRangeLabel
    : trend.length ? `${trend[0].label} - ${trend.at(-1).label}` : trendRangeLabel
  const persistenceText = snapshot.persistence?.available ? 'SQLite 持久化' : '内存统计'
  const persistenceTone = snapshot.persistence?.available ? 'good' : 'warn'
  const avgHint = answeredCount > 0
    ? `P50 ${formatDuration(snapshot.p50DurationMs)} / P90 ${formatDuration(snapshot.p90DurationMs)}`
    : '暂无样本'

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="20">
  <title>AI 协作使用看板</title>
  <style>
    :root {
      color-scheme: light;
      --page: #eef5f8;
      --panel: #ffffff;
      --panel-soft: #f7fbfd;
      --ink: #182230;
      --muted: #667085;
      --line: #d3e0eb;
      --header: #0b1220;
      --blue: #1d8cf8;
      --green: #54d66b;
      --amber: #ffb020;
      --red: #f04438;
      --purple: #8b5cf6;
      --cyan: #11c5d9;
      --soft-blue: #e6f3ff;
      --soft-green: #e9fbef;
      --soft-amber: #fff6df;
      --soft-red: #fff0ee;
      --shadow: 0 1px 2px rgba(16, 24, 40, 0.07);
    }
    * { box-sizing: border-box; }
    html,
    body {
      height: 100%;
      overflow: hidden;
    }
    body {
      margin: 0;
      background: #d6e2ea;
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      font-size: 14px;
      letter-spacing: 0;
      display: grid;
      place-items: center;
    }
    .app {
      width: min(100vw, calc(100vh * 16 / 9));
      height: min(100vh, calc(100vw * 9 / 16));
      max-width: 1920px;
      max-height: 1080px;
      aspect-ratio: 16 / 9;
      display: grid;
      grid-template-rows: auto 1fr;
      overflow: hidden;
      background: var(--page);
      box-shadow: 0 18px 50px rgba(15, 23, 42, 0.18);
    }
    header {
      background: var(--header);
      color: #fff;
      border-bottom: 1px solid #0b1220;
    }
    .header-inner {
      width: 100%;
      padding: 16px 22px 12px;
    }
    .topline,
    .toolbar,
    .panel-head,
    .monitor-legend,
    .legend-row,
    .distribution-row {
      display: flex;
      align-items: center;
    }
    .topline,
    .toolbar,
    .panel-head {
      justify-content: space-between;
      gap: 14px;
    }
    h1,
    h2,
    h3,
    p {
      margin: 0;
    }
    h1 {
      font-size: 24px;
      line-height: 1.2;
      font-weight: 760;
    }
    h2 {
      font-size: 16px;
      line-height: 1.25;
      font-weight: 720;
    }
    h3 {
      color: var(--muted);
      font-size: 12px;
      line-height: 1.35;
      font-weight: 700;
    }
    .sub {
      margin-top: 6px;
      color: #cbd5e1;
      line-height: 1.45;
      font-size: 13px;
    }
    .header-actions,
    .tabs,
    .range {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
    }
    .header-actions {
      justify-content: flex-end;
      min-width: 360px;
    }
    .toolbar {
      margin-top: 12px;
      align-items: flex-start;
    }
    .range {
      justify-content: flex-end;
    }
    .badge,
    .chip,
    .tab-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 30px;
      padding: 0 11px;
      border-radius: 7px;
      font-size: 12px;
      font-weight: 680;
      white-space: nowrap;
    }
    .badge {
      background: #243041;
      color: #d7dee8;
    }
    .badge.good {
      background: rgba(84, 214, 107, 0.2);
      color: #c6ffd1;
    }
    .badge.warn {
      background: rgba(255, 176, 32, 0.23);
      color: #ffe2a3;
    }
    .badge.active {
      background: rgba(29, 140, 248, 0.25);
      color: #c8e7ff;
    }
    .tab-button,
    .chip {
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: #1d2938;
      color: #cbd5e1;
      cursor: pointer;
      text-decoration: none;
    }
    .tab-button.active,
    .chip.active {
      background: #fff;
      color: var(--header);
      border-color: #fff;
    }
    .date-range-form {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      min-height: 30px;
    }
    .date-field {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: #d7dee8;
      font-size: 12px;
      font-weight: 680;
      white-space: nowrap;
    }
    .date-input {
      width: 132px;
      height: 30px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 7px;
      background: #fff;
      color: var(--ink);
      font: inherit;
      font-size: 12px;
      padding: 0 8px;
    }
    .date-input:focus {
      outline: 2px solid rgba(84, 214, 107, 0.55);
      outline-offset: 1px;
    }
    .date-apply {
      height: 30px;
      border: 0;
      border-radius: 7px;
      background: var(--green);
      color: #092614;
      cursor: pointer;
      font: inherit;
      font-size: 12px;
      font-weight: 780;
      padding: 0 12px;
      white-space: nowrap;
    }
    .date-apply:hover {
      filter: brightness(1.04);
    }
    main {
      width: 100%;
      height: 100%;
      min-height: 0;
      padding: 14px 22px 18px;
      overflow: hidden;
    }
    .tab-panel {
      display: none;
      height: 100%;
      min-height: 0;
    }
    .tab-panel.active {
      display: grid;
      gap: 12px;
    }
    .overview-grid {
      grid-template-columns: minmax(0, 1.28fr) minmax(320px, 0.72fr);
      grid-template-rows: auto minmax(0, 1fr) minmax(0, 0.82fr);
    }
    .page-grid {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
    }
    .monitor-grid {
      grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
      grid-template-rows: minmax(0, 0.88fr) minmax(0, 1.12fr);
    }
    .kpis {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 10px;
    }
    .panel,
    .kpi {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 8px;
      box-shadow: var(--shadow);
    }
    .panel {
      min-height: 0;
      padding: 13px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .trend-panel {
      grid-row: 2 / 4;
    }
    .span-2 {
      grid-column: 1 / -1;
    }
    .kpi {
      min-height: 92px;
      padding: 13px;
      border-top: 3px solid var(--blue);
    }
    .kpi.green { border-top-color: var(--green); }
    .kpi.amber { border-top-color: var(--amber); }
    .kpi.red { border-top-color: var(--red); }
    .kpi.purple { border-top-color: var(--purple); }
    .kpi-label {
      color: var(--muted);
      font-size: 12px;
      line-height: 1.35;
    }
    .kpi-value {
      margin-top: 9px;
      font-size: 28px;
      line-height: 1;
      font-weight: 780;
    }
    .kpi-hint {
      margin-top: 9px;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.35;
    }
    .panel-note {
      color: var(--muted);
      font-size: 12px;
      line-height: 1.35;
      text-align: right;
    }
    .chart-body,
    .rank-list,
    .table-wrap,
    .distribution-list,
    .signal-list {
      min-height: 0;
    }
    .chart-body {
      flex: 1;
      display: grid;
      align-items: center;
    }
    .trend-chart,
    .monitor-chart,
    .donut-chart {
      display: block;
      width: 100%;
      height: 100%;
    }
    .grid-line {
      stroke: #dfe6ee;
      stroke-width: 1;
    }
    .axis-text {
      fill: #748094;
      font-size: 11px;
    }
    .trend-line {
      fill: none;
      stroke: var(--blue);
      stroke-width: 3.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .slow-line {
      fill: none;
      stroke: var(--amber);
      stroke-width: 3;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .line-point {
      fill: #fff;
      stroke: var(--blue);
      stroke-width: 3;
    }
    .slow-point {
      fill: #fff;
      stroke: var(--amber);
      stroke-width: 2.5;
    }
    .failure-bar {
      fill: rgba(240, 68, 56, 0.44);
    }
    .rank-list,
    .distribution-list,
    .signal-list {
      display: grid;
      gap: 8px;
      margin-top: 11px;
      overflow: auto;
      padding-right: 3px;
    }
    .rank-list {
      gap: 6px;
      margin-top: 10px;
    }
    .rank-row {
      width: 100%;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--panel-soft);
      min-height: 40px;
      padding: 6px 10px;
      display: grid;
      grid-template-columns: 28px minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      color: var(--ink);
      text-align: left;
    }
    button.rank-row {
      cursor: pointer;
      font: inherit;
    }
    button.rank-row:hover {
      border-color: #a8bed8;
      background: #f3f7fb;
    }
    .rank-index {
      width: 24px;
      height: 24px;
      border-radius: 7px;
      display: grid;
      place-items: center;
      background: #e7edf4;
      color: #445164;
      font-weight: 740;
      font-size: 12px;
    }
    .rank-main {
      min-width: 0;
      display: grid;
      gap: 5px;
    }
    .rank-name,
    .distribution-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 680;
    }
    .rank-value,
    .distribution-row strong {
      font-size: 17px;
      font-weight: 780;
    }
    .bar {
      display: block;
      width: 100%;
      height: 8px;
      overflow: hidden;
      border-radius: 999px;
      background: #e6edf4;
    }
    .bar span {
      display: block;
      height: 100%;
      background: var(--blue);
    }
    .bar.member span { background: var(--green); }
    .bar.amber span { background: var(--amber); }
    .bar.purple span { background: var(--purple); }
    .bar.room span { background: var(--blue); }
    .donut-wrap {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: 180px minmax(0, 1fr);
      gap: 16px;
      align-items: center;
    }
    .donut-number {
      fill: var(--ink);
      font-size: 24px;
      font-weight: 780;
    }
    .donut-label {
      fill: var(--muted);
      font-size: 12px;
      font-weight: 680;
    }
    .legend {
      display: grid;
      gap: 9px;
      min-width: 0;
    }
    .legend-row {
      justify-content: space-between;
      gap: 9px;
      color: var(--muted);
      font-size: 13px;
    }
    .legend-row span:nth-child(2) {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--ink);
      font-weight: 650;
    }
    .legend-dot {
      width: 9px;
      height: 9px;
      border-radius: 999px;
      display: inline-block;
      flex: 0 0 auto;
    }
    .red-dot { background: var(--red); }
    .amber-dot { background: var(--amber); }
    .distribution-row {
      justify-content: space-between;
      gap: 10px;
      padding: 8px 0;
      border-bottom: 1px solid #edf1f5;
    }
    .distribution-row .bar {
      width: min(280px, 44%);
      flex: 0 0 auto;
    }
    .signal-list {
      gap: 0;
      overflow: hidden;
    }
    .signal {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 10px;
      align-items: center;
      padding: 12px 0;
      border-bottom: 1px solid #edf1f5;
    }
    .signal:last-child {
      border-bottom: 0;
    }
    .signal-label {
      color: var(--muted);
      font-size: 12px;
      line-height: 1.35;
    }
    .signal-value {
      margin-top: 5px;
      font-size: 20px;
      line-height: 1;
      font-weight: 760;
    }
    .signal strong {
      font-size: 20px;
      line-height: 1;
    }
    .table-wrap {
      margin-top: 10px;
      overflow: auto;
      flex: 1;
      border: 1px solid var(--line);
      border-radius: 8px;
    }
    table {
      width: 100%;
      min-width: 760px;
      border-collapse: collapse;
      background: #fff;
    }
    th,
    td {
      padding: 10px 9px;
      border-bottom: 1px solid #edf1f5;
      text-align: left;
      vertical-align: middle;
      white-space: nowrap;
    }
    th {
      position: sticky;
      top: 0;
      z-index: 1;
      background: #f8fafc;
      color: var(--muted);
      font-size: 12px;
      font-weight: 720;
    }
    td {
      font-size: 13px;
    }
    .strong {
      font-weight: 700;
      color: var(--ink);
    }
    .preview {
      max-width: 360px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .empty,
    .empty-cell {
      color: var(--muted);
      text-align: center;
      font-size: 13px;
    }
    .empty {
      padding: 28px 8px;
      border: 1px dashed var(--line);
      border-radius: 8px;
      background: var(--panel-soft);
    }
    .empty-cell {
      padding: 28px 8px;
    }
    .heatmap {
      margin-top: 12px;
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(124px, 1.2fr) repeat(7, minmax(42px, 1fr));
      grid-auto-rows: minmax(34px, 1fr);
      gap: 7px;
      overflow: auto;
      align-items: stretch;
    }
    .heat-label,
    .heat-head,
    .heat-cell {
      min-width: 0;
      display: grid;
      place-items: center;
      border-radius: 7px;
      font-size: 12px;
      font-weight: 680;
    }
    .heat-label {
      justify-content: start;
      color: var(--ink);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .heat-head {
      color: var(--muted);
      background: #f5f7fa;
    }
    .heat-cell {
      color: #0d3d21;
      border: 1px solid rgba(84, 214, 107, 0.18);
    }
    .monitor-chart-wrap {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-rows: minmax(0, 1fr) auto;
      gap: 6px;
    }
    .monitor-legend {
      justify-content: flex-end;
      gap: 12px;
      color: var(--muted);
      font-size: 12px;
    }
    .modal {
      position: fixed;
      inset: 0;
      z-index: 20;
      display: none;
      place-items: center;
      padding: 24px;
    }
    .modal.open {
      display: grid;
    }
    .modal-backdrop {
      position: absolute;
      inset: 0;
      background: rgba(16, 24, 40, 0.48);
    }
    .modal-card {
      position: relative;
      width: min(980px, 92vw);
      max-height: min(720px, 86vh);
      overflow: hidden;
      display: grid;
      grid-template-rows: auto auto minmax(0, 1fr);
      gap: 12px;
      background: #fff;
      border-radius: 8px;
      border: 1px solid var(--line);
      box-shadow: 0 24px 80px rgba(16, 24, 40, 0.32);
      padding: 18px;
    }
    .modal-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }
    .modal-head p {
      margin-top: 6px;
      color: var(--muted);
      font-size: 13px;
    }
    .modal-close {
      width: 34px;
      height: 34px;
      border: 1px solid var(--line);
      border-radius: 7px;
      background: #fff;
      color: var(--ink);
      cursor: pointer;
      font-size: 17px;
      font-weight: 760;
    }
    .modal-kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    .modal-kpis .kpi {
      min-height: 84px;
    }
    .modal-table {
      margin-top: 0;
    }
    @media (max-width: 980px) {
      .kpis {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
      .header-actions {
        min-width: 0;
      }
      .topline,
      .toolbar {
        align-items: flex-start;
      }
    }
    @media (max-width: 760px) {
      .overview-grid,
      .page-grid,
      .monitor-grid {
        grid-template-columns: 1fr;
        grid-template-rows: auto;
      }
      .trend-panel,
      .span-2 {
        grid-column: auto;
        grid-row: auto;
      }
      .panel {
        min-height: 240px;
      }
      .donut-wrap,
      .modal-kpis {
        grid-template-columns: 1fr 1fr;
      }
    }
  </style>
</head>
<body>
  <div class="app">
    <header>
      <div class="header-inner">
        <div class="topline">
          <div>
            <h1>AI 协作使用看板</h1>
            <div class="sub">更新时间：${escapeHtml(generatedAt)}，进程运行 ${escapeHtml(formatDuration(snapshot.uptimeMs))}</div>
          </div>
          <div class="header-actions">
            ${statusBadge(persistenceText, persistenceTone)}
            ${statusBadge(activeItems.length > 0 ? `处理中 ${activeItems.length}` : '运行正常', activeItems.length > 0 ? 'active' : 'good')}
          </div>
        </div>
        <div class="toolbar">
          <nav class="tabs" aria-label="分析页面">
            <button type="button" class="tab-button active" data-tab="overview">总览</button>
            <button type="button" class="tab-button" data-tab="groups">群详情</button>
            <button type="button" class="tab-button" data-tab="members">成员使用</button>
            <button type="button" class="tab-button" data-tab="types">问题类型</button>
            <button type="button" class="tab-button" data-tab="monitor">弱监控</button>
          </nav>
          <div class="range" aria-label="统计口径">
            ${renderRangeLinks(selectedTrendDays, trendWindow.trendMode)}
            ${trendWindow.trendMode === 'custom' ? '<span class="chip active">自定义</span>' : ''}
            <span class="chip">累计指标含历史</span>
            <span class="chip">${escapeHtml(rangeText)}</span>
            ${renderDateRangeForm(trendWindow)}
          </div>
        </div>
      </div>
    </header>
    <main>
      <section class="tab-panel active overview-grid" data-panel="overview">
        <div class="kpis">
          ${kpi('历史累计提问', numberText(totalQuestionCount), `${compactTrendLabel}趋势 ${numberText(rangeQuestionCount)}`, 'blue')}
          ${kpi(`${compactTrendLabel}提问`, numberText(rangeQuestionCount), `覆盖 ${numberText(snapshot.roomCount ?? roomItems.length)} 个群/会话`, 'green')}
          ${kpi('历史覆盖群数', numberText(snapshot.roomCount ?? roomItems.length), `群横向对比 ${numberText(roomItems.length)} 条`, 'blue')}
          ${kpi('历史活跃成员', numberText(snapshot.speakerCount ?? speakerItems.length), `成员使用记录 ${numberText(speakerItems.length)} 条`, 'purple')}
          ${kpi('历史成功率', formatPercent(successRate), `完成 ${numberText(completedCount)} / 失败 ${numberText(failedCount)}`, successRate >= 0.9 ? 'green' : 'amber')}
          ${kpi('历史平均响应', formatDuration(snapshot.averageDurationMs), avgHint, 'amber')}
        </div>
        <section class="panel trend-panel">
          <div class="panel-head">
            <h2>${escapeHtml(compactTrendLabel)}群提问趋势</h2>
            <div class="panel-note">提问次数、失败波动和日粒度变化</div>
          </div>
          <div class="chart-body">${renderTrendChart(trend)}</div>
        </section>
        <section class="panel">
          <div class="panel-head">
            <h2>群使用横向对比</h2>
            <div class="panel-note">历史累计，按提问量排序</div>
          </div>
          <div class="rank-list">${renderRoomRank(roomItems)}</div>
        </section>
        <section class="panel">
          <div class="panel-head">
            <h2>问题类型分布</h2>
            <div class="panel-note">最近完成样本归类</div>
          </div>
          ${renderDonutChart(intentItems)}
        </section>
      </section>

      <section class="tab-panel page-grid" data-panel="groups">
        <section class="panel">
          <div class="panel-head">
            <h2>群使用横向对比</h2>
            <div class="panel-note">历史累计，按提问量排序</div>
          </div>
          <div class="rank-list">${renderRoomRank(roomItems)}</div>
        </section>
        <section class="panel">
          <div class="panel-head">
            <h2>${escapeHtml(compactTrendLabel)}群提问热力</h2>
            <div class="panel-note">按群和日期拆分</div>
          </div>
          ${renderHeatmap(trend, roomItems)}
        </section>
        <section class="panel span-2">
          <div class="panel-head">
            <h2>群详情汇总</h2>
            <div class="panel-note">提问、解答、处理中和失败状态</div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>排名</th>
                  <th>群/会话</th>
                  <th>提问数</th>
                  <th>已解答</th>
                  <th>处理中</th>
                  <th>失败</th>
                  <th>使用占比</th>
                </tr>
              </thead>
              <tbody>${renderRoomTable(roomItems)}</tbody>
            </table>
          </div>
        </section>
      </section>

      <section class="tab-panel page-grid" data-panel="members">
        <section class="panel">
          <div class="panel-head">
            <h2>成员使用情况</h2>
            <div class="panel-note">历史累计使用覆盖，不作为个人绩效评价</div>
          </div>
          <div class="rank-list">${renderMemberRank(speakerItems)}</div>
        </section>
        <section class="panel">
          <div class="panel-head">
            <h2>团队提效信号</h2>
            <div class="panel-note">弱指标，仅看整体趋势</div>
          </div>
          <div class="signal-list">
            <div class="signal">
              <div>
                <div class="signal-label">已解答问题</div>
                <div class="signal-value">${escapeHtml(numberText(answeredCount))}</div>
              </div>
              <strong>${escapeHtml(formatPercent(successRate))}</strong>
            </div>
            <div class="signal">
              <div>
                <div class="signal-label">近 24 小时解答</div>
                <div class="signal-value">${escapeHtml(numberText(effectiveness.lastDayAnsweredCount ?? snapshot.lastDayAnsweredCount))}</div>
              </div>
              <strong>${escapeHtml(numberText(effectiveness.lastHourAnsweredCount ?? snapshot.lastHourAnsweredCount))}/h</strong>
            </div>
            <div class="signal">
              <div>
                <div class="signal-label">复杂任务占比</div>
                <div class="signal-value">${escapeHtml(formatPercent(effectiveness.complexShare || 0))}</div>
              </div>
              <strong>${escapeHtml(numberText(effectiveness.complexAnsweredCount || 0))}</strong>
            </div>
            <div class="signal">
              <div>
                <div class="signal-label">P90 响应</div>
                <div class="signal-value">${escapeHtml(formatDuration(effectiveness.p90DurationMs ?? snapshot.p90DurationMs))}</div>
              </div>
              <strong>${escapeHtml(formatDuration(effectiveness.averageDurationMs ?? snapshot.averageDurationMs))}</strong>
            </div>
          </div>
        </section>
        <section class="panel span-2">
          <div class="panel-head">
            <h2>成员明细</h2>
            <div class="panel-note">提问数、解答状态和平均响应</div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>排名</th>
                  <th>成员</th>
                  <th>提问数</th>
                  <th>已解答</th>
                  <th>处理中</th>
                  <th>平均响应</th>
                  <th>使用占比</th>
                </tr>
              </thead>
              <tbody>${renderMemberTable(speakerItems)}</tbody>
            </table>
          </div>
        </section>
      </section>

      <section class="tab-panel page-grid" data-panel="types">
        <section class="panel">
          <div class="panel-head">
            <h2>问题类型分布</h2>
            <div class="panel-note">最近完成样本，意图维度</div>
          </div>
          ${renderDonutChart(intentItems)}
        </section>
        <section class="panel">
          <div class="panel-head">
            <h2>任务复杂度</h2>
            <div class="panel-note">普通问题和复杂任务占比</div>
          </div>
          <div class="distribution-list">${renderDistributionBars(complexityItems, 'purple')}</div>
        </section>
        <section class="panel">
          <div class="panel-head">
            <h2>会话类型</h2>
            <div class="panel-note">群聊和私聊来源</div>
          </div>
          <div class="distribution-list">${renderDistributionBars(chatTypeItems, 'amber')}</div>
        </section>
        <section class="panel">
          <div class="panel-head">
            <h2>分类明细</h2>
            <div class="panel-note">失败率和耗时定位</div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>维度</th>
                  <th>名称</th>
                  <th>完成数</th>
                  <th>已解答</th>
                  <th>失败</th>
                  <th>失败率</th>
                  <th>平均耗时</th>
                  <th>P90</th>
                </tr>
              </thead>
              <tbody>
                ${renderSummaryTable('意图', intentItems)}
                ${renderSummaryTable('复杂度', complexityItems)}
                ${renderSummaryTable('聊天类型', chatTypeItems)}
              </tbody>
            </table>
          </div>
        </section>
      </section>

      <section class="tab-panel monitor-grid" data-panel="monitor">
        <section class="panel">
          <div class="panel-head">
            <h2>弱监控</h2>
            <div class="panel-note">失败、慢请求样本和处理中状态</div>
          </div>
          ${renderMonitorChart(trend, slowRequests, recentFailed)}
        </section>
        <section class="panel">
          <div class="panel-head">
            <h2>生命周期</h2>
            <div class="panel-note">当前阶段分布</div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>阶段</th>
                  <th>提问数</th>
                  <th>已解答</th>
                  <th>处理中</th>
                  <th>失败</th>
                </tr>
              </thead>
              <tbody>${renderStageRows(stageItems)}</tbody>
            </table>
          </div>
        </section>
        <section class="panel">
          <div class="panel-head">
            <h2>处理中请求</h2>
            <div class="panel-note">长任务进度和当前卡点</div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>阶段</th>
                  <th>会话</th>
                  <th>成员</th>
                  <th>类型</th>
                  <th>耗时</th>
                  <th>问题预览</th>
                </tr>
              </thead>
              <tbody>${renderActiveRows(activeItems)}</tbody>
            </table>
          </div>
        </section>
        <section class="panel">
          <div class="panel-head">
            <h2>最近失败与慢请求样本</h2>
            <div class="panel-note">仅展示短预览</div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>时间</th>
                  <th>会话</th>
                  <th>成员</th>
                  <th>类型</th>
                  <th>原因/耗时</th>
                  <th>问题预览</th>
                </tr>
              </thead>
              <tbody>
                ${renderFailureRows(recentFailed)}
                ${renderRecentRows(slowRequests, '暂无慢请求样本')}
              </tbody>
            </table>
          </div>
        </section>
      </section>
    </main>
  </div>
  ${renderRoomModals(roomItems, recentCompleted)}
  <script>
    (() => {
      const storageKey = 'wechatbot.analytics.tab'
      const buttons = [...document.querySelectorAll('[data-tab]')]
      const panels = [...document.querySelectorAll('[data-panel]')]
      const setTab = (name) => {
        const target = panels.some((panel) => panel.dataset.panel === name) ? name : 'overview'
        for (const button of buttons) button.classList.toggle('active', button.dataset.tab === target)
        for (const panel of panels) panel.classList.toggle('active', panel.dataset.panel === target)
        try { window.sessionStorage.setItem(storageKey, target) } catch {}
      }

      for (const button of buttons) {
        button.addEventListener('click', () => setTab(button.dataset.tab))
      }

      const dateForm = document.querySelector('.date-range-form')
      const dateStart = dateForm?.querySelector('input[name="start"]')
      const dateEnd = dateForm?.querySelector('input[name="end"]')
      const parseInputDate = (value) => {
        const date = new Date(value + 'T00:00:00')
        return Number.isFinite(date.getTime()) ? date : null
      }
      const clearDateValidity = () => {
        if (!dateStart || !dateEnd) return
        dateStart.setCustomValidity('')
        dateEnd.setCustomValidity('')
      }

      dateStart?.addEventListener('change', clearDateValidity)
      dateEnd?.addEventListener('change', clearDateValidity)
      dateForm?.addEventListener('submit', (event) => {
        clearDateValidity()
        const startDate = parseInputDate(dateStart?.value || '')
        const endDate = parseInputDate(dateEnd?.value || '')
        if (!startDate || !endDate) return

        const days = Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1
        if (days < 1) {
          dateEnd.setCustomValidity('结束日期不能早于开始日期')
        } else if (days > 30) {
          dateEnd.setCustomValidity('日期范围最多 30 天')
        }

        if (!dateForm.checkValidity()) {
          event.preventDefault()
          dateEnd.reportValidity()
        }
      })
      clearDateValidity()

      try {
        setTab(window.sessionStorage.getItem(storageKey) || 'overview')
      } catch {
        setTab('overview')
      }

      const closeModal = () => {
        for (const modal of document.querySelectorAll('.modal.open')) modal.classList.remove('open')
      }

      for (const trigger of document.querySelectorAll('[data-modal]')) {
        trigger.addEventListener('click', () => {
          const modal = document.getElementById('modal-' + trigger.dataset.modal)
          if (modal) modal.classList.add('open')
        })
      }

      for (const close of document.querySelectorAll('[data-close-modal]')) {
        close.addEventListener('click', closeModal)
      }

      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeModal()
      })
    })()
  </script>
</body>
</html>`
}
