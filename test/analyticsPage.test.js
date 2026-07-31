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
    recentFailed: [],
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
  })

  assert.match(html, /AI 协作驾驶舱/)
  assert.match(html, /历史提问/)
  assert.match(html, /群使用横向对比/)
  assert.match(html, /成员使用情况/)
  assert.match(html, /弱监控/)
  assert.match(html, /生命周期/)
  assert.match(html, /研发一群/)
  assert.match(html, /研发二群/)
  assert.match(html, /覆盖群数/)
  assert.match(html, /活跃成员/)
  assert.match(html, /42s/)
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/)
})
