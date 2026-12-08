import type { PersistedState, SubjectData, SubjectsIndex } from '../types/qbank.ts';
import { DEFAULT_PERSISTED_STATE, sanitizePersistedState } from './qbankLogic.ts';

export const STORAGE_KEY = 'clinical_box_qbank_v1';
export const ONBOARDING_KEY = 'clinical_box_onboarding_done';
export const NOTICE_DISMISSED_KEY = 'clinical_box_notice_dismissed';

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

export function savePersistedState(state: PersistedState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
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

export async function fetchAllSubjectsData(index: SubjectsIndex): Promise<Record<string, SubjectData>> {
  const results = await Promise.all(
    index.subjects.map(async (entry) => {
      const data = await fetchSubjectData(entry.id, entry.file);
      return [entry.id, data] as const;
    })
  );
  const map: Record<string, SubjectData> = {};
  for (const [id, data] of results) {
    map[id] = data;
  }
  return map;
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
