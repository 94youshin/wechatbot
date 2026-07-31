# TAPD and Code Agent Router Design

Date: 2026-07-31

## Summary

Add bot-side agent routing for Hermes requests so the WeChat bot can choose a focused agent profile before calling the existing Hermes webhook. The first implementation supports `tapd`, `code`, `hybrid`, and `general` profiles. This keeps the current Hermes integration intact while making prompts, skills, and metadata more precise for TAPD and code-related questions.

## Goals

- Route TAPD/Wiki/requirement/bug/project-progress questions to a TAPD agent profile.
- Route repository/branch/commit/diff/code-review/build-failure questions to a code agent profile.
- Route requests that clearly mention both TAPD and code signals to a hybrid profile.
- Preserve the existing behavior when agent routing is disabled.
- Keep Hermes as the execution engine; the bot only selects the profile and enriches the payload.

## Non-Goals

- Do not create separate Hermes webhooks for TAPD and code in this iteration.
- Do not implement Hermes-side multi-agent orchestration here.
- Do not add write operations to TAPD, Git, CI, or deployment systems.
- Do not redesign message ingestion, callback handling, analytics persistence, or WeChat login behavior.

## Current Context

The bot already has these relevant layers:

- `intentRouter`: classifies broad user intent and creates user-facing task instructions.
- `taskRouter`: combines intent, complexity, risk, context policy, and execution policy.
- `commandRouter`: builds context and metadata, then calls Hermes.
- `hermesClient`: creates the webhook payload, agent instructions, skills, and callback response mode.

The current `engineering` intent includes TAPD, code, database, and Kubernetes signals together. That broad bucket makes Hermes receive a large skill set and generic engineering instructions even when the user asks a narrower TAPD or code question.

## Proposed Architecture

Add a new `agentRouter` module after `taskRouter` and before `hermesClient` payload creation.

```text
WeChat message
  -> intentRouter
  -> taskRouter
  -> agentRouter
  -> commandRouter metadata
  -> hermesClient webhook payload
  -> Hermes
```

`agentRouter` returns an agent profile:

```js
{
  name: 'tapd' | 'code' | 'hybrid' | 'general',
  domain: 'tapd' | 'code' | 'mixed' | 'general',
  reasonCodes: ['agent:tapd', 'signal:bug'],
  skills: ['tapd', 'wiki'],
  instructions: [
    '优先查询实时 TAPD/Wiki 信息。',
    '缺少项目、迭代、需求号或 Bug 号时先反问。'
  ]
}
```

The profile is passed in Hermes metadata as `agentProfile`. `hermesClient` then uses it to narrow `payload.agent.skills` and to append profile-specific instructions to the agent message.

## Agent Selection Rules

The first version is rule-based and deterministic.

TAPD signals:

- `tapd`, `TAPD`
- `wiki`, `需求`, `故事`, `story`, `Bug`, `bug`, `缺陷`
- `迭代`, `版本`, `项目进展`, `任务状态`, `需求状态`

Code signals:

- `代码`, `仓库`, `git`, `分支`, `提交`, `commit`, `diff`
- `review`, `Code Review`, `CR`
- `构建失败`, `编译失败`, `单测失败`, `报错`, `异常`, `堆栈`

Selection:

- TAPD signals only: `tapd`
- Code signals only: `code`
- Both TAPD and code signals: `hybrid`
- No TAPD/code signal: `general`

`general` keeps using the existing Hermes skills and generic agent instructions.

## Skill Resolution

Add explicit skill configuration while preserving `HERMES_SKILLS`.

```env
HERMES_AGENT_ROUTER_ENABLED=true
HERMES_BASE_SKILLS=hermes-agent,webhook-integration,humanizer
HERMES_TAPD_AGENT_SKILLS=tapd,wiki
HERMES_CODE_AGENT_SKILLS=code,git,code-review
```

Resolution rules:

- If `HERMES_AGENT_ROUTER_ENABLED=false`, use existing `HERMES_SKILLS` unchanged.
- `general` uses `HERMES_SKILLS`.
- `tapd` uses base skills plus TAPD skills.
- `code` uses base skills plus code skills.
- `hybrid` uses base skills plus TAPD and code skills.
- Duplicates are removed while preserving order.
- If a domain-specific skill list is empty, the router still selects the profile but falls back to `HERMES_SKILLS` for executable skills.

The default skill names are intentionally configurable because actual Hermes subscription names may differ across deployments.

## Prompt Behavior

TAPD profile instructions:

- Prefer real-time TAPD/Wiki lookup over memory when available.
- Ask for project, iteration, requirement ID, story ID, or bug ID when the request is under-specified.
- Do not invent TAPD status, owners, dates, priorities, or links.
- Summarize as status, key facts, risk, and next action.

Code profile instructions:

- Prefer repository, branch, commit, diff, and code-review evidence.
- Ask for repository, branch, commit ID, log, or error details when under-specified.
- Do not invent code paths, commits, authors, or test results.
- Summarize as evidence, likely cause, impact, and next action.

Hybrid profile instructions:

- First establish TAPD/requirement/bug background.
- Then inspect code evidence.
- Separate facts from inference.
- Summarize as requirement or defect background, code evidence, conclusion, and next action.

## Metadata and Payload Contract

`commandRouter` enriches the existing metadata:

```js
{
  agentProfile: {
    name: 'code',
    domain: 'code',
    reasonCodes: ['agent:code', 'signal:code-review'],
    skills: ['hermes-agent', 'webhook-integration', 'humanizer', 'code', 'git', 'code-review'],
    instructions: ['优先查询仓库、分支、提交和 diff 证据。']
  }
}
```

`hermesClient` uses `metadata.agentProfile.skills` for `payload.agent.skills` when routing is enabled. It also includes a concise `agentProfile` object in the top-level payload for observability.

Callback behavior, `CALLBACK_CORRELATION_ID`, and `agent.responseMode=callback` remain unchanged.

## Error Handling

- Agent routing must never block the main request path. Invalid or empty routing input falls back to `general`.
- Empty domain skill lists fall back to `HERMES_SKILLS`.
- Unknown profile names are normalized to `general`.
- Hermes HTTP errors continue to use the existing `askHermes` error path.
- Under-specified TAPD/code questions should produce a targeted clarification request from Hermes instead of a broad generic answer.

## Observability

Add agent profile fields to request metadata and tracker updates:

- `agentProfile.name`
- `agentProfile.domain`
- `agentProfile.reasonCodes`

The existing analytics page can continue to work without schema changes because this iteration does not require persisted agent-profile reporting. A later analytics iteration can add profile-level aggregations.

## Testing

Add unit tests for:

- TAPD questions route to `tapd`.
- Code review or repository questions route to `code`.
- Questions combining TAPD bug context and code investigation route to `hybrid`.
- Unrelated chat routes to `general`.
- Disabling `HERMES_AGENT_ROUTER_ENABLED` preserves `HERMES_SKILLS` behavior.
- Webhook payload uses profile-specific skills when routing is enabled.
- Webhook payload keeps callback response mode and correlation ID behavior unchanged.

## Acceptance Criteria

- A TAPD question produces `metadata.agentProfile.name === 'tapd'`.
- A code question produces `metadata.agentProfile.name === 'code'`.
- A mixed TAPD/code question produces `metadata.agentProfile.name === 'hybrid'`.
- Hermes receives a narrower `agent.skills` list for TAPD/code/hybrid profiles.
- Existing tests continue to pass.
- The feature can be disabled with `HERMES_AGENT_ROUTER_ENABLED=false`.
