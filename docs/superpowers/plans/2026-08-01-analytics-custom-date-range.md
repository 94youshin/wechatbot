# Analytics Custom Date Range Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a date selector to the analytics dashboard while preserving half-month and one-month quick buttons.

**Architecture:** Extend the existing analytics range helper to normalize either preset ranges or a validated custom date window. Pass the resolved window through `/stats`, `/stats.json`, `requestTracker.getAnalyticsSnapshot()`, SQLite trend aggregation, and the server-rendered dashboard controls.

**Tech Stack:** Node.js ESM, built-in `node:test`, plain server-rendered HTML/CSS/JS, optional Playwright layout verification if available.

## Global Constraints

- Preset buttons must include near half-month and near one-month: `15d` and `30d`.
- Custom date range maximum is 30 days inclusive.
- Custom `start` and `end` query parameters take priority over `range`.
- Invalid custom dates or date spans over 30 days fall back to default `7d`.
- Selected date window affects trend and heatmap data; historical cumulative metrics keep their existing historical scope.
- Static prototype service on port `9450` must remain stopped.
- Refresh the color palette with brighter grass-green and supporting vivid accents without restructuring the whole page.

---

### Task 1: Parse Custom Date Windows

**Files:**
- Modify: `src/analyticsRange.js`
- Modify: `src/callbackServer.js`
- Modify: `test/analyticsRange.test.js`

**Interfaces:**
- Produces: `normalizeAnalyticsWindow({ range, start, end }, generatedAt)`
- Produces: `/stats?start=YYYY-MM-DD&end=YYYY-MM-DD` snapshot options

- [x] **Step 1: Write failing tests**

Assert preset `15d`, custom start/end parsing, custom priority over `range`, and fallback for ranges over 30 days.

- [x] **Step 2: Implement parsing**

Add strict local-date parsing, 30-day inclusive span validation, and URL query extraction for `start` and `end`.

- [x] **Step 3: Verify**

Run: `node --test test/analyticsRange.test.js`

### Task 2: Apply Custom Window to Trend Aggregation

**Files:**
- Modify: `src/analyticsTrend.js`
- Modify: `src/requestTracker.js`
- Modify: `src/requestAnalyticsStore.js`
- Modify: `test/requestTracker.test.js`
- Modify: `test/requestAnalyticsStore.test.js`

**Interfaces:**
- Consumes: `getAnalyticsSnapshot({ trendStartDate, trendEndDate })`
- Produces: `snapshot.trendMode`, `snapshot.trendStartDate`, `snapshot.trendEndDate`, and bucket count matching the custom window.

- [x] **Step 1: Write failing tests**

Assert custom windows include the selected first and last dates and exclude rows outside the window in memory and SQLite modes.

- [x] **Step 2: Implement windowed buckets**

Teach `buildDailyQuestionTrend()` and `getDailyQuestionTrend()` to use explicit start/end dates when provided.

- [x] **Step 3: Verify**

Run: `node --test test/requestTracker.test.js test/requestAnalyticsStore.test.js`

### Task 3: Render Date Selector and Palette

**Files:**
- Modify: `src/analyticsPage.js`
- Modify: `test/analyticsPage.test.js`

**Interfaces:**
- Consumes: snapshot window metadata.
- Produces: quick links for `7d`, `15d`, `30d`, date inputs for `start` and `end`, an apply button, and brighter CSS colors.

- [x] **Step 1: Write failing tests**

Assert range links, date input values, custom label, and selected custom chip render.

- [x] **Step 2: Implement controls and CSS**

Render a compact GET form in the header and adjust CSS variables to use brighter green/blue/cyan accents.

- [x] **Step 3: Verify**

Run: `node --test test/analyticsPage.test.js`

### Task 4: Verify Layout and Commit

**Files:**
- All files above.

- [x] **Step 1: Run test suite**

Run: `npm test`

- [x] **Step 2: Verify layout**

Use Playwright if available to render the dashboard HTML at 16:9 viewports and check that `.app` stays within the viewport and the header/date controls do not overflow.

- [x] **Step 3: Verify static service**

Run: `ss -ltnp | rg ':9450' || true`

- [ ] **Step 4: Commit**

Run:

```bash
git add docs/superpowers/plans/2026-08-01-analytics-custom-date-range.md src/analyticsRange.js src/analyticsTrend.js src/callbackServer.js src/requestTracker.js src/requestAnalyticsStore.js src/analyticsPage.js test/analyticsRange.test.js test/requestTracker.test.js test/requestAnalyticsStore.test.js test/analyticsPage.test.js
git commit -m "feat: add custom analytics date range"
```
