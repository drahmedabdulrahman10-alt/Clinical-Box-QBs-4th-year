import type {
  AdminReport,
  AnalyticsEvent,
  ArchivedQuestionSnapshot,
  Lecture,
  Question,
  ReportCategory,
  ReportStatus,
  QuestionType,
} from '../src/types/qbank.ts';
import type {
  LectureImportDiff,
  LectureImportMode,
  LectureRevisionSummary,
  StoredLectureOverride,
} from '../shared/lectureImport.ts';
import { ensureSchema, type SqlDatabase, type SqlStatement } from './db.ts';

function generateId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

// ============================================================
// Catalog Versions
// ============================================================

export interface CatalogVersions {
  contentVersion: string;
  subjectVersions: Record<string, string>;
}

export async function getCatalogVersions(db: SqlDatabase): Promise<CatalogVersions> {
  await ensureSchema(db);
  const rows = await db.all<{ key: string; value: string }>(
    `SELECT key, value FROM catalog_meta WHERE key = 'content_version' OR key LIKE 'subject_version:%'`
  );
  let contentVersion = 'base';
  const subjectVersions: Record<string, string> = {};
  for (const row of rows) {
    if (row.key === 'content_version') {
      contentVersion = row.value || 'base';
    } else if (row.key.startsWith('subject_version:')) {
      const subjId = row.key.slice('subject_version:'.length);
      subjectVersions[subjId] = row.value;
    }
  }
  return { contentVersion, subjectVersions };
}

function makeVersionStamp(now: number): string {
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${now.toString(36)}-${suffix}`;
}

function buildVersionBumpStatements(subjectId: string, now: number): {
  version: string;
  statements: SqlStatement[];
} {
  const version = makeVersionStamp(now);
  return {
    version,
    statements: [
      {
        sql: `INSERT INTO catalog_meta (key, value) VALUES ('content_version', ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        params: [version],
      },
      {
        sql: `INSERT INTO catalog_meta (key, value) VALUES (?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        params: [`subject_version:${subjectId}`, version],
      },
    ],
  };
}

// ============================================================
// Lecture Overrides (Per-Question Rows to Respect D1 Row Limits)
// ============================================================

export async function getSubjectOverrides(
  db: SqlDatabase,
  subjectId: string
): Promise<StoredLectureOverride[]> {
  await ensureSchema(db);
  const lecRows = await db.all<{
    subject_id: string;
    lecture_id: string;
    lecture_json: string;
    is_new: number;
    updated_at: number;
  }>(
    `SELECT subject_id, lecture_id, lecture_json, is_new, updated_at
     FROM lecture_overrides
     WHERE subject_id = ?
     ORDER BY updated_at ASC`,
    [subjectId]
  );

  if (lecRows.length === 0) return [];

  const qRows = await db.all<{
    lecture_id: string;
    position: number;
    question_json: string;
  }>(
    `SELECT lecture_id, position, question_json
     FROM lecture_override_questions
     WHERE subject_id = ?
     ORDER BY lecture_id ASC, position ASC`,
    [subjectId]
  );

  const qByLec = new Map<string, Question[]>();
  for (const r of qRows) {
    const arr = qByLec.get(r.lecture_id);
    const parsed = JSON.parse(r.question_json) as Question;
    if (arr) arr.push(parsed);
    else qByLec.set(r.lecture_id, [parsed]);
  }

  return lecRows.map((row) => ({
    subjectId: row.subject_id,
    lectureId: row.lecture_id,
    lecture: JSON.parse(row.lecture_json) as Lecture,
    isNew: row.is_new === 1,
    updatedAt: row.updated_at,
    questions: qByLec.get(row.lecture_id) ?? [],
  }));
}

export async function getAllOverrides(db: SqlDatabase): Promise<StoredLectureOverride[]> {
  await ensureSchema(db);
  const lecRows = await db.all<{
    subject_id: string;
    lecture_id: string;
    lecture_json: string;
    is_new: number;
    updated_at: number;
  }>(
    `SELECT subject_id, lecture_id, lecture_json, is_new, updated_at
     FROM lecture_overrides
     ORDER BY updated_at ASC`
  );

  if (lecRows.length === 0) return [];

  const qRows = await db.all<{
    subject_id: string;
    lecture_id: string;
    position: number;
    question_json: string;
  }>(
    `SELECT subject_id, lecture_id, position, question_json
     FROM lecture_override_questions
     ORDER BY subject_id ASC, lecture_id ASC, position ASC`
  );

  const qByKey = new Map<string, Question[]>();
  for (const r of qRows) {
    const key = `${r.subject_id}\u0000${r.lecture_id}`;
    const arr = qByKey.get(key);
    const parsed = JSON.parse(r.question_json) as Question;
    if (arr) arr.push(parsed);
    else qByKey.set(key, [parsed]);
  }

  return lecRows.map((row) => ({
    subjectId: row.subject_id,
    lectureId: row.lecture_id,
    lecture: JSON.parse(row.lecture_json) as Lecture,
    isNew: row.is_new === 1,
    updatedAt: row.updated_at,
    questions: qByKey.get(`${row.subject_id}\u0000${row.lecture_id}`) ?? [],
  }));
}

// ============================================================
// Atomic Publish & Rollback
// ============================================================

export interface PublishLectureInput {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  lecture: Lecture;
  isNewLecture: boolean;
  mode: LectureImportMode;
  previousLecture: Lecture | null;
  previousQuestions: Question[];
  finalQuestions: Question[];
  diff: LectureImportDiff;
  actor: string;
}

export interface PublishLectureResult {
  revisionId: string;
  contentVersion: string;
  updatedAt: number;
}

export async function publishLectureUpdate(
  db: SqlDatabase,
  input: PublishLectureInput
): Promise<PublishLectureResult> {
  await ensureSchema(db);
  const now = Date.now();
  const revisionId = generateId('rev');

  const existingOverrideRow = await db.first<{ is_new: number; lecture_json: string }>(
    `SELECT is_new, lecture_json FROM lecture_overrides WHERE subject_id = ? AND lecture_id = ?`,
    [input.subjectId, input.lecture.id]
  );
  const prevHadOverride = Boolean(existingOverrideRow);
  const effectiveIsNew = input.isNewLecture || existingOverrideRow?.is_new === 1;

  const prevLectureJson = existingOverrideRow
    ? existingOverrideRow.lecture_json
    : input.previousLecture
      ? JSON.stringify(input.previousLecture)
      : null;
  const nextLectureJson = JSON.stringify(input.lecture);

  const statements: SqlStatement[] = [];

  // 1. Update lecture_overrides header
  statements.push({
    sql: `INSERT INTO lecture_overrides (subject_id, lecture_id, lecture_json, is_new, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(subject_id, lecture_id) DO UPDATE SET
            lecture_json = excluded.lecture_json,
            is_new = excluded.is_new,
            updated_at = excluded.updated_at`,
    params: [input.subjectId, input.lecture.id, nextLectureJson, effectiveIsNew ? 1 : 0, now],
  });

  // 2. Replace lecture_override_questions (one row per question)
  statements.push({
    sql: `DELETE FROM lecture_override_questions WHERE subject_id = ? AND lecture_id = ?`,
    params: [input.subjectId, input.lecture.id],
  });
  input.finalQuestions.forEach((q, idx) => {
    statements.push({
      sql: `INSERT INTO lecture_override_questions (subject_id, lecture_id, position, question_id, question_json)
            VALUES (?, ?, ?, ?, ?)`,
      params: [input.subjectId, input.lecture.id, idx, q.id, JSON.stringify(q)],
    });
  });

  // 3. Archive any removed questions server-side so student progress remains resolvable
  const finalIdSet = new Set(input.finalQuestions.map((q) => q.id));
  for (const prevQ of input.previousQuestions) {
    if (!finalIdSet.has(prevQ.id)) {
      statements.push({
        sql: `INSERT INTO archived_questions
              (question_id, subject_id, subject_code, subject_name, lecture_id, lecture_code, lecture_title, division, question_json, archived_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(question_id) DO UPDATE SET
                question_json = excluded.question_json,
                archived_at = excluded.archived_at`,
        params: [
          prevQ.id,
          input.subjectId,
          input.subjectCode,
          input.subjectName,
          input.lecture.id,
          input.lecture.code,
          input.lecture.title,
          input.lecture.group || 'lectures',
          JSON.stringify(prevQ),
          now,
        ],
      });
    }
  }

  // 4. Record revision row + full per-question prev/next snapshots
  statements.push({
    sql: `INSERT INTO lecture_revisions
          (revision_id, subject_id, subject_code, subject_name, lecture_id, lecture_code, lecture_title, division, mode,
           is_new_lecture, prev_had_override, prev_lecture_json, next_lecture_json,
           previous_count, new_count, added_count, removed_count, unchanged_count, actor, created_at, rolled_back_at, is_rollback)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0)`,
    params: [
      revisionId,
      input.subjectId,
      input.subjectCode,
      input.subjectName,
      input.lecture.id,
      input.lecture.code,
      input.lecture.title,
      input.lecture.group || 'lectures',
      input.mode,
      input.isNewLecture ? 1 : 0,
      prevHadOverride ? 1 : 0,
      prevLectureJson,
      nextLectureJson,
      input.diff.currentCount,
      input.diff.newCount,
      input.diff.addedCount,
      input.diff.removedCount,
      input.diff.unchangedCount,
      input.actor,
      now,
    ],
  });

  input.previousQuestions.forEach((q, idx) => {
    statements.push({
      sql: `INSERT INTO lecture_revision_questions (revision_id, side, position, question_id, question_json)
            VALUES (?, 'prev', ?, ?, ?)`,
      params: [revisionId, idx, q.id, JSON.stringify(q)],
    });
  });

  input.finalQuestions.forEach((q, idx) => {
    statements.push({
      sql: `INSERT INTO lecture_revision_questions (revision_id, side, position, question_id, question_json)
            VALUES (?, 'next', ?, ?, ?)`,
      params: [revisionId, idx, q.id, JSON.stringify(q)],
    });
  });

  // 5. Bump catalog & subject version stamps
  const { version: contentVersion, statements: versionStmts } = buildVersionBumpStatements(
    input.subjectId,
    now
  );
  statements.push(...versionStmts);

  await db.batch(statements);
  return { revisionId, contentVersion, updatedAt: now };
}

export async function listLectureRevisions(
  db: SqlDatabase,
  options?: { subjectId?: string; lectureId?: string; limit?: number }
): Promise<LectureRevisionSummary[]> {
  await ensureSchema(db);
  const where: string[] = [];
  const params: (string | number | null)[] = [];
  if (options?.subjectId) {
    where.push('subject_id = ?');
    params.push(options.subjectId);
  }
  if (options?.lectureId) {
    where.push('lecture_id = ?');
    params.push(options.lectureId);
  }
  const limit = Math.max(1, Math.min(200, options?.limit ?? 100));
  params.push(limit);

  const sql = `
    SELECT revision_id, subject_id, subject_code, subject_name, lecture_id, lecture_code, lecture_title, division,
           mode, is_new_lecture, previous_count, new_count, added_count, removed_count, unchanged_count,
           actor, created_at, rolled_back_at, is_rollback
    FROM lecture_revisions
    ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY created_at DESC
    LIMIT ?
  `;

  const rows = await db.all<{
    revision_id: string;
    subject_id: string;
    subject_code: string;
    subject_name: string;
    lecture_id: string;
    lecture_code: string;
    lecture_title: string;
    division: string;
    mode: string;
    is_new_lecture: number;
    previous_count: number;
    new_count: number;
    added_count: number;
    removed_count: number;
    unchanged_count: number;
    actor: string;
    created_at: number;
    rolled_back_at: number | null;
    is_rollback: number;
  }>(sql, params);

  return rows.map((r) => ({
    revisionId: r.revision_id,
    subjectId: r.subject_id,
    subjectCode: r.subject_code,
    subjectName: r.subject_name,
    lectureId: r.lecture_id,
    lectureCode: r.lecture_code,
    lectureTitle: r.lecture_title,
    division: r.division,
    mode: r.mode === 'append' ? 'append' : 'replace',
    isNewLecture: r.is_new_lecture === 1,
    previousCount: r.previous_count,
    newCount: r.new_count,
    addedCount: r.added_count,
    removedCount: r.removed_count,
    unchangedCount: r.unchanged_count,
    actor: r.actor,
    createdAt: r.created_at,
    rolledBackAt: r.rolled_back_at,
    isRollback: r.is_rollback === 1,
  }));
}

export interface RollbackResult {
  revisionId: string;
  restoredRevisionId: string;
  subjectId: string;
  lectureId: string;
  lectureCode: string;
  lectureTitle: string;
  restoredCount: number;
  removedNewLecture: boolean;
  contentVersion: string;
}

export async function rollbackLectureRevision(
  db: SqlDatabase,
  revisionId: string,
  actor: string
): Promise<RollbackResult | null> {
  await ensureSchema(db);
  const rev = await db.first<{
    revision_id: string;
    subject_id: string;
    subject_code: string;
    subject_name: string;
    lecture_id: string;
    lecture_code: string;
    lecture_title: string;
    division: string;
    is_new_lecture: number;
    prev_had_override: number;
    prev_lecture_json: string | null;
    next_lecture_json: string;
    previous_count: number;
    new_count: number;
    rolled_back_at: number | null;
  }>(
    `SELECT revision_id, subject_id, subject_code, subject_name, lecture_id, lecture_code, lecture_title, division,
            is_new_lecture, prev_had_override, prev_lecture_json, next_lecture_json, previous_count, new_count, rolled_back_at
     FROM lecture_revisions
     WHERE revision_id = ?`,
    [revisionId]
  );

  if (!rev) return null;

  const prevQuestionRows = await db.all<{ question_id: string; question_json: string }>(
    `SELECT question_id, question_json
     FROM lecture_revision_questions
     WHERE revision_id = ? AND side = 'prev'
     ORDER BY position ASC`,
    [revisionId]
  );
  const nextQuestionRows = await db.all<{ question_id: string; question_json: string }>(
    `SELECT question_id, question_json
     FROM lecture_revision_questions
     WHERE revision_id = ? AND side = 'next'
     ORDER BY position ASC`,
    [revisionId]
  );

  const now = Date.now();
  const rollbackRevId = generateId('rev_rb');
  const statements: SqlStatement[] = [];
  const removedNewLecture = rev.is_new_lecture === 1 && rev.prev_had_override === 0;

  if (removedNewLecture || rev.prev_had_override === 0) {
    // Either it was a brand-new lecture or it had no override before this revision (revert to static base JSON)
    statements.push({
      sql: `DELETE FROM lecture_override_questions WHERE subject_id = ? AND lecture_id = ?`,
      params: [rev.subject_id, rev.lecture_id],
    });
    statements.push({
      sql: `DELETE FROM lecture_overrides WHERE subject_id = ? AND lecture_id = ?`,
      params: [rev.subject_id, rev.lecture_id],
    });
  } else {
    const prevLectureJson = rev.prev_lecture_json || rev.next_lecture_json;
    statements.push({
      sql: `INSERT INTO lecture_overrides (subject_id, lecture_id, lecture_json, is_new, updated_at)
            VALUES (?, ?, ?, 0, ?)
            ON CONFLICT(subject_id, lecture_id) DO UPDATE SET
              lecture_json = excluded.lecture_json,
              updated_at = excluded.updated_at`,
      params: [rev.subject_id, rev.lecture_id, prevLectureJson, now],
    });
    statements.push({
      sql: `DELETE FROM lecture_override_questions WHERE subject_id = ? AND lecture_id = ?`,
      params: [rev.subject_id, rev.lecture_id],
    });
    prevQuestionRows.forEach((row, idx) => {
      statements.push({
        sql: `INSERT INTO lecture_override_questions (subject_id, lecture_id, position, question_id, question_json)
              VALUES (?, ?, ?, ?, ?)`,
        params: [rev.subject_id, rev.lecture_id, idx, row.question_id, row.question_json],
      });
    });
  }

  // Archive questions that were present only in `next` so students who solved/starred them keep text resolvable
  const prevIds = new Set(prevQuestionRows.map((r) => r.question_id));
  for (const row of nextQuestionRows) {
    if (!prevIds.has(row.question_id)) {
      statements.push({
        sql: `INSERT INTO archived_questions
              (question_id, subject_id, subject_code, subject_name, lecture_id, lecture_code, lecture_title, division, question_json, archived_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(question_id) DO UPDATE SET
                question_json = excluded.question_json,
                archived_at = excluded.archived_at`,
        params: [
          row.question_id,
          rev.subject_id,
          rev.subject_code,
          rev.subject_name,
          rev.lecture_id,
          rev.lecture_code,
          rev.lecture_title,
          rev.division,
          row.question_json,
          now,
        ],
      });
    }
  }

  statements.push({
    sql: `UPDATE lecture_revisions SET rolled_back_at = ? WHERE revision_id = ?`,
    params: [now, revisionId],
  });

  // Record a rollback audit entry
  const prevLecJson = rev.prev_lecture_json || rev.next_lecture_json;
  const restoredCount = removedNewLecture ? 0 : prevQuestionRows.length;
  statements.push({
    sql: `INSERT INTO lecture_revisions
          (revision_id, subject_id, subject_code, subject_name, lecture_id, lecture_code, lecture_title, division, mode,
           is_new_lecture, prev_had_override, prev_lecture_json, next_lecture_json,
           previous_count, new_count, added_count, removed_count, unchanged_count, actor, created_at, rolled_back_at, is_rollback)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'replace', 0, 1, ?, ?, ?, ?, 0, 0, ?, ?, ?, NULL, 1)`,
    params: [
      rollbackRevId,
      rev.subject_id,
      rev.subject_code,
      rev.subject_name,
      rev.lecture_id,
      rev.lecture_code,
      rev.lecture_title,
      rev.division,
      rev.next_lecture_json,
      prevLecJson,
      rev.new_count,
      restoredCount,
      prevIds.size,
      actor,
      now,
    ],
  });

  const { version: contentVersion, statements: versionStmts } = buildVersionBumpStatements(
    rev.subject_id,
    now
  );
  statements.push(...versionStmts);

  await db.batch(statements);

  return {
    revisionId: rollbackRevId,
    restoredRevisionId: revisionId,
    subjectId: rev.subject_id,
    lectureId: rev.lecture_id,
    lectureCode: rev.lecture_code,
    lectureTitle: rev.lecture_title,
    restoredCount,
    removedNewLecture,
    contentVersion,
  };
}

// ============================================================
// Archived Questions Lookup
// ============================================================

export async function getArchivedQuestionsByIds(
  db: SqlDatabase,
  ids: string[]
): Promise<Record<string, ArchivedQuestionSnapshot>> {
  await ensureSchema(db);
  const cleanIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean))).slice(0, 200);
  if (cleanIds.length === 0) return {};

  const out: Record<string, ArchivedQuestionSnapshot> = {};
  const chunkSize = 50;
  for (let i = 0; i < cleanIds.length; i += chunkSize) {
    const chunk = cleanIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = await db.all<{
      question_id: string;
      subject_id: string;
      subject_code: string;
      subject_name: string;
      lecture_id: string;
      lecture_code: string;
      lecture_title: string;
      division: string;
      question_json: string;
      archived_at: number;
    }>(
      `SELECT question_id, subject_id, subject_code, subject_name, lecture_id, lecture_code, lecture_title, division, question_json, archived_at
       FROM archived_questions
       WHERE question_id IN (${placeholders})`,
      chunk
    );
    for (const r of rows) {
      const q = JSON.parse(r.question_json) as Question;
      out[r.question_id] = {
        question: { ...q, archived: true },
        subjectId: r.subject_id,
        subjectCode: r.subject_code,
        subjectName: r.subject_name,
        lectureId: r.lecture_id,
        lectureCode: r.lecture_code,
        lectureTitle: r.lecture_title,
        divisionTitle: r.division,
        savedAt: r.archived_at,
      };
    }
  }
  return out;
}

// ============================================================
// Rate Limiting (Passcode Login & Bearer API Auth)
// ============================================================

export interface RateLimitStatus {
  allowed: boolean;
  retryAfterSeconds: number;
}

export async function checkRateLimit(
  db: SqlDatabase,
  bucketKey: string,
  now: number = Date.now()
): Promise<RateLimitStatus> {
  await ensureSchema(db);
  const row = await db.first<{ locked_until: number }>(
    `SELECT locked_until FROM rate_limits WHERE bucket_key = ?`,
    [bucketKey]
  );
  if (row && row.locked_until > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((row.locked_until - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function recordRateLimitFailure(
  db: SqlDatabase,
  bucketKey: string,
  options: { maxAttempts: number; windowMs: number; lockoutMs: number },
  now: number = Date.now()
): Promise<RateLimitStatus> {
  await ensureSchema(db);
  const row = await db.first<{
    attempts: number;
    window_start: number;
    locked_until: number;
  }>(
    `SELECT attempts, window_start, locked_until FROM rate_limits WHERE bucket_key = ?`,
    [bucketKey]
  );

  let attempts = 1;
  let windowStart = now;
  if (row && now - row.window_start < options.windowMs && row.locked_until <= now) {
    attempts = row.attempts + 1;
    windowStart = row.window_start;
  }

  let lockedUntil = 0;
  if (attempts >= options.maxAttempts) {
    lockedUntil = now + options.lockoutMs;
  }

  await db.run(
    `INSERT INTO rate_limits (bucket_key, attempts, window_start, locked_until)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(bucket_key) DO UPDATE SET
       attempts = excluded.attempts,
       window_start = excluded.window_start,
       locked_until = excluded.locked_until`,
    [bucketKey, attempts, windowStart, lockedUntil]
  );

  if (lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((lockedUntil - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function clearRateLimit(db: SqlDatabase, bucketKey: string): Promise<void> {
  await ensureSchema(db);
  await db.run(`DELETE FROM rate_limits WHERE bucket_key = ?`, [bucketKey]);
}

// ============================================================
// Server-Side Analytics Events & Student Reports
// ============================================================

export async function insertAnalyticsEvent(db: SqlDatabase, event: AnalyticsEvent): Promise<void> {
  await ensureSchema(db);
  await db.run(
    `INSERT INTO analytics_events
     (event_id, event_type, timestamp, date_key, session_id, subject_id, lecture_id, question_id, question_type, is_correct, mode, category)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(event_id) DO NOTHING`,
    [
      event.id,
      event.type,
      event.timestamp,
      event.dateKey,
      event.sessionId,
      event.subjectId ?? null,
      event.lectureId ?? null,
      event.questionId ?? null,
      event.questionType ?? null,
      event.isCorrect === true ? 1 : event.isCorrect === false ? 0 : null,
      event.mode ?? null,
      event.category ?? null,
    ]
  );
}

export async function listAnalyticsEvents(
  db: SqlDatabase,
  limit: number = 5000
): Promise<AnalyticsEvent[]> {
  await ensureSchema(db);
  const safeLimit = Math.max(1, Math.min(10000, limit));
  const rows = await db.all<{
    event_id: string;
    event_type: AnalyticsEvent['type'];
    timestamp: number;
    date_key: string;
    session_id: string;
    subject_id: string | null;
    lecture_id: string | null;
    question_id: string | null;
    question_type: QuestionType | null;
    is_correct: number | null;
    mode: 'study' | 'exam' | null;
    category: ReportCategory | null;
  }>(
    `SELECT event_id, event_type, timestamp, date_key, session_id, subject_id, lecture_id, question_id, question_type, is_correct, mode, category
     FROM analytics_events
     ORDER BY timestamp DESC
     LIMIT ?`,
    [safeLimit]
  );

  return rows
    .reverse()
    .map((r) => ({
      id: r.event_id,
      type: r.event_type,
      timestamp: r.timestamp,
      dateKey: r.date_key,
      sessionId: r.session_id,
      subjectId: r.subject_id ?? undefined,
      lectureId: r.lecture_id ?? undefined,
      questionId: r.question_id ?? undefined,
      questionType: r.question_type ?? undefined,
      isCorrect: r.is_correct === 1 ? true : r.is_correct === 0 ? false : null,
      mode: r.mode ?? undefined,
      category: r.category ?? undefined,
    }));
}

export async function upsertStudentReport(db: SqlDatabase, report: AdminReport): Promise<void> {
  await ensureSchema(db);
  await db.run(
    `INSERT INTO student_reports
     (report_id, created_at, student_name, category, question_ref, message, status, delivery_status,
      subject_id, subject_code, subject_name, lecture_id, lecture_code, lecture_title, question_id, question_num, stem_preview)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(report_id) DO UPDATE SET
       delivery_status = excluded.delivery_status`,
    [
      report.id,
      report.createdAt,
      report.studentName,
      report.category,
      report.questionRefText || '',
      report.message,
      report.status === 'resolved' ? 'resolved' : 'open',
      report.deliveryStatus === 'saved_offline' ? 'saved_offline' : 'sent',
      report.subjectId ?? null,
      report.subjectCode ?? null,
      report.subjectName ?? null,
      report.lectureId ?? null,
      report.lectureCode ?? null,
      report.lectureTitle ?? null,
      report.questionId ?? null,
      report.questionNum ?? null,
      report.stemPreview ?? null,
    ]
  );
}

export async function listStudentReports(
  db: SqlDatabase,
  limit: number = 500
): Promise<AdminReport[]> {
  await ensureSchema(db);
  const rows = await db.all<{
    report_id: string;
    created_at: number;
    student_name: string;
    category: ReportCategory;
    question_ref: string;
    message: string;
    status: ReportStatus;
    delivery_status: 'sent' | 'saved_offline';
    subject_id: string | null;
    subject_code: string | null;
    subject_name: string | null;
    lecture_id: string | null;
    lecture_code: string | null;
    lecture_title: string | null;
    question_id: string | null;
    question_num: string | null;
    stem_preview: string | null;
  }>(
    `SELECT * FROM student_reports ORDER BY created_at DESC LIMIT ?`,
    [Math.max(1, Math.min(1000, limit))]
  );

  return rows.map((r) => ({
    id: r.report_id,
    createdAt: r.created_at,
    studentName: r.student_name,
    category: r.category,
    questionRefText: r.question_ref,
    message: r.message,
    status: r.status === 'resolved' ? 'resolved' : 'open',
    deliveryStatus: r.delivery_status === 'saved_offline' ? 'saved_offline' : 'sent',
    subjectId: r.subject_id ?? undefined,
    subjectCode: r.subject_code ?? undefined,
    subjectName: r.subject_name ?? undefined,
    lectureId: r.lecture_id ?? undefined,
    lectureCode: r.lecture_code ?? undefined,
    lectureTitle: r.lecture_title ?? undefined,
    questionId: r.question_id ?? undefined,
    questionNum: r.question_num ?? undefined,
    stemPreview: r.stem_preview ?? undefined,
  }));
}

export async function toggleStudentReportStatus(
  db: SqlDatabase,
  reportId: string
): Promise<AdminReport | null> {
  await ensureSchema(db);
  const row = await db.first<{ status: string }>(
    `SELECT status FROM student_reports WHERE report_id = ?`,
    [reportId]
  );
  if (!row) return null;
  const nextStatus: ReportStatus = row.status === 'resolved' ? 'open' : 'resolved';
  await db.run(
    `UPDATE student_reports SET status = ? WHERE report_id = ?`,
    [nextStatus, reportId]
  );
  const updated = await listStudentReports(db, 1000);
  return updated.find((r) => r.id === reportId) ?? null;
}
