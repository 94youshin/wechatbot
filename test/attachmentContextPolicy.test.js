import assert from 'node:assert/strict'
import test from 'node:test'

import { shouldAttachRecentFiles } from '../src/attachmentContextPolicy.js'

test('does not attach recent files for ordinary code operation requests', () => {
  assert.equal(
    shouldAttachRecentFiles('帮忙把国家前后端代码test分支合并至master分支，直接操作。如果本地代码无法直接合并，调用远程工具合并'),
    false
  )
})

test('attaches recent files only when the user explicitly references files', () => {
  assert.equal(shouldAttachRecentFiles('根据刚才发的Excel生成SQL'), true)
  assert.equal(shouldAttachRecentFiles('解析一下这个附件'), true)
  assert.equal(shouldAttachRecentFiles('帮我看下上面的文件'), true)
  assert.equal(shouldAttachRecentFiles('这个xlsx里行政区划编码是哪列'), true)
})

test('does not attach recent files for unrelated wording', () => {
  assert.equal(shouldAttachRecentFiles('查一下tapd bug列表'), false)
  assert.equal(shouldAttachRecentFiles('帮我review代码'), false)
  assert.equal(shouldAttachRecentFiles('解析一下这段代码为什么报错'), false)
  assert.equal(shouldAttachRecentFiles('总结一下研发风险'), false)
})

test('does not attach recent files to local recent-file list commands', () => {
  assert.equal(shouldAttachRecentFiles('最近文件'), false)
  assert.equal(shouldAttachRecentFiles('文件列表'), false)
  assert.equal(shouldAttachRecentFiles('/recent-files'), false)
  assert.equal(shouldAttachRecentFiles('recent files'), false)
})
