const UNKNOWN_REPLIES = [
  '🤔 这个问题我暂时没拿稳，先不硬编，免得把你带沟里。你可以补充一下系统名、报错信息或期望结果，我再继续查。',
  '😄 这题我现在像没连上 Wi-Fi 的路由器，有想法但信号不够。再给我一点上下文，我马上继续。',
  '🧐 我看了一圈，还差关键线索。请补充一下时间、环境、报错或相关链接，我再帮你定位。',
  '⚠️ 这个我不能确定，先按下“谨慎按钮”。你把更多背景发我，我再给一个靠谱结论。',
]

const ERROR_REPLIES = [
  '😅 我这边处理时打了个小趔趄：{error}。你可以稍后再试，或者把问题拆小一点发我。',
  '⚠️ 刚才执行失败了：{error}。不是你问得离谱，是我这边工具链有点没跟上。',
  '🛠️ 我没顺利处理完：{error}。建议补充上下文或稍后重试，我继续接着干。',
]

function pick(list, seed = '') {
  const value = Array.from(String(seed)).reduce((sum, char) => sum + char.charCodeAt(0), 0)
  return list[value % list.length]
}

export function unknownReply({ speaker = '', text = '' } = {}) {
  const prefix = speaker ? `@${speaker} ` : ''
  return `${prefix}${pick(UNKNOWN_REPLIES, `${speaker}:${text}`)}`
}

export function errorReply({ speaker = '', error } = {}) {
  const message = error?.message || String(error || '未知错误')
  const prefix = speaker ? `@${speaker} ` : ''
  return `${prefix}${pick(ERROR_REPLIES, `${speaker}:${message}`).replace('{error}', message)}`
}

export function isWeakAnswer(text) {
  const value = String(text || '').trim()
  if (!value) return true
  return [
    '不知道',
    '无法回答',
    '不能回答',
    '无法确定',
    '没有足够信息',
    '缺少上下文',
    'I do not know',
    "I don't know",
  ].some((keyword) => value.toLowerCase().includes(keyword.toLowerCase()))
}
