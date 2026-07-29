import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const port = Number(process.argv[2] || process.env.CALLBACK_SMOKE_PORT || 9445)
const outFile = path.resolve(process.cwd(), 'run', 'callback-smoke.json')
fs.mkdirSync(path.dirname(outFile), { recursive: true })

const server = http.createServer((request, response) => {
  if (request.method !== 'POST' || request.url.split('?')[0] !== '/hermes/callback') {
    response.writeHead(404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ error: 'not found' }))
    return
  }

  let body = ''
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', () => {
    fs.writeFileSync(outFile, body, 'utf8')
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ ok: true }))
    setTimeout(() => server.close(() => process.exit(0)), 50)
  })
})

server.listen(port, '127.0.0.1', () => {
  fs.writeFileSync(outFile, JSON.stringify({ listening: true, port }), 'utf8')
})

setTimeout(() => {
  fs.writeFileSync(outFile, JSON.stringify({ timeout: true, port }), 'utf8')
  server.close(() => process.exit(2))
}, 120000).unref()
