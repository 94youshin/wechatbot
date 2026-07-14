import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = process.cwd()

test('ACP transport is removed from runtime configuration and Hermes client', () => {
  const configSource = fs.readFileSync(path.join(root, 'src', 'config.js'), 'utf8')
  const hermesClientSource = fs.readFileSync(path.join(root, 'src', 'hermesClient.js'), 'utf8')
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))

  assert.equal(Object.hasOwn(packageJson.scripts, 'acp:demo'), false)
  assert.equal(configSource.includes('HERMES_ACP_'), false)
  assert.equal(hermesClientSource.includes("style === 'acp'"), false)
  assert.equal(hermesClientSource.includes('askHermesAcp'), false)
})

