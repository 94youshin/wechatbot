import fs from 'node:fs'
import path from 'node:path'

function loadDotEnv() {
  const file = path.resolve(process.cwd(), '.env')
  if (!fs.existsSync(file)) return

  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const index = trimmed.indexOf('=')
    if (index <= 0) continue
    const key = trimmed.slice(0, index).trim()
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, '')
    if (!(key in process.env)) process.env[key] = value
  }
}

loadDotEnv()

function splitList(value) {
  return (value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback
  return ['1', 'true', 'yes', 'y'].includes(String(value).toLowerCase())
}

const defaultPrivateUsers = '杨进,杨进(Bot),杨进（Bot）'

export const config = {
  botName: process.env.BOT_NAME || 'wechat-hermes-bot',
  botAlias: process.env.BOT_ALIAS || '杨进(Bot)',
  loginStateRetryLimit: Number(process.env.WECHAT_LOGIN_STATE_RETRY_LIMIT || 3),
  progressNoticeEnabled: bool(process.env.PROGRESS_NOTICE_ENABLED, false),
  callbackProgressNoticeEnabled: bool(process.env.CALLBACK_PROGRESS_NOTICE_ENABLED, true),
  wechatMessageDebugEnabled: bool(process.env.WECHAT_MESSAGE_DEBUG_ENABLED, true),
  wechatMessageStatsIntervalMs: Number(process.env.WECHAT_MESSAGE_STATS_INTERVAL_MS || 60000),
  wechatMessagePreviewChars: Number(process.env.WECHAT_MESSAGE_PREVIEW_CHARS || 240),
  allowedRoomTopics: splitList(process.env.ALLOWED_ROOM_TOPICS),
  allowedUsers: splitList(process.env.ALLOWED_USERS),
  allowedPrivateUsers: splitList(process.env.ALLOWED_PRIVATE_USERS || defaultPrivateUsers),
  requireMention: bool(process.env.REQUIRE_MENTION, true),
  privateChatEnabled: bool(process.env.PRIVATE_CHAT_ENABLED, true),
  roomMemoryLimit: Number(process.env.ROOM_MEMORY_LIMIT || 200),
  roomContextMaxChars: Number(process.env.ROOM_CONTEXT_MAX_CHARS || 12000),
  requestStatusEnabled: bool(process.env.REQUEST_STATUS_ENABLED, true),
  requestStatusIntervalMs: Number(process.env.REQUEST_STATUS_INTERVAL_MS || 30000),
  hermes: {
    apiUrl: process.env.HERMES_API_URL || 'http://127.0.0.1:8000/v1/chat/completions',
    apiKey: process.env.HERMES_API_KEY || '',
    model: process.env.HERMES_MODEL || 'hermes',
    style: process.env.HERMES_API_STYLE || 'openai',
    webhookSecret: process.env.HERMES_WEBHOOK_SECRET || '',
    agentEnabled: bool(process.env.HERMES_AGENT_ENABLED, true),
    skills: splitList(process.env.HERMES_SKILLS),
    cliCommand: process.env.HERMES_CLI_COMMAND || 'hermes',
    cliCwd: process.env.HERMES_CLI_CWD || process.cwd(),
    cliTimeoutMs: Number(process.env.HERMES_CLI_TIMEOUT_MS || 180000),
    cliProxy: process.env.HERMES_CLI_PROXY || '',
    cliNoProxy: process.env.HERMES_CLI_NO_PROXY || 'localhost,127.0.0.1,::1',
    cliInheritProxy: bool(process.env.HERMES_CLI_INHERIT_PROXY, false),
  },
  maxReplyChars: Number(process.env.MAX_REPLY_CHARS || 1800),
  callback: {
    enabled: bool(process.env.CALLBACK_ENABLED, true),
    host: process.env.CALLBACK_HOST || '0.0.0.0',
    port: Number(process.env.CALLBACK_PORT || 9444),
    publicUrl: process.env.CALLBACK_PUBLIC_URL || '',
    path: process.env.CALLBACK_PATH || '/hermes/callback',
    secret: process.env.CALLBACK_SECRET || '',
  },
}
