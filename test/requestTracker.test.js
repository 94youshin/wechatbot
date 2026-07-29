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
  assert.equal(done.durationMs, 125_000)
  assert.match(tracker.formatCompletion(done), /Hermes Done/)
  assert.match(tracker.formatCompletion(done), /2m05s/)
  assert.equal(tracker.listActive().length, 0)
  assert.equal(tracker.formatActive(), '')
})

test('formatDuration is stable for console summaries', () => {
  assert.equal(formatDuration(900), '0s')
  assert.equal(formatDuration(12_400), '12s')
  assert.equal(formatDuration(65_000), '1m05s')
  assert.equal(formatDuration(3_725_000), '1h02m')
})
