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
    lastHourAnsweredCount: 2,
    lastDayAnsweredCount: 3,
    active: [],
    speakerQuestionSummary: [
      {
        name: '杨进',
        questionCount: 5,
        answeredCount: 3,
        activeCount: 1,
        failedCount: 1,
        averageDurationMs: 42_000,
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
  })

  assert.match(html, /机器人运行分析/)
  assert.match(html, /历史提问/)
  assert.match(html, /提问统计/)
  assert.match(html, /已解答问题/)
  assert.match(html, /42s/)
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/)
})
