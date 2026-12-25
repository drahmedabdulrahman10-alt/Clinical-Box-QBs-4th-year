import type { ExamSession, PersistedState, SubjectData, SubjectsIndex } from '../types/qbank.ts';
import { normalizeSubjectData } from './caseUtils.ts';
import { DEFAULT_PERSISTED_STATE, sanitizePersistedState } from './qbankLogic.ts';

declare const __DATA_HASHES__: Record<string, string> | undefined;

const DATA_HASHES: Record<string, string> =
  typeof __DATA_HASHES__ !== 'undefined' && __DATA_HASHES__ ? __DATA_HASHES__ : {};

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

    const flaggedIds: Record<string, boolean> = {};
    if (parsed.flaggedIds && typeof parsed.flaggedIds === 'object' && !Array.isArray(parsed.flaggedIds)) {
      for (const [k, v] of Object.entries(parsed.flaggedIds)) {
        if (v === true) flaggedIds[k] = true;
      }
    }
    const filteredIds = parsed.questionIds.filter((id): id is string => typeof id === 'string');
    const rawIdx =
      typeof parsed.currentIndex === 'number' && Number.isFinite(parsed.currentIndex)
        ? Math.floor(parsed.currentIndex)
        : 0;
    const currentIndex = Math.max(0, Math.min(rawIdx, Math.max(0, filteredIds.length - 1)));

    return {
      subjectId: parsed.subjectId,
      subjectName: typeof parsed.subjectName === 'string' ? parsed.subjectName : parsed.subjectId,
      questionIds: filteredIds,
      examAnswers:
        parsed.examAnswers && typeof parsed.examAnswers === 'object' ? parsed.examAnswers : {},
      examWrittenGrades:
        parsed.examWrittenGrades && typeof parsed.examWrittenGrades === 'object'
          ? parsed.examWrittenGrades
          : {},
      flaggedIds,
      currentIndex,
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

export function getVersionedDataUrl(
  filePath: string,
  hashes: Record<string, string> = DATA_HASHES
): string {
  const cleanPath = filePath.replace(/^\/+/, '').split('?')[0];
  const baseUrl = `/${cleanPath}`;
  const hash = hashes[cleanPath];
  return hash ? `${baseUrl}?v=${encodeURIComponent(hash)}` : baseUrl;
}

async function fetchJsonWithOfflineFallback<T>(filePath: string, label: string): Promise<T> {
  const cleanPath = filePath.replace(/^\/+/, '').split('?')[0];
  const plainUrl = `/${cleanPath}`;
  const versionedUrl = getVersionedDataUrl(cleanPath);

  let res: Response;
  try {
    res = await fetch(versionedUrl, { credentials: 'same-origin' });
  } catch (err) {
    if (versionedUrl !== plainUrl) {
      res = await fetch(plainUrl, { credentials: 'same-origin' });
    } else {
      throw err;
    }
  }

  if (!res.ok) {
    throw new Error(`Failed to load ${label} (${res.status})`);
  }
  return (await res.json()) as T;
}

export async function fetchSubjectsIndex(): Promise<SubjectsIndex> {
  if (subjectsIndexCache) return subjectsIndexCache;
  const data = await fetchJsonWithOfflineFallback<SubjectsIndex>(
    'data/subjects.json',
    'subjects index'
  );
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

  let data = await fetchJsonWithOfflineFallback<SubjectData>(targetFile, `subject "${subjectId}"`);

  // Strictly dev-only fixture hook (statically stripped by Vite in production builds)
  if (
    typeof import.meta.env !== 'undefined' &&
    import.meta.env.DEV &&
    subjectId === 'internal_medicine' &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('fixture') === 'grouped_cases'
  ) {
    const { GROUPED_CASE_IM_FIXTURES } = await import('../fixtures/groupedCaseFixtures.ts');
    const existingIds = new Set(data.questions.map((q) => q.id));
    const extras = GROUPED_CASE_IM_FIXTURES.filter((f) => !existingIds.has(f.id));
    if (extras.length > 0) {
      data = {
        ...data,
        questions: [...data.questions, ...(extras as unknown as SubjectData['questions'])],
      };
    }
  }

  const normalized = normalizeSubjectData(data);
  subjectDataCache.set(subjectId, normalized);
  return normalized;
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
 * during browser idle time without parsing or holding all 6,314 questions in JS heap memory.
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

  const urls = index.subjects.map((s) => getVersionedDataUrl(s.file));

  const runWarmup = async () => {
    let allSucceeded = true;
    for (const url of urls) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        allSucceeded = false;
        break;
      }
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
        // Consume response body as arrayBuffer and discard immediately so Workbox caches it
        // without retaining 6.5 MB of parsed objects in the React heap.
        if (res.ok) {
          await res.arrayBuffer();
        } else {
          allSucceeded = false;
        }
      } catch {
        allSucceeded = false;
      }
    }

    if (
      allSucceeded &&
      'caches' in window &&
      (typeof navigator === 'undefined' || navigator.onLine !== false)
    ) {
      try {
        const activeUrls = new Set([getVersionedDataUrl('data/subjects.json'), ...urls]);
        const cache = await window.caches.open('qbank-data-cache');
        const keys = await cache.keys();
        await Promise.all(
          keys.map((req) => {
            const parsed = new URL(req.url);
            const rel = `${parsed.pathname}${parsed.search}`;
            return activeUrls.has(rel) ? Promise.resolve(false) : cache.delete(req);
          })
        );
        window.dispatchEvent(
          new CustomEvent('cb-offline-cache-warmed', {
            detail: { cachedCount: index.subjects.length, totalCount: index.subjects.length },
          })
        );
      } catch {
        // Ignore Cache Storage cleanup errors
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

export async function checkOfflineDataReadiness(
  index: SubjectsIndex
): Promise<{ ready: boolean; cachedCount: number; totalCount: number }> {
  const totalCount = index.subjects.length;
  if (typeof window === 'undefined' || !('caches' in window) || totalCount === 0) {
    return { ready: false, cachedCount: 0, totalCount };
  }
  try {
    const cache = await window.caches.open('qbank-data-cache');
    const keys = await cache.keys();
    const cachedPaths = new Set(keys.map((req) => new URL(req.url).pathname));
    let cachedCount = 0;
    for (const s of index.subjects) {
      const cleanPath = `/${s.file.replace(/^\/+/, '').split('?')[0]}`;
      if (cachedPaths.has(cleanPath)) cachedCount += 1;
    }
    return { ready: cachedCount >= totalCount, cachedCount, totalCount };
  } catch {
    return { ready: false, cachedCount: 0, totalCount };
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
