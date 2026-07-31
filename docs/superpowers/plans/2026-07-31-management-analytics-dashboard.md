# Management Analytics Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the analytics page into a management dashboard that shows AI adoption, cross-room usage, team member usage, and weak monitoring.

**Architecture:** Keep the dashboard server-rendered through `src/analyticsPage.js`. Add derived management metrics in `requestTracker.getAnalyticsSnapshot()` so both HTML and JSON consumers can use the same data.

**Tech Stack:** Node.js ESM, built-in `node:test`, no frontend framework, no chart library, no new runtime dependency.

## Global Constraints

- Use existing persisted request data; do not change the SQLite schema.
- Keep only short previews; do not store or render full prompts or full answers.
- Keep the page lightweight: plain HTML and CSS.
- Use neutral management wording; do not present member usage as personal performance scoring.
- Preserve existing callback path, JSON analytics path, and callback delivery behavior.
- All user-controlled values rendered in HTML must be escaped.

---

### Task 1: Add Management Snapshot Fields

**Files:**
- Modify: `src/requestTracker.js`
- Modify: `test/requestTracker.test.js`

**Interfaces:**
- Consumes: `createRequestTracker().getAnalyticsSnapshot()`
- Produces: `snapshot.roomQuestionSummary`, `snapshot.roomCount`, `snapshot.speakerCount`, `snapshot.slowRequests`, `snapshot.effectiveness`

- [ ] **Step 1: Write the failing test**

Add assertions to `test/requestTracker.test.js` inside `analytics snapshot counts answered requests and average duration`:

```js
  assert.equal(snapshot.roomCount, 2)
  assert.equal(snapshot.speakerCount, 3)
  assert.ok(snapshot.roomQuestionSummary.some((item) => item.name === 'YBT-项目研发沟通' && item.questionCount === 2))
  assert.ok(snapshot.roomQuestionSummary.some((item) => item.name === '私聊:杨进' && item.questionCount === 1))
  assert.equal(snapshot.slowRequests[0].speaker, '杨进')
  assert.equal(snapshot.slowRequests[0].durationMs, 60_000)
  assert.equal(snapshot.effectiveness.successRate, 1)
  assert.equal(snapshot.effectiveness.lastDayAnsweredCount, 2)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/requestTracker.test.js`

Expected: FAIL because `roomCount`, `speakerCount`, `roomQuestionSummary`, `slowRequests`, and `effectiveness` are undefined.

- [ ] **Step 3: Implement derived metrics**

In `src/requestTracker.js`, add helpers near the existing summary helpers:

```js
function countDistinct(items, key) {
  return new Set(items.map((item) => String(item[key] || '').trim()).filter(Boolean)).size
}

function listSlowRequests(items, limit = 10) {
  return [...items]
    .filter((item) => item.completedAt && Number(item.durationMs || 0) > 0)
    .sort((left, right) => Number(right.durationMs || 0) - Number(left.durationMs || 0))
    .slice(0, limit)
}

function buildEffectiveness({ summary, answeredItems, generatedAt, lastHourSince, lastDaySince }) {
  const complexAnsweredCount = answeredItems.filter((item) => item.complexity === 'complex').length
  return {
    successRate: summary.completedCount > 0 ? summary.answeredCount / summary.completedCount : 1,
    answeredCount: summary.answeredCount,
    failedCount: summary.failedCount,
    completedCount: summary.completedCount,
    lastHourAnsweredCount: answeredItems.filter((item) => item.completedAt >= lastHourSince).length,
    lastDayAnsweredCount: answeredItems.filter((item) => item.completedAt >= lastDaySince).length,
    complexAnsweredCount,
    complexShare: summary.answeredCount > 0 ? complexAnsweredCount / summary.answeredCount : 0,
    averageDurationMs: summary.averageDurationMs,
    p50DurationMs: summary.p50DurationMs,
    p90DurationMs: summary.p90DurationMs,
    generatedAt,
  }
}
```

Then update `getAnalyticsSnapshot()` to compute and return:

```js
    const lastHourAnsweredCount = answeredItems.filter((item) => item.completedAt >= lastHourSince).length
    const lastDayAnsweredCount = answeredItems.filter((item) => item.completedAt >= lastDaySince).length

    return {
      generatedAt,
      startedAt,
      uptimeMs: generatedAt - startedAt,
      activeCount: requests.size,
      totalQuestionCount: questionStats?.totalQuestionCount ?? allKnownQuestionItems.length,
      ...summary,
      lastHourAnsweredCount,
      lastDayAnsweredCount,
      roomQuestionSummary: questionGroupSummary(allKnownQuestionItems, 'topic'),
      roomCount: countDistinct(allKnownQuestionItems, 'topic'),
      speakerCount: countDistinct(allKnownQuestionItems, 'speaker'),
      slowRequests: listSlowRequests(completedItems),
      effectiveness: buildEffectiveness({
        summary,
        answeredItems,
        generatedAt,
        lastHourSince,
        lastDaySince,
      }),
      intentSummary: groupSummary(completedItems, 'intent'),
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/requestTracker.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/requestTracker.js test/requestTracker.test.js
git commit -m "feat: add management analytics metrics"
```

### Task 2: Render Management Dashboard HTML and CSS

**Files:**
- Modify: `src/analyticsPage.js`
- Modify: `test/analyticsPage.test.js`

**Interfaces:**
- Consumes: `snapshot.roomQuestionSummary`, `snapshot.speakerQuestionSummary`, `snapshot.slowRequests`, `snapshot.effectiveness`
- Produces: management dashboard HTML with escaped content and CSS-only visual bars

- [ ] **Step 1: Write the failing test**

Update `test/analyticsPage.test.js` fixture with `roomQuestionSummary`, `roomCount`, `speakerCount`, `slowRequests`, and `effectiveness`, then add:

```js
  assert.match(html, /AI 协作驾驶舱/)
  assert.match(html, /群使用横向对比/)
  assert.match(html, /成员使用情况/)
  assert.match(html, /弱监控/)
  assert.match(html, /研发一群/)
  assert.match(html, /研发二群/)
  assert.match(html, /覆盖群数/)
  assert.match(html, /活跃成员/)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/analyticsPage.test.js`

Expected: FAIL because the current page still renders `机器人运行分析` without the new management sections.

- [ ] **Step 3: Add rendering helpers**

In `src/analyticsPage.js`, add helpers:

```js
function numberText(value) {
  return String(Number(value || 0))
}

function ratioPercent(value) {
  return `${Math.round(Number(value || 0) * 100)}%`
}

function statusBadge(label, tone = 'neutral') {
  return `<span class="badge ${escapeHtml(tone)}">${escapeHtml(label)}</span>`
}

function renderShareBar(value, max, tone = '') {
  const width = max > 0 ? Math.max(4, Math.min(100, Math.round((Number(value || 0) / max) * 100))) : 0
  return `<span class="share-bar ${escapeHtml(tone)}"><span style="width:${width}%"></span></span>`
}
```

- [ ] **Step 4: Add room and member sections**

Add `renderRoomRows(items)` and `renderMemberRows(items)`:

```js
function renderRoomRows(items) {
  if (!items.length) return '<tr><td colspan="7" class="empty">暂无群使用数据</td></tr>'
  const maxQuestions = Math.max(...items.map((item) => item.questionCount || 0), 1)
  return items.map((item) => `
    <tr>
      <td class="strong">${escapeHtml(item.name || 'unknown')}</td>
      <td>${escapeHtml(item.questionCount || 0)}</td>
      <td>${escapeHtml(item.answeredCount || 0)}</td>
      <td>${escapeHtml(item.activeCount || 0)}</td>
      <td>${escapeHtml(item.failedCount || 0)}</td>
      <td>${escapeHtml(formatDuration(item.averageDurationMs))}</td>
      <td>${renderShareBar(item.questionCount || 0, maxQuestions, 'room')}</td>
    </tr>
  `).join('')
}

function renderMemberRows(items) {
  if (!items.length) return '<tr><td colspan="7" class="empty">暂无成员使用数据</td></tr>'
  const maxQuestions = Math.max(...items.map((item) => item.questionCount || 0), 1)
  return items.map((item) => `
    <tr>
      <td class="strong">${escapeHtml(item.name || 'unknown')}</td>
      <td>${escapeHtml(item.questionCount || 0)}</td>
      <td>${escapeHtml(item.answeredCount || 0)}</td>
      <td>${escapeHtml(item.activeCount || 0)}</td>
      <td>${escapeHtml(item.failedCount || 0)}</td>
      <td>${escapeHtml(formatDuration(item.averageDurationMs))}</td>
      <td>${renderShareBar(item.questionCount || 0, maxQuestions, 'member')}</td>
    </tr>
  `).join('')
}
```

- [ ] **Step 5: Replace page layout and CSS**

Replace the current `renderAnalyticsPage()` layout with:

- title `AI 协作驾驶舱`
- executive KPI grid
- `群使用横向对比`
- `AI 提效信号`
- `成员使用情况`
- `弱监控`
- existing recent failures, slow requests, active requests, and recent completions tables

Keep `escapeHtml()` on every rendered value from snapshot data.

- [ ] **Step 6: Run dashboard test**

Run: `node --test test/analyticsPage.test.js`

Expected: PASS.

- [ ] **Step 7: Run full test suite**

Run: `npm test`

Expected: all tests pass.

- [ ] **Step 8: Commit**

```bash
git add src/analyticsPage.js test/analyticsPage.test.js
git commit -m "feat: upgrade analytics management dashboard"
```
