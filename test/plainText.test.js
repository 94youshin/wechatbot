import assert from 'node:assert/strict'
import test from 'node:test'

import { toPlainText } from '../src/plainText.js'

test('preserves SQL identifiers that use snake_case underscores', () => {
  const input = [
    '```sql',
    'select task_id, region_code',
    'from ybt_task_dispatch',
    'where create_time >= ?',
    '```',
  ].join('\n')

  const output = toPlainText(input)

  assert.match(output, /task_id/)
  assert.match(output, /region_code/)
  assert.match(output, /ybt_task_dispatch/)
  assert.doesNotMatch(output, /taskid/)
  assert.doesNotMatch(output, /regioncode/)
})
