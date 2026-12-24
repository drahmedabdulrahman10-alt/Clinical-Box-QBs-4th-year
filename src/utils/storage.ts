import type { ExamSession, PersistedState, SubjectData, SubjectsIndex } from '../types/qbank.ts';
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
let liveVersionCache: { contentVersion: string; subjectVersions: Record<string, string> } | null = null;
const archivedQuestionCache = new Map<string, import('../types/qbank.ts').ArchivedQuestionSnapshot>();

export function getVersionedDataUrl(
  filePath: string,
  hashes: Record<string, string> = DATA_HASHES
): string {
  const cleanPath = filePath.replace(/^\/+/, '').split('?')[0];
  const baseUrl = `/${cleanPath}`;
  const hash = hashes[cleanPath];
  return hash ? `${baseUrl}?v=${encodeURIComponent(hash)}` : baseUrl;
}

export function invalidateCatalogCache(): void {
  subjectsIndexCache = null;
  subjectDataCache.clear();
  liveVersionCache = null;
  backgroundPrefetchStarted = false;
  if (typeof window !== 'undefined' && 'caches' in window) {
    void window.caches
      .delete('qbank-live-catalog-cache')
      .catch(() => {
        // Ignore cache cleanup errors
      });
  }
}

async function fetchLiveCatalogVersion(): Promise<{
  contentVersion: string;
  subjectVersions: Record<string, string>;
} | null> {
  try {
    const res = await fetch('/api/catalog/version', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const data = (await res.json()) as {
      contentVersion?: string;
      subjectVersions?: Record<string, string>;
    };
    if (typeof data?.contentVersion !== 'string') return null;
    const normalized = {
      contentVersion: data.contentVersion,
      subjectVersions:
        data.subjectVersions && typeof data.subjectVersions === 'object'
          ? data.subjectVersions
          : {},
    };
    liveVersionCache = normalized;
    return normalized;
  } catch {
    return null;
  }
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

export async function fetchSubjectsIndex(forceRefresh = false): Promise<SubjectsIndex> {
  if (subjectsIndexCache && !forceRefresh) return subjectsIndexCache;

  const liveVer = await fetchLiveCatalogVersion();
  const apiUrl = liveVer
    ? `/api/catalog/subjects?v=${encodeURIComponent(liveVer.contentVersion)}`
    : '/api/catalog/subjects';

  try {
    const res = await fetch(apiUrl, { credentials: 'same-origin' });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as SubjectsIndex;
      if (data && Array.isArray(data.subjects)) {
        if (data.contentVersion) {
          liveVersionCache = {
            contentVersion: data.contentVersion,
            subjectVersions: data.subjectVersions || {},
          };
        }
        subjectsIndexCache = data;
        return data;
      }
    }
  } catch {
    // Fall back to static JSON when API is unreachable / pure static offline host
  }

  const data = await fetchJsonWithOfflineFallback<SubjectsIndex>(
    'data/subjects.json',
    'subjects index'
  );
  subjectsIndexCache = data;
  return data;
}

export async function fetchSubjectData(
  subjectId: string,
  filePath?: string,
  forceRefresh = false
): Promise<SubjectData> {
  const cached = subjectDataCache.get(subjectId);
  if (cached && !forceRefresh) return cached;

  const subjectVer =
    liveVersionCache?.subjectVersions?.[subjectId] || liveVersionCache?.contentVersion;
  const apiUrl = subjectVer
    ? `/api/catalog/subjects/${encodeURIComponent(subjectId)}?v=${encodeURIComponent(subjectVer)}`
    : `/api/catalog/subjects/${encodeURIComponent(subjectId)}`;

  try {
    const res = await fetch(apiUrl, { credentials: 'same-origin' });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as SubjectData;
      if (data && data.subject && Array.isArray(data.lectures) && Array.isArray(data.questions)) {
        subjectDataCache.set(subjectId, data);
        return data;
      }
    }
  } catch {
    // Fall back to static JSON when API is unreachable / offline
  }

  let targetFile = filePath;
  if (!targetFile) {
    const idx = await fetchSubjectsIndex();
    const entry = idx.subjects.find((s) => s.id === subjectId);
    if (!entry) throw new Error(`Unknown subject: ${subjectId}`);
    targetFile = entry.file;
  }

  const data = await fetchJsonWithOfflineFallback<SubjectData>(targetFile, `subject "${subjectId}"`);
  subjectDataCache.set(subjectId, data);
  return data;
}

export function getCachedSubjectData(subjectId: string): SubjectData | undefined {
  return subjectDataCache.get(subjectId);
}

/**
 * Fetches archived (previously removed) questions from the server so student Wrong Bank,
 * Saved, and Notes entries remain resolvable after a lecture `replace` update.
 */
export async function fetchArchivedQuestions(
  ids: string[]
): Promise<Record<string, import('../types/qbank.ts').ArchivedQuestionSnapshot>> {
  const uniqueIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const out: Record<string, import('../types/qbank.ts').ArchivedQuestionSnapshot> = {};
  const missing: string[] = [];
  for (const id of uniqueIds) {
    const cached = archivedQuestionCache.get(id);
    if (cached) out[id] = cached;
    else missing.push(id);
  }
  if (missing.length === 0) return out;

  try {
    const res = await fetch('/api/questions/archived', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: missing }),
    });
    if (!res.ok) return out;
    const data = (await res.json()) as {
      ok?: boolean;
      archived?: Record<string, import('../types/qbank.ts').ArchivedQuestionSnapshot>;
    };
    if (data?.archived && typeof data.archived === 'object') {
      for (const [qId, snap] of Object.entries(data.archived)) {
        archivedQuestionCache.set(qId, snap);
        out[qId] = snap;
      }
    }
  } catch {
    // Offline fallback relies on locally cached snapshots
  }
  return out;
}

/**
 * Loads all subjects resiliently using Promise.allSettled so Global Wrong Bank
 * and Global Saved Questions continue working offline with any cached subjects
 * even if an unvisited subject is temporarily unreachable offline.
 */
export async function fetchAllSubjectsData(
  index: SubjectsIndex,
  forceRefresh = false
): Promise<{ loaded: Record<string, SubjectData>; failedIds: string[] }> {
  const settled = await Promise.allSettled(
    index.subjects.map(async (entry) => {
      const data = await fetchSubjectData(entry.id, entry.file, forceRefresh);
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
 * Quietly warms the Service Worker runtime cache for all 6 subjects during browser idle time
 * using the live version-stamped API URLs so updates bust stale caches automatically.
 */
export function prefetchAllSubjectsInBackground(index: SubjectsIndex): void {
  if (backgroundPrefetchStarted || typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined') {
    if (navigator.onLine === false) return;
    const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
  }
  backgroundPrefetchStarted = true;

  const isLiveIndex = Boolean(index.contentVersion);
  const urls = index.subjects.map((s) => {
    if (isLiveIndex) {
      const sVer = index.subjectVersions?.[s.id] || index.contentVersion!;
      return `/api/catalog/subjects/${encodeURIComponent(s.id)}?v=${encodeURIComponent(sVer)}`;
    }
    return getVersionedDataUrl(s.file);
  });

  const runWarmup = async () => {
    let allSucceeded = true;
    for (const url of urls) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        allSucceeded = false;
        break;
      }
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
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
        const cacheName = isLiveIndex ? 'qbank-live-catalog-cache' : 'qbank-data-cache';
        const activeUrls = new Set(
          isLiveIndex
            ? [`/api/catalog/subjects?v=${encodeURIComponent(index.contentVersion!)}`, ...urls]
            : [getVersionedDataUrl('data/subjects.json'), ...urls]
        );
        const cache = await window.caches.open(cacheName);
        const keys = await cache.keys();
        await Promise.all(
          keys.map((req) => {
            const parsed = new URL(req.url);
            const rel = `${parsed.pathname}${parsed.search}`;
            return activeUrls.has(rel) ? Promise.resolve(false) : cache.delete(req);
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
