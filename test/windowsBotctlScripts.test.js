import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = process.cwd()

test('windows botctl scripts provide the expected commands and health exits', () => {
  const ps1 = fs.readFileSync(path.join(root, 'scripts', 'botctl.ps1'), 'utf8')
  const bat = fs.readFileSync(path.join(root, 'scripts', 'botctl.bat'), 'utf8')

  for (const command of ['start', 'stop', 'restart', 'status', 'logs', 'reset-login', 'run-service']) {
    assert.match(ps1, new RegExp(command))
  }

  for (const exitCode of ['20', '21', '22']) {
    assert.match(ps1, new RegExp(exitCode))
  }

  assert.match(bat, /botctl\.ps1/i)
  assert.match(bat, /ExecutionPolicy Bypass/i)
})
