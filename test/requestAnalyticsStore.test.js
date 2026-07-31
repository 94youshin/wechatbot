import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { createSqliteRequestAnalyticsStore } from '../src/requestAnalyticsStore.js'
import { createRequestTracker } from '../src/requestTracker.js'

const hasSqlite = spawnSync('sqlite3', ['--version'], { encoding: 'utf8' }).status === 0

test('sqlite analytics store persists completed request summaries', { skip: hasSqlite ? false : 'sqlite3 not available' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wechatbot-analytics-'))
  const dbPath = path.join(dir, 'analytics.sqlite')
  let currentTime = 1_000
  const store = createSqliteRequestAnalyticsStore({
    dbPath,
    sqliteCommand: 'sqlite3',
    logger: () => {},
  })

  const tracker = createRequestTracker({
    now: () => currentTime,
    previewChars: 20,
    store,
  })

  tracker.register('local-1', {
    chatType: 'room',
    topic: '研发群',
    speaker: '杨进',
    commandText: '结合代码和数据库定位这个报错，完整原文不应该入库',
  })
  tracker.update('local-1', {
    intent: 'engineering',
    complexity: 'complex',
    route: 'engineering',
  })
  tracker.markStage('local-1', 'routed', { eventType: 'routed', message: 'engineering' })
  tracker.markStage('local-1', 'queued', { eventType: 'queued', message: 'webhook' })
  tracker.link('local-1', 'delivery-1')

  currentTime = 46_000
  tracker.complete('delivery-1', 'text delivered')

  const reloadedTracker = createRequestTracker({
    now: () => currentTime,
    store: createSqliteRequestAnalyticsStore({
      dbPath,
      sqliteCommand: 'sqlite3',
      logger: () => {},
    }),
  })
  const snapshot = reloadedTracker.getAnalyticsSnapshot()

  assert.equal(snapshot.persistence.available, true)
  assert.equal(snapshot.totalQuestionCount, 1)
  assert.equal(snapshot.answeredCount, 1)
  assert.equal(snapshot.averageDurationMs, 45_000)
  assert.equal(snapshot.speakerQuestionSummary[0].name, '杨进')
  assert.equal(snapshot.speakerQuestionSummary[0].questionCount, 1)
  assert.equal(snapshot.intentSummary[0].name, 'engineering')
  assert.equal(snapshot.complexitySummary[0].name, 'complex')
  assert.equal(snapshot.recentCompleted[0].deliveryId, 'delivery-1')
  assert.equal(snapshot.recentCompleted[0].stage, 'done')
  assert.equal(snapshot.recentCompleted[0].commandText, undefined)
  assert.match(snapshot.recentCompleted[0].preview, /结合代码和数据库/)
  assert.doesNotMatch(snapshot.recentCompleted[0].preview, /完整原文不应该入库/)

  const events = spawnSync('sqlite3', [dbPath], {
    input: "SELECT group_concat(event_type, ',') FROM request_events ORDER BY id;\n",
    encoding: 'utf8',
  }).stdout.trim()
  assert.match(events, /register/)
  assert.match(events, /routed/)
  assert.match(events, /queued/)
  assert.match(events, /accepted/)
  assert.match(events, /done/)
})

test('sqlite management summaries use all persisted rows beyond history limit', { skip: hasSqlite ? false : 'sqlite3 not available' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wechatbot-analytics-'))
  const dbPath = path.join(dir, 'analytics.sqlite')
  let currentTime = 1_000
  const store = createSqliteRequestAnalyticsStore({
    dbPath,
    sqliteCommand: 'sqlite3',
    historyLimit: 1,
    logger: () => {},
  })

  const tracker = createRequestTracker({
    now: () => currentTime,
    previewChars: 20,
    store,
  })

  tracker.register('old-1', {
    chatType: 'room',
    topic: '研发一群',
    speaker: '杨进',
    commandText: '查一下 TAPD 需求状态',
  })
  tracker.update('old-1', {
    intent: 'engineering',
    complexity: 'complex',
    route: 'engineering',
  })
  currentTime = 11_000
  tracker.complete('old-1', 'text delivered')

  currentTime = 21_000
  tracker.register('new-1', {
    chatType: 'room',
    topic: '研发二群',
    speaker: '李四',
    commandText: '总结一下群消息',
  })
  tracker.update('new-1', {
    intent: 'summary',
    complexity: 'simple',
    route: 'simple',
  })
  currentTime = 41_000
  tracker.complete('new-1', 'text delivered')

  currentTime = 51_000
  const reloadedTracker = createRequestTracker({
    now: () => currentTime,
    store: createSqliteRequestAnalyticsStore({
      dbPath,
      sqliteCommand: 'sqlite3',
      historyLimit: 1,
      logger: () => {},
    }),
  })
  const snapshot = reloadedTracker.getAnalyticsSnapshot()

  assert.equal(snapshot.recentCompleted.length, 1)
  assert.equal(snapshot.totalQuestionCount, 2)
  assert.equal(snapshot.answeredCount, 2)
  assert.equal(snapshot.roomCount, 2)
  assert.equal(snapshot.speakerCount, 2)
  assert.ok(snapshot.roomQuestionSummary.some((item) => item.name === '研发一群' && item.questionCount === 1))
  assert.ok(snapshot.roomQuestionSummary.some((item) => item.name === '研发二群' && item.questionCount === 1))
  assert.equal(snapshot.effectiveness.answeredCount, 2)
  assert.equal(snapshot.effectiveness.lastDayAnsweredCount, 2)
})

test('sqlite daily question trend uses all persisted rows beyond history limit', { skip: hasSqlite ? false : 'sqlite3 not available' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wechatbot-analytics-'))
  const dbPath = path.join(dir, 'analytics.sqlite')
  let currentTime = Date.UTC(2026, 6, 31, 12, 0, 0)
  const store = createSqliteRequestAnalyticsStore({
    dbPath,
    sqliteCommand: 'sqlite3',
    historyLimit: 1,
    logger: () => {},
  })

  const tracker = createRequestTracker({
    now: () => currentTime,
    previewChars: 20,
    store,
  })

  currentTime = Date.UTC(2026, 6, 25, 10, 0, 0)
  tracker.register('trend-old', {
    chatType: 'room',
    topic: '研发一群',
    speaker: '杨进',
    commandText: '查一下接口错误',
  })
  currentTime = Date.UTC(2026, 6, 25, 10, 1, 0)
  tracker.complete('trend-old', 'text delivered')

  currentTime = Date.UTC(2026, 6, 31, 9, 0, 0)
  tracker.register('trend-new', {
    chatType: 'room',
    topic: '研发二群',
    speaker: '李四',
    commandText: '查一下需求状态',
  })
  currentTime = Date.UTC(2026, 6, 31, 9, 2, 0)
  tracker.fail('trend-new', 'failed')

  currentTime = new Date(2026, 6, 26, 23, 59, 0).getTime()
  tracker.register('trend-end-late', {
    chatType: 'room',
    topic: '研发三群',
    speaker: '王五',
    commandText: '结束日深夜的问题',
  })
  currentTime = new Date(2026, 6, 26, 23, 59, 30).getTime()
  tracker.complete('trend-end-late', 'text delivered')

  currentTime = new Date(2026, 6, 27, 0, 0, 0).getTime()
  tracker.register('trend-next-day', {
    chatType: 'room',
    topic: '研发四群',
    speaker: '赵六',
    commandText: '次日零点的问题',
  })
  currentTime = new Date(2026, 6, 27, 0, 1, 0).getTime()
  tracker.complete('trend-next-day', 'text delivered')

  currentTime = Date.UTC(2026, 6, 31, 12, 0, 0)
  const reloadedTracker = createRequestTracker({
    now: () => currentTime,
    store: createSqliteRequestAnalyticsStore({
      dbPath,
      sqliteCommand: 'sqlite3',
      historyLimit: 1,
      logger: () => {},
    }),
  })
  const snapshot = reloadedTracker.getAnalyticsSnapshot()

  assert.equal(snapshot.recentCompleted.length, 1)
  assert.equal(snapshot.dailyQuestionTrend.length, 7)
  assert.equal(snapshot.dailyQuestionTrend[0].date, '2026-07-25')
  assert.equal(snapshot.dailyQuestionTrend[0].questionCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[0].answeredCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[0].rooms[0].name, '研发一群')
  assert.equal(snapshot.dailyQuestionTrend[6].date, '2026-07-31')
  assert.equal(snapshot.dailyQuestionTrend[6].questionCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[6].failedCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[6].rooms[0].name, '研发二群')

  const halfMonthSnapshot = reloadedTracker.getAnalyticsSnapshot({ trendDays: 15 })
  assert.equal(halfMonthSnapshot.trendDays, 15)
  assert.equal(halfMonthSnapshot.trendMode, 'preset')
  assert.equal(halfMonthSnapshot.trendStartDate, '2026-07-17')
  assert.equal(halfMonthSnapshot.trendEndDate, '2026-07-31')
  assert.equal(halfMonthSnapshot.dailyQuestionTrend.length, 15)
  assert.equal(halfMonthSnapshot.dailyQuestionTrend[8].date, '2026-07-25')
  assert.equal(halfMonthSnapshot.dailyQuestionTrend[8].questionCount, 1)
  assert.equal(halfMonthSnapshot.dailyQuestionTrend[14].date, '2026-07-31')
  assert.equal(halfMonthSnapshot.dailyQuestionTrend[14].questionCount, 1)

  const customSnapshot = reloadedTracker.getAnalyticsSnapshot({
    trendStartDate: '2026-07-20',
    trendEndDate: '2026-07-26',
  })
  assert.equal(customSnapshot.trendMode, 'custom')
  assert.equal(customSnapshot.trendDays, 7)
  assert.equal(customSnapshot.trendStartDate, '2026-07-20')
  assert.equal(customSnapshot.trendEndDate, '2026-07-26')
  assert.equal(customSnapshot.dailyQuestionTrend.length, 7)
  assert.equal(customSnapshot.dailyQuestionTrend[0].date, '2026-07-20')
  assert.equal(customSnapshot.dailyQuestionTrend[5].date, '2026-07-25')
  assert.equal(customSnapshot.dailyQuestionTrend[5].questionCount, 1)
  assert.equal(customSnapshot.dailyQuestionTrend[6].date, '2026-07-26')
  assert.equal(customSnapshot.dailyQuestionTrend[6].questionCount, 1)
  assert.equal(customSnapshot.dailyQuestionTrend[6].rooms[0].name, '研发三群')
  assert.equal(customSnapshot.dailyQuestionTrend.some((item) => item.date === '2026-07-31'), false)

  const oneDaySnapshot = reloadedTracker.getAnalyticsSnapshot({
    trendStartDate: '2026-07-26',
    trendEndDate: '2026-07-26',
  })
  assert.equal(oneDaySnapshot.trendMode, 'custom')
  assert.equal(oneDaySnapshot.trendDays, 1)
  assert.equal(oneDaySnapshot.dailyQuestionTrend.length, 1)
  assert.equal(oneDaySnapshot.dailyQuestionTrend[0].date, '2026-07-26')
  assert.equal(oneDaySnapshot.dailyQuestionTrend[0].questionCount, 1)
  assert.equal(oneDaySnapshot.dailyQuestionTrend[0].rooms[0].name, '研发三群')
})
