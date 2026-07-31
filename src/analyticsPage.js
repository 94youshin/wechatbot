import { formatTimestamp } from './logging.js'
import { formatDuration } from './requestTracker.js'

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatTime(value) {
  if (!value) return '-'
  return formatTimestamp(new Date(value))
}

function numberText(value) {
  return String(Number(value || 0))
}

function formatPercent(value) {
  return `${Math.round(Number(value || 0) * 100)}%`
}

function statusBadge(label, tone = 'neutral') {
  return `<span class="badge ${escapeHtml(tone)}">${escapeHtml(label)}</span>`
}

function metric(label, value, hint = '', tone = '') {
  return `
    <section class="metric ${escapeHtml(tone)}">
      <div class="metric-label">${escapeHtml(label)}</div>
      <div class="metric-value">${escapeHtml(value)}</div>
      ${hint ? `<div class="metric-hint">${escapeHtml(hint)}</div>` : ''}
    </section>
  `
}

function progressBar(value, max, className = '') {
  const width = max > 0 ? Math.max(3, Math.min(100, Math.round((Number(value || 0) / max) * 100))) : 0
  return `<span class="bar ${escapeHtml(className)}"><span style="width:${width}%"></span></span>`
}

function shareBar(value, max, className = '') {
  const width = max > 0 ? Math.max(4, Math.min(100, Math.round((Number(value || 0) / max) * 100))) : 0
  return `<span class="share-bar ${escapeHtml(className)}"><span style="width:${width}%"></span></span>`
}

function safeItems(items) {
  return Array.isArray(items) ? items : []
}

function renderRoomRows(items) {
  if (!items.length) {
    return '<tr><td colspan="7" class="empty">暂无群使用数据</td></tr>'
  }

  const maxQuestions = Math.max(...items.map((item) => item.questionCount || 0), 1)
  return items.map((item) => `
    <tr>
      <td class="strong">${escapeHtml(item.name || 'unknown')}</td>
      <td>${escapeHtml(item.questionCount || 0)}</td>
      <td>${escapeHtml(item.answeredCount || 0)}</td>
      <td>${escapeHtml(item.activeCount || 0)}</td>
      <td>${escapeHtml(item.failedCount || 0)}</td>
      <td>${escapeHtml(formatDuration(item.averageDurationMs))}</td>
      <td>${shareBar(item.questionCount || 0, maxQuestions, 'room')}</td>
    </tr>
  `).join('')
}

function renderMemberRows(items) {
  if (!items.length) {
    return '<tr><td colspan="7" class="empty">暂无成员使用数据</td></tr>'
  }

  const maxQuestions = Math.max(...items.map((item) => item.questionCount || 0), 1)
  return items.map((item) => `
    <tr>
      <td class="strong">${escapeHtml(item.name || 'unknown')}</td>
      <td>${escapeHtml(item.questionCount || 0)}</td>
      <td>${escapeHtml(item.answeredCount || 0)}</td>
      <td>${escapeHtml(item.activeCount || 0)}</td>
      <td>${escapeHtml(item.failedCount || 0)}</td>
      <td>${escapeHtml(formatDuration(item.averageDurationMs))}</td>
      <td>${shareBar(item.questionCount || 0, maxQuestions, 'member')}</td>
    </tr>
  `).join('')
}

function renderLifecycleRows(items) {
  if (!items.length) {
    return '<tr><td colspan="6" class="empty">暂无生命周期数据</td></tr>'
  }

  return items.map((item) => `
    <tr>
      <td class="strong">${escapeHtml(item.name || 'unknown')}</td>
      <td>${escapeHtml(item.questionCount || 0)}</td>
      <td>${escapeHtml(item.answeredCount || 0)}</td>
      <td>${escapeHtml(item.activeCount || 0)}</td>
      <td>${escapeHtml(item.failedCount || 0)}</td>
      <td>${escapeHtml(formatDuration(item.averageDurationMs))}</td>
    </tr>
  `).join('')
}

function renderSummaryRows(label, items) {
  if (!items.length) {
    return `<tr><td>${escapeHtml(label)}</td><td colspan="8" class="empty">暂无数据</td></tr>`
  }

  return items.map((item) => `
    <tr>
      <td>${escapeHtml(label)}</td>
      <td class="strong">${escapeHtml(item.name || 'unknown')}</td>
      <td>${escapeHtml(item.answeredCount || 0)}</td>
      <td>${escapeHtml(item.failedCount || 0)}</td>
      <td>${escapeHtml(formatPercent(item.failureRate))}</td>
      <td>${escapeHtml(formatDuration(item.averageDurationMs))}</td>
      <td>${escapeHtml(formatDuration(item.p50DurationMs))}</td>
      <td>${escapeHtml(formatDuration(item.p90DurationMs))}</td>
      <td>${escapeHtml(item.completedCount || 0)}</td>
    </tr>
  `).join('')
}

function renderRecentRows(items) {
  if (!items.length) {
    return '<tr><td colspan="8" class="empty">暂无完成记录</td></tr>'
  }

  const maxDuration = Math.max(...items.map((item) => item.durationMs || 0), 1)
  return items.map((item) => `
    <tr>
      <td>${escapeHtml(formatTime(item.completedAt))}</td>
      <td>${escapeHtml(item.chatType || '-')}</td>
      <td>${escapeHtml(item.topic || '-')}</td>
      <td>${escapeHtml(item.speaker || '-')}</td>
      <td>${escapeHtml(item.intent || '-')}</td>
      <td>${escapeHtml(formatDuration(item.durationMs))}</td>
      <td>${progressBar(item.durationMs || 0, maxDuration, item.status === 'failed' ? 'failed' : '')}</td>
      <td>${escapeHtml(item.preview || '-')}</td>
    </tr>
  `).join('')
}

function renderSlowRows(items) {
  if (!items.length) {
    return '<tr><td colspan="7" class="empty">暂无慢请求样本</td></tr>'
  }

  const maxDuration = Math.max(...items.map((item) => item.durationMs || 0), 1)
  return items.map((item) => `
    <tr>
      <td>${escapeHtml(formatTime(item.completedAt))}</td>
      <td>${escapeHtml(item.topic || '-')}</td>
      <td>${escapeHtml(item.speaker || '-')}</td>
      <td>${escapeHtml(item.intent || '-')}</td>
      <td>${escapeHtml(formatDuration(item.durationMs))}</td>
      <td>${progressBar(item.durationMs || 0, maxDuration, 'slow')}</td>
      <td>${escapeHtml(item.preview || '-')}</td>
    </tr>
  `).join('')
}

function renderActiveRows(items) {
  if (!items.length) {
    return '<tr><td colspan="10" class="empty">暂无处理中请求</td></tr>'
  }

  return items.map((item) => `
    <tr>
      <td>${statusBadge(item.stage || '-', 'active')}</td>
      <td>${escapeHtml(item.status || '-')}</td>
      <td>${escapeHtml(item.chatType || '-')}</td>
      <td>${escapeHtml(item.intent || '-')}</td>
      <td>${escapeHtml(item.complexity || '-')}</td>
      <td>${escapeHtml(item.route || '-')}</td>
      <td>${escapeHtml(item.topic || '-')}</td>
      <td>${escapeHtml(item.speaker || '-')}</td>
      <td>${escapeHtml(formatDuration(item.elapsedMs))}</td>
      <td>${escapeHtml(item.preview || '-')}</td>
    </tr>
  `).join('')
}

function renderFailureRows(items) {
  if (!items.length) {
    return '<tr><td colspan="8" class="empty">暂无失败记录</td></tr>'
  }

  return items.map((item) => `
    <tr>
      <td>${escapeHtml(formatTime(item.completedAt))}</td>
      <td>${escapeHtml(item.chatType || '-')}</td>
      <td>${escapeHtml(item.intent || '-')}</td>
      <td>${escapeHtml(item.complexity || '-')}</td>
      <td>${escapeHtml(item.topic || '-')}</td>
      <td>${escapeHtml(item.speaker || '-')}</td>
      <td>${escapeHtml(item.result || '-')}</td>
      <td>${escapeHtml(item.preview || '-')}</td>
    </tr>
  `).join('')
}

export function renderAnalyticsPage(snapshot) {
  const generatedAt = formatTime(snapshot.generatedAt)
  const totalQuestionCount = snapshot.totalQuestionCount ?? snapshot.completedCount ?? 0
  const roomItems = safeItems(snapshot.roomQuestionSummary)
  const speakerItems = safeItems(snapshot.speakerQuestionSummary)
  const recentCompleted = safeItems(snapshot.recentCompleted)
  const recentFailed = safeItems(snapshot.recentFailed)
  const activeItems = safeItems(snapshot.active)
  const slowRequests = safeItems(snapshot.slowRequests)
  const effectiveness = snapshot.effectiveness || {}
  const successRate = snapshot.completedCount > 0
    ? snapshot.answeredCount / snapshot.completedCount
    : 1
  const effectiveSuccessRate = Number.isFinite(Number(effectiveness.successRate))
    ? Number(effectiveness.successRate)
    : successRate
  const persistenceText = snapshot.persistence?.available ? 'SQLite 持久化' : '内存统计'
  const persistenceTone = snapshot.persistence?.available ? 'good' : 'warn'
  const avgHint = snapshot.answeredCount > 0
    ? `P50 ${formatDuration(snapshot.p50DurationMs)} / P90 ${formatDuration(snapshot.p90DurationMs)}`
    : '暂无样本'

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="15">
  <title>AI 协作驾驶舱</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f4f6f8;
      --panel: #ffffff;
      --text: #1f2933;
      --muted: #637083;
      --line: #d9e0e8;
      --header: #18212d;
      --header-soft: #253242;
      --green: #13795b;
      --blue: #2563a8;
      --amber: #b7791f;
      --red: #b42318;
      --soft-green: #e8f5ef;
      --soft-blue: #e8f1fb;
      --soft-amber: #fff4df;
      --soft-red: #fdebea;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      font-size: 14px;
      letter-spacing: 0;
    }
    header {
      background: var(--header);
      color: #ffffff;
      padding: 22px 24px;
      border-bottom: 1px solid #111923;
    }
    .header-inner {
      width: min(1240px, 100%);
      margin: 0 auto;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 18px;
    }
    h1 {
      margin: 0;
      font-size: 26px;
      line-height: 1.25;
      font-weight: 720;
    }
    h2 {
      margin: 0;
      font-size: 17px;
      line-height: 1.3;
      font-weight: 680;
    }
    .sub {
      color: #c7d1dd;
      margin-top: 8px;
      line-height: 1.5;
    }
    main {
      width: min(1240px, 100%);
      margin: 0 auto;
      padding: 20px 24px 34px;
    }
    .badge-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      min-height: 24px;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 650;
      background: #eef2f6;
      color: #344054;
      white-space: nowrap;
    }
    .badge.good { background: var(--soft-green); color: var(--green); }
    .badge.warn { background: var(--soft-amber); color: var(--amber); }
    .badge.active { background: var(--soft-blue); color: var(--blue); }
    .badge.failed { background: var(--soft-red); color: var(--red); }
    .metrics {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 16px;
    }
    .metric {
      min-height: 120px;
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 16px;
      box-shadow: 0 1px 2px rgba(20, 30, 40, 0.04);
    }
    .metric.primary { border-top: 3px solid var(--blue); }
    .metric.good { border-top: 3px solid var(--green); }
    .metric.warn { border-top: 3px solid var(--amber); }
    .metric-label {
      color: var(--muted);
      font-size: 13px;
      line-height: 1.35;
    }
    .metric-value {
      margin-top: 12px;
      font-size: 32px;
      line-height: 1;
      font-weight: 760;
    }
    .metric-hint {
      margin-top: 12px;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.45;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(340px, 0.65fr);
      gap: 14px;
      margin-top: 14px;
    }
    .section {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 16px;
      overflow: hidden;
      box-shadow: 0 1px 2px rgba(20, 30, 40, 0.04);
    }
    .section + .section {
      margin-top: 14px;
    }
    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }
    .section-note {
      color: var(--muted);
      font-size: 12px;
      line-height: 1.4;
      text-align: right;
    }
    .effect-list {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
    }
    .effect-item {
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 12px;
      background: #fbfcfd;
    }
    .effect-label {
      color: var(--muted);
      font-size: 12px;
      margin-bottom: 8px;
    }
    .effect-value {
      font-size: 22px;
      line-height: 1;
      font-weight: 740;
    }
    .effect-hint {
      margin-top: 8px;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.4;
    }
    h3 {
      margin: 0 0 10px;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.35;
      font-weight: 680;
    }
    .table-wrap {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      min-width: 900px;
    }
    th, td {
      border-top: 1px solid var(--line);
      padding: 11px 8px;
      text-align: left;
      vertical-align: middle;
      white-space: nowrap;
    }
    th {
      color: var(--muted);
      font-weight: 650;
      font-size: 12px;
      background: #fbfcfd;
    }
    td:last-child {
      white-space: normal;
      min-width: 240px;
    }
    .strong {
      font-weight: 680;
      color: var(--text);
    }
    .empty {
      color: var(--muted);
      text-align: center;
      padding: 28px 8px;
    }
    .bar,
    .share-bar {
      display: block;
      width: 132px;
      height: 8px;
      background: #e6ebf1;
      border-radius: 999px;
      overflow: hidden;
      margin-top: 3px;
    }
    .bar span,
    .share-bar span {
      display: block;
      height: 100%;
      background: var(--green);
    }
    .share-bar.room span { background: var(--blue); }
    .share-bar.member span { background: var(--green); }
    .bar.slow span { background: var(--amber); }
    .bar.failed span { background: var(--red); }
    .monitor-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
      margin-top: 14px;
    }
    @media (max-width: 980px) {
      .metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .grid-2 { grid-template-columns: 1fr; }
      .header-inner { flex-direction: column; }
      .badge-row { justify-content: flex-start; }
    }
    @media (max-width: 640px) {
      header { padding: 18px 16px; }
      main { padding: 16px; }
      .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .metric-value { font-size: 28px; }
      .section-head { align-items: flex-start; flex-direction: column; }
      .section-note { text-align: left; }
    }
    @media (max-width: 460px) {
      .metrics { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <header>
    <div class="header-inner">
      <div>
        <h1>AI 协作驾驶舱</h1>
        <div class="sub">更新时间：${escapeHtml(generatedAt)}，进程运行 ${escapeHtml(formatDuration(snapshot.uptimeMs))}</div>
      </div>
      <div class="badge-row">
        ${statusBadge(persistenceText, persistenceTone)}
        ${statusBadge(activeItems.length > 0 ? `处理中 ${activeItems.length}` : '运行正常', activeItems.length > 0 ? 'active' : 'good')}
      </div>
    </div>
  </header>
  <main>
    <div class="metrics">
      ${metric('历史提问', numberText(totalQuestionCount), `覆盖 ${roomItems.length || snapshot.roomCount || 0} 个会话`, 'primary')}
      ${metric('近 24 小时', numberText(effectiveness.lastDayAnsweredCount ?? snapshot.lastDayAnsweredCount), `近 1 小时 ${numberText(effectiveness.lastHourAnsweredCount ?? snapshot.lastHourAnsweredCount)}`, 'good')}
      ${metric('覆盖群数', numberText(snapshot.roomCount ?? roomItems.length), `群横向对比 ${roomItems.length} 条`, 'primary')}
      ${metric('活跃成员', numberText(snapshot.speakerCount ?? speakerItems.length), `成员使用记录 ${speakerItems.length} 条`, 'primary')}
      ${metric('成功率', formatPercent(effectiveSuccessRate), `完成 ${numberText(snapshot.completedCount)} / 失败 ${numberText(snapshot.failedCount)}`, effectiveSuccessRate >= 0.9 ? 'good' : 'warn')}
      ${metric('平均响应', formatDuration(snapshot.averageDurationMs), avgHint, 'warn')}
    </div>

    <div class="grid-2">
      <section class="section">
        <div class="section-head">
          <h2>群使用横向对比</h2>
          <div class="section-note">按提问数排序，适合看三个群的 AI 使用覆盖</div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>群/会话</th>
                <th>提问数</th>
                <th>已解答</th>
                <th>处理中</th>
                <th>失败</th>
                <th>平均响应</th>
                <th>使用占比</th>
              </tr>
            </thead>
            <tbody>${renderRoomRows(roomItems)}</tbody>
          </table>
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <h2>AI 提效信号</h2>
          <div class="section-note">基于使用量和响应质量的弱指标</div>
        </div>
        <div class="effect-list">
          <div class="effect-item">
            <div class="effect-label">已解答问题</div>
            <div class="effect-value">${escapeHtml(numberText(effectiveness.answeredCount ?? snapshot.answeredCount))}</div>
            <div class="effect-hint">近 24 小时 ${escapeHtml(numberText(effectiveness.lastDayAnsweredCount ?? snapshot.lastDayAnsweredCount))}</div>
          </div>
          <div class="effect-item">
            <div class="effect-label">复杂任务占比</div>
            <div class="effect-value">${escapeHtml(formatPercent(effectiveness.complexShare || 0))}</div>
            <div class="effect-hint">复杂任务 ${escapeHtml(numberText(effectiveness.complexAnsweredCount || 0))} 个</div>
          </div>
          <div class="effect-item">
            <div class="effect-label">响应稳定性</div>
            <div class="effect-value">${escapeHtml(formatDuration(effectiveness.p90DurationMs ?? snapshot.p90DurationMs))}</div>
            <div class="effect-hint">P90 响应耗时，平均 ${escapeHtml(formatDuration(effectiveness.averageDurationMs ?? snapshot.averageDurationMs))}</div>
          </div>
        </div>
      </section>
    </div>

    <section class="section">
      <div class="section-head">
        <h2>成员使用情况</h2>
        <div class="section-note">只展示使用覆盖，不作为个人绩效评价</div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>成员</th>
              <th>提问数</th>
              <th>已解答</th>
              <th>处理中</th>
              <th>失败</th>
              <th>平均响应</th>
              <th>使用占比</th>
            </tr>
          </thead>
          <tbody>${renderMemberRows(speakerItems)}</tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>分类统计</h2>
        <div class="section-note">辅助判断慢请求和失败是否集中在某类任务</div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>维度</th>
              <th>名称</th>
              <th>已解答</th>
              <th>失败</th>
              <th>失败率</th>
              <th>平均耗时</th>
              <th>P50</th>
              <th>P90</th>
              <th>完成数</th>
            </tr>
          </thead>
          <tbody>
            ${renderSummaryRows('意图', safeItems(snapshot.intentSummary))}
            ${renderSummaryRows('复杂度', safeItems(snapshot.complexitySummary))}
            ${renderSummaryRows('聊天类型', safeItems(snapshot.chatTypeSummary))}
          </tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>弱监控</h2>
        <div class="section-note">仅保留短预览，用于排障和趋势观察</div>
      </div>
      <div class="monitor-grid">
        <div class="table-wrap">
          <h3>生命周期</h3>
          <table>
            <thead>
              <tr>
                <th>阶段</th>
                <th>提问数</th>
                <th>已解答</th>
                <th>处理中</th>
                <th>失败</th>
                <th>平均响应</th>
              </tr>
            </thead>
            <tbody>${renderLifecycleRows(safeItems(snapshot.stageSummary))}</tbody>
          </table>
        </div>
        <div class="table-wrap">
          <h3>慢请求样本</h3>
          <table>
            <thead>
              <tr>
                <th>慢请求时间</th>
                <th>会话</th>
                <th>提问人</th>
                <th>意图</th>
                <th>耗时</th>
                <th>耗时分布</th>
                <th>问题预览</th>
              </tr>
            </thead>
            <tbody>${renderSlowRows(slowRequests)}</tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>最近失败</h2>
        <div class="section-note">工具失败、回调失败或交付失败</div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>失败时间</th>
              <th>类型</th>
              <th>意图</th>
              <th>复杂度</th>
              <th>会话</th>
              <th>提问人</th>
              <th>原因</th>
              <th>问题预览</th>
            </tr>
          </thead>
          <tbody>${renderFailureRows(recentFailed)}</tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>处理中请求</h2>
        <div class="section-note">长任务进度和当前卡点</div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>阶段</th>
              <th>状态</th>
              <th>类型</th>
              <th>意图</th>
              <th>复杂度</th>
              <th>路由</th>
              <th>会话</th>
              <th>提问人</th>
              <th>已耗时</th>
              <th>问题预览</th>
            </tr>
          </thead>
          <tbody>${renderActiveRows(activeItems)}</tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>最近完成</h2>
        <div class="section-note">最近交付记录，内容仅展示短预览</div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>完成时间</th>
              <th>类型</th>
              <th>会话</th>
              <th>提问人</th>
              <th>意图</th>
              <th>耗时</th>
              <th>耗时分布</th>
              <th>问题预览</th>
            </tr>
          </thead>
          <tbody>${renderRecentRows(recentCompleted)}</tbody>
        </table>
      </div>
    </section>
  </main>
</body>
</html>`
}
