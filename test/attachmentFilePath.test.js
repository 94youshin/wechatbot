import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { formatRecentAttachments, rememberAttachment } from '../src/attachmentStore.js'
import { parseWechatFileMessage } from '../src/fileParser.js'

function fakeFileMessage(name, content) {
  return {
    async toFileBox() {
      return {
        name,
        async toBuffer() {
          return Buffer.from(content)
        },
      }
    },
  }
}

test('saves Excel attachments to local files for Hermes to read', async () => {
  const originalCwd = process.cwd()
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'wechatbot-attachment-'))
  process.chdir(workspace)

  try {
    const file = await parseWechatFileMessage(fakeFileMessage('历史包库物资明细-0609-new.xlsx', 'excel bytes'))

    assert.equal(file.name, '历史包库物资明细-0609-new.xlsx')
    assert.equal(file.ext, '.xlsx')
    assert.equal(file.kind, 'file')
    assert.ok(file.localPath.endsWith('.xlsx'))
    assert.ok(fs.existsSync(file.localPath))
    assert.equal(fs.readFileSync(file.localPath, 'utf8'), 'excel bytes')
    assert.match(file.summary, /已保存到本地/)
  } finally {
    process.chdir(originalCwd)
    fs.rmSync(workspace, { recursive: true, force: true })
  }
})

test('includes non-image attachment paths in Hermes attachment context', () => {
  const topic = `topic-${Date.now()}-${Math.random()}`
  const localPath = 'C:\\Users\\yangj280\\Documents\\wechatbot\\wechatbot\\uploads\\files\\demo.xlsx'

  rememberAttachment({
    topic,
    speaker: '杨进',
    file: {
      name: 'demo.xlsx',
      ext: '.xlsx',
      size: 128,
      kind: 'file',
      localPath,
      summary: `文件 demo.xlsx 已保存到本地，可由 Hermes 读取：${localPath}`,
    },
  })

  const context = formatRecentAttachments(topic, '杨进', 1)

  assert.match(context, /文件本地路径/)
  assert.match(context, /demo\.xlsx/)
  assert.match(context, /使用 Hermes .*工具读取该文件路径/)
  assert.ok(context.includes(localPath))
})

test('saves common document attachments with local paths', async () => {
  const originalCwd = process.cwd()
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'wechatbot-attachment-'))
  const names = ['demo.xlsx', 'demo.xls', 'demo.csv', 'demo.pdf', 'demo.docx', 'demo.txt', 'demo.zip']
  process.chdir(workspace)

  try {
    for (const name of names) {
      const file = await parseWechatFileMessage(fakeFileMessage(name, 'plain text content'))

      assert.equal(file.kind, 'file', name)
      assert.ok(file.localPath, name)
      assert.ok(fs.existsSync(file.localPath), name)
      assert.match(file.summary, /已保存到本地/, name)
    }
  } finally {
    process.chdir(originalCwd)
    fs.rmSync(workspace, { recursive: true, force: true })
  }
})
