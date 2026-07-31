import assert from 'node:assert/strict'
import test from 'node:test'

import { routeCommand } from '../src/commandRouter.js'

test('help output includes the runtime stats page', async () => {
  const reply = await routeCommand({
    text: '帮助',
    roomTopic: '研发群',
    speaker: '杨进',
  })

  assert.match(reply, /运行统计：http:\/\/100\.127\.27\.117:9444\/stats/)
})
