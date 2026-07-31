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

function metric(label, value, hint = '') {
  return `
    <section class="metric">
      <div class="metric-label">${escapeHtml(label)}</div>
      <div class="metric-value">${escapeHtml(value)}</div>
      ${hint ? `<div class="metric-hint">${escapeHtml(hint)}</div>` : ''}
    </section>
  `
}

function progressBar(value, max, className = '') {
  const width = max > 0 ? Math.max(3, Math.min(100, Math.round((value / max) * 100))) : 0
  return `<span class="bar ${escapeHtml(className)}"><span style="width:${width}%"></span></span>`
}

function formatPercent(value) {
  return `${Math.round(Number(value || 0) * 100)}%`
}

function renderRecentRows(items) {
  if (!items.length) {
    return '<tr><td colspan="7" class="empty">暂无完成记录</td></tr>'
  }

  const maxDuration = Math.max(...items.map((item) => item.durationMs || 0), 1)
  return items.map((item) => `
    <tr>
      <td>${escapeHtml(formatTime(item.completedAt))}</td>
      <td>${escapeHtml(item.chatType || '-')}</td>
      <td>${escapeHtml(item.topic || '-')}</td>
      <td>${escapeHtml(item.speaker || '-')}</td>
      <td>${escapeHtml(formatDuration(item.durationMs))}</td>
      <td>${progressBar(item.durationMs || 0, maxDuration, item.status === 'failed' ? 'failed' : '')}</td>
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
      <td>${escapeHtml(item.stage || '-')}</td>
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

function renderQuestionRows(label, items) {
  if (!items.length) {
    return `<tr><td>${escapeHtml(label)}</td><td colspan="6" class="empty">暂无数据</td></tr>`
  }

  return items.map((item) => `
    <tr>
      <td>${escapeHtml(label)}</td>
      <td>${escapeHtml(item.name || 'unknown')}</td>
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
      <td>${escapeHtml(item.name || 'unknown')}</td>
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
  const avgHint = snapshot.answeredCount > 0 ? `最快 ${formatDuration(snapshot.minDurationMs)} / 最慢 ${formatDuration(snapshot.maxDurationMs)}` : '暂无样本'
  const successRate = snapshot.completedCount > 0
    ? `${Math.round((snapshot.answeredCount / snapshot.completedCount) * 100)}%`
    : '100%'
  const persistenceText = snapshot.persistence?.available
    ? 'SQLite 持久化已启用'
    : 'SQLite 持久化不可用，当前仅显示内存统计'

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="15">
  <title>机器人运行分析</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f6f7f9;
      --panel: #ffffff;
      --text: #20242a;
      --muted: #6a7280;
      --line: #dce1e8;
      --accent: #13795b;
      --bad: #b42318;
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
      background: var(--panel);
      border-bottom: 1px solid var(--line);
      padding: 18px 24px;
    }
    main {
      width: min(1180px, 100%);
      margin: 0 auto;
      padding: 20px 24px 32px;
    }
    h1 {
      margin: 0;
      font-size: 24px;
      line-height: 1.25;
      font-weight: 680;
    }
    h2 {
      margin: 0 0 12px;
      font-size: 16px;
      line-height: 1.3;
      font-weight: 650;
    }
    .sub {
      color: var(--muted);
      margin-top: 6px;
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 18px;
    }
    .metric {
      min-height: 116px;
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 16px;
    }
    .metric-label {
      color: var(--muted);
      font-size: 13px;
    }
    .metric-value {
      margin-top: 10px;
      font-size: 32px;
      line-height: 1;
      font-weight: 720;
    }
    .metric-hint {
      margin-top: 12px;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.4;
    }
    .section {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 16px;
      margin-top: 14px;
      overflow: hidden;
    }
    .table-wrap {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      min-width: 960px;
    }
    th, td {
      border-top: 1px solid var(--line);
      padding: 10px 8px;
      text-align: left;
      vertical-align: top;
      white-space: nowrap;
    }
    th {
      color: var(--muted);
      font-weight: 620;
      font-size: 12px;
    }
    td:last-child {
      white-space: normal;
      min-width: 260px;
    }
    .empty {
      color: var(--muted);
      text-align: center;
      padding: 28px 8px;
    }
    .bar {
      display: block;
      width: 118px;
      height: 8px;
      background: #e7ebf0;
      border-radius: 999px;
      overflow: hidden;
      margin-top: 4px;
    }
    .bar span {
      display: block;
      height: 100%;
      background: var(--accent);
    }
    .bar.failed span {
      background: var(--bad);
    }
    @media (max-width: 760px) {
      header { padding: 16px; }
      main { padding: 16px; }
      .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .metric-value { font-size: 28px; }
    }
    @media (max-width: 460px) {
      .metrics { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <header>
    <h1>机器人运行分析</h1>
    <div class="sub">更新时间：${escapeHtml(generatedAt)}，${escapeHtml(persistenceText)}</div>
  </header>
  <main>
    <div class="metrics">
      ${metric('历史提问', totalQuestionCount, `提问人 ${snapshot.speakerQuestionSummary?.length || 0}`)}
      ${metric('已解答问题', snapshot.answeredCount, `近 1 小时 ${snapshot.lastHourAnsweredCount} / 近 24 小时 ${snapshot.lastDayAnsweredCount}`)}
      ${metric('平均耗时', formatDuration(snapshot.averageDurationMs), avgHint)}
      ${metric('P90 耗时', formatDuration(snapshot.p90DurationMs), `P50 ${formatDuration(snapshot.p50DurationMs)}`)}
      ${metric('处理中', snapshot.activeCount, `进程运行 ${formatDuration(snapshot.uptimeMs)}`)}
      ${metric('成功率', successRate, `完成 ${snapshot.completedCount} / 失败 ${snapshot.failedCount}`)}
    </div>

    <section class="section">
      <h2>提问统计</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>维度</th>
              <th>名称</th>
              <th>提问数</th>
              <th>已解答</th>
              <th>处理中</th>
              <th>失败</th>
              <th>平均耗时</th>
            </tr>
          </thead>
          <tbody>
            ${renderQuestionRows('提问人', snapshot.speakerQuestionSummary || [])}
            ${renderQuestionRows('生命周期', snapshot.stageSummary || [])}
          </tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <h2>分类统计</h2>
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
            ${renderSummaryRows('意图', snapshot.intentSummary || [])}
            ${renderSummaryRows('复杂度', snapshot.complexitySummary || [])}
            ${renderSummaryRows('聊天类型', snapshot.chatTypeSummary || [])}
          </tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <h2>最近完成</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>完成时间</th>
              <th>类型</th>
              <th>会话</th>
              <th>提问人</th>
              <th>耗时</th>
              <th>耗时分布</th>
              <th>问题预览</th>
            </tr>
          </thead>
          <tbody>${renderRecentRows(snapshot.recentCompleted)}</tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <h2>最近失败</h2>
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
          <tbody>${renderFailureRows(snapshot.recentFailed || [])}</tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <h2>处理中请求</h2>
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
          <tbody>${renderActiveRows(snapshot.active)}</tbody>
        </table>
      </div>
    </section>
  </main>
</body>
</html>`
}
