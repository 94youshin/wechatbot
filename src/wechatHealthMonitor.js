const DEFAULT_HEARTBEAT_TIMEOUT_MS = 90 * 1000
const DEFAULT_CHECK_INTERVAL_MS = 30 * 1000

export const WECHAT_EXIT_CODES = {
  staleHeartbeat: 21,
  logout: 22,
  session: 20,
  fatal: 1,
}

function errorDetails(error) {
  return `${error?.message || ''}\n${error?.details || ''}\n${error?.stack || ''}`
}

export function parseHeartbeatStatus(data) {
  const value = String(data || '')
  const match = value.match(/heartbeat@puppet-wechat4u:([a-z]+)/i)
  return match?.[1] || 'unknown'
}

export function classifyWechatRuntimeError(error) {
  const details = errorDetails(error)
  const isWechat4uAssertion = (
    error?.name === 'AssertionError' &&
    error?.code === 2 &&
    /wechat4u[\\/]+lib[\\/]+core\.js/.test(details)
  )

  if (!isWechat4uAssertion) return 'fatal'
  if (/(1101|1102|1205) == 0/.test(details)) return 'session'
  if (/(-1|3) == 0/.test(details)) return 'transient'
  return 'fatal'
}

export function createWechatHealthMonitor(bot, {
  now = () => Date.now(),
  exit = (code) => process.exit(code),
  heartbeatTimeoutMs = DEFAULT_HEARTBEAT_TIMEOUT_MS,
  checkIntervalMs = DEFAULT_CHECK_INTERVAL_MS,
  setInterval: setTimer = setInterval,
  clearInterval: clearTimer = clearInterval,
  logger = console,
  onSessionError = () => {},
} = {}) {
  let lastHeartbeatAt = now()
  let lastStatus = 'init'
  let exiting = false

  function requestExit(code, reason) {
    if (exiting) return
    exiting = true
    logger.error(`WeChat health monitor exiting: code=${code}, reason=${reason}`)
    exit(code)
  }

  function check(checkAt = now()) {
    const age = checkAt - lastHeartbeatAt
    if (age > heartbeatTimeoutMs) {
      requestExit(WECHAT_EXIT_CODES.staleHeartbeat, `heartbeat stale ${age}ms, lastStatus=${lastStatus}`)
      return false
    }

    if (bot.isLoggedIn === false && lastStatus !== 'init' && lastStatus !== 'uuid') {
      requestExit(WECHAT_EXIT_CODES.logout, `bot isLoggedIn=false, lastStatus=${lastStatus}`)
      return false
    }

    return true
  }

  bot.on('heartbeat', (data) => {
    lastHeartbeatAt = now()
    lastStatus = parseHeartbeatStatus(data)
    logger.log(`WeChat heartbeat: ${lastStatus}`)

    if (lastStatus === 'logout') {
      requestExit(WECHAT_EXIT_CODES.logout, 'heartbeat reported logout')
    }
  })

  bot.on('logout', (user) => {
    const name = typeof user?.name === 'function' ? user.name() : String(user || '')
    requestExit(WECHAT_EXIT_CODES.logout, `logout event: ${name}`)
  })

  bot.on('error', (error) => {
    const classification = classifyWechatRuntimeError(error)
    if (classification === 'transient') {
      logger.warn(`Ignore transient wechat4u error: ${error?.message || error}`)
      return
    }
    if (classification === 'session') {
      onSessionError(error)
      requestExit(WECHAT_EXIT_CODES.session, `session error: ${error?.message || error}`)
      return
    }
    logger.error('Wechaty error:', error)
  })

  const timer = setTimer(() => check(), checkIntervalMs)

  return {
    check,
    stop() {
      clearTimer(timer)
    },
    get lastHeartbeatAt() {
      return lastHeartbeatAt
    },
    get lastStatus() {
      return lastStatus
    },
  }
}
