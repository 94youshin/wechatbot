import assert from 'node:assert/strict'
import test from 'node:test'

import { buildOrchestration, resolveComplexity } from '../src/complexityRouter.js'

test('routes ordinary short chat to simple single-agent handling', () => {
  const route = resolveComplexity('在吗')
  const orchestration = buildOrchestration(route, { multiAgentEnabled: false })

  assert.equal(route.name, 'simple')
  assert.equal(route.level, 'simple')
  assert.equal(orchestration.enabled, false)
  assert.equal(orchestration.mode, 'single_agent')
})

test('detects engineering investigation as a complex multi-agent candidate', () => {
  const route = resolveComplexity('结合代码和数据库定位这个报错', { intentName: 'engineering' })
  const orchestration = buildOrchestration(route, { multiAgentEnabled: false })

  assert.equal(route.name, 'engineering')
  assert.equal(route.level, 'complex')
  assert.equal(orchestration.enabled, false)
  assert.equal(orchestration.mode, 'single_agent')
  assert.deepEqual(orchestration.agents, [])
  assert.ok(orchestration.candidateAgents.includes('verifier'))
  assert.equal(orchestration.requireEvidence, true)
})

test('does not classify code parsing as file analysis without file signals', () => {
  const route = resolveComplexity('解析一下这段代码为什么报错')

  assert.equal(route.name, 'engineering')
  assert.equal(route.level, 'complex')
})

test('enables multi-agent orchestration only when explicitly configured', () => {
  const route = resolveComplexity('帮我设计一个多系统协同排查方案')
  const orchestration = buildOrchestration(route, { multiAgentEnabled: true })

  assert.equal(orchestration.enabled, true)
  assert.equal(orchestration.mode, 'multi_agent')
  assert.ok(orchestration.agents.includes('planner'))
  assert.ok(orchestration.agents.includes('synthesizer'))
})
