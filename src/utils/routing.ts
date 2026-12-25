import type { StatusFilter } from '../types/qbank.ts';
import { formatQuestionNum } from './qbankLogic.ts';
import { formatValidPage, normalizeExamTag, normalizeSourceName } from './sourceNormalization.ts';

export type ReviewTab = 'today' | 'wrong' | 'saved' | 'cards';

export type ParsedRoute =
  | { view: 'home' }
  | { view: 'subjects' }
  | { view: 'review'; tab: ReviewTab; subjectId: string }
  | { view: 'progress' }
  | { view: 'search'; query: string; subjectId: string }
  | { view: 'admin' }
  | {
      view: 'subject';
      subjectId: string;
      division?: string;
      section?: string;
      status?: StatusFilter;
      search?: string;
    }
  | {
      view: 'lecture';
      subjectId: string;
      lectureId: string;
      mode?: 'overview' | 'list' | 'deck';
      section?: string;
      status?: StatusFilter;
      search?: string;
    }
  | {
      view: 'question';
      subjectId: string;
      lectureId: string;
      questionId: string;
      subQuestionId?: string;
      mode?: 'focus' | 'list';
      section?: string;
      status?: StatusFilter;
      search?: string;
    };

const VALID_STATUSES = new Set<StatusFilter>([
  'all',
  'cases',
  'mcq',
  'written',
  'repeated',
  'saved',
  'wrong',
  'unanswered',
  'notes',
]);

const VALID_REVIEW_TABS = new Set<ReviewTab>(['today', 'wrong', 'saved', 'cards']);

function safeDecode(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

export function parseHashRoute(hash: string): ParsedRoute {
  const raw = (hash || '').trim();
  const stripped = raw.startsWith('#') ? raw.slice(1) : raw;
  if (!stripped || stripped === '/') return { view: 'home' };

  const qIdx = stripped.indexOf('?');
  const pathPart = (qIdx >= 0 ? stripped.slice(0, qIdx) : stripped).replace(/\/+$/, '') || '/';
  const queryPart = qIdx >= 0 ? stripped.slice(qIdx + 1) : '';
  const params = new URLSearchParams(queryPart);

  const readStatus = (): StatusFilter | undefined => {
    const val = params.get('status') as StatusFilter | null;
    return val && VALID_STATUSES.has(val) ? val : undefined;
  };

  if (pathPart === '/admin') return { view: 'admin' };
  if (pathPart === '/subjects') return { view: 'subjects' };
  if (pathPart === '/progress') return { view: 'progress' };
  if (pathPart === '/review') {
    const rawTab = params.get('tab') as ReviewTab | null;
    return {
      view: 'review',
      tab: rawTab && VALID_REVIEW_TABS.has(rawTab) ? rawTab : 'today',
      subjectId: params.get('subject') || 'all',
    };
  }
  if (pathPart === '/search') {
    return {
      view: 'search',
      query: params.get('q') || '',
      subjectId: params.get('subject') || 'all',
    };
  }

  const segments = pathPart.split('/').filter(Boolean);
  if (segments[0] === 's' && segments[1]) {
    const subjectId = safeDecode(segments[1]);
    const division = params.get('div') || undefined;
    const section = params.get('sec') || undefined;
    const status = readStatus();
    const search = params.get('q') || undefined;

    if (segments[2] === 'l' && segments[3]) {
      const lectureId = safeDecode(segments[3]);
      if (segments[4] === 'q' && segments[5]) {
        const questionId = safeDecode(segments[5]);
        const subQuestionId = params.get('sub') || undefined;
        const modeParam = params.get('mode');
        return {
          view: 'question',
          subjectId,
          lectureId,
          questionId,
          ...(subQuestionId ? { subQuestionId } : {}),
          mode: modeParam === 'list' ? 'list' : 'focus',
          section,
          status,
          search,
        };
      }
      const modeParam = params.get('mode');
      return {
        view: 'lecture',
        subjectId,
        lectureId,
        mode: modeParam === 'list' ? 'list' : modeParam === 'deck' ? 'deck' : 'overview',
        section,
        status,
        search,
      };
    }

    return {
      view: 'subject',
      subjectId,
      division,
      section,
      status,
      search,
    };
  }

  return { view: 'home' };
}

function appendFilterQuery(
  params: URLSearchParams,
  opts?: { division?: string; section?: string; status?: StatusFilter; search?: string }
): void {
  if (!opts) return;
  if (opts.division && opts.division !== 'all') params.set('div', opts.division);
  if (opts.section && opts.section !== 'all') params.set('sec', opts.section);
  if (opts.status && opts.status !== 'all') params.set('status', opts.status);
  if (opts.search && opts.search.trim()) params.set('q', opts.search.trim());
}

export function buildHashRoute(route: ParsedRoute): string {
  const params = new URLSearchParams();
  switch (route.view) {
    case 'home':
      return '#/';
    case 'subjects':
      return '#/subjects';
    case 'progress':
      return '#/progress';
    case 'admin':
      return '#/admin';
    case 'review': {
      if (route.tab !== 'today') params.set('tab', route.tab);
      if (route.subjectId && route.subjectId !== 'all') params.set('subject', route.subjectId);
      const qs = params.toString();
      return qs ? `#/review?${qs}` : '#/review';
    }
    case 'search': {
      if (route.query.trim()) params.set('q', route.query.trim());
      if (route.subjectId && route.subjectId !== 'all') params.set('subject', route.subjectId);
      const qs = params.toString();
      return qs ? `#/search?${qs}` : '#/search';
    }
    case 'subject': {
      appendFilterQuery(params, route);
      const qs = params.toString();
      const base = `#/s/${encodeURIComponent(route.subjectId)}`;
      return qs ? `${base}?${qs}` : base;
    }
    case 'lecture': {
      if (route.mode && route.mode !== 'overview') params.set('mode', route.mode);
      appendFilterQuery(params, route);
      const qs = params.toString();
      const base = `#/s/${encodeURIComponent(route.subjectId)}/l/${encodeURIComponent(route.lectureId)}`;
      return qs ? `${base}?${qs}` : base;
    }
    case 'question': {
      if (route.mode === 'list') params.set('mode', 'list');
      if (route.subQuestionId) params.set('sub', route.subQuestionId);
      appendFilterQuery(params, route);
      const qs = params.toString();
      const base = `#/s/${encodeURIComponent(route.subjectId)}/l/${encodeURIComponent(route.lectureId)}/q/${encodeURIComponent(route.questionId)}`;
      return qs ? `${base}?${qs}` : base;
    }
  }
}

export function buildDirectUrl(hashPath: string): string {
  const cleanHash = hashPath.startsWith('#') ? hashPath : `#${hashPath}`;
  if (typeof window !== 'undefined' && window.location) {
    return `${window.location.origin}${window.location.pathname}${cleanHash}`;
  }
  return cleanHash;
}

export function formatQuestionReportSnippet(params: {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  lectureId: string;
  lectureCode?: string;
  lectureTitle?: string;
  questionId: string;
  questionNum: string | number;
  rawSection?: string;
  examTag?: string | null;
  page?: number;
}): string {
  const unifiedSource = normalizeSourceName(params.rawSection);
  const normTag = normalizeExamTag(params.examTag, unifiedSource);
  const validPage = formatValidPage(params.page);
  const sourceParts = [unifiedSource, normTag, validPage].filter(Boolean).join(' · ');
  const lecLabel = [params.lectureCode, params.lectureTitle].filter(Boolean).join(' — ') || params.lectureId;
  const hash = buildHashRoute({
    view: 'question',
    subjectId: params.subjectId,
    lectureId: params.lectureId,
    questionId: params.questionId,
  });
  const directUrl = buildDirectUrl(hash);

  return [
    'Clinical Box QBank — Error Report',
    `Subject: ${params.subjectName} (${params.subjectCode})`,
    `Lecture: ${lecLabel}`,
    `Question: ${formatQuestionNum(params.questionNum)} (ID: ${params.questionId})`,
    `Source: ${sourceParts}`,
    `Direct Link: ${directUrl}`,
  ].join('\n');
}
