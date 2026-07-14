import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { buildKnowledgeContext } from '../src/knowledgeContext.js'

test('builds knowledge context from global, room, person, decisions, and glossary files', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wechatbot-knowledge-'))
  const knowledgeRoot = path.join(root, 'knowledge')
  fs.mkdirSync(path.join(knowledgeRoot, 'rooms'), { recursive: true })
  fs.mkdirSync(path.join(knowledgeRoot, 'people'), { recursive: true })

  fs.writeFileSync(path.join(knowledgeRoot, 'global.md'), 'Global project rule', 'utf8')
  fs.writeFileSync(path.join(knowledgeRoot, 'decisions.md'), 'Decision A', 'utf8')
  fs.writeFileSync(path.join(knowledgeRoot, 'glossary.md'), 'YBT means project portal', 'utf8')
  fs.writeFileSync(path.join(knowledgeRoot, 'rooms', 'Project Team.md'), 'Room owns delivery', 'utf8')
  fs.writeFileSync(path.join(knowledgeRoot, 'people', 'Alice.md'), 'Alice owns TAPD', 'utf8')

  const context = buildKnowledgeContext({
    knowledgeRoot,
    roomTopic: 'Project Team',
    speaker: 'Alice',
  })

  assert.match(context, /Global project rule/)
  assert.match(context, /Room owns delivery/)
  assert.match(context, /Alice owns TAPD/)
  assert.match(context, /Decision A/)
  assert.match(context, /YBT means project portal/)
})

