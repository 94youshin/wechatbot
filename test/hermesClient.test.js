import assert from 'node:assert/strict'
import test from 'node:test'

import { config } from '../src/config.js'
import { askHermes } from '../src/hermesClient.js'

test('webhook payload requests callback response mode', async (t) => {
  const originalHermes = { ...config.hermes }
  const originalFetch = globalThis.fetch
  let payload

  Object.assign(config.hermes, {
    style: 'webhook',
    apiUrl: 'http://hermes.local/webhooks/test',
    webhookSecret: '',
    agentEnabled: true,
    skills: ['hermes-agent'],
  })

  globalThis.fetch = async (_url, options) => {
    payload = JSON.parse(options.body)
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({ status: 'accepted', delivery_id: 'delivery-1' })
      },
    }
  }

  t.after(() => {
    Object.assign(config.hermes, originalHermes)
    if (originalFetch) {
      globalThis.fetch = originalFetch
    } else {
      delete globalThis.fetch
    }
  })

  const reply = await askHermes({
    userText: '在吗',
    metadata: {
      correlationId: '11111111-1111-4111-8111-111111111111',
      callbackUrl: 'http://127.0.0.1:9444/hermes/callback',
      chatType: 'private',
    },
  })

  assert.equal(reply.async, true)
  assert.equal(payload.agent.responseMode, 'callback')
  assert.equal(payload.orchestration.enabled, false)
  assert.equal(payload.orchestration.mode, 'single_agent')
  assert.equal(payload.callbackUrl, 'http://127.0.0.1:9444/hermes/callback')
  assert.match(payload.message, /CALLBACK_CORRELATION_ID: 11111111-1111-4111-8111-111111111111/)
})
