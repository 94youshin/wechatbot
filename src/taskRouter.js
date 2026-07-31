import { config } from './config.js'
import { buildOrchestration, getComplexityRoute, resolveComplexity } from './complexityRouter.js'
import { getIntentByName, resolveIntent } from './intentRouter.js'

const INTENTS = new Set(['chat', 'summary', 'todo', 'report', 'engineering', 'file_analysis', 'planning'])
const COMPLEXITIES = new Set(['simple', 'complex'])
const RISK_LEVELS = new Set(['read_only', 'write_possible', 'dangerous'])
const CONTEXT_POLICIES = new Set(['minimal', 'recent_messages', 'file_focused', 'engineering', 'planning'])
const EXECUTION_POLICIES = new Set(['fast_answer', 'normal_agent', 'deep_analysis', 'require_confirmation'])
const COMPLEXITY_ROUTES = new Set(['simple', 'file_analysis', 'engineering', 'planning', 'long_request'])

function bool(value) {
  return Boolean(value)
}

function normalizeText(value) {
  return String(value || '').trim()
}

export function resolveRisk(text) {
  const value = normalizeText(text)

  if (
    /删除|清空|drop\s+table|truncate|delete\s+from|rm\s+-rf|执行命令|运行命令|重启|部署|发布|上线|回滚|rollback|合并|merge|推送|push|改数据库|修改数据库|更新数据库|kubectl\s+delete|kubectl\s+scale/i.test(value)
  ) {
    return 'dangerous'
  }

  if (/创建|新增|修改|更新|写入|保存|提交|关闭|指派|流转|生成.{0,8}(文件|文档|SQL|sql)|insert\s+into|update\s+\w+\s+set/i.test(value)) {
    return 'write_possible'
  }

  return 'read_only'
}

export function resolveContextPolicy({ intent, complexity }) {
  const intentName = intent?.name || 'chat'
  const routeName = complexity?.name || 'simple'

  if (routeName === 'file_analysis' || intentName === 'file_analysis') return 'file_focused'
  if (routeName === 'engineering' || intentName === 'engineering') return 'engineering'
  if (routeName === 'planning' || intentName === 'planning') return 'planning'
  if (['summary', 'todo', 'report'].includes(intentName)) return 'recent_messages'
  return 'minimal'
}

export function resolveExecutionPolicy({ intent, complexity, riskLevel }) {
  if (riskLevel === 'dangerous') return 'require_confirmation'
  if (complexity?.level === 'complex') return 'deep_analysis'
  if (intent?.name === 'chat') return 'fast_answer'
  return 'normal_agent'
}

function reasonCodes({ intent, complexity, riskLevel, contextPolicy, executionPolicy, source }) {
  return [
    `source:${source}`,
    `intent:${intent.name}`,
    `complexity:${complexity.name}`,
    `risk:${riskLevel}`,
    `context:${contextPolicy}`,
    `execution:${executionPolicy}`,
  ]
}

export function resolveRuleTaskRoute(input = {}) {
  const text = normalizeText(input.text)
  const intent = resolveIntent(text)
  const complexity = resolveComplexity(text, {
    intentName: intent.name,
    attachmentCount: input.attachmentCount,
  })
  const riskLevel = resolveRisk(text)
  const contextPolicy = resolveContextPolicy({ intent, complexity })
  const executionPolicy = resolveExecutionPolicy({ intent, complexity, riskLevel })
  const orchestration = buildOrchestration(complexity, {
    multiAgentEnabled: config.hermes.multiAgentEnabled,
  })

  return {
    source: 'rule',
    intent,
    complexity,
    complexityRoute: complexity,
    riskLevel,
    contextPolicy,
    executionPolicy,
    orchestration,
    reasonCodes: reasonCodes({ intent, complexity, riskLevel, contextPolicy, executionPolicy, source: 'rule' }),
    aiRouter: {
      attempted: false,
      applied: false,
      reason: '',
      error: '',
    },
  }
}

function shouldAskAiRouter(ruleRoute, input = {}) {
  if (!config.aiTaskRouter.enabled && !config.aiTaskRouter.shadowEnabled) return false
  if (!config.aiTaskRouter.apiUrl) return false
  if (config.aiTaskRouter.minComplexity === 'simple') return true
  if (ruleRoute.complexity.level === 'complex') return true
  if (ruleRoute.riskLevel !== 'read_only') return true
  return normalizeText(input.text).length > 120
}

function extractJson(text) {
  const value = normalizeText(text)
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim()
  const objectMatch = value.match(/\{[\s\S]*\}/)
  return objectMatch ? objectMatch[0] : value
}

function normalizeAiDecision(decision) {
  if (!decision || typeof decision !== 'object') {
    throw new Error('AI router returned empty decision')
  }

  const intent = INTENTS.has(decision.intent) ? decision.intent : ''
  const complexity = COMPLEXITIES.has(decision.complexity) ? decision.complexity : ''
  const riskLevel = RISK_LEVELS.has(decision.riskLevel) ? decision.riskLevel : ''
  const contextPolicy = CONTEXT_POLICIES.has(decision.contextPolicy) ? decision.contextPolicy : ''
  const executionPolicy = EXECUTION_POLICIES.has(decision.executionPolicy) ? decision.executionPolicy : ''
  const route = COMPLEXITY_ROUTES.has(decision.route) ? decision.route : ''

  if (!intent || !complexity || !riskLevel || !contextPolicy || !executionPolicy) {
    throw new Error('AI router decision has invalid enum values')
  }

  return {
    intent,
    complexity,
    route: route || (complexity === 'simple' ? 'simple' : intent === 'file_analysis' ? 'file_analysis' : intent === 'planning' ? 'planning' : intent === 'engineering' ? 'engineering' : 'long_request'),
    riskLevel,
    contextPolicy,
    executionPolicy,
    needsClarification: bool(decision.needsClarification),
    reason: normalizeText(decision.reason),
  }
}

function buildAiRouterPrompt(input, ruleRoute) {
  return [
    '你是微信机器人请求路由器。只输出 JSON，不要输出 Markdown。',
    '根据用户问题判断任务类型、复杂度、风险、上下文策略和执行策略。',
    '枚举约束：',
    'intent: chat, summary, todo, report, engineering, file_analysis, planning',
    'complexity: simple, complex',
    'route: simple, file_analysis, engineering, planning, long_request',
    'riskLevel: read_only, write_possible, dangerous',
    'contextPolicy: minimal, recent_messages, file_focused, engineering, planning',
    'executionPolicy: fast_answer, normal_agent, deep_analysis, require_confirmation',
    'dangerous 用于合并代码、部署、执行命令、删除/修改数据库、生产变更等高风险操作。',
    '输出 JSON 字段：intent, complexity, route, riskLevel, contextPolicy, executionPolicy, needsClarification, reason。',
    '',
    JSON.stringify({
      text: input.text || '',
      chatType: input.chatType || '',
      roomTopic: input.roomTopic || '',
      speaker: input.speaker || '',
      attachmentCount: input.attachmentCount || 0,
      ruleRoute: {
        intent: ruleRoute.intent.name,
        complexity: ruleRoute.complexity.level,
        route: ruleRoute.complexity.name,
        riskLevel: ruleRoute.riskLevel,
        contextPolicy: ruleRoute.contextPolicy,
        executionPolicy: ruleRoute.executionPolicy,
      },
    }),
  ].join('\n')
}

export async function classifyTaskRouteWithAi(input, ruleRoute, { fetchImpl = globalThis.fetch } = {}) {
  if (!fetchImpl) throw new Error('fetch is not available')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(1000, config.aiTaskRouter.timeoutMs))
  const headers = {
    'Content-Type': 'application/json',
  }
  if (config.aiTaskRouter.apiKey) headers.Authorization = `Bearer ${config.aiTaskRouter.apiKey}`

  try {
    const response = await fetchImpl(config.aiTaskRouter.apiUrl, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: config.aiTaskRouter.model,
        temperature: 0,
        messages: [
          { role: 'system', content: '你是严格的 JSON 分类器，只输出一个 JSON 对象。' },
          { role: 'user', content: buildAiRouterPrompt(input, ruleRoute) },
        ],
      }),
    })
    const raw = await response.text()
    if (!response.ok) throw new Error(`AI router HTTP ${response.status}: ${raw}`)

    let data
    try {
      data = JSON.parse(raw)
    } catch {
      data = { text: raw }
    }
    const content = data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || data?.text || data?.content || raw
    return normalizeAiDecision(JSON.parse(extractJson(content)))
  } finally {
    clearTimeout(timer)
  }
}

function applyAiDecision(ruleRoute, decision) {
  const intent = getIntentByName(decision.intent)
  const complexity = getComplexityRoute(decision.route)
  if (decision.complexity === 'simple' && complexity.level !== 'simple') {
    complexity.level = 'simple'
    complexity.requireEvidence = false
    complexity.agents = []
  }
  const orchestration = buildOrchestration(complexity, {
    multiAgentEnabled: config.hermes.multiAgentEnabled,
  })

  return {
    ...ruleRoute,
    source: 'ai',
    intent,
    complexity,
    complexityRoute: complexity,
    riskLevel: decision.riskLevel,
    contextPolicy: decision.contextPolicy,
    executionPolicy: decision.executionPolicy,
    orchestration,
    needsClarification: decision.needsClarification,
    reasonCodes: reasonCodes({
      intent,
      complexity,
      riskLevel: decision.riskLevel,
      contextPolicy: decision.contextPolicy,
      executionPolicy: decision.executionPolicy,
      source: 'ai',
    }),
    aiRouter: {
      attempted: true,
      applied: true,
      reason: decision.reason,
      error: '',
    },
  }
}

export async function resolveTaskRoute(input = {}, options = {}) {
  const ruleRoute = resolveRuleTaskRoute(input)
  if (!shouldAskAiRouter(ruleRoute, input)) return ruleRoute

  try {
    const decision = normalizeAiDecision(await (options.aiClassifier || classifyTaskRouteWithAi)(input, ruleRoute, options))
    if (config.aiTaskRouter.enabled) return applyAiDecision(ruleRoute, decision)

    return {
      ...ruleRoute,
      source: 'rule+ai_shadow',
      aiRouter: {
        attempted: true,
        applied: false,
        reason: decision.reason,
        error: '',
        decision,
      },
    }
  } catch (error) {
    return {
      ...ruleRoute,
      aiRouter: {
        attempted: true,
        applied: false,
        reason: '',
        error: error.message || String(error),
      },
    }
  }
}
