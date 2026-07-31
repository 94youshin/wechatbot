# Analytics 16x9 Tabs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the approved 16:9 tabbed AI usage dashboard on the production `/stats` page.

**Architecture:** Keep `/stats` server-rendered by `src/analyticsPage.js` and fed by `requestTracker.getAnalyticsSnapshot()`. Add a small last-seven-days trend aggregate to the snapshot, then render the page with fixed 16:9 layout, tab panels, SVG charts, and group detail modals using the existing snapshot fields.

**Tech Stack:** Node.js ESM, built-in `node:test`, plain server-rendered HTML/CSS/JS, inline SVG charts, no new runtime dependency.

## Global Constraints

- Keep the existing `/stats` HTML path and `/stats.json` JSON path.
- Keep the default management range as last seven days.
- Do not change the SQLite schema in this task.
- Keep only short previews in analytics output.
- Escape every user-controlled value rendered into HTML.
- Use neutral management wording; member data shows usage coverage, not personal performance scoring.
- Keep the dashboard as a single 16:9 viewport with tabs or modals instead of requiring vertical scrolling.

---

### Task 1: Add Last-Seven-Days Trend Data

**Files:**
- Create: `src/analyticsTrend.js`
- Modify: `src/requestTracker.js`
- Modify: `src/requestAnalyticsStore.js`
- Modify: `test/requestTracker.test.js`
- Modify: `test/requestAnalyticsStore.test.js`

**Interfaces:**
- Consumes: `completedItems` and `activeItems` sanitized by `analyticsItem()`
- Produces: `snapshot.dailyQuestionTrend: Array<{ date: string, label: string, questionCount: number, answeredCount: number, failedCount: number, activeCount: number, rooms: Array<{ name: string, questionCount: number }> }>` from memory data or SQLite data without `historyLimit` truncation.

- [ ] **Step 1: Write the failing test**

Add a test to `test/requestTracker.test.js`:

```js
test('analytics snapshot includes last seven day question trend', () => {
  let currentTime = Date.UTC(2026, 6, 31, 12, 0, 0)
  const tracker = createRequestTracker({ now: () => currentTime })

  currentTime = Date.UTC(2026, 6, 25, 10, 0, 0)
  tracker.register('day-1', { chatType: 'room', topic: '研发一群', speaker: '杨进', commandText: '查接口' })
  currentTime = Date.UTC(2026, 6, 25, 10, 1, 0)
  tracker.complete('day-1', 'done')

  currentTime = Date.UTC(2026, 6, 31, 9, 0, 0)
  tracker.register('day-7', { chatType: 'room', topic: '研发二群', speaker: '李四', commandText: '查需求' })
  currentTime = Date.UTC(2026, 6, 31, 9, 2, 0)
  tracker.fail('day-7', 'failed')

  currentTime = Date.UTC(2026, 6, 31, 12, 0, 0)
  const snapshot = tracker.getAnalyticsSnapshot()

  assert.equal(snapshot.dailyQuestionTrend.length, 7)
  assert.deepEqual(
    snapshot.dailyQuestionTrend.map((item) => item.date),
    ['2026-07-25', '2026-07-26', '2026-07-27', '2026-07-28', '2026-07-29', '2026-07-30', '2026-07-31']
  )
  assert.equal(snapshot.dailyQuestionTrend[0].questionCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[6].questionCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[6].failedCount, 1)
  assert.equal(snapshot.dailyQuestionTrend[6].rooms[0].name, '研发二群')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/requestTracker.test.js`

Expected: FAIL because `dailyQuestionTrend` is not in the snapshot.

- [ ] **Step 3: Implement minimal aggregation**

Create `src/analyticsTrend.js` with helper functions that build seven local-date buckets ending at `generatedAt`, count questions by `createdAt`, and sort room counts descending by `questionCount`. Import that helper from `src/requestTracker.js`.

Add `getDailyQuestionTrend()` to `src/requestAnalyticsStore.js`. Query all `requests` rows with `created_at` inside the seven-day lookback, without a `LIMIT`, and pass them through the shared helper. In `getAnalyticsSnapshot()`, prefer `store.getDailyQuestionTrend({ generatedAt })` and fall back to in-memory `completedItems + activeItems`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/requestTracker.test.js`

Expected: PASS.

### Task 2: Render 16:9 Tabbed Stats Dashboard

**Files:**
- Modify: `src/analyticsPage.js`
- Modify: `test/analyticsPage.test.js`

**Interfaces:**
- Consumes: `snapshot.dailyQuestionTrend`, `snapshot.roomQuestionSummary`, `snapshot.speakerQuestionSummary`, `snapshot.intentSummary`, `snapshot.slowRequests`, `snapshot.recentFailed`, `snapshot.active`
- Produces: `/stats` HTML with `.app { aspect-ratio: 16 / 9; }`, five tab panels, SVG charts, and group modals.

- [ ] **Step 1: Write the failing test**

Update `test/analyticsPage.test.js` to assert:

```js
  assert.match(html, /AI 协作使用看板/)
  assert.match(html, /aspect-ratio: 16 \\/ 9/)
  assert.match(html, /data-tab="overview"/)
  assert.match(html, /data-tab="groups"/)
  assert.match(html, /data-tab="members"/)
  assert.match(html, /data-tab="types"/)
  assert.match(html, /data-tab="monitor"/)
  assert.match(html, /近七天群提问趋势图/)
  assert.match(html, /问题类型分布/)
  assert.match(html, /data-modal="room-0"/)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/analyticsPage.test.js`

Expected: FAIL because the production page is still the old scroll-based dashboard.

- [ ] **Step 3: Implement production renderer**

Replace the scroll-based layout in `src/analyticsPage.js` with the approved 16:9 app shell, tab buttons, five panels, CSS-styled tables/cards, SVG trend charts, donut/bar/heatmap visuals, and modal markup. Keep existing escaping helpers and reuse existing snapshot summaries.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/analyticsPage.test.js`

Expected: PASS.

### Task 3: Verify and Commit

**Files:**
- Modify: `docs/prototypes/ai-dashboard-7d-static.html`
- Modify: `docs/superpowers/plans/2026-07-31-analytics-16x9-tabs.md`
- Create: `src/analyticsTrend.js`
- Modify: `src/analyticsPage.js`
- Modify: `src/requestAnalyticsStore.js`
- Modify: `src/requestTracker.js`
- Modify: `test/analyticsPage.test.js`
- Modify: `test/requestAnalyticsStore.test.js`
- Modify: `test/requestTracker.test.js`

**Interfaces:**
- Produces: committed implementation and preserved static prototype.

- [ ] **Step 1: Run focused tests**

Run:

```bash
node --test test/requestTracker.test.js
node --test test/requestAnalyticsStore.test.js
node --test test/analyticsPage.test.js
```

Expected: PASS.

- [ ] **Step 2: Run full suite**

Run: `npm test`

Expected: PASS.

- [ ] **Step 3: Inspect diff**

Run: `git diff -- src/analyticsTrend.js src/analyticsPage.js src/requestAnalyticsStore.js src/requestTracker.js test/analyticsPage.test.js test/requestAnalyticsStore.test.js test/requestTracker.test.js docs/superpowers/plans/2026-07-31-analytics-16x9-tabs.md docs/prototypes/ai-dashboard-7d-static.html`

Expected: Diff only contains the dashboard implementation, trend aggregate, tests, plan, and prototype.

- [ ] **Step 4: Commit**

Run:

```bash
git add docs/prototypes/ai-dashboard-7d-static.html docs/superpowers/plans/2026-07-31-analytics-16x9-tabs.md src/analyticsTrend.js src/analyticsPage.js src/requestAnalyticsStore.js src/requestTracker.js test/analyticsPage.test.js test/requestAnalyticsStore.test.js test/requestTracker.test.js
git commit -m "feat: add 16x9 analytics dashboard"
```
