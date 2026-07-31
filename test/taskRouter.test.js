import assert from 'node:assert/strict'
import test from 'node:test'

import { config } from '../src/config.js'
import { resolveRuleTaskRoute, resolveTaskRoute, resolveRisk } from '../src/taskRouter.js'

function withAiRouterConfig(t, values) {
  const original = { ...config.aiTaskRouter }
  Object.assign(config.aiTaskRouter, values)
  t.after(() => {
    Object.assign(config.aiTaskRouter, original)
  })
}

test('rule task route combines intent, complexity, risk and policies', () => {
  const route = resolveRuleTaskRoute({
    text: '结合代码和数据库定位这个报错',
    chatType: 'room',
  })

  assert.equal(route.source, 'rule')
  assert.equal(route.intent.name, 'engineering')
  assert.equal(route.complexity.level, 'complex')
  assert.equal(route.riskLevel, 'read_only')
  assert.equal(route.contextPolicy, 'engineering')
  assert.equal(route.executionPolicy, 'deep_analysis')
})

test('risk router marks dangerous operations for confirmation', () => {
  assert.equal(resolveRisk('把 test 分支合并到 master 并部署上线'), 'dangerous')
  assert.equal(resolveRisk('帮我生成一个 SQL 文件'), 'write_possible')
  assert.equal(resolveRisk('查一下这个 bug 的状态'), 'read_only')
})

test('AI task router can override a complex rule route when enabled', async (t) => {
  withAiRouterConfig(t, {
    enabled: true,
    shadowEnabled: false,
    apiUrl: 'http://router.local/v1/chat/completions',
    minComplexity: 'complex',
  })

  const route = await resolveTaskRoute(
    {
      text: '帮我评估这个多系统协同方案的风险',
      chatType: 'room',
    },
    {
      aiClassifier: async () => ({
        intent: 'planning',
        complexity: 'complex',
        route: 'planning',
        riskLevel: 'read_only',
        contextPolicy: 'planning',
        executionPolicy: 'deep_analysis',
        needsClarification: false,
        reason: '方案评估需要规划型上下文',
      }),
    }
  )

  assert.equal(route.source, 'ai')
  assert.equal(route.intent.name, 'planning')
  assert.equal(route.contextPolicy, 'planning')
  assert.equal(route.aiRouter.attempted, true)
  assert.equal(route.aiRouter.applied, true)
})

test('AI task router shadow mode records the decision without changing route', async (t) => {
  withAiRouterConfig(t, {
    enabled: false,
    shadowEnabled: true,
    apiUrl: 'http://router.local/v1/chat/completions',
    minComplexity: 'complex',
  })

  const route = await resolveTaskRoute(
    {
      text: '结合代码和数据库定位这个报错',
      chatType: 'room',
    },
    {
      aiClassifier: async () => ({
        intent: 'planning',
        complexity: 'complex',
        route: 'planning',
        riskLevel: 'read_only',
        contextPolicy: 'planning',
        executionPolicy: 'deep_analysis',
        needsClarification: false,
        reason: 'shadow decision',
      }),
    }
  )

  assert.equal(route.source, 'rule+ai_shadow')
  assert.equal(route.intent.name, 'engineering')
  assert.equal(route.aiRouter.attempted, true)
  assert.equal(route.aiRouter.applied, false)
  assert.equal(route.aiRouter.decision.intent, 'planning')
})

test('AI task router falls back to rules on invalid decisions', async (t) => {
  withAiRouterConfig(t, {
    enabled: true,
    shadowEnabled: false,
    apiUrl: 'http://router.local/v1/chat/completions',
    minComplexity: 'complex',
  })

  const route = await resolveTaskRoute(
    {
      text: '结合代码和数据库定位这个报错',
      chatType: 'room',
    },
    {
      aiClassifier: async () => ({
        intent: 'unknown',
        complexity: 'complex',
        riskLevel: 'read_only',
        contextPolicy: 'engineering',
        executionPolicy: 'deep_analysis',
      }),
    }
  )

  assert.equal(route.source, 'rule')
  assert.equal(route.intent.name, 'engineering')
  assert.equal(route.aiRouter.attempted, true)
  assert.equal(route.aiRouter.applied, false)
  assert.match(route.aiRouter.error, /invalid enum/)
})
