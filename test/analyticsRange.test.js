import assert from 'node:assert/strict'
import test from 'node:test'

import { analyticsSnapshotOptionsFromUrl } from '../src/callbackServer.js'
import { normalizeAnalyticsRange } from '../src/analyticsRange.js'

test('normalizes supported analytics ranges', () => {
  assert.equal(normalizeAnalyticsRange('7d'), 7)
  assert.equal(normalizeAnalyticsRange('14d'), 14)
  assert.equal(normalizeAnalyticsRange('30'), 30)
})

test('falls back to seven days for unsupported analytics ranges', () => {
  assert.equal(normalizeAnalyticsRange(''), 7)
  assert.equal(normalizeAnalyticsRange('90d'), 7)
  assert.equal(normalizeAnalyticsRange('abc'), 7)
})

test('analytics request URL produces snapshot options', () => {
  assert.deepEqual(analyticsSnapshotOptionsFromUrl('/stats?range=14d'), { trendDays: 14 })
  assert.deepEqual(analyticsSnapshotOptionsFromUrl('/stats.json?range=30d'), { trendDays: 30 })
  assert.deepEqual(analyticsSnapshotOptionsFromUrl('/stats?range=90d'), { trendDays: 7 })
})
