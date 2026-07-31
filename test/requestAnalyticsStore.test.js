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
