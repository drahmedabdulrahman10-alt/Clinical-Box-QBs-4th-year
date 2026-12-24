export type SqlParam = string | number | null;

export interface SqlStatement {
  sql: string;
  params?: SqlParam[];
}

export interface SqlDatabase {
  run(sql: string, params?: SqlParam[]): Promise<void>;
  first<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null>;
  all<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  batch(statements: SqlStatement[]): Promise<void>;
  exec(sql: string): Promise<void>;
}

/** Structural subset of Cloudflare Workers D1Database binding */
export interface D1PreparedStatementLike {
  bind(...values: SqlParam[]): D1PreparedStatementLike;
  run(): Promise<unknown>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch(statements: D1PreparedStatementLike[]): Promise<unknown>;
  exec(query: string): Promise<unknown>;
}

export function createD1Adapter(d1: D1DatabaseLike): SqlDatabase {
  return {
    async run(sql, params = []) {
      await d1.prepare(sql).bind(...params).run();
    },
    async first<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const row = await d1.prepare(sql).bind(...params).first<T>();
      return row ?? null;
    },
    async all<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const res = await d1.prepare(sql).bind(...params).all<T>();
      return res.results ?? [];
    },
    async batch(statements) {
      if (statements.length === 0) return;
      const prepared = statements.map((s) => d1.prepare(s.sql).bind(...(s.params ?? [])));
      await d1.batch(prepared);
    },
    async exec(sql) {
      await d1.exec(sql);
    },
  };
}

export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS catalog_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS lecture_overrides (
    subject_id TEXT NOT NULL,
    lecture_id TEXT NOT NULL,
    lecture_json TEXT NOT NULL,
    is_new INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (subject_id, lecture_id)
  )`,
  `CREATE TABLE IF NOT EXISTS lecture_override_questions (
    subject_id TEXT NOT NULL,
    lecture_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    question_id TEXT NOT NULL,
    question_json TEXT NOT NULL,
    PRIMARY KEY (subject_id, lecture_id, position)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_override_questions_qid ON lecture_override_questions (question_id)`,
  `CREATE TABLE IF NOT EXISTS lecture_revisions (
    revision_id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    subject_code TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    lecture_id TEXT NOT NULL,
    lecture_code TEXT NOT NULL,
    lecture_title TEXT NOT NULL,
    division TEXT NOT NULL,
    mode TEXT NOT NULL,
    is_new_lecture INTEGER NOT NULL DEFAULT 0,
    prev_had_override INTEGER NOT NULL DEFAULT 0,
    prev_lecture_json TEXT,
    next_lecture_json TEXT NOT NULL,
    previous_count INTEGER NOT NULL,
    new_count INTEGER NOT NULL,
    added_count INTEGER NOT NULL,
    removed_count INTEGER NOT NULL,
    unchanged_count INTEGER NOT NULL,
    actor TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    rolled_back_at INTEGER,
    is_rollback INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_lecture_revisions_created ON lecture_revisions (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_lecture_revisions_lecture ON lecture_revisions (subject_id, lecture_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS lecture_revision_questions (
    revision_id TEXT NOT NULL,
    side TEXT NOT NULL,
    position INTEGER NOT NULL,
    question_id TEXT NOT NULL,
    question_json TEXT NOT NULL,
    PRIMARY KEY (revision_id, side, position)
  )`,
  `CREATE TABLE IF NOT EXISTS archived_questions (
    question_id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    subject_code TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    lecture_id TEXT NOT NULL,
    lecture_code TEXT NOT NULL,
    lecture_title TEXT NOT NULL,
    division TEXT NOT NULL,
    question_json TEXT NOT NULL,
    archived_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL,
    window_start INTEGER NOT NULL,
    locked_until INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS analytics_events (
    event_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    timestamp INTEGER NOT NULL,
    date_key TEXT NOT NULL,
    session_id TEXT NOT NULL,
    subject_id TEXT,
    lecture_id TEXT,
    question_id TEXT,
    question_type TEXT,
    is_correct INTEGER,
    mode TEXT,
    category TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_analytics_events_timestamp ON analytics_events (timestamp DESC)`,
  `CREATE TABLE IF NOT EXISTS student_reports (
    report_id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    student_name TEXT NOT NULL,
    category TEXT NOT NULL,
    question_ref TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    delivery_status TEXT NOT NULL DEFAULT 'sent',
    subject_id TEXT,
    subject_code TEXT,
    subject_name TEXT,
    lecture_id TEXT,
    lecture_code TEXT,
    lecture_title TEXT,
    question_id TEXT,
    question_num TEXT,
    stem_preview TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_student_reports_created ON student_reports (created_at DESC)`,
];

const initializedDbs = new WeakSet<SqlDatabase>();

export async function ensureSchema(db: SqlDatabase): Promise<void> {
  if (initializedDbs.has(db)) return;
  await db.batch(SCHEMA_STATEMENTS.map((sql) => ({ sql })));
  initializedDbs.add(db);
}
