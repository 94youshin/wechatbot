# Analytics Range Selector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add manual time-range selection to the production `/stats` and `/stats.json` analytics endpoints.

**Architecture:** Keep `/stats` server-rendered. Parse `range=7d|14d|30d` from the request URL, pass the normalized number of days into `requestTracker.getAnalyticsSnapshot({ trendDays })`, and render range links in the dashboard header. SQLite trend aggregation must query the full selected local-date window without `historyLimit` truncation.

**Tech Stack:** Node.js ESM, built-in `node:test`, plain HTML/CSS, no new runtime dependency.

## Global Constraints

- Keep `/stats` and `/stats.json` paths unchanged.
- Supported manual ranges are 7, 14, and 30 days; invalid values fall back to 7 days.
- Selected range affects trend and heatmap data; historical cumulative metrics keep their existing historical scope.
- Do not restart or keep the static prototype server.
- Do not change SQLite schema.

---

### Task 1: Range Parsing

**Files:**
- Create: `src/analyticsRange.js`
- Modify: `src/callbackServer.js`
- Test: `test/analyticsRange.test.js`

**Interfaces:**
- Produces: `normalizeAnalyticsRange(value): 7 | 14 | 30`
- Produces: `analyticsSnapshotOptionsFromUrl(requestUrl): { trendDays: number }`

- [ ] **Step 1: Write failing tests**

Assert that `14d` and `30` parse correctly and invalid values fall back to `7`. Assert that `/stats?range=14d` produces `{ trendDays: 14 }`.

- [ ] **Step 2: Implement parser and callback integration**

Create `src/analyticsRange.js`, export the range options and parser, and use it in `src/callbackServer.js` for both HTML and JSON analytics endpoints.

- [ ] **Step 3: Verify**

Run: `node --test test/analyticsRange.test.js`

### Task 2: Snapshot Range Support

**Files:**
- Modify: `src/requestTracker.js`
- Modify: `src/requestAnalyticsStore.js`
- Modify: `test/requestTracker.test.js`
- Modify: `test/requestAnalyticsStore.test.js`

**Interfaces:**
- Consumes: `getAnalyticsSnapshot({ trendDays })`
- Produces: `snapshot.trendDays`, `snapshot.dailyQuestionTrend.length === trendDays`

- [ ] **Step 1: Write failing tests**

Assert in-memory and SQLite-backed snapshots return 14 buckets when called with `{ trendDays: 14 }`, even when SQLite `historyLimit` is `1`.

- [ ] **Step 2: Implement snapshot support**

Normalize `trendDays`, pass it to `store.getDailyQuestionTrend({ days })`, fall back to `buildDailyQuestionTrend(..., trendDays)`, and include `trendDays` in the snapshot.

- [ ] **Step 3: Verify**

Run: `node --test test/requestTracker.test.js test/requestAnalyticsStore.test.js`

### Task 3: Dashboard Links

**Files:**
- Modify: `src/analyticsPage.js`
- Modify: `test/analyticsPage.test.js`

**Interfaces:**
- Consumes: `snapshot.trendDays`
- Produces: range chips linking to `?range=7d`, `?range=14d`, and `?range=30d`.

- [ ] **Step 1: Write failing test**

Assert that the dashboard renders range links and uses the selected range in labels.

- [ ] **Step 2: Implement rendering**

Render range chips as links, highlight the selected range, and update trend labels to use the selected number of days.

- [ ] **Step 3: Verify**

Run: `node --test test/analyticsPage.test.js`

### Task 4: Final Verification

**Files:**
- All files above.

- [ ] **Step 1: Run focused tests**

Run: `node --test test/analyticsRange.test.js test/requestTracker.test.js test/requestAnalyticsStore.test.js test/analyticsPage.test.js`

- [ ] **Step 2: Run full suite**

Run: `npm test`

- [ ] **Step 3: Verify static server is stopped**

Run: `ss -ltnp | rg ':9450' || true`

- [ ] **Step 4: Commit**

Run:

```bash
git add docs/superpowers/plans/2026-08-01-analytics-range-selector.md src/analyticsRange.js src/callbackServer.js src/requestTracker.js src/requestAnalyticsStore.js src/analyticsPage.js test/analyticsRange.test.js test/requestTracker.test.js test/requestAnalyticsStore.test.js test/analyticsPage.test.js
git commit -m "feat: add analytics range selector"
```
