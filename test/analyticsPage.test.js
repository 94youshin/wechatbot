import assert from 'node:assert/strict'
import test from 'node:test'

import { renderAnalyticsPage } from '../src/analyticsPage.js'

test('renders analytics page with answered count and average duration', () => {
  const html = renderAnalyticsPage({
    generatedAt: 1_000,
    uptimeMs: 60_000,
    activeCount: 1,
    totalQuestionCount: 5,
    answeredCount: 3,
    failedCount: 0,
    completedCount: 3,
    trendDays: 14,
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
    dailyQuestionTrend: [
      { date: '2026-07-25', label: '07-25', questionCount: 1, answeredCount: 1, failedCount: 0, activeCount: 0, rooms: [{ name: '研发一群', questionCount: 1 }] },
      { date: '2026-07-26', label: '07-26', questionCount: 0, answeredCount: 0, failedCount: 0, activeCount: 0, rooms: [] },
      { date: '2026-07-27', label: '07-27', questionCount: 1, answeredCount: 1, failedCount: 0, activeCount: 0, rooms: [{ name: '研发一群', questionCount: 1 }] },
      { date: '2026-07-28', label: '07-28', questionCount: 0, answeredCount: 0, failedCount: 0, activeCount: 0, rooms: [] },
      { date: '2026-07-29', label: '07-29', questionCount: 2, answeredCount: 2, failedCount: 0, activeCount: 0, rooms: [{ name: '研发一群', questionCount: 2 }] },
      { date: '2026-07-30', label: '07-30', questionCount: 0, answeredCount: 0, failedCount: 0, activeCount: 0, rooms: [] },
      { date: '2026-07-31', label: '07-31', questionCount: 1, answeredCount: 0, failedCount: 0, activeCount: 1, rooms: [{ name: '研发二群', questionCount: 1 }] },
    ],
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
  assert.match(html, /href="\?range=14d"/)
  assert.match(html, /href="\?range=30d"/)
  assert.match(html, /chip active" href="\?range=14d"/)
  assert.match(html, /近 14 天提问/)
  assert.match(html, /近 14 天群提问趋势/)
  assert.match(html, /近七天群提问趋势图/)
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
