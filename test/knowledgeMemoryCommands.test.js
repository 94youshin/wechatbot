import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { handleKnowledgeMemoryCommand } from '../src/knowledgeMemoryCommands.js'

function tempKnowledgeRoot() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wechatbot-memory-')), 'knowledge')
}

function read(file) {
  return fs.readFileSync(file, 'utf8')
}

test('remember commands append explicit long-term knowledge to the right markdown files', () => {
  const knowledgeRoot = tempKnowledgeRoot()
  const base = { knowledgeRoot, roomTopic: 'Project Team', speaker: 'Alice', now: new Date('2026-07-13T08:00:00.000Z') }

  assert.match(handleKnowledgeMemoryCommand({ ...base, text: '记住全局：默认 TAPD 项目是国家项目' }), /已记住/)
  assert.match(handleKnowledgeMemoryCommand({ ...base, text: '记住本群：本群负责研发联调' }), /已记住/)
  assert.match(handleKnowledgeMemoryCommand({ ...base, text: '记住人员 Bob：Bob 负责前端页面' }), /已记住/)
  assert.match(handleKnowledgeMemoryCommand({ ...base, text: '记住术语：YBT 指一表通' }), /已记住/)
  assert.match(handleKnowledgeMemoryCommand({ ...base, text: '记住决策：不再使用 ACP' }), /已记住/)

  assert.match(read(path.join(knowledgeRoot, 'global.md')), /默认 TAPD 项目是国家项目/)
  assert.match(read(path.join(knowledgeRoot, 'rooms', 'Project Team.md')), /本群负责研发联调/)
  assert.match(read(path.join(knowledgeRoot, 'people', 'Bob.md')), /Bob 负责前端页面/)
  assert.match(read(path.join(knowledgeRoot, 'glossary.md')), /YBT 指一表通/)
  assert.match(read(path.join(knowledgeRoot, 'decisions.md')), /不再使用 ACP/)
})

test('remember commands do not duplicate the same memory content', () => {
  const knowledgeRoot = tempKnowledgeRoot()
  const command = {
    knowledgeRoot,
    roomTopic: 'Project Team',
    speaker: 'Alice',
    text: '记住本群：本群负责研发联调',
    now: new Date('2026-07-13T08:00:00.000Z'),
  }

  handleKnowledgeMemoryCommand(command)
  const duplicateReply = handleKnowledgeMemoryCommand(command)

  const content = read(path.join(knowledgeRoot, 'rooms', 'Project Team.md'))
  assert.match(duplicateReply, /已经记过/)
  assert.equal(content.match(/本群负责研发联调/g).length, 1)
})

test('view memory command returns knowledge used by the current room and speaker', () => {
  const knowledgeRoot = tempKnowledgeRoot()
  fs.mkdirSync(path.join(knowledgeRoot, 'rooms'), { recursive: true })
  fs.mkdirSync(path.join(knowledgeRoot, 'people'), { recursive: true })
  fs.writeFileSync(path.join(knowledgeRoot, 'global.md'), '- Global fact', 'utf8')
  fs.writeFileSync(path.join(knowledgeRoot, 'rooms', 'Project Team.md'), '- Room fact', 'utf8')
  fs.writeFileSync(path.join(knowledgeRoot, 'people', 'Alice.md'), '- Alice fact', 'utf8')

  const reply = handleKnowledgeMemoryCommand({
    knowledgeRoot,
    roomTopic: 'Project Team',
    speaker: 'Alice',
    text: '查看记忆',
  })

  assert.match(reply, /Global fact/)
  assert.match(reply, /Room fact/)
  assert.match(reply, /Alice fact/)
})

