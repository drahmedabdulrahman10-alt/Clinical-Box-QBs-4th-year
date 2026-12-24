import type {
  AdminOverviewMetrics,
  AdminReport,
  AnalyticsEvent,
  AnalyticsEventType,
  AnalyticsStore,
  DailyActivityPoint,
  DivisionBreakdownRow,
  HardestQuestionRow,
  PersistedState,
  Question,
  QuestionReportContext,
  QuestionType,
  ReportCategory,
  StudiedRankRow,
  SubjectBreakdownRow,
  SubjectData,
  SubjectIndexEntry,
} from '../types/qbank.ts';
import {
  evaluateMcqAnswer,
  formatQuestionNum,
  getLectureDivisions,
} from './qbankLogic.ts';

function readViteEnv(getter: () => string | undefined): string {
  try {
    const val = getter();
    return typeof val === 'string' ? val.trim() : '';
  } catch {
    return '';
  }
}

export const WEB3FORMS_ENDPOINT = 'https://api.web3forms.com/submit';
export const WEB3FORMS_ACCESS_KEY =
  readViteEnv(() => import.meta.env.VITE_WEB3FORMS_ACCESS_KEY) ||
  '3026d0a8-431d-4cd2-923c-3c0d3e96d26a';

export const SUPABASE_URL = readViteEnv(() => import.meta.env.VITE_SUPABASE_URL).replace(/\/+$/, '');
export const SUPABASE_ANON_KEY = readViteEnv(() => import.meta.env.VITE_SUPABASE_ANON_KEY);

export const ADMIN_REPORTS_STORAGE_KEY = 'cb_admin_reports';
export const ADMIN_ANALYTICS_STORAGE_KEY = 'cb_admin_analytics_v1';
const SESSION_ID_KEY = 'cb_anon_session_id';

const MAX_STORED_EVENTS = 5000;

export const REPORT_CATEGORIES: ReportCategory[] = [
  'Report Error in Question',
  'Missing/Unclear Answer',
  'Suggestion / Feature Request',
  'General Message',
];

export function isCloudSyncConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function normalizePasscodeInput(raw: string): string {
  return raw
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim();
}

export async function checkAdminSession(): Promise<{
  authenticated: boolean;
  configured: boolean;
  serverAvailable: boolean;
}> {
  try {
    const res = await fetch('/api/admin/auth/session', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return { authenticated: false, configured: false, serverAvailable: false };
    }
    const data = (await res.json()) as { authenticated?: boolean; configured?: boolean };
    return {
      authenticated: Boolean(data.authenticated),
      configured: Boolean(data.configured),
      serverAvailable: true,
    };
  } catch {
    return { authenticated: false, configured: false, serverAvailable: false };
  }
}

export async function loginAdminPasscode(
  passcode: string
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  try {
    const res = await fetch('/api/admin/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: normalizePasscodeInput(passcode) }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        status: res.status,
        error: data.error || 'Invalid passcode. Access denied.',
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Unable to reach server for authentication. Check your connection.',
    };
  }
}

export async function logoutAdminSession(): Promise<void> {
  try {
    await fetch('/api/admin/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });
  } catch {
    // Ignore logout network errors
  }
}

export async function fetchServerAdminTelemetry(): Promise<{
  ok: true;
  events: AnalyticsEvent[];
  reports: AdminReport[];
} | { ok: false }> {
  try {
    const res = await fetch('/api/admin/telemetry', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as {
      ok?: boolean;
      events?: AnalyticsEvent[];
      reports?: AdminReport[];
    };
    if (!data.ok || !Array.isArray(data.events) || !Array.isArray(data.reports)) {
      return { ok: false };
    }
    return { ok: true, events: data.events, reports: data.reports };
  } catch {
    return { ok: false };
  }
}

export async function toggleServerReportStatus(reportId: string): Promise<AdminReport | null> {
  try {
    const res = await fetch(`/api/admin/reports/${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; report?: AdminReport };
    return data.ok && data.report ? data.report : null;
  } catch {
    return null;
  }
}

export function toLocalDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getOrCreateAnonSessionId(): string {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const existing = sessionStorage.getItem(SESSION_ID_KEY);
      if (existing) return existing;
      const created = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(SESSION_ID_KEY, created);
      return created;
    }
  } catch {
    // ignore
  }
  return `sess_${Date.now().toString(36)}`;
}

// ============================================================
// Question Reference Formatting
// ============================================================
export function buildQuestionReferenceText(ctx: QuestionReportContext): string {
  const trimmedStem = ctx.stemPreview.trim();
  const parts = [
    `Subject: ${ctx.subjectName} (${ctx.subjectCode})`,
    `Lecture: ${ctx.lectureCode ? `${ctx.lectureCode} — ` : ''}${ctx.lectureTitle}`,
    `Question: ${ctx.questionNum} (ID: ${ctx.questionId})`,
  ];
  if (trimmedStem) {
    parts.push(`Stem: "${trimmedStem}${trimmedStem.length >= 100 ? '...' : ''}"`);
  }
  return parts.join(' | ');
}

export function buildWeb3FormsPayload(params: {
  studentName: string;
  category: ReportCategory;
  questionRefText: string;
  message: string;
  botcheck?: string;
}): {
  access_key: string;
  subject: string;
  from_name: string;
  message: string;
  botcheck: string;
} {
  const cleanName = params.studentName.trim() || 'Clinical Box Student';
  const cleanRef = params.questionRefText.trim();
  const cleanMsg = params.message.trim();

  const lines = [
    `Category: ${params.category}`,
    `Student / Batch: ${cleanName}`,
  ];
  if (cleanRef) {
    lines.push(`Question Reference: ${cleanRef}`);
  }
  lines.push('', 'Message:', cleanMsg);

  return {
    access_key: WEB3FORMS_ACCESS_KEY,
    subject: `[Clinical Box QBank] ${params.category}`,
    from_name: cleanName,
    message: lines.join('\n'),
    botcheck: params.botcheck ? params.botcheck.trim() : '',
  };
}

// ============================================================
// Reports Storage (cb_admin_reports)
// ============================================================
export function loadAdminReports(): AdminReport[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ADMIN_REPORTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is AdminReport =>
        Boolean(r && typeof r === 'object' && typeof r.id === 'string' && typeof r.message === 'string')
    );
  } catch {
    return [];
  }
}

export function saveAdminReports(reports: AdminReport[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(ADMIN_REPORTS_STORAGE_KEY, JSON.stringify(reports));
  } catch {
    // ignore quota errors
  }
}

export function prependAdminReport(report: AdminReport): AdminReport[] {
  const existing = loadAdminReports();
  const next = [report, ...existing.filter((r) => r.id !== report.id)].slice(0, 500);
  saveAdminReports(next);
  return next;
}

export function toggleAdminReportStatus(reportId: string): AdminReport[] {
  const existing = loadAdminReports();
  const next: AdminReport[] = existing.map((r) =>
    r.id === reportId
      ? { ...r, status: r.status === 'resolved' ? 'open' : 'resolved' }
      : r
  );
  saveAdminReports(next);
  return next;
}

// ============================================================
// Analytics Telemetry Storage (cb_admin_analytics_v1)
// ============================================================
export function loadAnalyticsStore(): AnalyticsStore {
  try {
    if (typeof localStorage === 'undefined') {
      return { version: 1, events: [] };
    }
    const raw = localStorage.getItem(ADMIN_ANALYTICS_STORAGE_KEY);
    if (!raw) return { version: 1, events: [] };
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.events)) {
      return { version: 1, events: [] };
    }
    return {
      version: 1,
      events: parsed.events as AnalyticsEvent[],
    };
  } catch {
    return { version: 1, events: [] };
  }
}

export function saveAnalyticsStore(store: AnalyticsStore): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const trimmed: AnalyticsStore = {
      version: 1,
      events: store.events.slice(-MAX_STORED_EVENTS),
    };
    localStorage.setItem(ADMIN_ANALYTICS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

async function syncToSupabaseTable(table: string, payload: Record<string, unknown>): Promise<void> {
  if (!isCloudSyncConfigured()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Silent fallback — offline or unconfigured table must never break QBank UX
  }
}

export function logAnalyticsEvent(
  type: AnalyticsEventType,
  details: Omit<AnalyticsEvent, 'id' | 'type' | 'timestamp' | 'dateKey' | 'sessionId'> = {}
): AnalyticsEvent {
  const now = Date.now();
  const event: AnalyticsEvent = {
    id: `ev_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    timestamp: now,
    dateKey: toLocalDateKey(now),
    sessionId: getOrCreateAnonSessionId(),
    ...details,
  };

  const store = loadAnalyticsStore();
  store.events.push(event);
  saveAnalyticsStore(store);

  if (typeof fetch === 'function' && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    void fetch('/api/telemetry/event', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    }).catch(() => {
      // Silent fallback when offline or static-only host
    });
  }

  void syncToSupabaseTable('qbank_analytics_events', {
    event_id: event.id,
    event_type: event.type,
    occurred_at: new Date(event.timestamp).toISOString(),
    date_key: event.dateKey,
    session_id: event.sessionId,
    subject_id: event.subjectId ?? null,
    lecture_id: event.lectureId ?? null,
    question_id: event.questionId ?? null,
    question_type: event.questionType ?? null,
    is_correct: event.isCorrect ?? null,
    mode: event.mode ?? null,
    category: event.category ?? null,
  });

  return event;
}

export function recordSessionStarted(subjectId?: string, mode: 'study' | 'exam' = 'study'): void {
  logAnalyticsEvent('session_started', { subjectId, mode });
}

export function recordQuestionAnswered(params: {
  questionId: string;
  subjectId: string;
  lectureId: string;
  questionType: QuestionType;
  isCorrect: boolean | null;
  mode: 'study' | 'exam';
}): void {
  logAnalyticsEvent('question_answered', params);
}

// ============================================================
// Web3Forms Contact / Report Submission
// ============================================================
export interface SubmitReportInput {
  reportId?: string;
  studentName: string;
  category: ReportCategory;
  questionRefText: string;
  message: string;
  botcheck?: string;
  questionContext?: QuestionReportContext | null;
}

export interface SubmitReportResult {
  ok: boolean;
  offline: boolean;
  report: AdminReport;
  errorMessage?: string;
}

export async function submitContactReport(
  input: SubmitReportInput
): Promise<SubmitReportResult> {
  const now = Date.now();
  const existingReports = loadAdminReports();
  const isRetry = Boolean(input.reportId && existingReports.some((r) => r.id === input.reportId));
  const resolvedId =
    input.reportId || `rep_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const baseReport: AdminReport = {
    id: resolvedId,
    createdAt: now,
    studentName: input.studentName.trim() || 'Clinical Box Student',
    category: input.category,
    questionRefText: input.questionRefText.trim(),
    message: input.message.trim(),
    status: 'open',
    deliveryStatus: 'saved_offline',
    subjectId: input.questionContext?.subjectId,
    subjectCode: input.questionContext?.subjectCode,
    subjectName: input.questionContext?.subjectName,
    lectureId: input.questionContext?.lectureId,
    lectureCode: input.questionContext?.lectureCode,
    lectureTitle: input.questionContext?.lectureTitle,
    questionId: input.questionContext?.questionId,
    questionNum: input.questionContext?.questionNum,
    stemPreview: input.questionContext?.stemPreview,
  };

  // Honeypot spam protection: silently discard automated bot submissions
  if (input.botcheck && input.botcheck.trim().length > 0) {
    return {
      ok: true,
      offline: false,
      report: { ...baseReport, deliveryStatus: 'sent' },
    };
  }

  const logReportOnce = (rep: AdminReport) => {
    if (!isRetry) {
      logAnalyticsEvent('report_submitted', {
        subjectId: rep.subjectId,
        lectureId: rep.lectureId,
        questionId: rep.questionId,
        category: rep.category,
      });
    }
  };

  // Offline fast-path: save locally so admin inbox still records it, and inform user cleanly
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    prependAdminReport(baseReport);
    logReportOnce(baseReport);
    return {
      ok: false,
      offline: true,
      report: baseReport,
      errorMessage:
        'أنت غير متصل بالإنترنت حالياً. تم حفظ رسالتك محلياً على هذا الجهاز، لكن إرسالها عبر البريد يتطلب اتصالاً بالإنترنت.',
    };
  }

  const payload = buildWeb3FormsPayload({
    studentName: input.studentName,
    category: input.category,
    questionRefText: input.questionRefText,
    message: input.message,
    botcheck: input.botcheck,
  });

  try {
    const res = await fetch(WEB3FORMS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.success === false) {
      prependAdminReport(baseReport);
      logReportOnce(baseReport);
      return {
        ok: false,
        offline: false,
        report: baseReport,
        errorMessage:
          typeof data?.message === 'string' && data.message.trim()
            ? data.message
            : 'تعذر إرسال الرسالة حالياً. تم حفظ نسخة محلية — يرجى المحاولة لاحقاً.',
      };
    }

    const sentReport: AdminReport = { ...baseReport, deliveryStatus: 'sent' };
    prependAdminReport(sentReport);
    logReportOnce(sentReport);

    if (typeof fetch === 'function') {
      void fetch('/api/reports', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sentReport),
      }).catch(() => {
        // Silent fallback
      });
    }

    void syncToSupabaseTable('qbank_reports', {
      report_id: sentReport.id,
      created_at: new Date(sentReport.createdAt).toISOString(),
      student_name: sentReport.studentName,
      category: sentReport.category,
      question_ref: sentReport.questionRefText || null,
      message: sentReport.message,
      status: sentReport.status,
      subject_id: sentReport.subjectId ?? null,
      lecture_id: sentReport.lectureId ?? null,
      question_id: sentReport.questionId ?? null,
    });

    return {
      ok: true,
      offline: false,
      report: sentReport,
    };
  } catch {
    prependAdminReport(baseReport);
    logReportOnce(baseReport);
    return {
      ok: false,
      offline: true,
      report: baseReport,
      errorMessage:
        'تعذر الاتصال بالخادم (قد يكون الإنترنت مقطوعاً). تم حفظ نسخة محلية من رسالتك — يرجى إعادة المحاولة عند توفر الاتصال.',
    };
  }
}

// ============================================================
// Pure Admin Analytics Aggregation Functions (Unit-Tested)
// ============================================================
interface QuestionAttemptStat {
  attempts: number;
  correct: number;
  wrong: number;
}

/**
 * Builds unified attempt statistics per question by combining logged telemetry events
 * with persisted study state (only adding persisted answers for questions that have no
 * telemetry event yet, avoiding double counting).
 */
export function buildQuestionAttemptStats(
  loadedSubjects: Record<string, SubjectData>,
  persisted: PersistedState,
  analytics: AnalyticsStore
): Map<string, QuestionAttemptStat> {
  const map = new Map<string, QuestionAttemptStat>();

  for (const ev of analytics.events) {
    if (ev.type !== 'question_answered' || !ev.questionId) continue;
    if (ev.isCorrect === null || ev.isCorrect === undefined) continue;
    const stat = map.get(ev.questionId) || { attempts: 0, correct: 0, wrong: 0 };
    stat.attempts += 1;
    if (ev.isCorrect) stat.correct += 1;
    else stat.wrong += 1;
    map.set(ev.questionId, stat);
  }

  // Augment with existing localStorage answers for questions without telemetry history
  const questionLookup = new Map<string, Question>();
  for (const data of Object.values(loadedSubjects)) {
    for (const q of data.questions) {
      questionLookup.set(q.id, q);
    }
  }

  for (const [qId, selectedKey] of Object.entries(persisted.answers)) {
    if (map.has(qId)) continue;
    const q = questionLookup.get(qId);
    if (!q) continue;
    const evalRes = evaluateMcqAnswer(q, selectedKey, persisted.customKeys);
    if (evalRes === null) continue;
    map.set(qId, {
      attempts: 1,
      correct: evalRes ? 1 : 0,
      wrong: evalRes ? 0 : 1,
    });
  }

  for (const [qId, grade] of Object.entries(persisted.writtenGrades)) {
    if (map.has(qId)) continue;
    map.set(qId, {
      attempts: 1,
      correct: grade === 'got_it' ? 1 : 0,
      wrong: grade === 'need_review' ? 1 : 0,
    });
  }

  // Ensure items sitting in wrongBank with no recorded stat count as 1 wrong attempt
  for (const [qId, isWrong] of Object.entries(persisted.wrongBank)) {
    if (!isWrong || map.has(qId)) continue;
    map.set(qId, { attempts: 1, correct: 0, wrong: 1 });
  }

  return map;
}

export function computeAdminOverview(
  subjectsIndex: SubjectIndexEntry[],
  loadedSubjects: Record<string, SubjectData>,
  persisted: PersistedState,
  analytics: AnalyticsStore,
  reports: AdminReport[]
): AdminOverviewMetrics {
  let totalLectures = 0;
  let totalQuestions = 0;
  let mcqCount = 0;
  let writtenCount = 0;
  let repeatedCount = 0;
  let embeddedImagesCount = 0;

  for (const entry of subjectsIndex) {
    const data = loadedSubjects[entry.id];
    if (data) {
      totalLectures += data.lectures.length;
      totalQuestions += data.questions.length;
      for (const q of data.questions) {
        if (q.type === 'written') writtenCount += 1;
        else mcqCount += 1;
        if (q.repeated) repeatedCount += 1;
        if (q.image && q.image.trim().length > 0) embeddedImagesCount += 1;
      }
    } else {
      totalLectures += entry.totalLectures;
      totalQuestions += entry.totalQuestions;
      mcqCount += entry.mcqCount;
      writtenCount += entry.writtenCount;
    }
  }

  const attemptStats = buildQuestionAttemptStats(loadedSubjects, persisted, analytics);
  let totalAttempts = 0;
  let correctAttempts = 0;
  for (const st of attemptStats.values()) {
    totalAttempts += st.attempts;
    correctAttempts += st.correct;
  }

  const uniqueSessions = new Set<string>();
  let sessionStartEvents = 0;
  for (const ev of analytics.events) {
    if (ev.sessionId) uniqueSessions.add(ev.sessionId);
    if (ev.type === 'session_started') sessionStartEvents += 1;
  }
  const activeSessions =
    sessionStartEvents > 0
      ? Math.max(uniqueSessions.size, sessionStartEvents)
      : uniqueSessions.size > 0
        ? uniqueSessions.size
        : persisted.lastSession
          ? 1
          : 0;

  const overallAccuracy =
    totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : null;

  const openReportsCount = reports.filter((r) => r.status === 'open').length;

  return {
    totalSubjects: subjectsIndex.length,
    totalLectures,
    totalQuestions,
    mcqCount,
    writtenCount,
    repeatedCount,
    embeddedImagesCount,
    activeSessions,
    totalAttempts,
    correctAttempts,
    overallAccuracy,
    openReportsCount,
    totalReportsCount: reports.length,
  };
}

export function computeSubjectAndDivisionBreakdown(
  subjectsIndex: SubjectIndexEntry[],
  loadedSubjects: Record<string, SubjectData>,
  persisted: PersistedState,
  analytics: AnalyticsStore
): SubjectBreakdownRow[] {
  const attemptStats = buildQuestionAttemptStats(loadedSubjects, persisted, analytics);

  return subjectsIndex.map((entry) => {
    const data = loadedSubjects[entry.id];
    if (!data) {
      return {
        subjectId: entry.id,
        code: entry.code,
        name: entry.name,
        lectureCount: entry.totalLectures,
        totalQuestions: entry.totalQuestions,
        mcqCount: entry.mcqCount,
        writtenCount: entry.writtenCount,
        repeatedCount: 0,
        imagesCount: 0,
        attempts: 0,
        correct: 0,
        accuracy: null,
        divisions: [],
      };
    }

    let mcqCount = 0;
    let writtenCount = 0;
    let repeatedCount = 0;
    let imagesCount = 0;
    let attempts = 0;
    let correct = 0;

    for (const q of data.questions) {
      if (q.type === 'written') writtenCount += 1;
      else mcqCount += 1;
      if (q.repeated) repeatedCount += 1;
      if (q.image && q.image.trim()) imagesCount += 1;
      const st = attemptStats.get(q.id);
      if (st) {
        attempts += st.attempts;
        correct += st.correct;
      }
    }

    const rawDivisions = getLectureDivisions(
      data.lectures,
      data.questions,
      data.subject.divisions || entry.divisions
    );

    const divisions: DivisionBreakdownRow[] =
      rawDivisions.length > 1
        ? rawDivisions.map((div) => {
            const lecIdSet = new Set(div.lectures.map((l) => l.id));
            let dTotal = 0;
            let dMcq = 0;
            let dWritten = 0;
            let dRepeated = 0;
            let dImages = 0;
            let dAttempts = 0;
            let dCorrect = 0;

            for (const q of data.questions) {
              if (!lecIdSet.has(q.lectureId)) continue;
              dTotal += 1;
              if (q.type === 'written') dWritten += 1;
              else dMcq += 1;
              if (q.repeated) dRepeated += 1;
              if (q.image && q.image.trim()) dImages += 1;
              const st = attemptStats.get(q.id);
              if (st) {
                dAttempts += st.attempts;
                dCorrect += st.correct;
              }
            }

            return {
              group: div.group,
              label: div.label,
              lectureCount: div.lectures.length,
              totalQuestions: dTotal,
              mcqCount: dMcq,
              writtenCount: dWritten,
              repeatedCount: dRepeated,
              imagesCount: dImages,
              attempts: dAttempts,
              correct: dCorrect,
              accuracy: dAttempts > 0 ? Math.round((dCorrect / dAttempts) * 100) : null,
            };
          })
        : [];

    return {
      subjectId: entry.id,
      code: entry.code,
      name: entry.name,
      lectureCount: data.lectures.length,
      totalQuestions: data.questions.length,
      mcqCount,
      writtenCount,
      repeatedCount,
      imagesCount,
      attempts,
      correct,
      accuracy: attempts > 0 ? Math.round((correct / attempts) * 100) : null,
      divisions,
    };
  });
}

export function computeTopMissedQuestions(
  subjectsIndex: SubjectIndexEntry[],
  loadedSubjects: Record<string, SubjectData>,
  persisted: PersistedState,
  analytics: AnalyticsStore,
  limit = 20
): HardestQuestionRow[] {
  const attemptStats = buildQuestionAttemptStats(loadedSubjects, persisted, analytics);
  const rows: HardestQuestionRow[] = [];

  for (const entry of subjectsIndex) {
    const data = loadedSubjects[entry.id];
    if (!data) continue;
    const lecMap = new Map(data.lectures.map((l) => [l.id, l]));

    for (const q of data.questions) {
      const st = attemptStats.get(q.id);
      if (!st || st.wrong <= 0 || st.attempts <= 0) continue;
      const lec = lecMap.get(q.lectureId);
      rows.push({
        questionId: q.id,
        questionNum: formatQuestionNum(q.num),
        subjectId: entry.id,
        subjectCode: entry.code,
        subjectName: entry.name,
        lectureId: q.lectureId,
        lectureCode: lec?.code || '',
        lectureTitle: lec?.shortTitle || lec?.title || q.lectureId,
        stemPreview: q.stem.replace(/\s+/g, ' ').trim().slice(0, 120),
        wrongCount: st.wrong,
        attemptCount: st.attempts,
        wrongRate: Math.round((st.wrong / st.attempts) * 100),
      });
    }
  }

  rows.sort((a, b) => {
    if (b.wrongRate !== a.wrongRate) return b.wrongRate - a.wrongRate;
    if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
    if (b.attemptCount !== a.attemptCount) return b.attemptCount - a.attemptCount;
    return a.questionId.localeCompare(b.questionId);
  });

  return rows.slice(0, limit);
}

export function computeMostStudiedRanking(
  subjectsIndex: SubjectIndexEntry[],
  loadedSubjects: Record<string, SubjectData>,
  persisted: PersistedState,
  analytics: AnalyticsStore
): { subjects: StudiedRankRow[]; lectures: StudiedRankRow[] } {
  const attemptStats = buildQuestionAttemptStats(loadedSubjects, persisted, analytics);

  // Also count session starts per subject so opening a subject reflects study interest
  const sessionStartsBySubject = new Map<string, number>();
  for (const ev of analytics.events) {
    if (ev.type === 'session_started' && ev.subjectId) {
      sessionStartsBySubject.set(ev.subjectId, (sessionStartsBySubject.get(ev.subjectId) || 0) + 1);
    }
  }

  const subjectRows: StudiedRankRow[] = [];
  const lectureRows: StudiedRankRow[] = [];

  for (const entry of subjectsIndex) {
    const data = loadedSubjects[entry.id];
    let subjAttempts = 0;
    let subjCorrect = 0;

    if (data) {
      const lecAgg = new Map<string, { attempts: number; correct: number }>();
      for (const q of data.questions) {
        const st = attemptStats.get(q.id);
        if (!st) continue;
        subjAttempts += st.attempts;
        subjCorrect += st.correct;
        const lStat = lecAgg.get(q.lectureId) || { attempts: 0, correct: 0 };
        lStat.attempts += st.attempts;
        lStat.correct += st.correct;
        lecAgg.set(q.lectureId, lStat);
      }

      for (const lec of data.lectures) {
        const lStat = lecAgg.get(lec.id);
        if (!lStat || lStat.attempts === 0) continue;
        lectureRows.push({
          id: `${entry.id}::${lec.id}`,
          code: `${entry.code} · ${lec.code}`,
          label: lec.shortTitle || lec.title,
          sublabel: entry.name,
          subjectId: entry.id,
          studyCount: lStat.attempts,
          accuracy: Math.round((lStat.correct / lStat.attempts) * 100),
        });
      }
    }

    const totalStudyWeight = subjAttempts + (sessionStartsBySubject.get(entry.id) || 0);
    subjectRows.push({
      id: entry.id,
      code: entry.code,
      label: entry.name,
      sublabel: `${entry.totalQuestions.toLocaleString()} Qs`,
      subjectId: entry.id,
      studyCount: subjAttempts > 0 ? subjAttempts : totalStudyWeight,
      accuracy: subjAttempts > 0 ? Math.round((subjCorrect / subjAttempts) * 100) : null,
    });
  }

  subjectRows.sort((a, b) => b.studyCount - a.studyCount || a.label.localeCompare(b.label));
  lectureRows.sort((a, b) => b.studyCount - a.studyCount || a.label.localeCompare(b.label));

  return {
    subjects: subjectRows,
    lectures: lectureRows.slice(0, 10),
  };
}

export function computeDailyActivity(
  analytics: AnalyticsStore,
  days = 14,
  now = Date.now()
): DailyActivityPoint[] {
  const bucketMap = new Map<string, DailyActivityPoint>();
  const orderedKeys: string[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const ts = now - i * 24 * 60 * 60 * 1000;
    const key = toLocalDateKey(ts);
    const d = new Date(ts);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    orderedKeys.push(key);
    bucketMap.set(key, {
      dateKey: key,
      label,
      answers: 0,
      sessions: 0,
      reports: 0,
    });
  }

  for (const ev of analytics.events) {
    const key = ev.dateKey || toLocalDateKey(ev.timestamp);
    const bucket = bucketMap.get(key);
    if (!bucket) continue;
    if (ev.type === 'question_answered') bucket.answers += 1;
    else if (ev.type === 'session_started') bucket.sessions += 1;
    else if (ev.type === 'report_submitted') bucket.reports += 1;
  }

  return orderedKeys.map((k) => bucketMap.get(k)!);
}

// ============================================================
// Export Helpers (JSON & Safe CSV)
// ============================================================
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Neutralize Excel/Sheets formula injection characters
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildAdminReportJson(params: {
  overview: AdminOverviewMetrics;
  breakdown: SubjectBreakdownRow[];
  hardestQuestions: HardestQuestionRow[];
  dailyActivity: DailyActivityPoint[];
  reports: AdminReport[];
}): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      syncMode: isCloudSyncConfigured() ? 'Live Cloud Sync Mode' : 'Local Preview Mode',
      ...params,
    },
    null,
    2
  );
}

export function buildAdminReportCsv(params: {
  overview: AdminOverviewMetrics;
  breakdown: SubjectBreakdownRow[];
  hardestQuestions: HardestQuestionRow[];
  reports: AdminReport[];
}): string {
  const lines: string[] = [];

  lines.push('SECTION,METRIC,VALUE');
  lines.push([escapeCsvCell('Overview'), escapeCsvCell('Total Subjects'), escapeCsvCell(params.overview.totalSubjects)].join(','));
  lines.push([escapeCsvCell('Overview'), escapeCsvCell('Total Lectures'), escapeCsvCell(params.overview.totalLectures)].join(','));
  lines.push([escapeCsvCell('Overview'), escapeCsvCell('Total Questions'), escapeCsvCell(params.overview.totalQuestions)].join(','));
  lines.push([escapeCsvCell('Overview'), escapeCsvCell('MCQ / T&F'), escapeCsvCell(params.overview.mcqCount)].join(','));
  lines.push([escapeCsvCell('Overview'), escapeCsvCell('Written Flashcards'), escapeCsvCell(params.overview.writtenCount)].join(','));
  lines.push([escapeCsvCell('Overview'), escapeCsvCell('Repeated High-Yield'), escapeCsvCell(params.overview.repeatedCount)].join(','));
  lines.push([escapeCsvCell('Overview'), escapeCsvCell('Embedded Images'), escapeCsvCell(params.overview.embeddedImagesCount)].join(','));
  lines.push([escapeCsvCell('Overview'), escapeCsvCell('Active Sessions'), escapeCsvCell(params.overview.activeSessions)].join(','));
  lines.push([
    escapeCsvCell('Overview'),
    escapeCsvCell('Overall Accuracy %'),
    escapeCsvCell(params.overview.overallAccuracy !== null ? `${params.overview.overallAccuracy}%` : 'N/A'),
  ].join(','));

  lines.push('');
  lines.push('SUBJECT_CODE,SUBJECT_OR_DIVISION,LECTURES,TOTAL_QS,MCQ,WRITTEN,REPEATED,IMAGES,ATTEMPTS,ACCURACY_PCT');
  for (const row of params.breakdown) {
    lines.push(
      [
        escapeCsvCell(row.code),
        escapeCsvCell(row.name),
        escapeCsvCell(row.lectureCount),
        escapeCsvCell(row.totalQuestions),
        escapeCsvCell(row.mcqCount),
        escapeCsvCell(row.writtenCount),
        escapeCsvCell(row.repeatedCount),
        escapeCsvCell(row.imagesCount),
        escapeCsvCell(row.attempts),
        escapeCsvCell(row.accuracy !== null ? `${row.accuracy}%` : 'N/A'),
      ].join(',')
    );
    for (const div of row.divisions) {
      lines.push(
        [
          escapeCsvCell(`${row.code} · DIV`),
          escapeCsvCell(div.label),
          escapeCsvCell(div.lectureCount),
          escapeCsvCell(div.totalQuestions),
          escapeCsvCell(div.mcqCount),
          escapeCsvCell(div.writtenCount),
          escapeCsvCell(div.repeatedCount),
          escapeCsvCell(div.imagesCount),
          escapeCsvCell(div.attempts),
          escapeCsvCell(div.accuracy !== null ? `${div.accuracy}%` : 'N/A'),
        ].join(',')
      );
    }
  }

  lines.push('');
  lines.push('REPORT_ID,DATE,STATUS,CATEGORY,STUDENT,SUBJECT,QUESTION_ID,QUESTION_REF,MESSAGE');
  for (const r of params.reports) {
    lines.push(
      [
        escapeCsvCell(r.id),
        escapeCsvCell(new Date(r.createdAt).toISOString()),
        escapeCsvCell(r.status),
        escapeCsvCell(r.category),
        escapeCsvCell(r.studentName),
        escapeCsvCell(r.subjectName || ''),
        escapeCsvCell(r.questionId || ''),
        escapeCsvCell(r.questionRefText),
        escapeCsvCell(r.message),
      ].join(',')
    );
  }

  return lines.join('\n');
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
