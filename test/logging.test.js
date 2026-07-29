import assert from 'node:assert/strict'
import test from 'node:test'

import { formatTimestamp, withTimestamp } from '../src/logging.js'

test('formats timestamps as yyyy-MM-dd HH:mm:ss in local time', () => {
  const date = new Date(2026, 6, 14, 9, 8, 7)

  assert.equal(formatTimestamp(date), '2026-07-14 09:08:07')
})

test('prefixes console log lines with a timestamp', () => {
  const date = new Date(2026, 0, 2, 3, 4, 5)

  assert.equal(
    withTimestamp('Hermes accepted async request: 1784011418814', date),
    '2026-01-02 03:04:05 Hermes accepted async request: 1784011418814'
  )
})
