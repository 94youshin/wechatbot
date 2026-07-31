import assert from 'node:assert/strict'
import test from 'node:test'

import { analyticsSnapshotOptionsFromUrl } from '../src/callbackServer.js'
import { ANALYTICS_RANGE_DAYS, normalizeAnalyticsRange, normalizeAnalyticsWindow } from '../src/analyticsRange.js'

test('normalizes supported analytics ranges', () => {
  assert.deepEqual(ANALYTICS_RANGE_DAYS, [7, 15, 30])
  assert.equal(normalizeAnalyticsRange('7d'), 7)
  assert.equal(normalizeAnalyticsRange('15d'), 15)
  assert.equal(normalizeAnalyticsRange('14d'), 14)
  assert.equal(normalizeAnalyticsRange('29d'), 29)
  assert.equal(normalizeAnalyticsRange('30'), 30)
})

test('falls back to seven days for unsupported analytics ranges', () => {
  assert.equal(normalizeAnalyticsRange(''), 7)
  assert.equal(normalizeAnalyticsRange('0d'), 7)
  assert.equal(normalizeAnalyticsRange('31d'), 7)
  assert.equal(normalizeAnalyticsRange('90d'), 7)
  assert.equal(normalizeAnalyticsRange('abc'), 7)
})

test('analytics request URL produces snapshot options', () => {
  assert.deepEqual(analyticsSnapshotOptionsFromUrl('/stats?range=15d'), { trendDays: 15 })
  assert.deepEqual(analyticsSnapshotOptionsFromUrl('/stats.json?range=30d'), { trendDays: 30 })
  assert.deepEqual(analyticsSnapshotOptionsFromUrl('/stats?range=90d'), { trendDays: 7 })
})

test('analytics request URL accepts a custom date window up to thirty days', () => {
  assert.deepEqual(normalizeAnalyticsWindow({
    start: '2026-07-03',
    end: '2026-08-01',
  }, Date.UTC(2026, 7, 1, 4, 0, 0)), {
    trendMode: 'custom',
    trendDays: 30,
    trendStartDate: '2026-07-03',
    trendEndDate: '2026-08-01',
  })
  assert.deepEqual(normalizeAnalyticsWindow({
    start: '2026-08-01',
    end: '2026-08-01',
  }, Date.UTC(2026, 7, 1, 4, 0, 0)), {
    trendMode: 'custom',
    trendDays: 1,
    trendStartDate: '2026-08-01',
    trendEndDate: '2026-08-01',
  })
  assert.deepEqual(analyticsSnapshotOptionsFromUrl('/stats?start=2026-07-10&end=2026-08-01'), {
    trendStartDate: '2026-07-10',
    trendEndDate: '2026-08-01',
  })
  assert.deepEqual(analyticsSnapshotOptionsFromUrl('/stats?range=30d&start=2026-07-10&end=2026-08-01'), {
    trendStartDate: '2026-07-10',
    trendEndDate: '2026-08-01',
  })
})

test('analytics request URL rejects invalid custom date windows', () => {
  assert.deepEqual(analyticsSnapshotOptionsFromUrl('/stats?start=2026-07-01&end=2026-08-01'), { trendDays: 7 })
  assert.deepEqual(analyticsSnapshotOptionsFromUrl('/stats?start=2026-02-31&end=2026-03-02'), { trendDays: 7 })
  assert.deepEqual(analyticsSnapshotOptionsFromUrl('/stats?start=2026-08-02&end=2026-08-01'), { trendDays: 7 })
})
