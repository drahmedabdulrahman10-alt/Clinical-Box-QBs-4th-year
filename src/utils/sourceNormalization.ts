import type { Question } from '../types/qbank.ts';
import { getQuestionLeafCount } from './caseUtils.ts';

/**
 * Display-only unification of raw `section` strings from public/data/*.json.
 * Never mutates underlying question JSON files.
 */
const SECTION_DISPLAY_MAP: Record<string, string> = {
  'previous exams': 'Previous Exams',
  'previous exams (written)': 'Previous Exams',
  "exam qs don't skip": 'Previous Exams',
  quizzes: 'Quizzes & Formatives',
  'quizzes & formatives': 'Quizzes & Formatives',
  'quizzes and formatives': 'Quizzes & Formatives',
  formatives: 'Quizzes & Formatives',
  formative: 'Quizzes & Formatives',
  quiz: 'Quizzes & Formatives',
  'another quiz': 'Quizzes & Formatives',
  'written questions': 'Written Questions',
  'question bank': 'Question Bank',
  'question bank 2026': 'Question Bank',
  "professor's question bank": 'Question Bank',
  'question banks': 'Question Bank',
  'extra qs': 'Question Bank',
  gd: 'Clinical Cases & GD',
  case: 'Clinical Cases & GD',
  cases: 'Clinical Cases & GD',
  'clinical cases': 'Clinical Cases & GD',
  'kaplan questions on gd1': 'Clinical Cases & GD',
  'added questions (gd1)': 'Clinical Cases & GD',
  "lecture's questions": 'Lecture Questions',
  general: 'General',
};

const COMPACT_SOURCE_MAP: Record<string, string> = {
  'Previous Exams': 'Prev Exam',
  'Quizzes & Formatives': 'Quiz',
  'Written Questions': 'Written',
  'Question Bank': 'QBank',
  'Clinical Cases & GD': 'Case / GD',
  'Lecture Questions': 'Lecture',
  General: 'General',
};

function cleanRawString(raw: string): string {
  return raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSourceName(rawSection: string | null | undefined): string {
  if (!rawSection) return 'General';
  const cleaned = cleanRawString(rawSection);
  if (!cleaned) return 'General';
  const mapped = SECTION_DISPLAY_MAP[cleaned.toLowerCase()];
  if (mapped) return mapped;
  return cleaned
    .split(' ')
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

export function getUniqueUnifiedSources(
  questions: (Pick<Question, 'section'> & Partial<Pick<Question, 'type' | 'subQuestions'>>)[]
): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const q of questions) {
    const name = normalizeSourceName(q.section);
    const weight = q.type ? getQuestionLeafCount(q as Pick<Question, 'type' | 'subQuestions'>) : 1;
    counts.set(name, (counts.get(name) || 0) + weight);
  }
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function normalizeExamTagToken(raw: string): string {
  let tag = cleanRawString(raw);
  if (!tag) return '';
  tag = tag.replace(/^QUIZ$/i, 'Quiz');
  tag = tag.replace(/^Complete$/i, 'Complete Bank');
  tag = tag.replace(/^Written File$/i, 'Written');
  tag = tag.replace(/^Summer midterm\s*(\d+)/i, 'Mid $1 Summer');
  tag = tag.replace(/^Mid\s*(\d+)\s*(.*)$/i, (_m, num: string, rest: string) =>
    rest.trim() ? `Mid ${num} ${rest.trim()}` : `Mid ${num}`
  );
  return tag;
}

const REDUNDANT_TAG_BY_SOURCE: Record<string, Set<string>> = {
  'Previous Exams': new Set(['previous exams']),
  'Quizzes & Formatives': new Set([
    'quiz',
    'quizzes',
    'formative',
    'formatives',
    'quiz + formative',
    'formative + quiz',
  ]),
  'Written Questions': new Set(['written', 'written file', 'written questions']),
  'Clinical Cases & GD': new Set(['gd', 'case', 'cases', 'clinical cases']),
  'Question Bank': new Set(['question bank']),
};

/**
 * Normalizes exam tags in display only and suppresses redundant duplicates
 * that simply repeat the unified source label.
 */
export function normalizeExamTag(
  rawTag: string | null | undefined,
  unifiedSource?: string
): string | null {
  if (!rawTag) return null;
  const normalized = normalizeExamTagToken(rawTag);
  if (!normalized) return null;
  const lower = normalized.toLowerCase();
  if (unifiedSource) {
    if (lower === unifiedSource.toLowerCase()) return null;
    const redundant = REDUNDANT_TAG_BY_SOURCE[unifiedSource];
    if (redundant && redundant.has(lower)) return null;
  }
  return normalized;
}

/**
 * Formats handout page references while hiding meaningless `p.0` / missing values.
 */
export function formatValidPage(page: number | null | undefined): string | null {
  if (typeof page !== 'number' || !Number.isFinite(page) || page <= 0) return null;
  return `p.${Math.floor(page)}`;
}

/**
 * Compact badge label for question rows inside Lecture Detail (e.g. `F59`, `Mid 59 · ×3`, `Written`, `Quiz`, `Case`).
 */
export function getCompactLectureRowTag(
  q: Pick<Question, 'type' | 'section' | 'examTag' | 'repeated' | 'repeatCount'> &
    Partial<Pick<Question, 'displaySource'>>
): string {
  const unified = normalizeSourceName(q.section);
  const rawTag = q.examTag ?? q.displaySource ?? null;
  const tag = normalizeExamTag(rawTag, unified);
  let base: string;
  if (q.type === 'written') {
    base = tag && tag.length <= 16 ? tag : 'Written';
  } else if (q.type === 'case') {
    base = tag && tag.length <= 16 ? tag : q.displaySource && q.displaySource.length <= 16 ? q.displaySource : 'Case';
  } else if (tag && tag.length <= 18) {
    base = tag;
  } else {
    base = COMPACT_SOURCE_MAP[unified] || unified;
  }
  if (q.repeated && q.repeatCount > 1) {
    return `${base} · ×${q.repeatCount}`;
  }
  return base;
}
