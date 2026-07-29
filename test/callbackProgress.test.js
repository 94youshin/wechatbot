import assert from 'node:assert/strict'
import test from 'node:test'

import {
  formatHermesProgressNotice,
  isHermesProgressReply,
  shouldForwardHermesProgressReply,
} from '../src/callbackServer.js'

test('treats Hermes working iteration notices as progress replies', () => {
  assert.equal(
    isHermesProgressReply('✅ ⏳ Working — 2 min — iteration 6/60, read_file'),
    true
  )
})

test('forwards Hermes working iteration notices to the chat', () => {
  const progress = '✅ ⏳ Working — 24 min — iteration 10/60, terminal'

  assert.equal(shouldForwardHermesProgressReply(progress), true)
  assert.equal(formatHermesProgressNotice(progress), progress)
})

test('keeps retry and compaction progress notices out of the chat', () => {
  assert.equal(shouldForwardHermesProgressReply('✅ ⏳ Retrying in 5.4s (attempt 2/3)...'), false)
  assert.equal(
    shouldForwardHermesProgressReply('ℹ Codex gpt-5.4 caps context at 272K, so auto-compaction was raised to 85%'),
    false
  )
})

test('does not treat a normal answer as a progress reply', () => {
  assert.equal(
    isHermesProgressReply('可以指定视图，建议在 TAPD bug 查询参数里传 view_id。'),
    false
  )
})
