import assert from 'node:assert/strict'
import test from 'node:test'

import { shouldAttachRecentFiles } from '../src/attachmentContextPolicy.js'

test('attaches recent zip packages for deployment requests', () => {
  assert.equal(shouldAttachRecentFiles('deploy this zip to remote server'), true)
  assert.equal(shouldAttachRecentFiles('upload this zip package and unzip it'), true)
  assert.equal(shouldAttachRecentFiles('zip'), true)
})
