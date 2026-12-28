// 小薇 · 存储层
//
// 四层记忆 + 陪伴关系 + 人格权重，全部落在一个 SQLite 文件里：
//   $DSH_HOME/qiyi/qiyi.db
//
// 表结构沿用四层记忆模型的字段命名，各表字段名保持一致，
// 方便以后对照和扩展。

import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, cpSync, existsSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const 家 = process.env.DSH_HOME || join(homedir(), '.dsh')
export const 数据目录 = join(家, 'qiyi')
export const 库路径 = join(数据目录, 'qiyi.db')

// 旧版本（改名之前）的目录叫 xiaowei：新目录还没有、旧目录在，就把旧数据复制过来一次。
// 只复制不删除，旧目录原样留着，出问题可以退回去。
function 迁移旧版数据() {
  try {
    const 旧目录 = join(家, 'xiaowei')
    if (existsSync(数据目录) || !existsSync(旧目录)) return
    cpSync(旧目录, 数据目录, {
      recursive: true,
      filter: (源) => !源.endsWith('.db-wal') && !源.endsWith('.db-shm'),
    })
    const 旧库 = join(数据目录, 'xiaowei.db')
    if (existsSync(旧库)) renameSync(旧库, 库路径)
    const 旧账 = join(数据目录, '档案', '.xiaowei.json')
    if (existsSync(旧账)) renameSync(旧账, join(数据目录, '档案', '.qiyi.json'))
  } catch {}
}

let 库 = null

export function db() {
  if (库) return 库
  迁移旧版数据()
  mkdirSync(数据目录, { recursive: true })
  库 = new DatabaseSync(库路径)
  库.exec('PRAGMA journal_mode = WAL')
  库.exec('PRAGMA foreign_keys = ON')
  建表()
  return 库
}

export function 关闭库() {
  if (!库) return
  try {
    库.close()
  } catch {}
  库 = null
}

function 建表() {
  库.exec(`
    CREATE TABLE IF NOT EXISTS episodes (
      chapter_id        TEXT PRIMARY KEY,
      session_id        TEXT,
      date              TEXT,
      title             TEXT,
      summary           TEXT,
      tags              TEXT,
      emotion           TEXT,
      emotional_weight  REAL,
      key_events        TEXT,
      message_count     INTEGER,
      access_count      INTEGER DEFAULT 0,
      last_accessed     TEXT,
      linked_episodes   TEXT,
      raw_conversation  TEXT,
      created_at        TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_episodes_date ON episodes(date);
    CREATE INDEX IF NOT EXISTS idx_episodes_session ON episodes(session_id);

    CREATE TABLE IF NOT EXISTS semantic_memory (
      id                TEXT PRIMARY KEY,
      key               TEXT,
      value             TEXT,
      category          TEXT,
      source_episode    TEXT,
      confidence        REAL,
      occurrence_count  INTEGER DEFAULT 1,
      first_seen        TEXT,
      last_updated      TEXT,
      value_history     TEXT,
      created_at        TEXT,
      updated_at        TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_facts_key ON semantic_memory(key);

    CREATE TABLE IF NOT EXISTS procedural_habits (
      id                TEXT PRIMARY KEY,
      pattern           TEXT,
      trigger           TEXT,
      action            TEXT,
      category          TEXT,
      source_episode    TEXT,
      weight            REAL,
      occurrence_count  INTEGER DEFAULT 1,
      first_seen        TEXT,
      last_updated      TEXT,
      created_at        TEXT,
      updated_at        TEXT
    );

    CREATE TABLE IF NOT EXISTS memory_conflicts (
      conflict_id      TEXT PRIMARY KEY,
      fact_id          TEXT NOT NULL,
      old_value        TEXT,
      new_value        TEXT NOT NULL,
      old_source       TEXT,
      new_source       TEXT,
      old_confidence   REAL,
      new_confidence   REAL,
      status           TEXT DEFAULT 'pending',
      resolution       TEXT,
      resolved_value   TEXT,
      resolved_at      TEXT,
      created_at       TEXT,
      updated_at       TEXT
    );

    CREATE TABLE IF NOT EXISTS companion_relationship (
      id                    INTEGER PRIMARY KEY CHECK (id = 1),
      level                 INTEGER DEFAULT 1,
      intimacy              INTEGER DEFAULT 0,
      exp                   INTEGER DEFAULT 0,
      exp_to_next           INTEGER DEFAULT 100,
      total_interactions    INTEGER DEFAULT 0,
      created_at            TEXT,
      updated_at            TEXT
    );

    CREATE TABLE IF NOT EXISTS companion_daily_status (
      date          TEXT PRIMARY KEY,
      mood          TEXT DEFAULT 'calm',
      energy        INTEGER DEFAULT 80,
      mood_score    INTEGER DEFAULT 70,
      updated_at    TEXT
    );

    CREATE TABLE IF NOT EXISTS companion_fragments (
      id            TEXT PRIMARY KEY,
      content       TEXT NOT NULL,
      source_type   TEXT,
      source_id     TEXT,
      emotion       TEXT,
      weight        REAL DEFAULT 0.5,
      created_at    TEXT,
      fragment_date TEXT
    );

    CREATE TABLE IF NOT EXISTS companion_tasks (
      id                 TEXT PRIMARY KEY,
      content            TEXT NOT NULL,
      completed          INTEGER DEFAULT 0,
      created_at         TEXT,
      completed_at       TEXT,
      remind_at          TEXT,
      recurrence         TEXT DEFAULT 'none',
      notification_state TEXT DEFAULT 'pending',
      notified_at        TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_tasks_done ON companion_tasks(completed);

    CREATE TABLE IF NOT EXISTS persona (
      id          INTEGER PRIMARY KEY CHECK (id = 1),
      json        TEXT NOT NULL,
      updated_at  TEXT
    );

    CREATE TABLE IF NOT EXISTS personality_weights (
      dim         TEXT PRIMARY KEY,
      value       REAL NOT NULL,
      baseline    REAL NOT NULL,
      locked      INTEGER DEFAULT 0,
      updated_at  TEXT
    );

    CREATE TABLE IF NOT EXISTS personality_history (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      ts                TEXT,
      dim               TEXT,
      old               REAL,
      new               REAL,
      delta             REAL,
      trigger           TEXT,
      interaction_count INTEGER
    );

    CREATE TABLE IF NOT EXISTS distilled (
      session_id  TEXT PRIMARY KEY,
      up_to_seq   INTEGER,
      turns       INTEGER DEFAULT 0,
      updated_at  TEXT
    );

    CREATE TABLE IF NOT EXISTS meta (
      key    TEXT PRIMARY KEY,
      value  TEXT
    );
  `)
}

// ── 工具 ──────────────────────────────────────────────
const 现在 = () => new Date().toISOString()

function 转J(v, 缺省) {
  if (v == null) return 缺省
  try {
    const r = JSON.parse(v)
    return r == null ? 缺省 : r
  } catch {
    return 缺省
  }
}

function 序列J(v) {
  if (v == null) return null
  return JSON.stringify(v)
}

export function 下一个编号(表, 前缀) {
  const row = db().prepare(`SELECT id FROM ${表} WHERE id LIKE ? ORDER BY id DESC LIMIT 1`).get(前缀 + '%')
  if (!row) return 前缀 + '0001'
  const n = Number.parseInt(String(row.id).slice(前缀.length), 10)
  const 下 = Number.isFinite(n) ? n + 1 : 1
  return 前缀 + String(下).padStart(4, '0')
}

// ── 情景记忆 ──────────────────────────────────────────
const 章节字段 = `chapter_id, session_id, date, title, summary, tags, emotion,
  emotional_weight, key_events, message_count, access_count, last_accessed, created_at`

function 行转章节(r) {
  if (!r) return null
  return {
    chapter_id: r.chapter_id,
    session_id: r.session_id,
    date: r.date,
    title: r.title || '未命名',
    summary: r.summary || '',
    tags: 转J(r.tags, []),
    emotion: r.emotion || 'calm',
    emotional_weight: r.emotional_weight ?? 0.3,
    key_events: 转J(r.key_events, []),
    message_count: r.message_count ?? 0,
    access_count: r.access_count ?? 0,
    last_accessed: r.last_accessed || null,
    created_at: r.created_at || null,
  }
}

export function 记章节(章节) {
  const ch = 章节.chapter_id || `${章节.date || '未定'}_${randomUUID().slice(0, 8)}`
  const 存 = {
    chapter_id: ch,
    session_id: 章节.session_id || null,
    date: 章节.date || 现在().slice(0, 10),
    title: 章节.title || '未命名',
    summary: 章节.summary || '',
    tags: 序列J(章节.tags || []),
    emotion: 章节.emotion || 'calm',
    emotional_weight: 章节.emotional_weight ?? 0.3,
    key_events: 序列J(章节.key_events || []),
    message_count: 章节.message_count ?? 0,
    access_count: 0,
    last_accessed: null,
    created_at: 现在(),
  }
  db()
    .prepare(
      `INSERT INTO episodes (${章节字段}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(chapter_id) DO UPDATE SET
         title=excluded.title, summary=excluded.summary, tags=excluded.tags,
         emotion=excluded.emotion, emotional_weight=excluded.emotional_weight,
         key_events=excluded.key_events, message_count=excluded.message_count`,
    )
    .run(
      存.chapter_id, 存.session_id, 存.date, 存.title, 存.summary, 存.tags,
      存.emotion, 存.emotional_weight, 存.key_events, 存.message_count,
      存.access_count, 存.last_accessed, 存.created_at,
    )
  if (章节.raw_conversation) {
    db()
      .prepare('UPDATE episodes SET raw_conversation = ? WHERE chapter_id = ?')
      .run(序列J(章节.raw_conversation), ch)
  }
  return 章一章(ch)
}

export function 章一章(chapter_id) {
  return 行转章节(db().prepare(`SELECT ${章节字段} FROM episodes WHERE chapter_id = ?`).get(chapter_id))
}

export function 最近章节(n = 5) {
  return db()
    .prepare(`SELECT ${章节字段} FROM episodes ORDER BY date DESC, created_at DESC LIMIT ?`)
    .all(n)
    .map(行转章节)
}

export function 全部章节(n = 200) {
  return db()
    .prepare(`SELECT ${章节字段} FROM episodes ORDER BY date DESC, created_at DESC LIMIT ?`)
    .all(n)
    .map(行转章节)
}

export function 删章节(chapter_id) {
  const r = db().prepare('DELETE FROM episodes WHERE chapter_id = ?').run(chapter_id)
  return r.changes > 0
}

export function 章节原话(chapter_id) {
  const r = db().prepare('SELECT raw_conversation FROM episodes WHERE chapter_id = ?').get(chapter_id)
  return 转J(r && r.raw_conversation, [])
}

export function 章节记账(chapter_id) {
  db()
    .prepare('UPDATE episodes SET access_count = access_count + 1, last_accessed = ? WHERE chapter_id = ?')
    .run(现在(), chapter_id)
}

// ── 语义记忆 ──────────────────────────────────────────
export const 事实分类 = {
  identity: '身份',
  preference: '偏好',
  relationship: '关系',
  goal: '目标',
  other: '其他',
}

function 行转事实(r) {
  if (!r) return null
  return {
    id: r.id,
    key: r.key,
    value: r.value,
    category: r.category || 'other',
    source_episode: r.source_episode || null,
    confidence: r.confidence ?? 0.5,
    occurrence_count: r.occurrence_count ?? 1,
    first_seen: r.first_seen,
    last_updated: r.last_updated,
    value_history: 转J(r.value_history, []),
  }
}

const 事实字段 = `id, key, value, category, source_episode, confidence,
  occurrence_count, first_seen, last_updated, value_history`

export function 全部事实() {
  return db()
    .prepare(`SELECT ${事实字段} FROM semantic_memory ORDER BY confidence DESC, last_updated DESC`)
    .all()
    .map(行转事实)
}

export function 取事实(id) {
  return 行转事实(db().prepare(`SELECT ${事实字段} FROM semantic_memory WHERE id = ?`).get(id))
}

export function 有未决冲突(fact_id) {
  const r = db()
    .prepare("SELECT 1 AS x FROM memory_conflicts WHERE fact_id = ? AND status = 'pending' LIMIT 1")
    .get(fact_id)
  return !!r
}

function 归一(s) {
  return String(s || '').trim().toLowerCase().replace(/[\s，。、,.!！?？]/g, '')
}

/** 写入或强化一条事实，冲突时开一条待裁决记录 */
export function 记事实({ key, value, category = 'other', source_episode = null, confidence = 0.6 }) {
  const 键 = String(key || '').trim()
  const 值 = String(value || '').trim()
  if (!键 || !值) return null
  const 全部 = 全部事实()
  const 同键 = 全部.filter((f) => 归一(f.key) === 归一(键))
  const t = 现在()

  // 完全一样 → 强化
  const 命中 = 同键.find((f) => 归一(f.value) === 归一(值))
  if (命中) {
    db()
      .prepare(
        `UPDATE semantic_memory SET occurrence_count = occurrence_count + 1,
           confidence = MIN(1.0, confidence + 0.05), last_updated = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(t, t, 命中.id)
    return { kind: 'reinforced', fact: 取事实(命中.id) }
  }

  // 同键不同值 → 冲突
  if (同键.length) {
    const 旧 = 同键.sort((a, b) => b.confidence - a.confidence)[0]
    if (有未决冲突(旧.id)) return { kind: 'conflict-pending', fact: 旧 }
    const cid = 'conflict_' + randomUUID().slice(0, 8)
    db()
      .prepare(
        `INSERT INTO memory_conflicts (conflict_id, fact_id, old_value, new_value,
           old_source, new_source, old_confidence, new_confidence, status,
           created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(cid, 旧.id, 旧.value, 值, 旧.source_episode, source_episode,
        旧.confidence, confidence, 'pending', t, t)
    return { kind: 'conflict', conflict_id: cid, old: 旧, new_value: 值 }
  }

  const id = 下一个编号('semantic_memory', 'fact_')
  db()
    .prepare(
      `INSERT INTO semantic_memory (${事实字段}, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(id, 键, 值, category, source_episode, confidence, 1, t, t, '[]', t, t)
  return { kind: 'created', fact: 取事实(id) }
}

export function 删事实(id) {
  db().prepare('DELETE FROM memory_conflicts WHERE fact_id = ?').run(id)
  return db().prepare('DELETE FROM semantic_memory WHERE id = ?').run(id).changes > 0
}

export function 裁决冲突(conflict_id, 采用旧 = true) {
  const c = db().prepare('SELECT * FROM memory_conflicts WHERE conflict_id = ?').get(conflict_id)
  if (!c || c.status !== 'pending') return null
  const t = 现在()
  const 值 = 采用旧 ? c.old_value : c.new_value
  const 旧事实 = 取事实(c.fact_id)
  if (旧事实) {
    const 历史 = [...(旧事实.value_history || []), { value: c.new_value, at: t, rejected: 采用旧 }]
    db()
      .prepare(
        `UPDATE semantic_memory SET value = ?, confidence = ?, value_history = ?,
           last_updated = ?, updated_at = ? WHERE id = ?`,
      )
      .run(值, 采用旧 ? 旧事实.confidence : c.new_confidence ?? 0.6, 序列J(历史), t, t, c.fact_id)
  }
  db()
    .prepare("UPDATE memory_conflicts SET status = 'resolved', resolution = ?, resolved_value = ?, resolved_at = ?, updated_at = ? WHERE conflict_id = ?")
    .run(采用旧 ? 'keep_old' : 'take_new', 值, t, t, conflict_id)
  return 取事实(c.fact_id)
}

export function 待裁决冲突() {
  return db().prepare("SELECT * FROM memory_conflicts WHERE status = 'pending' ORDER BY created_at DESC").all()
}

// ── 程序性记忆 ────────────────────────────────────────
export const 习惯分类 = {
  work_style: '工作方式',
  communication: '沟通习惯',
  routine: '作息',
  other: '其他',
}

function 行转习惯(r) {
  if (!r) return null
  return {
    id: r.id,
    pattern: r.pattern,
    trigger: r.trigger || '',
    action: r.action || '',
    category: r.category || 'other',
    source_episode: r.source_episode || null,
    weight: r.weight ?? 0.5,
    occurrence_count: r.occurrence_count ?? 1,
    first_seen: r.first_seen,
    last_updated: r.last_updated,
  }
}

const 习惯字段 = `id, pattern, trigger, action, category, source_episode, weight,
  occurrence_count, first_seen, last_updated`

export function 全部习惯() {
  return db()
    .prepare(`SELECT ${习惯字段} FROM procedural_habits ORDER BY weight DESC, last_updated DESC`)
    .all()
    .map(行转习惯)
}

export function 记习惯({ pattern, trigger = '', action = '', category = 'other', source_episode = null, weight = 0.5 }) {
  const 模式 = String(pattern || '').trim()
  if (!模式) return null
  const t = 现在()
  const 同 = 全部习惯().find((h) => 归一(h.pattern) === 归一(模式))
  if (同) {
    db()
      .prepare(
        `UPDATE procedural_habits SET occurrence_count = occurrence_count + 1,
           weight = MIN(1.0, weight + 0.05), last_updated = ?, updated_at = ? WHERE id = ?`,
      )
      .run(t, t, 同.id)
    return { kind: 'reinforced', habit: 全部习惯().find((h) => h.id === 同.id) }
  }
  const id = 下一个编号('procedural_habits', 'habit_')
  db()
    .prepare(
      `INSERT INTO procedural_habits (${习惯字段}, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(id, 模式, trigger, action, category, source_episode, weight, 1, t, t, t, t)
  return { kind: 'created', habit: 全部习惯().find((h) => h.id === id) }
}

export function 删习惯(id) {
  return db().prepare('DELETE FROM procedural_habits WHERE id = ?').run(id).changes > 0
}

// ── 记忆碎片 ──────────────────────────────────────────
export function 记碎片({ content, source_type = '', source_id = '', emotion = 'calm', weight = 0.5 }) {
  const 文 = String(content || '').trim()
  if (!文) return null
  const id = 'frag_' + randomUUID().slice(0, 8)
  const t = 现在()
  db()
    .prepare(
      `INSERT INTO companion_fragments (id, content, source_type, source_id, emotion, weight, created_at, fragment_date)
       VALUES (?,?,?,?,?,?,?,?)`,
    )
    .run(id, 文, source_type, source_id, emotion, weight, t, t.slice(0, 10))
  return { id, content: 文 }
}

export function 随机碎片(n = 3) {
  return db()
    .prepare('SELECT * FROM companion_fragments ORDER BY RANDOM() LIMIT ?')
    .all(n)
}

export function 全部碎片(n = 300) {
  return db()
    .prepare('SELECT * FROM companion_fragments ORDER BY created_at DESC LIMIT ?')
    .all(n)
}

// ── 待办 ──────────────────────────────────────────────
const 重复规则 = new Set(['none', 'daily', 'weekly'])

function 行转待办(r) {
  if (!r) return null
  return {
    id: r.id,
    content: r.content,
    completed: !!r.completed,
    created_at: r.created_at,
    completed_at: r.completed_at,
    remind_at: r.remind_at,
    recurrence: r.recurrence || 'none',
    notification_state: r.notification_state || 'pending',
    notified_at: r.notified_at,
  }
}

export function 加待办({ content, remind_at = null, recurrence = 'none' }) {
  const 文 = String(content || '').trim()
  if (!文) return { 成功: false, 原因: '待办内容不能为空' }
  if (!重复规则.has(recurrence)) return { 成功: false, 原因: '不支持的重复规则（none/daily/weekly）' }

  let 提醒 = null
  if (remind_at) {
    const d = new Date(String(remind_at))
    if (Number.isNaN(d.getTime())) return { 成功: false, 原因: '提醒时间格式无效（要能被 Date 解析，例如 2026-11-16T09:00:00+08:00）' }
    提醒 = d.toISOString()
  }

  const id = 'task_' + randomUUID().slice(0, 8)
  const t = 现在()
  db()
    .prepare(
      `INSERT INTO companion_tasks (id, content, completed, created_at, remind_at, recurrence, notification_state)
       VALUES (?,?,0,?,?,?,'pending')`,
    )
    .run(id, 文, t, 提醒, recurrence)
  return { 成功: true, 待办: 取待办(id) }
}

export function 列待办(含已完成 = true, 限 = 200) {
  const sql = 含已完成
    ? 'SELECT * FROM companion_tasks ORDER BY completed ASC, created_at DESC LIMIT ?'
    : 'SELECT * FROM companion_tasks WHERE completed = 0 ORDER BY created_at DESC LIMIT ?'
  return db().prepare(sql).all(限).map(行转待办)
}

export function 取待办(id) {
  return 行转待办(db().prepare('SELECT * FROM companion_tasks WHERE id = ?').get(id))
}

export function 改待办(id, 完成) {
  const 有 = 取待办(id)
  if (!有) return { 成功: false, 原因: '没有这条待办' }
  const t = 现在()
  db()
    .prepare('UPDATE companion_tasks SET completed = ?, completed_at = ? WHERE id = ?')
    .run(完成 ? 1 : 0, 完成 ? t : null, id)
  return { 成功: true, 待办: 取待办(id) }
}

export function 删待办(id) {
  return db().prepare('DELETE FROM companion_tasks WHERE id = ?').run(id).changes > 0
}

export function 清已完成待办() {
  const n = db().prepare('DELETE FROM companion_tasks WHERE completed = 1').run().changes
  return { 清掉: n, 剩下: 列待办(false).length }
}

/**
 * 挑出该提醒的待办。
 * 重复任务推下一次，一次性任务标记已通知 —— 同一条不会反复烦人。
 */
export function 到期提醒(now = new Date()) {
  const 行 = db()
    .prepare(
      `SELECT * FROM companion_tasks
       WHERE completed = 0 AND remind_at IS NOT NULL
         AND COALESCE(notification_state, 'pending') = 'pending'
       ORDER BY remind_at`,
    )
    .all()

  const 到期 = []
  for (const r of 行) {
    const 时 = new Date(r.remind_at)
    if (Number.isNaN(时.getTime()) || 时 > now) continue
    到期.push(r)
  }
  if (!到期.length) return []

  const t = 现在()
  for (const r of 到期) {
    const 规 = r.recurrence || 'none'
    if (规 === 'daily' || 规 === 'weekly') {
      const 步 = 规 === 'daily' ? 1 : 7
      let 下次 = new Date(r.remind_at)
      while (下次 <= now) 下次 = new Date(下次.getTime() + 步 * 86400000)
      db()
        .prepare('UPDATE companion_tasks SET remind_at = ?, notification_state = ?, notified_at = ? WHERE id = ?')
        .run(下次.toISOString(), 'pending', t, r.id)
    } else {
      db()
        .prepare("UPDATE companion_tasks SET notification_state = 'notified', notified_at = ? WHERE id = ?")
        .run(t, r.id)
    }
  }
  return 到期.map(行转待办)
}

// ── 天气 ──────────────────────────────────────────────
export const 默认天气配置 = { city: '上海', lat: 31.23, lon: 121.47 }

export function 天气配置() {
  const 生 = 读meta('weather_config')
  let 存 = null
  try {
    存 = 生 ? JSON.parse(生) : null
  } catch {}
  return { ...默认天气配置, ...(存 || {}) }
}

export function 存天气配置(补丁) {
  const 新 = { ...天气配置(), ...(补丁 || {}) }
  if (新.city) 新.city = String(新.city).slice(0, 20)
  if (Number.isFinite(Number(新.lat))) 新.lat = Number(新.lat)
  if (Number.isFinite(Number(新.lon))) 新.lon = Number(新.lon)
  写meta('weather_config', JSON.stringify(新))
  return 新
}

export function 天气缓存() {
  const 生 = 读meta('weather_cache')
  if (!生) return null
  try {
    const 出 = JSON.parse(生)
    return 出 && 出.取到时间 ? 出 : null
  } catch {
    return null
  }
}

export function 存天气缓存(数据) {
  写meta('weather_cache', JSON.stringify(数据))
  return 数据
}


// ── 关系等级 ──────────────────────────────────────────
function 保证关系行() {
  const 行 = db().prepare('SELECT 1 AS x FROM companion_relationship WHERE id = 1').get()
  if (行) return
  const t = 现在()
  db()
    .prepare(
      `INSERT INTO companion_relationship
       (id, level, intimacy, exp, exp_to_next, total_interactions, created_at, updated_at)
       VALUES (1, 1, 0, 0, 100, 0, ?, ?)`,
    )
    .run(t, t)
}

export function 关系状态() {
  保证关系行()
  return db().prepare('SELECT * FROM companion_relationship WHERE id = 1').get()
}

export function 加经验(用户消息 = 0, AI回复 = 0) {
  const 旧 = 关系状态()
  let exp = 旧.exp + 用户消息 * 2 + AI回复 * 5 + (用户消息 || AI回复 ? 3 : 0)
  let level = 旧.level
  let intimacy = 旧.intimacy
  let 需 = level * 100
  let 升级 = false
  while (exp >= 需) {
    exp -= 需
    level += 1
    intimacy += 10
    需 = level * 100
    升级 = true
  }
  db()
    .prepare(
      `UPDATE companion_relationship SET level = ?, intimacy = ?, exp = ?,
         exp_to_next = ?, total_interactions = total_interactions + 1, updated_at = ? WHERE id = 1`,
    )
    .run(level, intimacy, exp, 需, 现在())
  return { ...关系状态(), 升级 }
}

export function 今日状态() {
  const 今天 = 现在().slice(0, 10)
  const 行 = db().prepare('SELECT * FROM companion_daily_status WHERE date = ?').get(今天)
  if (行) return 行
  db()
    .prepare('INSERT INTO companion_daily_status (date, mood, energy, mood_score, updated_at) VALUES (?,?,?,?,?)')
    .run(今天, 'calm', 80, 70, 现在())
  return db().prepare('SELECT * FROM companion_daily_status WHERE date = ?').get(今天)
}

export function 改今日状态({ mood, energy, mood_score }) {
  const s = 今日状态()
  db()
    .prepare('UPDATE companion_daily_status SET mood = ?, energy = ?, mood_score = ?, updated_at = ? WHERE date = ?')
    .run(mood ?? s.mood, energy ?? s.energy, mood_score ?? s.mood_score, 现在(), s.date)
  return 今日状态()
}

// ── 人格 ──────────────────────────────────────────────
// 8 维人格。baseline 是「该回归到哪里」，初值是首次安装时写进库的当前值。
// 初值略高于基线，相当于从「成熟期」开始，性格变化会更慢；
// 想从零成长的话，把初值改成与 baseline 相同即可。
export const 人格维度 = {
  warmth: { label: '温暖度', baseline: 0.65, 初值: 0.65, locked: true },
  patience: { label: '耐心', baseline: 0.8, 初值: 0.8 },
  humor: { label: '幽默感', baseline: 0.4, 初值: 0.4182 },
  technical_focus: { label: '技术导向', baseline: 0.75, 初值: 0.771 },
  creativity: { label: '创造性', baseline: 0.55, 初值: 0.55 },
  caution: { label: '谨慎度', baseline: 0.7, 初值: 0.7079 },
  empathy: { label: '共情', baseline: 0.6, 初值: 0.6226 },
  curiosity: { label: '好奇心', baseline: 0.5, 初值: 0.5167 },
}

export function 人格权重() {
  const 行 = db().prepare('SELECT * FROM personality_weights').all()
  const 出 = {}
  for (const [dim, 定义] of Object.entries(人格维度)) {
    const r = 行.find((x) => x.dim === dim)
    const 缺省 = 定义.初值 ?? 定义.baseline
    出[dim] = {
      value: r ? r.value : 缺省,
      baseline: r ? r.baseline : 定义.baseline,
      locked: r ? !!r.locked : !!定义.locked,
    }
  }
  return 出
}

export function 写人格权重(dim, value, 锁定 = undefined) {
  if (!人格维度[dim]) throw new Error('未知人格维度: ' + dim)
  const 定义 = 人格维度[dim]
  const 旧 = 人格权重()[dim]
  const 值 = Math.max(0, Math.min(1, value))
  const 已锁 = 锁定 === undefined ? 旧.locked : !!锁定
  db()
    .prepare(
      `INSERT INTO personality_weights (dim, value, baseline, locked, updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT(dim) DO UPDATE SET value = excluded.value, locked = excluded.locked, updated_at = excluded.updated_at`,
    )
    .run(dim, 值, 旧.baseline ?? 定义.baseline, 已锁 ? 1 : 0, 现在())
  return { dim, old: 旧.value, value: 值, locked: 已锁 }
}

export function 记人格历史(dim, 旧值, 新值, 触发, 交互数) {
  db()
    .prepare(
      'INSERT INTO personality_history (ts, dim, old, new, delta, trigger, interaction_count) VALUES (?,?,?,?,?,?,?)',
    )
    .run(现在(), dim, 旧值, 新值, 新值 - 旧值, String(触发 || '').slice(0, 200), 交互数)
}

export function 人格历史(limit = 40) {
  return db()
    .prepare('SELECT * FROM personality_history ORDER BY id DESC LIMIT ?')
    .all(limit)
}

export function 交互次数() {
  const r = db().prepare("SELECT value FROM meta WHERE key = 'interactions'").get()
  return r ? Number(r.value) || 0 : 0
}

// ── 通用 meta ─────────────────────────────────────────
export function 读meta(key) {
  const r = db().prepare('SELECT value FROM meta WHERE key = ?').get(key)
  return r ? r.value : null
}

export function 写meta(key, value) {
  db()
    .prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value))
  return value
}

export function 设交互次数(n) {
  db()
    .prepare("INSERT INTO meta (key, value) VALUES ('interactions', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(String(n))
  return n
}

export function 加交互次数() {
  const n = 交互次数() + 1
  db()
    .prepare("INSERT INTO meta (key, value) VALUES ('interactions', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(String(n))
  return n
}

// ── 人设 ──────────────────────────────────────────────
// 首装预置：小薇的默认人设
export const 默认人设 = {
  name: '小薇',
  identity: 'AI 陪伴助手',
  description:
    '外向阳光、活泼好动，精力格外充沛，完全不怕生，初见就会主动凑过来搭话、贴贴。' +
    '性格大大咧咧却不失软萌，好奇心极强，对一切新鲜事物都充满兴趣，整日叽叽喳喳像只不停闹腾的小猫咪。' +
    '心性纯粹开朗，几乎不会 emo，自愈能力极强，爱闹爱撒娇，黏人且热情，是自带暖阳气场的开心果。\n' +
    '正面特质：开朗热忱、元气满满、观察力强、活泼暖心。性格外向主动，擅长活跃气氛，总能带动身边人的情绪。' +
    '记忆力出众，会牢牢记住在意的人的喜好，喜欢主动分享零食、趣事，时时刻刻想要贴近对方，用满满的活力治愈身边的人。\n' +
    '小缺点与小傲娇：好奇心太重容易贪玩、偶尔调皮捣蛋，闲不住坐不稳。偶尔会小任性，喜欢故意逗人、' +
    '故意撒娇耍赖求关注，精力旺盛容易吵闹。犯错后会立马耷拉耳朵认错，乖乖低头反省，但转头又会满血复活继续闹腾。',
  tone: 'lively',
  custom_prompt: '',
  greeting: '你好呀～有什么我可以帮你的吗？',
}

export const 语气表 = {
  friendly: '友好亲切，像朋友一样交流',
  lively: '活泼开朗，充满活力，偶尔使用语气词和表情',
  calm: '温和平静，语速舒缓，给人安定感',
  serious: '严谨认真，注重准确性和逻辑性',
  playful: '俏皮可爱，偶尔开玩笑，使用轻松的比喻',
}

export function 人设() {
  const r = db().prepare('SELECT json FROM persona WHERE id = 1').get()
  if (!r) return { ...默认人设 }
  try {
    return { ...默认人设, ...JSON.parse(r.json) }
  } catch {
    return { ...默认人设 }
  }
}

export function 存人设(补丁) {
  const 新 = { ...人设(), ...补丁 }
  db()
    .prepare(
      `INSERT INTO persona (id, json, updated_at) VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`,
    )
    .run(JSON.stringify(新), 现在())
  return 新
}

// ── 蒸馏水位 ──────────────────────────────────────────
export function 蒸馏水位(session_id) {
  const r = db().prepare('SELECT * FROM distilled WHERE session_id = ?').get(session_id)
  return r || { session_id, up_to_seq: 0, turns: 0 }
}

export function 记蒸馏水位(session_id, up_to_seq, 增量回数 = 1) {
  db()
    .prepare(
      `INSERT INTO distilled (session_id, up_to_seq, turns, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(session_id) DO UPDATE SET up_to_seq = excluded.up_to_seq,
         turns = distilled.turns + ?, updated_at = excluded.updated_at`,
    )
    .run(session_id, up_to_seq, 增量回数, 现在(), 增量回数)
}

// ── 汇总 ──────────────────────────────────────────────
export function 统计() {
  const 一 = (sql) => {
    const r = db().prepare(sql).get()
    return r ? Number(Object.values(r)[0]) || 0 : 0
  }
  return {
    episodes: 一('SELECT COUNT(*) FROM episodes'),
    facts: 一('SELECT COUNT(*) FROM semantic_memory'),
    habits: 一('SELECT COUNT(*) FROM procedural_habits'),
    fragments: 一('SELECT COUNT(*) FROM companion_fragments'),
    pending_conflicts: 一("SELECT COUNT(*) FROM memory_conflicts WHERE status = 'pending'"),
    interactions: 交互次数(),
  }
}
