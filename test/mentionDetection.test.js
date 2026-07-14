import assert from 'node:assert/strict'
import test from 'node:test'

import { isDirectBotMentionText } from '../src/mentionDetection.js'

test('does not treat quoted bot mention as a direct room command', () => {
  const text = [
    '杨全磊: @杨进（Bot） 给我写出建议执行的sql。',
    '',
    '@陈平 这个能查出来吗',
  ].join('\n')

  assert.equal(
    isDirectBotMentionText(text, ['杨进(Bot)'], { lastLineOnly: true }),
    false
  )
})

test('recognizes direct bot mention with full-width parentheses', () => {
  assert.equal(
    isDirectBotMentionText('@杨进（Bot） 这个能查出来吗', ['杨进(Bot)'], { lastLineOnly: true }),
    true
  )
})

