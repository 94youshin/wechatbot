import assert from 'node:assert/strict'
import test from 'node:test'

import { renderAnalyticsPage } from '../src/analyticsPage.js'

const customTrendDates = [
  '2026-07-20',
  '2026-07-21',
  '2026-07-22',
  '2026-07-23',
  '2026-07-24',
  '2026-07-25',
  '2026-07-26',
  '2026-07-27',
  '2026-07-28',
  '2026-07-29',
  '2026-07-30',
  '2026-07-31',
  '2026-08-01',
]

function customTrendFixture() {
  return customTrendDates.map((date, index) => ({
    date,
    label: date.slice(5),
    questionCount: index % 4 === 0 ? 2 : index % 3 === 0 ? 1 : 0,
    answeredCount: index % 4 === 0 ? 2 : index % 3 === 0 ? 1 : 0,
    failedCount: index === 11 ? 1 : 0,
    activeCount: index === 12 ? 1 : 0,
    rooms: index % 4 === 0 ? [{ name: '研发一群', questionCount: 2 }] : [],
  }))
}

test('renders analytics page with answered count and average duration', () => {
  const html = renderAnalyticsPage({
    generatedAt: 1_000,
    uptimeMs: 60_000,
    activeCount: 1,
    totalQuestionCount: 5,
    answeredCount: 3,
    failedCount: 0,
    completedCount: 3,
    trendDays: 13,
    trendMode: 'custom',
    trendStartDate: '2026-07-20',
    trendEndDate: '2026-08-01',
    averageDurationMs: 42_000,
    minDurationMs: 10_000,
    maxDurationMs: 90_000,
    p50DurationMs: 32_000,
    p90DurationMs: 90_000,
    lastHourAnsweredCount: 2,
    lastDayAnsweredCount: 3,
    roomCount: 2,
    speakerCount: 2,
    effectiveness: {
      successRate: 1,
      answeredCount: 3,
      failedCount: 0,
      completedCount: 3,
      lastHourAnsweredCount: 2,
      lastDayAnsweredCount: 3,
      complexAnsweredCount: 1,
      complexShare: 1 / 3,
      averageDurationMs: 42_000,
      p50DurationMs: 32_000,
      p90DurationMs: 90_000,
    },
    active: [],
    roomQuestionSummary: [
      {
        name: '研发一群',
        questionCount: 4,
        answeredCount: 3,
        activeCount: 1,
        failedCount: 0,
        averageDurationMs: 42_000,
      },
      {
        name: '研发二群',
        questionCount: 1,
        answeredCount: 1,
        activeCount: 0,
        failedCount: 0,
        averageDurationMs: 18_000,
      },
      {
        name: '危险<script>alert(2)</script>',
        questionCount: 1,
        answeredCount: 0,
        activeCount: 0,
        failedCount: 1,
        averageDurationMs: 0,
      },
    ],
    speakerQuestionSummary: [
      {
        name: '杨进',
        questionCount: 5,
        answeredCount: 3,
        activeCount: 1,
        failedCount: 1,
        averageDurationMs: 42_000,
      },
      {
        name: '李四',
        questionCount: 1,
        answeredCount: 1,
        activeCount: 0,
        failedCount: 0,
        averageDurationMs: 18_000,
      },
      {
        name: '<img src=x onerror=alert(3)>',
        questionCount: 1,
        answeredCount: 0,
        activeCount: 0,
        failedCount: 1,
        averageDurationMs: 0,
      },
    ],
    stageSummary: [
      {
        name: 'done',
        questionCount: 3,
        answeredCount: 3,
        activeCount: 0,
        failedCount: 0,
        averageDurationMs: 42_000,
      },
    ],
    recentCompleted: [
      {
        completedAt: 1_000,
        chatType: 'room',
        topic: '研发群',
        speaker: '杨进',
        durationMs: 42_000,
        status: 'completed',
        preview: '<script>alert(1)</script>',
      },
    ],
    recentFailed: [
      {
        completedAt: 1_000,
        chatType: 'room',
        topic: '研发群',
        speaker: '杨进',
        durationMs: 90_000,
        status: 'failed',
        result: '<svg onload=alert(5)>',
        preview: '失败样本',
      },
    ],
    slowRequests: [
      {
        completedAt: 1_000,
        chatType: 'room',
        topic: '研发群',
        speaker: '杨进',
        durationMs: 90_000,
        status: 'completed',
        preview: '<script>alert(1)</script>',
      },
    ],
    dailyQuestionTrend: customTrendFixture(),
    intentSummary: [
      {
        name: 'engineering',
        answeredCount: 2,
        failedCount: 0,
        failureRate: 0,
        averageDurationMs: 42_000,
        p50DurationMs: 32_000,
        p90DurationMs: 90_000,
        completedCount: 2,
      },
      {
        name: '<b>engineering</b>',
        answeredCount: 0,
        failedCount: 1,
        failureRate: 1,
        averageDurationMs: 0,
        p50DurationMs: 0,
        p90DurationMs: 0,
        completedCount: 1,
      },
    ],
  })

  assert.match(html, /AI 协作使用看板/)
  assert.match(html, /aspect-ratio: 16 \/ 9/)
  assert.match(html, /data-tab="overview"/)
  assert.match(html, /data-tab="groups"/)
  assert.match(html, /data-tab="members"/)
  assert.match(html, /data-tab="types"/)
  assert.match(html, /data-tab="monitor"/)
  assert.match(html, /href="\?range=7d"/)
  assert.match(html, /href="\?range=15d"/)
  assert.match(html, /href="\?range=30d"/)
  assert.doesNotMatch(html, /href="\?range=14d"/)
  assert.match(html, /<form class="date-range-form" method="get"/)
  assert.match(html, /type="date" name="start" value="2026-07-20"/)
  assert.match(html, /type="date" name="end" value="2026-08-01"/)
  assert.match(html, /<button class="date-apply" type="submit">应用<\/button>/)
  assert.match(html, /chip active">自定义<\/span>/)
  assert.match(html, /2026-07-20 至 2026-08-01/)
  assert.match(html, /群提问趋势图/)
  assert.match(html, /repeat\(13, minmax\(42px, 1fr\)\)/)
  assert.match(html, /--green: #54d66b/)
  assert.match(html, /问题类型分布/)
  assert.match(html, /data-modal="room-0"/)
  assert.match(html, /历史累计提问/)
  assert.match(html, /群使用横向对比/)
  assert.match(html, /成员使用情况/)
  assert.match(html, /弱监控/)
  assert.match(html, /研发一群/)
  assert.match(html, /研发二群/)
  assert.match(html, /覆盖群数/)
  assert.match(html, /活跃成员/)
  assert.match(html, /42s/)
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(html, /危险&lt;script&gt;alert\(2\)&lt;\/script&gt;/)
  assert.match(html, /&lt;img src=x onerror=alert\(3\)&gt;/)
  assert.match(html, /&lt;b&gt;engineering&lt;\/b&gt;/)
  assert.match(html, /&lt;svg onload=alert\(5\)&gt;/)
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/)
  assert.doesNotMatch(html, /<script>alert\(2\)<\/script>/)
  assert.doesNotMatch(html, /<img src=x onerror=alert\(3\)>/)
  assert.doesNotMatch(html, /<b>engineering<\/b>/)
  assert.doesNotMatch(html, /<svg onload=alert\(5\)>/)
})

test('renders preset trend dates without switching the range control to custom', () => {
  const html = renderAnalyticsPage({
    generatedAt: Date.UTC(2026, 7, 1, 4, 0, 0),
    uptimeMs: 60_000,
    activeCount: 0,
    totalQuestionCount: 0,
    answeredCount: 0,
    failedCount: 0,
    completedCount: 0,
    trendMode: 'preset',
    trendDays: 15,
    trendStartDate: '2026-07-18',
    trendEndDate: '2026-08-01',
    roomQuestionSummary: [],
    speakerQuestionSummary: [],
    stageSummary: [],
    recentCompleted: [],
    recentFailed: [],
    slowRequests: [],
    active: [],
    dailyQuestionTrend: [],
    intentSummary: [],
    complexitySummary: [],
    chatTypeSummary: [],
  })

  assert.match(html, /chip active" href="\?range=15d"/)
  assert.doesNotMatch(html, /chip active">自定义<\/span>/)
  assert.match(html, /type="date" name="start" value="2026-07-18"/)
  assert.match(html, /type="date" name="end" value="2026-08-01"/)
  assert.doesNotMatch(html, /dateEnd\.min =/)
  assert.doesNotMatch(html, /dateEnd\.max =/)
  assert.doesNotMatch(html, /dateStart\.min =/)
  assert.doesNotMatch(html, /dateStart\.max =/)
  assert.match(html, /近 15 天提问/)
})
