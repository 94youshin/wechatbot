import assert from 'node:assert/strict'
import test from 'node:test'

import { createRequestTracker, formatDuration } from '../src/requestTracker.js'

test('tracks one active Hermes request across local correlation id and delivery id', () => {
  let currentTime = 1_000
  const tracker = createRequestTracker({ now: () => currentTime, previewChars: 12 })

  tracker.register('local-1', {
    chatType: 'private',
    topic: '私聊:杨进',
    speaker: '杨进',
    commandText: '查看 tapd mcp api，查询 bug 列表时是否可以指定视图',
  })

  currentTime += 2_000
  tracker.link('local-1', '1784011418814')

  const active = tracker.listActive()

  assert.equal(active.length, 1)
  assert.equal(active[0].id, '1784011418814')
  assert.equal(active[0].status, 'accepted')
  assert.equal(active[0].stage, 'accepted')
  assert.equal(active[0].elapsedMs, 2_000)
  assert.equal(active[0].preview, '查看 tapd m...')
})

test('records Hermes progress without completing the active request', () => {
  let currentTime = 10_000
  const tracker = createRequestTracker({ now: () => currentTime })

  tracker.register('local-2', {
    chatType: 'room',
    topic: 'YBT-项目研发沟通',
    speaker: '陈平',
    commandText: '查一下代码并写 SQL',
  })
  tracker.link('local-2', '1784012436739')

  currentTime += 65_000
  const progress = tracker.progress('1784012436739', 'Working — 2 min — iteration 6/60, read_file')

  assert.equal(progress.status, 'progress')
  assert.equal(progress.stage, 'running')
  assert.equal(progress.progressCount, 1)
  assert.match(tracker.formatActive(), /Hermes Active/)
  assert.match(tracker.formatActive(), /YBT-项目研发沟通/)
  assert.match(tracker.formatActive(), /1m05s/)
  assert.equal(tracker.listActive().length, 1)
})

test('complete removes a Hermes request and returns a completion summary', () => {
  let currentTime = 0
  const tracker = createRequestTracker({ now: () => currentTime })

  tracker.register('local-3', {
    chatType: 'private',
    topic: '私聊:杨进',
    speaker: '杨进',
    commandText: '你好',
  })
  tracker.link('local-3', '1784019999999')

  currentTime = 125_000
  const done = tracker.complete('1784019999999', 'text')

  assert.equal(done.id, '1784019999999')
  assert.equal(done.stage, 'done')
  assert.equal(done.durationMs, 125_000)
  assert.match(tracker.formatCompletion(done), /Hermes Done/)
  assert.match(tracker.formatCompletion(done), /2m05s/)
  assert.equal(tracker.listActive().length, 0)
  assert.equal(tracker.formatActive(), '')
})

test('analytics snapshot counts answered requests and average duration', () => {
  let currentTime = 1_000
  const tracker = createRequestTracker({ now: () => currentTime })

  tracker.register('local-4', {
    chatType: 'room',
    topic: 'YBT-项目研发沟通',
    speaker: '李四',
    commandText: '定位一下接口超时',
  })
  currentTime = 31_000
  tracker.complete('local-4', 'text delivered')

  tracker.register('local-5', {
    chatType: 'private',
    topic: '私聊:杨进',
    speaker: '杨进',
    commandText: '总结一下这个文件',
  })
  currentTime = 91_000
  tracker.complete('local-5', 'text delivered')

  tracker.register('local-6', {
    chatType: 'room',
    topic: 'YBT-项目研发沟通',
    speaker: '王五',
    commandText: '查一下 bug',
  })
  currentTime = 101_000

  const snapshot = tracker.getAnalyticsSnapshot()

  assert.equal(snapshot.answeredCount, 2)
  assert.equal(snapshot.totalQuestionCount, 3)
  assert.equal(snapshot.completedCount, 2)
  assert.equal(snapshot.activeCount, 1)
  assert.equal(snapshot.averageDurationMs, 45_000)
  assert.equal(snapshot.minDurationMs, 30_000)
  assert.equal(snapshot.maxDurationMs, 60_000)
  assert.equal(snapshot.recentCompleted.length, 2)
  assert.equal(snapshot.active.length, 1)
  assert.equal(snapshot.recentCompleted[0].commandText, undefined)
  assert.equal(snapshot.active[0].commandText, undefined)
  assert.equal(snapshot.roomCount, 2)
  assert.equal(snapshot.speakerCount, 3)
  assert.ok(snapshot.roomQuestionSummary.some((item) => item.name === 'YBT-项目研发沟通' && item.questionCount === 2))
  assert.ok(snapshot.roomQuestionSummary.some((item) => item.name === '私聊:杨进' && item.questionCount === 1))
  assert.equal(snapshot.slowRequests[0].speaker, '杨进')
  assert.equal(snapshot.slowRequests[0].durationMs, 60_000)
  assert.equal(snapshot.effectiveness.successRate, 1)
  assert.equal(snapshot.effectiveness.lastDayAnsweredCount, 2)
  const yangjin = snapshot.speakerQuestionSummary.find((item) => item.name === '杨进')
  assert.equal(yangjin.questionCount, 1)
  assert.ok(snapshot.stageSummary.some((item) => item.name === 'received' && item.questionCount === 1))
})

test('analytics grouping names trim blank topic and speaker values', () => {
  let currentTime = 1_000
  const tracker = createRequestTracker({ now: () => currentTime })

  tracker.register('local-blank', {
    chatType: 'room',
    topic: '   ',
    speaker: '   ',
    commandText: '你好',
  })
  currentTime = 2_000
  tracker.complete('local-blank', 'text delivered')

  const snapshot = tracker.getAnalyticsSnapshot()

  assert.equal(snapshot.roomQuestionSummary[0].name, 'unknown')
  assert.equal(snapshot.speakerQuestionSummary[0].name, 'unknown')
})

test('analytics snapshot includes last seven day question trend', () => {
  let currentTime = Date.UTC(2026, 6, 31, 12, 0, 0)
  const tracker = createRequestTracker({ now: () => currentTime })

  currentTime = Date.UTC(2026, 6, 25, 10, 0, 0)
  tracker.register('day-1', {
    chatType: 'room',
    topic: '研发一群',
    speaker: '杨进',
    commandText: '查接口',
  })
  currentTime = Date.UTC(2026, 6, 25, 10, 1, 0)
  tracker.complete('day-1', 'done')

  currentTime = Date.UTC(2026, 6, 31, 9, 0, 0)
  tracker.register('day-7', {
    chatType: 'room',
    topic: '研发二群',
    speaker: '李四',
    commandText: '查需求',
  })
  currentTime = Date.UTC(2026, 6, 31, 9, 2, 0)
  tracker.fail('day-7', 'failed')

  currentTime = Date.UTC(2026, 6, 31, 12, 0, 0)
  const snapshot = tracker.getAnalyticsSnapshot()

  assert.equal(snapshot.dailyQuestionTrend.length, 7)
  assert.deepEqual(
    snapshot.dailyQuestionTrend.map((item) => item.date),
    ['2026-07-25', '2026-07-26', '2026-07-27', '2026-07-28', '2026-07-29', '2026-07-30', '2026-07-31']
  )
  assert.equal(snapshot.dailyQuestionTrend[0].questionCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[6].questionCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[6].failedCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[6].rooms[0].name, '研发二群')
})

test('analytics snapshot accepts a manual trend day range', () => {
  let currentTime = Date.UTC(2026, 6, 31, 12, 0, 0)
  const tracker = createRequestTracker({ now: () => currentTime })

  currentTime = Date.UTC(2026, 6, 17, 9, 0, 0)
  tracker.register('range-old', {
    chatType: 'room',
    topic: '研发一群',
    speaker: '杨进',
    commandText: '查一下旧问题',
  })
  currentTime = Date.UTC(2026, 6, 18, 9, 1, 0)
  tracker.complete('range-old', 'done')

  currentTime = Date.UTC(2026, 6, 31, 12, 0, 0)
  const snapshot = tracker.getAnalyticsSnapshot({ trendDays: 15 })

  assert.equal(snapshot.trendDays, 15)
  assert.equal(snapshot.trendMode, 'preset')
  assert.equal(snapshot.trendStartDate, '2026-07-17')
  assert.equal(snapshot.trendEndDate, '2026-07-31')
  assert.equal(snapshot.dailyQuestionTrend.length, 15)
  assert.equal(snapshot.dailyQuestionTrend[0].date, '2026-07-17')
  assert.equal(snapshot.dailyQuestionTrend[0].questionCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[14].date, '2026-07-31')
})

test('analytics snapshot accepts a custom trend date window', () => {
  let currentTime = Date.UTC(2026, 7, 1, 4, 0, 0)
  const tracker = createRequestTracker({ now: () => currentTime })

  currentTime = Date.UTC(2026, 6, 18, 4, 0, 0)
  tracker.register('custom-outside', {
    chatType: 'room',
    topic: '研发一群',
    speaker: '杨进',
    commandText: '窗口外的问题',
  })
  currentTime = Date.UTC(2026, 6, 18, 4, 1, 0)
  tracker.complete('custom-outside', 'done')

  currentTime = Date.UTC(2026, 6, 20, 4, 0, 0)
  tracker.register('custom-start', {
    chatType: 'room',
    topic: '研发二群',
    speaker: '李四',
    commandText: '窗口第一天的问题',
  })
  currentTime = Date.UTC(2026, 6, 20, 4, 2, 0)
  tracker.complete('custom-start', 'done')

  currentTime = Date.UTC(2026, 7, 1, 3, 0, 0)
  tracker.register('custom-end', {
    chatType: 'room',
    topic: '研发三群',
    speaker: '王五',
    commandText: '窗口最后一天的问题',
  })
  currentTime = Date.UTC(2026, 7, 1, 3, 1, 0)
  tracker.fail('custom-end', 'failed')

  currentTime = Date.UTC(2026, 7, 1, 4, 0, 0)
  const snapshot = tracker.getAnalyticsSnapshot({
    trendStartDate: '2026-07-20',
    trendEndDate: '2026-08-01',
  })

  assert.equal(snapshot.trendMode, 'custom')
  assert.equal(snapshot.trendDays, 13)
  assert.equal(snapshot.trendStartDate, '2026-07-20')
  assert.equal(snapshot.trendEndDate, '2026-08-01')
  assert.equal(snapshot.dailyQuestionTrend.length, 13)
  assert.equal(snapshot.dailyQuestionTrend[0].date, '2026-07-20')
  assert.equal(snapshot.dailyQuestionTrend[0].questionCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[0].rooms[0].name, '研发二群')
  assert.equal(snapshot.dailyQuestionTrend[12].date, '2026-08-01')
  assert.equal(snapshot.dailyQuestionTrend[12].questionCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[12].failedCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[12].rooms[0].name, '研发三群')
  assert.equal(snapshot.dailyQuestionTrend.some((item) => item.date === '2026-07-18'), false)
})

test('formatDuration is stable for console summaries', () => {
  assert.equal(formatDuration(900), '0s')
  assert.equal(formatDuration(12_400), '12s')
  assert.equal(formatDuration(65_000), '1m05s')
  assert.equal(formatDuration(3_725_000), '1h02m')
})
