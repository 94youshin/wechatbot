const MULTI_AGENT_CANDIDATES = ['planner', 'context', 'worker', 'verifier', 'synthesizer']

const ROUTES = {
  simple: {
    name: 'simple',
    level: 'simple',
    reason: 'default-simple',
    timeBudgetMs: 30_000,
    requireEvidence: false,
    agents: [],
  },
  fileAnalysis: {
    name: 'file_analysis',
    level: 'complex',
    reason: 'file-analysis-signal',
    timeBudgetMs: 90_000,
    requireEvidence: true,
    agents: MULTI_AGENT_CANDIDATES,
  },
  engineering: {
    name: 'engineering',
    level: 'complex',
    reason: 'engineering-investigation-signal',
    timeBudgetMs: 90_000,
    requireEvidence: true,
    agents: MULTI_AGENT_CANDIDATES,
  },
  planning: {
    name: 'planning',
    level: 'complex',
    reason: 'planning-or-evaluation-signal',
    timeBudgetMs: 75_000,
    requireEvidence: true,
    agents: MULTI_AGENT_CANDIDATES,
  },
  longRequest: {
    name: 'long_request',
    level: 'complex',
    reason: 'long-request',
    timeBudgetMs: 75_000,
    requireEvidence: true,
    agents: MULTI_AGENT_CANDIDATES,
  },
}

const ROUTE_NAME_TO_KEY = {
  simple: 'simple',
  file_analysis: 'fileAnalysis',
  engineering: 'engineering',
  planning: 'planning',
  long_request: 'longRequest',
}

function cloneRoute(route) {
  return {
    ...route,
    agents: [...route.agents],
  }
}

export function getComplexityRoute(name) {
  return cloneRoute(ROUTES[ROUTE_NAME_TO_KEY[name] || 'simple'])
}

export function resolveComplexity(text, { intentName = '', attachmentCount = 0 } = {}) {
  const value = String(text || '').trim()

  if (
    attachmentCount > 0 ||
    /附件|文件|表格|excel|xlsx|xls|csv|pdf|docx|文档|截图|图片|解析.{0,12}(附件|文件|表格|excel|xlsx|xls|csv|pdf|docx|文档|截图|图片)|提取.{0,12}(附件|文件|表格|excel|xlsx|xls|csv|pdf|docx|文档|截图|图片)内容/i.test(value)
  ) {
    return cloneRoute(ROUTES.fileAnalysis)
  }

  if (
    intentName === 'engineering' ||
    /排查|定位|根因|报错|异常|失败|超时|不生效|代码|仓库|git|commit|merge|review|数据库|sql|k8s|kubernetes|pod|tapd|bug|缺陷/i.test(value)
  ) {
    return cloneRoute(ROUTES.engineering)
  }

  if (/方案|架构|设计|评估|对比|拆解|计划|风险|依赖|多系统|复杂|协同|优化思路/i.test(value)) {
    return cloneRoute(ROUTES.planning)
  }

  if (value.length > 180) {
    return cloneRoute(ROUTES.longRequest)
  }

  return cloneRoute(ROUTES.simple)
}

export function buildOrchestration(complexity, { multiAgentEnabled = false } = {}) {
  const route = complexity?.name ? complexity : ROUTES.simple
  const enabled = Boolean(multiAgentEnabled && route.level === 'complex')

  return {
    enabled,
    mode: enabled ? 'multi_agent' : 'single_agent',
    route: route.name,
    complexity: route.level,
    reason: route.reason,
    agents: enabled ? [...route.agents] : [],
    candidateAgents: [...route.agents],
    requireEvidence: Boolean(route.requireEvidence),
    timeBudgetMs: route.timeBudgetMs,
  }
}
