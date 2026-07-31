# Management Analytics Dashboard Design

Date: 2026-07-31

## Summary

Upgrade the bot analytics page from a runtime status page into a management dashboard. The page should help managers see AI adoption, cross-room usage, team member activity, answer reliability, and weak operational monitoring at a glance.

The implementation stays lightweight: server-rendered HTML and CSS in the existing Node service, no chart library, no frontend build step, and no new runtime dependency.

## Goals

- Show AI effectiveness with business-facing metrics: total questions, recent usage, answered count, success rate, average response time, and covered rooms.
- Show horizontal comparison across the three WeChat groups currently using the bot.
- Show team member usage: question count, answered count, failed count, average response time, and recent usage.
- Keep weak monitoring visible: active requests, recent failures, slow requests, and high-level request stages.
- Improve visual quality with dashboard-style CSS: KPI cards, room comparison panels, progress bars, status badges, and readable tables.
- Avoid exposing full sensitive content. Keep only short previews for recent failures, slow requests, and recent completions.

## Non-Goals

- Do not add a frontend framework or chart library.
- Do not add authentication in this iteration.
- Do not add individual performance scoring or ranking language.
- Do not calculate real saved labor hours unless the data model explicitly supports it later.
- Do not store full prompts or full answers.

## Current Context

The project already exposes:

- HTML analytics page at `CALLBACK_ANALYTICS_PATH`.
- JSON analytics at `CALLBACK_ANALYTICS_PATH + .json`.
- Runtime snapshot from `requestTracker.getAnalyticsSnapshot()`.
- SQLite persistence through `requestAnalyticsStore`.
- Existing summaries by speaker, intent, complexity, chat type, lifecycle stage, active requests, recent completed requests, and recent failures.

The current page is operationally useful but reads like a plain status page. It does not emphasize management questions such as:

- Which groups are using AI most?
- Which members are using the bot?
- Is AI usage growing in the last day?
- Are failures or slow requests concentrated in a room or task type?

## Dashboard Layout

### Header

Use a compact management header:

- Title: `AI 协作驾驶舱`
- Subtitle: generated time, persistence status, uptime
- Small status badge for data source: SQLite available or memory-only

### Executive KPI Band

Top KPI cards:

- `历史提问`: total question count
- `近 24 小时`: last day answered count
- `覆盖群数`: distinct room topics with known questions
- `活跃成员`: distinct speakers with known questions
- `成功率`: answered / completed
- `平均响应`: average answered duration

These metrics are descriptive indicators, not ROI claims.

### Room Comparison

Show room usage side by side. Each row or panel includes:

- room name
- total question count
- answered count
- failed count
- active count
- average response time
- question share progress bar relative to the busiest room

This answers the immediate requirement: the bot is in three groups and managers need to see each group's question count.

### AI Effectiveness Signals

Use existing data to show lightweight effectiveness:

- answered questions
- recent 24-hour usage
- success rate
- average and P90 response time
- complex-task share if complexity data exists

Do not label these as saved hours. Use wording like `提效信号` and `使用覆盖`.

### Team Usage

Show a member table:

- member
- question count
- answered count
- failed count
- active count
- average response time
- share bar relative to the most active member

Use neutral labels such as `成员使用情况`, not `绩效排名`.

### Weak Monitoring

Keep monitoring sections below the management summaries:

- active requests
- recent failures
- recent slow requests
- recent completions

Rows only show short previews, never full prompt text.

## Data Model Changes

Add derived fields in `requestTracker.getAnalyticsSnapshot()`:

- `roomQuestionSummary`: grouped question summary by `topic`
- `roomCount`: count of non-empty room topics
- `speakerCount`: count of non-empty speakers
- `slowRequests`: completed items sorted by duration descending, limited to 10
- `effectiveness`: object containing success rate, complex answered count, complex share, recent answered counts, and latency metrics

No SQLite schema change is required because these fields can be derived from existing stored requests and active requests.

## Styling

Use a restrained dashboard style:

- white content panels on a light gray background
- dark header band
- green/blue accents for normal state
- red/amber accents for failures and slow requests
- CSS-only progress bars
- status badges for success, failed, active, and data source
- responsive grids that collapse cleanly on mobile

Avoid decorative gradients, oversized marketing hero sections, and dense dark pages.

## Error Handling

- Missing summaries render empty states.
- Missing topic or speaker falls back to `unknown`.
- Progress bars handle zero values without division errors.
- Memory-only mode still renders the dashboard.
- Existing HTML escaping remains required for all user-controlled values.

## Testing

Add or update tests for:

- dashboard title and KPI labels render
- room question summary renders group names and counts
- team usage renders member rows
- HTML escaping still protects question previews
- snapshot derives `roomQuestionSummary`, `roomCount`, `speakerCount`, and `slowRequests`
- existing tests continue to pass

## Acceptance Criteria

- The analytics page clearly looks like a management dashboard.
- Managers can compare the three WeChat groups by question count.
- Managers can see team member usage without opening logs.
- Weak monitoring remains available below the business summary.
- The page works with current persisted analytics data.
- `npm test` passes.
