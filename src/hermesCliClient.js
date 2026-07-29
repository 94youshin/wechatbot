import { spawn } from 'node:child_process'

import { config } from './config.js'
import { logInfo } from './logging.js'

function parseCommand(value) {
  const text = String(value || '').trim()
  if (!text) return { command: 'hermes', args: [] }

  const parts = text.match(/(?:[^\s"]+|"[^"]*")+/g) || []
  const [command, ...args] = parts.map((part) => part.replace(/^"|"$/g, ''))
  return { command, args }
}

const PROXY_ENV_KEYS = [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NO_PROXY',
  'http_proxy',
  'https_proxy',
  'all_proxy',
  'no_proxy',
]

function buildHermesCliEnv() {
  const env = {
    ...process.env,
    PYTHONUTF8: '1',
    PYTHONIOENCODING: 'utf-8',
  }

  if (!config.hermes.cliInheritProxy) {
    for (const key of PROXY_ENV_KEYS) delete env[key]
  }

  const proxy = String(config.hermes.cliProxy || '').trim()
  if (proxy) {
    env.HTTP_PROXY = proxy
    env.HTTPS_PROXY = proxy
    env.ALL_PROXY = proxy
  }

  const noProxy = String(config.hermes.cliNoProxy || '').trim()
  if (noProxy) env.NO_PROXY = noProxy

  return env
}

let cliQueue = Promise.resolve()

function runHermesCli(prompt) {
  const { command, args } = parseCommand(config.hermes.cliCommand)
  const startedAt = Date.now()
  logInfo(`Hermes CLI start: prompt_len=${String(prompt || '').length}`)

  return new Promise((resolve, reject) => {
    const child = spawn(command, [...args, '-z', prompt], {
      cwd: config.hermes.cliCwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32' && !/\.exe$/i.test(command),
      env: buildHermesCliEnv(),
    })

    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error(`Hermes CLI 超时${stderr ? `\n\nstderr:\n${stderr}` : ''}`))
    }, config.hermes.cliTimeoutMs)

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8')
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('exit', (code, signal) => {
      clearTimeout(timer)
      logInfo(`Hermes CLI exit: code=${code}, signal=${signal}, time=${((Date.now() - startedAt) / 1000).toFixed(1)}s`)
      if (code === 0) {
        resolve(stdout.trim())
        return
      }
      reject(new Error(`Hermes CLI failed: code=${code}, signal=${signal}${stderr ? `\n\nstderr:\n${stderr}` : ''}`))
    })
  })
}

export function askHermesCli(prompt) {
  const run = () => runHermesCli(prompt)
  const next = cliQueue.then(run, run)
  cliQueue = next.catch(() => {})
  return next
}
