const INTENTS = [
  {
    name: 'summary',
    mode: 'summary',
    contextLimit: 120,
    pattern: /总结|汇总|回顾|纪要|summary/i,
    instruction: '请基于上下文进行总结，输出主要结论、关键事项、风险问题和后续动作。只用普通文本，不要使用 Markdown。',
  },
  {
    name: 'todo',
    mode: 'todo',
    contextLimit: 120,
    pattern: /(提取|整理|总结|列出|梳理).{0,12}(待办|待办事项|任务|行动项|后续动作)|todo/i,
    instruction: '只有用户明确要求提取、整理、总结或列出待办时，才从上下文中提取待办事项。尽量包含事项、负责人、时间、状态。只用普通文本，不要使用 Markdown。',
  },
  {
    name: 'report',
    mode: 'summary',
    contextLimit: 120,
    pattern: /周报|日报|月报|进展|汇报|材料/i,
    instruction: '请结合上下文生成工作材料，要求正式、简洁，突出进展、成果、问题和计划。只用普通文本，不要使用 Markdown。',
  },
  {
    name: 'file_analysis',
    mode: 'chat',
    contextLimit: 40,
    pattern: /附件|文件|表格|excel|xlsx|xls|csv|pdf|docx|文档|截图|图片/i,
    instruction: '请优先判断是否需要使用文件、表格、OCR、PDF 或文档解析工具。回答要基于附件路径或解析结果，避免编造文件内容。只用普通文本，不要使用 Markdown。',
  },
  {
    name: 'planning',
    mode: 'chat',
    contextLimit: 80,
    pattern: /方案|架构|设计|评估|对比|拆解|计划|风险|依赖|多系统|复杂|协同|优化思路/i,
    instruction: '请按问题背景、可选方案、推荐路径、风险和下一步组织回答。只用普通文本，不要使用 Markdown。',
  },
  {
    name: 'engineering',
    mode: 'chat',
    contextLimit: 80,
    pattern: /代码|仓库|git|分支|提交|commit|merge|review|cr|数据库|sql|问题定位|排查|k8s|kubernetes|pod|集群|服务|tapd|wiki|bug|缺陷|需求|故事|story|迭代|项目进展/i,
    instruction: '请优先判断是否需要使用 TAPD、代码仓库、Code Review、数据库、Kubernetes 或其他已授权 skills/tools 完成任务。结果整理成适合微信阅读的普通文本，不要使用 Markdown。',
  },
]

const DEFAULT_INTENT = {
  name: 'chat',
  mode: 'chat',
  contextLimit: 40,
  instruction: '请用普通文本回答，不要使用 Markdown，可使用少量表情符号。若无法确定，不要生硬回答，可以说明缺少哪些信息。没有明确要求时，不要总结群消息或提取待办。',
}

const INTENT_BY_NAME = new Map([
  ...INTENTS.map((intent) => [intent.name, intent]),
  [DEFAULT_INTENT.name, DEFAULT_INTENT],
])

export function resolveIntent(text) {
  const value = String(text || '')
  return INTENTS.find((intent) => intent.pattern.test(value)) || DEFAULT_INTENT
}

export function getIntentByName(name) {
  return INTENT_BY_NAME.get(name) || DEFAULT_INTENT
}

export function buildUserPrompt({ speaker, text, intent }) {
  const prefix = intent.name === 'chat' ? `${speaker} 提问：` : `${speaker} 请求：`
  return `${prefix}${text}\n${intent.instruction}`
}
