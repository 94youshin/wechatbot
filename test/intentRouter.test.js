import assert from 'node:assert/strict'
import test from 'node:test'

import { resolveIntent } from '../src/intentRouter.js'

test('does not route task-count questions to todo extraction', () => {
  assert.equal(resolveIntent('这个任务数能查出来吗').name, 'chat')
})

test('routes explicit todo extraction requests to todo intent', () => {
  assert.equal(resolveIntent('帮我提取一下群里的待办事项').name, 'todo')
})

