import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { config } from './config.js'
import { logWarn } from './logging.js'

function sqlString(value) {
  if (value === undefined || value === null) return 'NULL'
  return `'${String(value).replace(/'/g, "''")}'`
}

function sqlNumber(value) {
  const number = Number(value)
  return Number.isFinite(number) ? String(Math.trunc(number)) : 'NULL'
}

function limitNumber(value, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return fallback
  return Math.min(50_000, Math.trunc(number))
}

function normalizeOptional(value) {
  return value === undefined || value === null ? '' : String(value)
}

function parseColumnNames(output) {
  return new Set(
    String(output || '')
      .split(/\r?\n/)
      .map((line) => line.split('|')[1])
      .filter(Boolean)
  )
}

export function createSqliteRequestAnalyticsStore({
  enabled = config.analytics.persistenceEnabled,
  dbPath = config.analytics.dbPath,
  sqliteCommand = config.analytics.sqliteCommand,
  sqliteTimeoutMs = config.analytics.sqliteTimeoutMs,
  historyLimit = config.analytics.historyLimit,
  logger = logWarn,
} = {}) {
  let initialized = false
  let available = Boolean(enabled)
  let warned = false

  function warnOnce(message, error) {
    if (warned) return
    warned = true
    logger(`${message}${error?.message ? `: ${error.message}` : ''}`)
  }

  function runSql(sql) {
    if (!available) return ''

    try {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true })
      return execFileSync(sqliteCommand, [dbPath], {
        input: sql,
        encoding: 'utf8',
        maxBuffer: 10 * 1024 * 1024,
        timeout: sqliteTimeoutMs,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    } catch (error) {
      available = false
      warnOnce('SQLite analytics persistence disabled', error)
      return ''
    }
  }

  function ensureInitialized() {
    if (!available) return false
    if (initialized) return true

    runSql(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY,
        delivery_id TEXT,
        chat_type TEXT,
        topic TEXT,
        speaker TEXT,
        preview TEXT,
        intent TEXT,
        complexity TEXT,
        route TEXT,
        status TEXT NOT NULL,
        stage TEXT,
        result TEXT,
        progress TEXT,
        progress_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        completed_at INTEGER,
        duration_ms INTEGER
      );
      CREATE TABLE IF NOT EXISTS request_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        message TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_requests_completed_at ON requests(completed_at);
      CREATE INDEX IF NOT EXISTS idx_requests_intent ON requests(intent);
      CREATE INDEX IF NOT EXISTS idx_requests_complexity ON requests(complexity);
      CREATE INDEX IF NOT EXISTS idx_requests_chat_type ON requests(chat_type);
      CREATE INDEX IF NOT EXISTS idx_requests_speaker ON requests(speaker);
      CREATE INDEX IF NOT EXISTS idx_requests_stage ON requests(stage);
      CREATE INDEX IF NOT EXISTS idx_request_events_request_id ON request_events(request_id);
    `)

    const columns = parseColumnNames(runSql('PRAGMA table_info(requests);'))
    if (!columns.has('stage')) {
      runSql('ALTER TABLE requests ADD COLUMN stage TEXT;')
      runSql('CREATE INDEX IF NOT EXISTS idx_requests_stage ON requests(stage);')
    }

    initialized = available
    return initialized
  }

  function saveRequest(item, eventType = 'update', message = '') {
    if (!ensureInitialized()) return false

    const id = normalizeOptional(item.primaryId || item.id)
    if (!id) return false

    const now = item.updatedAt || item.completedAt || Date.now()
    const route = normalizeOptional(item.route || item.complexityRoute?.name)
    const progressCount = Number(item.progressCount || 0)

    runSql(`
      INSERT INTO requests (
        id, delivery_id, chat_type, topic, speaker, preview, intent, complexity, route,
        status, stage, result, progress, progress_count, created_at, updated_at, completed_at, duration_ms
      )
      VALUES (
        ${sqlString(id)},
        ${sqlString(normalizeOptional(item.deliveryId))},
        ${sqlString(normalizeOptional(item.chatType))},
        ${sqlString(normalizeOptional(item.topic))},
        ${sqlString(normalizeOptional(item.speaker))},
        ${sqlString(normalizeOptional(item.preview))},
        ${sqlString(normalizeOptional(item.intent))},
        ${sqlString(normalizeOptional(item.complexity))},
        ${sqlString(route)},
        ${sqlString(normalizeOptional(item.status || 'queued'))},
        ${sqlString(normalizeOptional(item.stage))},
        ${sqlString(normalizeOptional(item.result))},
        ${sqlString(normalizeOptional(item.progress))},
        ${sqlNumber(progressCount)},
        ${sqlNumber(item.createdAt || now)},
        ${sqlNumber(now)},
        ${sqlNumber(item.completedAt)},
        ${sqlNumber(item.durationMs)}
      )
      ON CONFLICT(id) DO UPDATE SET
        delivery_id = COALESCE(NULLIF(excluded.delivery_id, ''), requests.delivery_id),
        chat_type = COALESCE(NULLIF(excluded.chat_type, ''), requests.chat_type),
        topic = COALESCE(NULLIF(excluded.topic, ''), requests.topic),
        speaker = COALESCE(NULLIF(excluded.speaker, ''), requests.speaker),
        preview = COALESCE(NULLIF(excluded.preview, ''), requests.preview),
        intent = COALESCE(NULLIF(excluded.intent, ''), requests.intent),
        complexity = COALESCE(NULLIF(excluded.complexity, ''), requests.complexity),
        route = COALESCE(NULLIF(excluded.route, ''), requests.route),
        status = excluded.status,
        stage = COALESCE(NULLIF(excluded.stage, ''), requests.stage),
        result = COALESCE(NULLIF(excluded.result, ''), requests.result),
        progress = COALESCE(NULLIF(excluded.progress, ''), requests.progress),
        progress_count = MAX(excluded.progress_count, requests.progress_count),
        updated_at = excluded.updated_at,
        completed_at = COALESCE(excluded.completed_at, requests.completed_at),
        duration_ms = COALESCE(excluded.duration_ms, requests.duration_ms);

      INSERT INTO request_events (request_id, event_type, message, created_at)
      VALUES (${sqlString(id)}, ${sqlString(eventType)}, ${sqlString(message)}, ${sqlNumber(now)});
    `)

    return available
  }

  function selectJson(sql, fallback) {
    if (!ensureInitialized()) return null

    const raw = runSql(sql).trim()
    if (!raw) return fallback

    try {
      return JSON.parse(raw)
    } catch (error) {
      warnOnce('SQLite analytics query failed', error)
      return fallback
    }
  }

  function listCompleted({ limit = historyLimit } = {}) {
    const safeLimit = limitNumber(limit, historyLimit)
    return selectJson(`
      SELECT COALESCE(json_group_array(json_object(
        'id', id,
        'primaryId', id,
        'deliveryId', COALESCE(delivery_id, ''),
        'chatType', COALESCE(chat_type, ''),
        'topic', COALESCE(topic, ''),
        'speaker', COALESCE(speaker, ''),
        'preview', COALESCE(preview, ''),
        'intent', COALESCE(NULLIF(intent, ''), 'unknown'),
        'complexity', COALESCE(NULLIF(complexity, ''), 'unknown'),
        'route', COALESCE(route, ''),
        'status', status,
        'stage', COALESCE(NULLIF(stage, ''), status),
        'result', COALESCE(result, ''),
        'progress', COALESCE(progress, ''),
        'progressCount', COALESCE(progress_count, 0),
        'createdAt', created_at,
        'updatedAt', updated_at,
        'completedAt', completed_at,
        'durationMs', COALESCE(duration_ms, 0)
      )), '[]')
      FROM (
        SELECT *
        FROM requests
        WHERE completed_at IS NOT NULL
        ORDER BY completed_at DESC
        LIMIT ${safeLimit}
      );
    `, [])
  }

  function getQuestionStats({ speakerLimit = 50 } = {}) {
    const safeLimit = limitNumber(speakerLimit, 50)
    return selectJson(`
      SELECT json_object(
        'totalQuestionCount', (SELECT COUNT(*) FROM requests),
        'speakerQuestionSummary', (
          SELECT COALESCE(json_group_array(json_object(
            'name', speaker_name,
            'questionCount', question_count,
            'answeredCount', answered_count,
            'failedCount', failed_count,
            'activeCount', active_count,
            'averageDurationMs', COALESCE(average_duration_ms, 0)
          )), '[]')
          FROM (
            SELECT
              COALESCE(NULLIF(speaker, ''), 'unknown') AS speaker_name,
              COUNT(*) AS question_count,
              SUM(CASE WHEN completed_at IS NOT NULL AND status NOT IN ('failed', 'cancelled') THEN 1 ELSE 0 END) AS answered_count,
              SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_count,
              SUM(CASE WHEN completed_at IS NULL AND status NOT IN ('failed', 'cancelled') THEN 1 ELSE 0 END) AS active_count,
              ROUND(AVG(CASE WHEN completed_at IS NOT NULL AND status NOT IN ('failed', 'cancelled') THEN duration_ms END)) AS average_duration_ms
            FROM requests
            GROUP BY speaker_name
            ORDER BY question_count DESC, speaker_name ASC
            LIMIT ${safeLimit}
          )
        )
      );
    `, {
      totalQuestionCount: 0,
      speakerQuestionSummary: [],
    })
  }

  function isAvailable() {
    return ensureInitialized()
  }

  return {
    saveRequest,
    listCompleted,
    getQuestionStats,
    isAvailable,
  }
}

export const requestAnalyticsStore = createSqliteRequestAnalyticsStore()
