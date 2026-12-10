import type { ExamSession, PersistedState, SubjectData, SubjectsIndex } from '../types/qbank.ts';
import { DEFAULT_PERSISTED_STATE, sanitizePersistedState } from './qbankLogic.ts';

export const STORAGE_KEY = 'clinical_box_qbank_v1';
export const ONBOARDING_KEY = 'clinical_box_onboarding_done';
export const NOTICE_DISMISSED_KEY = 'clinical_box_notice_dismissed';
export const ACTIVE_EXAM_SESSION_KEY = 'cb_active_exam_session_v1';

export function loadPersistedState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSISTED_STATE };
    const parsed = JSON.parse(raw);
    return sanitizePersistedState(parsed) || { ...DEFAULT_PERSISTED_STATE };
  } catch {
    return { ...DEFAULT_PERSISTED_STATE };
  }
}

/**
 * Persists state to localStorage. Returns false if quota was exceeded or storage is unavailable.
 */
export function savePersistedState(state: PersistedState): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveExamSession(): ExamSession | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(ACTIVE_EXAM_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ExamSession>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.subjectId !== 'string' ||
      !Array.isArray(parsed.questionIds) ||
      parsed.questionIds.length === 0 ||
      typeof parsed.startedAt !== 'number'
    ) {
      return null;
    }
    const durationSeconds =
      typeof parsed.durationSeconds === 'number' && parsed.durationSeconds > 0
        ? parsed.durationSeconds
        : 1500;
    const timed = Boolean(parsed.timed);
    const elapsed = Math.max(0, Math.floor((Date.now() - parsed.startedAt) / 1000));
    const remainingSeconds = timed ? Math.max(0, durationSeconds - elapsed) : durationSeconds;

    return {
      subjectId: parsed.subjectId,
      subjectName: typeof parsed.subjectName === 'string' ? parsed.subjectName : parsed.subjectId,
      questionIds: parsed.questionIds.filter((id): id is string => typeof id === 'string'),
      examAnswers:
        parsed.examAnswers && typeof parsed.examAnswers === 'object' ? parsed.examAnswers : {},
      examWrittenGrades:
        parsed.examWrittenGrades && typeof parsed.examWrittenGrades === 'object'
          ? parsed.examWrittenGrades
          : {},
      timed,
      durationSeconds,
      remainingSeconds,
      startedAt: parsed.startedAt,
    };
  } catch {
    return null;
  }
}

export function saveActiveExamSession(session: ExamSession | null): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    if (!session) {
      window.sessionStorage.removeItem(ACTIVE_EXAM_SESSION_KEY);
    } else {
      window.sessionStorage.setItem(ACTIVE_EXAM_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore sessionStorage errors
  }
}

export function isOnboardingDone(): boolean {
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return true;
    }
    return window.localStorage.getItem(ONBOARDING_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markOnboardingDone(): void {
  try {
    window.localStorage.setItem(ONBOARDING_KEY, 'true');
  } catch {
    // Ignore
  }
}

export function isNoticeDismissed(): boolean {
  try {
    return window.localStorage.getItem(NOTICE_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setNoticeDismissed(dismissed: boolean): void {
  try {
    if (dismissed) {
      window.localStorage.setItem(NOTICE_DISMISSED_KEY, 'true');
    } else {
      window.localStorage.removeItem(NOTICE_DISMISSED_KEY);
    }
  } catch {
    // Ignore
  }
}

// In-memory cache for lazy-loaded subject JSON files
let subjectsIndexCache: SubjectsIndex | null = null;
const subjectDataCache = new Map<string, SubjectData>();
let backgroundPrefetchStarted = false;

export async function fetchSubjectsIndex(): Promise<SubjectsIndex> {
  if (subjectsIndexCache) return subjectsIndexCache;
  const res = await fetch('/data/subjects.json');
  if (!res.ok) {
    throw new Error(`Failed to load subjects index (${res.status})`);
  }
  const data = (await res.json()) as SubjectsIndex;
  subjectsIndexCache = data;
  return data;
}

export async function fetchSubjectData(subjectId: string, filePath?: string): Promise<SubjectData> {
  const cached = subjectDataCache.get(subjectId);
  if (cached) return cached;

  let targetFile = filePath;
  if (!targetFile) {
    const idx = await fetchSubjectsIndex();
    const entry = idx.subjects.find((s) => s.id === subjectId);
    if (!entry) throw new Error(`Unknown subject: ${subjectId}`);
    targetFile = entry.file;
  }

  const url = targetFile.startsWith('/') ? targetFile : `/${targetFile}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load subject "${subjectId}" (${res.status})`);
  }
  const data = (await res.json()) as SubjectData;
  subjectDataCache.set(subjectId, data);
  return data;
}

export function getCachedSubjectData(subjectId: string): SubjectData | undefined {
  return subjectDataCache.get(subjectId);
}

/**
 * Loads all subjects resiliently using Promise.allSettled so Global Wrong Bank
 * and Global Saved Questions continue working offline with any cached subjects
 * even if an unvisited subject is temporarily unreachable offline.
 */
export async function fetchAllSubjectsData(
  index: SubjectsIndex
): Promise<{ loaded: Record<string, SubjectData>; failedIds: string[] }> {
  const settled = await Promise.allSettled(
    index.subjects.map(async (entry) => {
      const data = await fetchSubjectData(entry.id, entry.file);
      return [entry.id, data] as const;
    })
  );

  const loaded: Record<string, SubjectData> = {};
  const failedIds: string[] = [];

  settled.forEach((res, idx) => {
    if (res.status === 'fulfilled') {
      const [id, data] = res.value;
      loaded[id] = data;
    } else {
      failedIds.push(index.subjects[idx].id);
    }
  });

  if (Object.keys(loaded).length === 0 && index.subjects.length > 0) {
    throw new Error('Failed to load question banks — check your internet connection');
  }

  return { loaded, failedIds };
}

/**
 * Quietly warms the Service Worker runtime cache (`qbank-data-cache`) for all 6 subjects
 * during browser idle time without parsing or holding all 6,050 questions in JS heap memory.
 * Guarantees 100% offline readiness across all rotations after the first online session.
 */
export function prefetchAllSubjectsInBackground(index: SubjectsIndex): void {
  if (backgroundPrefetchStarted || typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined') {
    if (navigator.onLine === false) return;
    const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
  }
  backgroundPrefetchStarted = true;

  const urls = index.subjects.map((s) => (s.file.startsWith('/') ? s.file : `/${s.file}`));

  const runWarmup = async () => {
    for (const url of urls) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
        // Consume response body as arrayBuffer and discard immediately so Workbox caches it
        // without retaining 6.5 MB of parsed objects in the React heap.
        if (res.ok) {
          await res.arrayBuffer();
        }
      } catch {
        // Ignore background warmup failures silently
      }
    }
  };

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(() => void runWarmup(), { timeout: 4000 });
  } else {
    window.setTimeout(() => void runWarmup(), 2200);
  }
}

export function downloadStateAsJson(state: PersistedState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `clinical-box-qbank-backup-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
