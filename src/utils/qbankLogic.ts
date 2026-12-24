import type {
  EnrichedQuestion,
  ExamConfig,
  ExamQuestionPool,
  ExamResultSummary,
  FilterState,
  LastSession,
  Lecture,
  LectureBreakdown,
  PageSizeOption,
  PersistedState,
  Question,
  QuestionType,
  SubjectIndexEntry,
  WrongQuestionMeta,
  WrongSortOption,
  WrittenGrade,
} from '../types/qbank.ts';

export const GLOBAL_WRONG_EXAM_ID = 'global_wrong';

export const DEFAULT_PERSISTED_STATE: PersistedState = {
  version: 1,
  theme: 'light',
  lastSubjectId: null,
  lastLectureId: null,
  lastSession: null,
  answers: {},
  writtenGrades: {},
  writtenAnswers: {},
  saved: {},
  wrongBank: {},
  wrongMeta: {},
  notes: {},
  customKeys: {},
};

/**
 * Resolves a valid persisted lastSession against the available subjects index.
 * Returns null if there is no recorded session or if the subject no longer exists
 * (never falls back to subjects[0]).
 */
export function resolveValidLastSession(
  lastSession: LastSession | null | undefined,
  subjects: SubjectIndexEntry[]
): { session: LastSession; subject: SubjectIndexEntry } | null {
  if (!lastSession || typeof lastSession.subjectId !== 'string' || !lastSession.subjectId.trim()) {
    return null;
  }
  const subject = subjects.find((s) => s.id === lastSession.subjectId);
  if (!subject) return null;
  return { session: lastSession, subject };
}

export function normalizeKey(key: string | null | undefined): string | null {
  if (key == null) return null;
  const trimmed = String(key).trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Formats a question number safely whether stored as string ("Q12") or number (12).
 */
export function formatQuestionNum(num: string | number | null | undefined): string {
  if (num == null) return 'Q';
  if (typeof num === 'number') return `Q${num}`;
  const trimmed = String(num).trim();
  if (!trimmed) return 'Q';
  return /^\d+$/.test(trimmed) ? `Q${trimmed}` : trimmed;
}

const LEGACY_GROUP_LABELS: Record<string, string> = {
  lectures: 'Lectures',
  quizzes: 'Quizzes',
  formatives: 'Formatives',
  exams: 'Exams',
};

const LEGACY_GROUP_ORDER = ['lectures', 'quizzes', 'formatives', 'exams'];

export function formatDivisionLabel(group: string): string {
  return LEGACY_GROUP_LABELS[group] || group;
}

export interface LectureDivisionGroup {
  group: string;
  label: string;
  lectures: Lecture[];
  questionCount: number;
}

/**
 * Groups lectures by their `group` property (division/chapter), preserving preferred division order
 * or canonical legacy order, with per-division total question counts.
 */
export function getLectureDivisions(
  lectures: Lecture[],
  questions: Pick<Question, 'lectureId'>[],
  preferredOrder?: string[]
): LectureDivisionGroup[] {
  if (lectures.length === 0) return [];

  const qCountByLecture = new Map<string, number>();
  for (const q of questions) {
    qCountByLecture.set(q.lectureId, (qCountByLecture.get(q.lectureId) || 0) + 1);
  }

  const byGroup = new Map<string, Lecture[]>();
  for (const lec of lectures) {
    const g = (lec.group || 'lectures').trim() || 'lectures';
    const arr = byGroup.get(g);
    if (arr) arr.push(lec);
    else byGroup.set(g, [lec]);
  }

  const orderedGroups: string[] = [];
  const seen = new Set<string>();

  if (preferredOrder && preferredOrder.length > 0) {
    for (const g of preferredOrder) {
      if (byGroup.has(g) && !seen.has(g)) {
        seen.add(g);
        orderedGroups.push(g);
      }
    }
  }

  for (const g of LEGACY_GROUP_ORDER) {
    if (byGroup.has(g) && !seen.has(g)) {
      seen.add(g);
      orderedGroups.push(g);
    }
  }

  for (const g of byGroup.keys()) {
    if (!seen.has(g)) {
      seen.add(g);
      orderedGroups.push(g);
    }
  }

  return orderedGroups.map((group) => {
    const groupLectures = byGroup.get(group) || [];
    const questionCount = groupLectures.reduce(
      (sum, l) => sum + (qCountByLecture.get(l.id) || 0),
      0
    );
    return {
      group,
      label: formatDivisionLabel(group),
      lectures: groupLectures,
      questionCount,
    };
  });
}

/**
 * Cleans PDF extraction artifacts (e.g. `(cid:127)` bullets and CRLF) for lecture notes display.
 */
export function cleanLectureNoteText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\(cid:127\)\s*/g, '• ')
    .trim();
}

/**
 * Returns the effective answer key for an MCQ/TF question (custom override takes precedence).
 */
export function getEffectiveAnswerKey(
  question: Pick<Question, 'id' | 'answerKey'>,
  customKeys: Record<string, string>
): string | null {
  const override = normalizeKey(customKeys[question.id]);
  if (override) return override;
  return normalizeKey(question.answerKey);
}

/**
 * Checks whether a question is solved (has an MCQ/TF answer or a Written self-grade).
 */
export function isQuestionSolved(
  question: Pick<Question, 'id' | 'type'>,
  state: Pick<PersistedState, 'answers' | 'writtenGrades'>
): boolean {
  if (question.type === 'written') {
    return Boolean(state.writtenGrades[question.id]);
  }
  return Boolean(normalizeKey(state.answers[question.id]));
}

/**
 * Checks if a user's MCQ/TF answer matches the effective answer key.
 * Returns null if unanswered or if no effective answer key exists.
 */
export function evaluateMcqAnswer(
  question: Pick<Question, 'id' | 'type' | 'answerKey'>,
  selectedKey: string | null | undefined,
  customKeys: Record<string, string>
): boolean | null {
  if (question.type === 'written') return null;
  const normSelected = normalizeKey(selectedKey);
  const effectiveKey = getEffectiveAnswerKey(question, customKeys);
  if (!normSelected || !effectiveKey) return null;
  return normSelected === effectiveKey;
}

/**
 * Increments mistake frequency and updates recency timestamp (and optional last wrong option key).
 */
export function recordWrongAttemptMeta(
  wrongMeta: Record<string, WrongQuestionMeta> | undefined,
  questionId: string,
  now: number = Date.now(),
  wrongKey?: string | null
): Record<string, WrongQuestionMeta> {
  const base = wrongMeta ? { ...wrongMeta } : {};
  const prev = base[questionId];
  const normKey = normalizeKey(wrongKey);
  const resolvedKey = normKey || prev?.lastWrongKey;
  base[questionId] = resolvedKey
    ? {
        count: (prev?.count ?? 0) + 1,
        lastWrongAt: now,
        lastWrongKey: resolvedKey,
      }
    : {
        count: (prev?.count ?? 0) + 1,
        lastWrongAt: now,
      };
  return base;
}

/**
 * Applies a student's MCQ/T&F answer to persisted state and synchronizes Wrong Bank & wrongMeta:
 * - Correct answer: automatically removes the question from Wrong Bank while retaining wrongMeta history.
 * - Wrong answer: adds/keeps the question in Wrong Bank without duplicates and increments wrongMeta
 *   (unless clicking the exact same already-selected wrong option without retrying).
 * - Unkeyed question (evaluation === null): records answer without modifying Wrong Bank.
 */
export function applyMcqAnswer(
  state: PersistedState,
  question: Pick<Question, 'id' | 'type' | 'answerKey'>,
  selectedKey: string,
  options?: { now?: number; isFreshRetryAttempt?: boolean }
): { state: PersistedState; isCorrect: boolean | null } {
  const normOpt = normalizeKey(selectedKey);
  if (!normOpt) {
    return { state, isCorrect: null };
  }

  const prevSelected = normalizeKey(state.answers[question.id]);
  const nextAnswers = { ...state.answers, [question.id]: normOpt };
  const nextWrong = { ...state.wrongBank };
  let nextWrongMeta = state.wrongMeta;
  const isCorrect = evaluateMcqAnswer(question, normOpt, state.customKeys);

  if (isCorrect === false) {
    nextWrong[question.id] = true;
    const shouldIncrement = prevSelected !== normOpt || Boolean(options?.isFreshRetryAttempt);
    if (shouldIncrement) {
      nextWrongMeta = recordWrongAttemptMeta(
        state.wrongMeta,
        question.id,
        options?.now ?? Date.now(),
        normOpt
      );
    }
  } else if (isCorrect === true) {
    delete nextWrong[question.id];
  }

  return {
    state: {
      ...state,
      answers: nextAnswers,
      wrongBank: nextWrong,
      wrongMeta: nextWrongMeta,
    },
    isCorrect,
  };
}

/**
 * Applies a student's Written flashcard self-grade to persisted state and synchronizes Wrong Bank & wrongMeta:
 * - 'got_it': automatically removes the question from Wrong Bank while retaining wrongMeta history.
 * - 'need_review': adds/keeps the question in Wrong Bank and increments wrongMeta unless already graded
 *   'need_review' without a fresh review cycle.
 */
export function applyWrittenGrade(
  state: PersistedState,
  questionId: string,
  grade: WrittenGrade,
  options?: { now?: number; allowRepeatIncrement?: boolean }
): PersistedState {
  const prevGrade = state.writtenGrades[questionId];
  const nextGrades = { ...state.writtenGrades, [questionId]: grade };
  const nextWrong = { ...state.wrongBank };
  let nextWrongMeta = state.wrongMeta;

  if (grade === 'need_review') {
    nextWrong[questionId] = true;
    const shouldIncrement = prevGrade !== 'need_review' || Boolean(options?.allowRepeatIncrement);
    if (shouldIncrement) {
      nextWrongMeta = recordWrongAttemptMeta(
        state.wrongMeta,
        questionId,
        options?.now ?? Date.now()
      );
    }
  } else {
    delete nextWrong[questionId];
  }

  return {
    ...state,
    writtenGrades: nextGrades,
    wrongBank: nextWrong,
    wrongMeta: nextWrongMeta,
  };
}

/**
 * Syncs completed exam / Mistakes Quiz results into PersistedState:
 * - Merges answers and written grades
 * - Adds wrong questions to wrongBank and increments wrongMeta
 * - Removes correctly answered questions from wrongBank while retaining wrongMeta history
 */
export function applyExamResultsToState(
  state: PersistedState,
  examQuestions: Pick<Question, 'id' | 'type' | 'answerKey'>[],
  examAnswers: Record<string, string>,
  examWrittenGrades: Record<string, WrittenGrade>,
  wrongQuestionIds: string[],
  now: number = Date.now()
): PersistedState {
  const nextAnswers = { ...state.answers, ...examAnswers };
  const nextWrittenGrades = { ...state.writtenGrades, ...examWrittenGrades };
  const nextWrong = { ...state.wrongBank };
  let nextWrongMeta = state.wrongMeta ? { ...state.wrongMeta } : {};
  const wrongSet = new Set(wrongQuestionIds);

  for (const q of examQuestions) {
    if (wrongSet.has(q.id)) {
      nextWrong[q.id] = true;
      nextWrongMeta = recordWrongAttemptMeta(
        nextWrongMeta,
        q.id,
        now,
        q.type !== 'written' ? examAnswers[q.id] : null
      );
    } else if (q.type === 'written' && examWrittenGrades[q.id] === 'got_it') {
      delete nextWrong[q.id];
    } else if (q.type !== 'written' && examAnswers[q.id]) {
      const evalRes = evaluateMcqAnswer(q, examAnswers[q.id], state.customKeys);
      if (evalRes === true) {
        delete nextWrong[q.id];
      }
    }
  }

  return {
    ...state,
    answers: nextAnswers,
    writtenGrades: nextWrittenGrades,
    wrongBank: nextWrong,
    wrongMeta: nextWrongMeta,
  };
}

/**
 * Marks a question as mastered from Wrong Bank:
 * - Removes it from `wrongBank`
 * - For Written flashcards, sets `writtenGrades[id] = 'got_it'`
 * - For MCQ/T&F, clears the old incorrect choice in `answers` so it no longer renders red in lecture view
 */
export function markQuestionMastered(
  state: PersistedState,
  questionId: string,
  questionType?: QuestionType
): PersistedState {
  const nextWrong = { ...state.wrongBank };
  delete nextWrong[questionId];

  const isWritten = questionType
    ? questionType === 'written'
    : Boolean(state.writtenGrades[questionId]) && !state.answers[questionId];

  if (isWritten) {
    return {
      ...state,
      writtenGrades: { ...state.writtenGrades, [questionId]: 'got_it' },
      wrongBank: nextWrong,
    };
  }

  const nextAnswers = { ...state.answers };
  delete nextAnswers[questionId];
  return {
    ...state,
    answers: nextAnswers,
    wrongBank: nextWrong,
  };
}

/**
 * Adds a batch of question IDs to `wrongBank` without duplicates.
 */
export function addQuestionsToWrongBank(
  state: PersistedState,
  questionIds: Iterable<string>
): { state: PersistedState; addedCount: number } {
  const nextWrong = { ...state.wrongBank };
  let addedCount = 0;

  for (const rawId of questionIds) {
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    if (!id || nextWrong[id]) continue;
    nextWrong[id] = true;
    addedCount += 1;
  }

  if (addedCount === 0) {
    return { state, addedCount: 0 };
  }

  return {
    state: {
      ...state,
      wrongBank: nextWrong,
    },
    addedCount,
  };
}

/**
 * Counts how many questions belonging to a specific lecture have recorded progress
 * (an answered MCQ/T&F question or a studied/mastered Written flashcard).
 */
export function countLectureProgress(
  questions: Pick<Question, 'id' | 'lectureId' | 'type'>[],
  lectureId: string,
  state: Pick<PersistedState, 'answers' | 'writtenGrades'>
): number {
  let count = 0;
  for (const q of questions) {
    if (q.lectureId === lectureId && isQuestionSolved(q, state)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Clears ONLY MCQ/T&F answers and Written flashcard mastery/progress for questions
 * belonging to `lectureId`. Preserves Wrong Bank, Starred/Saved bookmarks, personal Notes,
 * custom model answers, custom keys, and all other lectures/subjects untouched.
 */
export function resetLectureProgress(
  state: PersistedState,
  questions: Pick<Question, 'id' | 'lectureId'>[],
  lectureId: string
): PersistedState {
  const lectureQuestionIds = new Set<string>();
  for (const q of questions) {
    if (q.lectureId === lectureId) {
      lectureQuestionIds.add(q.id);
    }
  }

  if (lectureQuestionIds.size === 0) {
    return state;
  }

  let changed = false;
  const nextAnswers: Record<string, string> = {};
  for (const [qId, val] of Object.entries(state.answers)) {
    if (lectureQuestionIds.has(qId)) {
      changed = true;
    } else {
      nextAnswers[qId] = val;
    }
  }

  const nextWrittenGrades: Record<string, WrittenGrade> = {};
  for (const [qId, val] of Object.entries(state.writtenGrades)) {
    if (lectureQuestionIds.has(qId)) {
      changed = true;
    } else {
      nextWrittenGrades[qId] = val;
    }
  }

  if (!changed) {
    return state;
  }

  return {
    ...state,
    answers: nextAnswers,
    writtenGrades: nextWrittenGrades,
  };
}

/**
 * Computes subject-level counts (solved, wrong, saved) from a list of questions and persisted state.
 */
export function computeSubjectStats(
  questions: Pick<Question, 'id' | 'type'>[],
  state: Pick<PersistedState, 'answers' | 'writtenGrades' | 'wrongBank' | 'saved'>
): { solved: number; wrong: number; saved: number; total: number; pct: number } {
  let solved = 0;
  let wrong = 0;
  let saved = 0;

  for (const q of questions) {
    if (isQuestionSolved(q, state)) solved++;
    if (state.wrongBank[q.id]) wrong++;
    if (state.saved[q.id]) saved++;
  }

  const total = questions.length;
  const pct = total > 0 ? Math.round((solved / total) * 100) : 0;
  return { solved, wrong, saved, total, pct };
}

/**
 * Maps a subject ID to its canonical question ID prefix.
 */
export function getSubjectIdPrefix(subjectId: string): string {
  switch (subjectId) {
    case 'family_medicine':
      return 'fm_';
    case 'psychiatry':
      return 'psy_';
    case 'internal_medicine':
      return 'im_';
    case 'pediatrics':
      return 'peds_';
    case 'obgyn':
      return 'obg_';
    case 'anesthesia':
      return 'anes_';
    default:
      return `${subjectId}_`;
  }
}

/**
 * Clears ONLY `wrongBank` and `wrongMeta` entries (for all subjects or a specific `subjectId`)
 * while preserving `answers`, `writtenGrades`, `writtenAnswers`, `saved`, `notes`,
 * `customKeys`, `lastSession`, and `theme`.
 */
export function clearWrongBank(
  state: PersistedState,
  subjectId: string = 'all',
  subjectQuestionIds?: Iterable<string>
): { state: PersistedState; clearedCount: number } {
  if (!subjectId || subjectId === 'all') {
    const clearedCount = Object.values(state.wrongBank).filter(Boolean).length;
    const hasMeta = Object.keys(state.wrongMeta || {}).length > 0;
    if (clearedCount === 0 && !hasMeta) return { state, clearedCount: 0 };
    return {
      state: {
        ...state,
        wrongBank: {},
        wrongMeta: {},
      },
      clearedCount,
    };
  }

  const idSet = subjectQuestionIds ? new Set(subjectQuestionIds) : null;
  const prefix = getSubjectIdPrefix(subjectId);
  const nextWrong: Record<string, boolean> = {};
  let clearedCount = 0;

  for (const [id, active] of Object.entries(state.wrongBank)) {
    if (!active) continue;
    const belongsToSubject = (idSet && idSet.has(id)) || id.startsWith(prefix);
    if (belongsToSubject) {
      clearedCount += 1;
    } else {
      nextWrong[id] = true;
    }
  }

  const nextWrongMeta: Record<string, WrongQuestionMeta> = {};
  let metaClearedCount = 0;
  for (const [id, meta] of Object.entries(state.wrongMeta || {})) {
    const belongsToSubject = (idSet && idSet.has(id)) || id.startsWith(prefix);
    if (belongsToSubject) {
      metaClearedCount += 1;
    } else {
      nextWrongMeta[id] = meta;
    }
  }

  if (clearedCount === 0 && metaClearedCount === 0) return { state, clearedCount: 0 };
  return {
    state: {
      ...state,
      wrongBank: nextWrong,
      wrongMeta: nextWrongMeta,
    },
    clearedCount,
  };
}

/**
 * Clears ONLY `saved` bookmarks (for all subjects or a specific `subjectId`)
 * while preserving `answers`, `writtenGrades`, `writtenAnswers`, `wrongBank`, `notes`,
 * `customKeys`, `lastSession`, and `theme`.
 */
export function clearSavedQuestions(
  state: PersistedState,
  subjectId: string = 'all',
  subjectQuestionIds?: Iterable<string>
): { state: PersistedState; clearedCount: number } {
  if (!subjectId || subjectId === 'all') {
    const clearedCount = Object.values(state.saved).filter(Boolean).length;
    if (clearedCount === 0) return { state, clearedCount: 0 };
    return {
      state: {
        ...state,
        saved: {},
      },
      clearedCount,
    };
  }

  const idSet = subjectQuestionIds ? new Set(subjectQuestionIds) : null;
  const prefix = getSubjectIdPrefix(subjectId);
  const nextSaved: Record<string, boolean> = {};
  let clearedCount = 0;

  for (const [id, active] of Object.entries(state.saved)) {
    if (!active) continue;
    const belongsToSubject = (idSet && idSet.has(id)) || id.startsWith(prefix);
    if (belongsToSubject) {
      clearedCount += 1;
    } else {
      nextSaved[id] = true;
    }
  }

  if (clearedCount === 0) return { state, clearedCount: 0 };
  return {
    state: {
      ...state,
      saved: nextSaved,
    },
    clearedCount,
  };
}

/**
 * Computes subject-level counts purely from question ID prefixes when a subject hasn't been lazy-loaded yet.
 * Falls back cleanly so Subjects Hub still shows live progress immediately on startup.
 */
export function computeSubjectStatsByPrefix(
  subjectId: string,
  totalQuestions: number,
  state: Pick<PersistedState, 'answers' | 'writtenGrades' | 'wrongBank' | 'saved'> & {
    archivedSnapshots?: PersistedState['archivedSnapshots'];
  }
): { solved: number; wrong: number; saved: number; total: number; pct: number } {
  const prefix = getSubjectIdPrefix(subjectId);
  const belongsToSubject = (id: string) =>
    id.startsWith(prefix) || state.archivedSnapshots?.[id]?.subjectId === subjectId;

  const solvedIds = new Set<string>();
  for (const id of Object.keys(state.answers)) {
    if (belongsToSubject(id) && state.answers[id]) solvedIds.add(id);
  }
  for (const id of Object.keys(state.writtenGrades)) {
    if (belongsToSubject(id) && state.writtenGrades[id]) solvedIds.add(id);
  }
  let wrong = 0;
  for (const [id, v] of Object.entries(state.wrongBank)) {
    if (v && belongsToSubject(id)) wrong++;
  }
  let saved = 0;
  for (const [id, v] of Object.entries(state.saved)) {
    if (v && belongsToSubject(id)) saved++;
  }
  const solved = solvedIds.size;
  const pct = totalQuestions > 0 ? Math.min(100, Math.round((solved / totalQuestions) * 100)) : 0;
  return { solved, wrong, saved, total: totalQuestions, pct };
}

/**
 * Extracts unique sections in order of first appearance.
 */
export function getUniqueSections(questions: Pick<Question, 'section'>[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const q of questions) {
    const s = (q.section || '').trim();
    if (s && !seen.has(s)) {
      seen.add(s);
      result.push(s);
    }
  }
  return result;
}

/**
 * Sorts Wrong Bank questions by mistake frequency or recency while preserving deterministic lecture order on ties.
 */
export function sortWrongQuestions<T extends Pick<Question, 'id'>>(
  questions: T[],
  sortBy: WrongSortOption,
  wrongMeta?: Record<string, WrongQuestionMeta>
): T[] {
  if (sortBy === 'lecture_order' || questions.length <= 1) {
    return [...questions];
  }

  const idxMap = new Map<string, number>();
  questions.forEach((q, idx) => idxMap.set(q.id, idx));

  return [...questions].sort((a, b) => {
    const metaA = wrongMeta?.[a.id];
    const metaB = wrongMeta?.[b.id];
    const countA = metaA?.count ?? 1;
    const countB = metaB?.count ?? 1;
    const timeA = metaA?.lastWrongAt ?? 0;
    const timeB = metaB?.lastWrongAt ?? 0;

    if (sortBy === 'most_missed') {
      if (countB !== countA) return countB - countA;
      if (timeB !== timeA) return timeB - timeA;
    } else if (sortBy === 'recently_missed') {
      if (timeB !== timeA) return timeB - timeA;
      if (countB !== countA) return countB - countA;
    }

    return (idxMap.get(a.id) ?? 0) - (idxMap.get(b.id) ?? 0);
  });
}

/**
 * Filters questions by lecture, section, status, and search query, and applies optional shuffle or Wrong Bank sorting.
 */
export function filterQuestions<T extends Question>(
  questions: T[],
  filter: FilterState,
  state: Pick<PersistedState, 'answers' | 'writtenGrades' | 'saved' | 'wrongBank' | 'notes' | 'writtenAnswers'> & {
    wrongMeta?: Record<string, WrongQuestionMeta>;
  },
  lectures?: (Pick<Lecture, 'id' | 'group'> & Partial<Pick<Lecture, 'code' | 'title' | 'shortTitle'>>)[],
  pinnedWrongIds?: ReadonlySet<string>
): T[] {
  const query = filter.search.trim().toLowerCase();
  const pageMatch = query.match(/^p\.?\s*(\d+)$/i);

  let lectureById: Map<
    string,
    Pick<Lecture, 'id' | 'group'> & Partial<Pick<Lecture, 'code' | 'title' | 'shortTitle'>>
  > | null = null;
  if (lectures && lectures.length > 0) {
    lectureById = new Map();
    for (const lec of lectures) {
      lectureById.set(lec.id, lec);
    }
  }

  let divisionLectureIds: Set<string> | null = null;
  if (filter.division && filter.division !== 'all' && lectures && lectures.length > 0) {
    divisionLectureIds = new Set(
      lectures
        .filter((l) => ((l.group || 'lectures').trim() || 'lectures') === filter.division)
        .map((l) => l.id)
    );
  }

  const matched = questions.filter((q) => {
    if (divisionLectureIds && !divisionLectureIds.has(q.lectureId)) return false;
    if (filter.lectureId !== 'all' && q.lectureId !== filter.lectureId) return false;
    if (filter.section !== 'all' && q.section !== filter.section) return false;

    switch (filter.status) {
      case 'mcq':
        if (q.type !== 'mcq' && q.type !== 'tf') return false;
        break;
      case 'written':
        if (q.type !== 'written') return false;
        break;
      case 'repeated':
        if (!q.repeated) return false;
        break;
      case 'saved':
        if (!state.saved[q.id]) return false;
        break;
      case 'wrong':
        if (!state.wrongBank[q.id] && !pinnedWrongIds?.has(q.id)) return false;
        break;
      case 'unanswered':
        if (isQuestionSolved(q, state)) return false;
        break;
      case 'notes':
        if (!(state.notes[q.id] || '').trim()) return false;
        break;
      case 'all':
      default:
        break;
    }

    if (query) {
      if (pageMatch) {
        return String(q.page) === pageMatch[1];
      }
      const formattedNum = formatQuestionNum(q.num).toLowerCase();
      const rawNum = String(q.num).toLowerCase();
      const inStem = q.stem.toLowerCase().includes(query);
      const inNum = formattedNum.includes(query) || rawNum.includes(query);
      const inSection = q.section.toLowerCase().includes(query);
      const inSubsection = q.subsection ? q.subsection.toLowerCase().includes(query) : false;
      const inExamTag = q.examTag ? q.examTag.toLowerCase().includes(query) : false;
      const inDisplaySource = q.displaySource ? q.displaySource.toLowerCase().includes(query) : false;
      const inSourceTags = Array.isArray(q.sourceTags)
        ? q.sourceTags.some((t) => t.toLowerCase().includes(query))
        : false;
      const inSubQuestions = Array.isArray(q.subQuestions)
        ? q.subQuestions.some((sq) => sq.toLowerCase().includes(query))
        : false;
      const inPage = q.page > 0 && (`p.${q.page}`.includes(query) || `p ${q.page}`.includes(query));
      const inContext = q.context ? q.context.toLowerCase().includes(query) : false;
      const inOptions = q.options.some(
        (opt) => opt.text.toLowerCase().includes(query) || opt.key.toLowerCase() === query
      );
      const inNote = (state.notes[q.id] || '').toLowerCase().includes(query);
      const inWritten = (state.writtenAnswers[q.id] || '').toLowerCase().includes(query);
      const inModel = (q.modelAnswer || '').toLowerCase().includes(query);
      const inExplanation = (q.explanation || '').toLowerCase().includes(query);

      const enriched = q as Partial<EnrichedQuestion>;
      const lec = lectureById?.get(q.lectureId);
      const lectureTitleText = (enriched.lectureTitle || lec?.shortTitle || '').toLowerCase();
      const lectureFullTitleText = (enriched.lectureFullTitle || lec?.title || '').toLowerCase();
      const lectureCodeText = (enriched.lectureCode || lec?.code || '').toLowerCase();
      const subjectNameText = (enriched.subjectName || '').toLowerCase();
      const subjectShortText = (enriched.subjectShortName || enriched.subjectCode || '').toLowerCase();
      const divisionTitleText = (
        enriched.divisionTitle || (lec?.group ? formatDivisionLabel(lec.group) : '')
      ).toLowerCase();

      const inLectureMeta =
        lectureTitleText.includes(query) ||
        lectureFullTitleText.includes(query) ||
        lectureCodeText.includes(query);
      const inSubjectMeta =
        subjectNameText.includes(query) || subjectShortText.includes(query);
      const inDivisionMeta = divisionTitleText.includes(query);

      if (
        !inStem &&
        !inNum &&
        !inSection &&
        !inSubsection &&
        !inExamTag &&
        !inDisplaySource &&
        !inSourceTags &&
        !inSubQuestions &&
        !inPage &&
        !inContext &&
        !inOptions &&
        !inNote &&
        !inWritten &&
        !inModel &&
        !inExplanation &&
        !inLectureMeta &&
        !inSubjectMeta &&
        !inDivisionMeta
      ) {
        return false;
      }
    }

    return true;
  });

  if (filter.shuffledIds && filter.shuffledIds.length > 0) {
    const orderMap = new Map<string, number>();
    filter.shuffledIds.forEach((id, idx) => orderMap.set(id, idx));
    return [...matched].sort((a, b) => {
      const ia = orderMap.has(a.id) ? orderMap.get(a.id)! : Number.MAX_SAFE_INTEGER;
      const ib = orderMap.has(b.id) ? orderMap.get(b.id)! : Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });
  }

  if (filter.wrongSort && filter.wrongSort !== 'lecture_order') {
    return sortWrongQuestions(matched, filter.wrongSort, state.wrongMeta);
  }

  return matched;
}

/**
 * Slices a list of items according to pagination size (25 | 50 | 'all') and 1-indexed page number.
 */
export function paginateItems<T>(
  items: T[],
  page: number,
  pageSize: PageSizeOption
): {
  items: T[];
  page: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  total: number;
} {
  const total = items.length;
  if (total === 0) {
    return { items: [], page: 1, totalPages: 1, startIndex: 0, endIndex: 0, total: 0 };
  }
  if (pageSize === 'all') {
    return { items, page: 1, totalPages: 1, startIndex: 1, endIndex: total, total };
  }
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.max(1, Math.min(page, totalPages));
  const start = (safePage - 1) * pageSize;
  const end = Math.min(start + pageSize, total);
  return {
    items: items.slice(start, end),
    page: safePage,
    totalPages,
    startIndex: start + 1,
    endIndex: end,
    total,
  };
}

/**
 * Formats a single question for clipboard copy, respecting the `withAnswer` (نسخ بالإجابة) toggle.
 */
export function formatQuestionForCopy(
  q: Question,
  withAnswer: boolean,
  customKeys: Record<string, string>,
  writtenAnswers: Record<string, string>
): string {
  const lines: string[] = [];
  const headerParts = [formatQuestionNum(q.num), q.section];
  if (q.page > 0) {
    headerParts.push(`p.${q.page}`);
  }
  if (q.subsection && !q.context) {
    headerParts.push(q.subsection);
  }
  const sourceLabel =
    q.displaySource ||
    q.examTag ||
    (Array.isArray(q.sourceTags) && q.sourceTags.length > 0 ? q.sourceTags.join(' · ') : null);
  if (sourceLabel) {
    headerParts.push(sourceLabel);
  }
  if (q.repeated) {
    headerParts.push(q.repeatCount > 1 ? `Repeated ×${q.repeatCount}` : 'Repeated');
  }
  if (q.incomplete) {
    headerParts.push('Incomplete in source');
  }
  if (q.archived) {
    headerParts.push('Archived / Removed from lecture');
  }
  lines.push(`[${headerParts.join(' · ')}]`);

  if (q.context) {
    if (q.subsection) {
      lines.push(q.subsection);
    }
    lines.push(q.context);
  }

  lines.push(q.stem);

  if (Array.isArray(q.subQuestions) && q.subQuestions.length > 0) {
    for (const sub of q.subQuestions) {
      lines.push(`  ${sub}`);
    }
  }

  if (q.type !== 'written' && q.options.length > 0) {
    for (const opt of q.options) {
      lines.push(`  ${opt.key.toUpperCase()}) ${opt.text}`);
    }
    if (withAnswer) {
      const effKey = getEffectiveAnswerKey(q, customKeys);
      if (effKey) {
        const matched = q.options.find((o) => normalizeKey(o.key) === effKey);
        lines.push(`Answer: ${effKey.toUpperCase()}${matched ? ` — ${matched.text}` : ''}`);
      } else {
        lines.push('Answer: Not set');
      }
      if (q.explanation) {
        lines.push(`Explanation: ${q.explanation}`);
      }
    }
  } else if (q.type === 'written' && withAnswer) {
    const answerText = q.modelAnswer || writtenAnswers[q.id]?.trim();
    if (answerText) {
      lines.push(`Model Answer: ${answerText}`);
    }
  }

  return lines.join('\n');
}

/**
 * Formats an entire list of filtered questions for the "Copy Topic" button.
 */
export function formatTopicForCopy(
  topicLabel: string,
  questions: Question[],
  withAnswer: boolean,
  customKeys: Record<string, string>,
  writtenAnswers: Record<string, string>
): string {
  const header = `Clinical Box QBank — ${topicLabel} (${questions.length} Qs)`;
  const body = questions
    .map((q) => formatQuestionForCopy(q, withAnswer, customKeys, writtenAnswers))
    .join('\n\n---\n\n');
  return `${header}\n${'='.repeat(Math.min(header.length, 60))}\n\n${body}`;
}

/**
 * Deterministic Fisher-Yates shuffle (supports custom RNG for unit tests).
 */
export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Checks whether a question belongs to the selected ExamQuestionPool.
 */
export function matchesExamPool(
  question: Pick<Question, 'id' | 'type'>,
  pool: ExamQuestionPool,
  state?: Pick<PersistedState, 'answers' | 'writtenGrades' | 'wrongBank' | 'saved'>
): boolean {
  switch (pool) {
    case 'wrong':
      return Boolean(state?.wrongBank[question.id]);
    case 'unanswered':
      return state ? !isQuestionSolved(question, state) : true;
    case 'saved':
      return Boolean(state?.saved[question.id]);
    case 'all':
    default:
      return true;
  }
}

/**
 * Computes live matching counts for all 4 ExamQuestionPool options given active lecture/section/type criteria.
 */
export function computeExamPoolCounts(
  questions: Pick<Question, 'id' | 'lectureId' | 'section' | 'type' | 'incomplete' | 'options'>[],
  criteria: {
    lectureIds: string[];
    section: string;
    includeWritten: boolean;
    requireLectureSelection?: boolean;
  },
  state: Pick<PersistedState, 'answers' | 'writtenGrades' | 'wrongBank' | 'saved'>
): Record<ExamQuestionPool, number> {
  if ((criteria.requireLectureSelection ?? true) && criteria.lectureIds.length === 0) {
    return { all: 0, wrong: 0, unanswered: 0, saved: 0 };
  }

  const lecSet = new Set(criteria.lectureIds);
  let all = 0;
  let wrong = 0;
  let unanswered = 0;
  let saved = 0;

  for (const q of questions) {
    if (lecSet.size > 0 && !lecSet.has(q.lectureId)) continue;
    if (criteria.section !== 'all' && q.section !== criteria.section) continue;
    if (!criteria.includeWritten && q.type === 'written') continue;
    if (q.incomplete && q.type !== 'written' && q.options.length === 0) continue;

    all += 1;
    if (state.wrongBank[q.id]) wrong += 1;
    if (!isQuestionSolved(q, state)) unanswered += 1;
    if (state.saved[q.id]) saved += 1;
  }

  return { all, wrong, unanswered, saved };
}

/**
 * Builds the question pool for an Exam session from ExamConfig (supports questionPool and shuffle).
 */
export function buildExamPool<T extends Question>(
  questions: T[],
  config: ExamConfig,
  stateOrRng?:
    | Pick<PersistedState, 'answers' | 'writtenGrades' | 'wrongBank' | 'saved'>
    | (() => number),
  maybeRng?: () => number
): T[] {
  const state = typeof stateOrRng === 'function' ? undefined : stateOrRng;
  const rng = typeof stateOrRng === 'function' ? stateOrRng : maybeRng ?? Math.random;
  const lecSet = new Set(config.lectureIds);
  const pool = config.questionPool ?? 'all';

  const eligible = questions.filter((q) => {
    if (lecSet.size > 0 && !lecSet.has(q.lectureId)) return false;
    if (config.section !== 'all' && q.section !== config.section) return false;
    if (!config.includeWritten && q.type === 'written') return false;
    if (q.incomplete && q.type !== 'written' && q.options.length === 0) return false;
    if (!matchesExamPool(q, pool, state)) return false;
    return true;
  });

  const ordered = config.shuffle === false ? [...eligible] : shuffleArray(eligible, rng);
  if (config.questionCount === 'all') return ordered;
  const count = Math.max(1, Math.min(config.questionCount, ordered.length));
  return ordered.slice(0, count);
}

/**
 * Grades a completed exam session and computes per-lecture accuracy breakdown.
 */
export function gradeExamSession(
  subjectId: string,
  subjectName: string,
  examQuestions: Question[],
  lectures: Lecture[],
  examAnswers: Record<string, string>,
  examWrittenGrades: Record<string, WrittenGrade>,
  customKeys: Record<string, string>,
  timeTakenSeconds: number
): ExamResultSummary {
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  const wrongQuestionIds: string[] = [];
  const skippedQuestionIds: string[] = [];

  const lectureMap = new Map<string, Lecture>();
  for (const lec of lectures) {
    lectureMap.set(lec.id, lec);
  }

  const lecStats = new Map<string, { correct: number; total: number }>();

  for (const q of examQuestions) {
    const entry = lecStats.get(q.lectureId) || { correct: 0, total: 0 };
    entry.total += 1;

    if (q.type === 'written') {
      const grade = examWrittenGrades[q.id];
      if (!grade) {
        skipped += 1;
        skippedQuestionIds.push(q.id);
      } else if (grade === 'got_it') {
        correct += 1;
        entry.correct += 1;
      } else {
        wrong += 1;
        wrongQuestionIds.push(q.id);
      }
    } else {
      const picked = normalizeKey(examAnswers[q.id]);
      const effKey = getEffectiveAnswerKey(q, customKeys);
      if (!picked) {
        skipped += 1;
        skippedQuestionIds.push(q.id);
      } else if (effKey && picked === effKey) {
        correct += 1;
        entry.correct += 1;
      } else if (effKey) {
        wrong += 1;
        wrongQuestionIds.push(q.id);
      } else {
        // Unkeyed MCQ that the student answered: count as answered/correct-neutral without penalizing
        correct += 1;
        entry.correct += 1;
      }
    }

    lecStats.set(q.lectureId, entry);
  }

  const total = examQuestions.length;
  const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;

  const breakdown: LectureBreakdown[] = [];
  for (const [lectureId, stat] of lecStats.entries()) {
    const lec = lectureMap.get(lectureId);
    breakdown.push({
      lectureId,
      lectureCode: lec?.code || lectureId,
      lectureTitle: lec?.shortTitle || lec?.title || lectureId,
      correct: stat.correct,
      total: stat.total,
      accuracy: stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0,
    });
  }

  return {
    subjectId,
    subjectName,
    questionIds: examQuestions.map((q) => q.id),
    wrongQuestionIds,
    skippedQuestionIds,
    total,
    correct,
    wrong,
    skipped,
    accuracy,
    timeTakenSeconds: Math.max(0, Math.round(timeTakenSeconds)),
    breakdown,
  };
}

/**
 * Formats seconds as MM:SS or H:MM:SS.
 */
export function formatTimer(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

/**
 * Validates and sanitizes an imported or stored PersistedState JSON object.
 */
export function sanitizePersistedState(raw: unknown): PersistedState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const sanitizeStringMap = (val: unknown): Record<string, string> => {
    const out: Record<string, string> = {};
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (typeof v === 'string' && v.length > 0) {
          out[k] = v;
        }
      }
    }
    return out;
  };

  const sanitizeBoolMap = (val: unknown): Record<string, boolean> => {
    const out: Record<string, boolean> = {};
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (v === true) {
          out[k] = true;
        }
      }
    }
    return out;
  };

  const sanitizeWrittenGrades = (val: unknown): Record<string, WrittenGrade> => {
    const out: Record<string, WrittenGrade> = {};
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (v === 'got_it' || v === 'need_review') {
          out[k] = v;
        }
      }
    }
    return out;
  };

  const sanitizeWrongMetaMap = (val: unknown): Record<string, WrongQuestionMeta> => {
    const out: Record<string, WrongQuestionMeta> = {};
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
        const entry = v as Record<string, unknown>;
        const rawCount =
          typeof entry.count === 'number' && Number.isFinite(entry.count)
            ? Math.floor(entry.count)
            : 0;
        if (rawCount < 1) continue;
        const lastWrongAt =
          typeof entry.lastWrongAt === 'number' &&
          Number.isFinite(entry.lastWrongAt) &&
          entry.lastWrongAt >= 0
            ? entry.lastWrongAt
            : 0;
        const normKey =
          typeof entry.lastWrongKey === 'string' ? normalizeKey(entry.lastWrongKey) : null;
        out[k] = normKey
          ? { count: rawCount, lastWrongAt, lastWrongKey: normKey }
          : { count: rawCount, lastWrongAt };
      }
    }
    return out;
  };

  const theme = obj.theme === 'dark' ? 'dark' : 'light';
  const legacySubjectId =
    typeof obj.lastSubjectId === 'string' && obj.lastSubjectId.trim().length > 0
      ? obj.lastSubjectId.trim()
      : null;
  const legacyLectureId =
    typeof obj.lastLectureId === 'string' && obj.lastLectureId.trim().length > 0
      ? obj.lastLectureId.trim()
      : null;

  let lastSession: LastSession | null = null;
  if (obj.lastSession && typeof obj.lastSession === 'object' && !Array.isArray(obj.lastSession)) {
    const ls = obj.lastSession as Record<string, unknown>;
    if (typeof ls.subjectId === 'string' && ls.subjectId.trim().length > 0) {
      lastSession = {
        subjectId: ls.subjectId.trim(),
        lectureId:
          typeof ls.lectureId === 'string' && ls.lectureId.trim().length > 0
            ? ls.lectureId.trim()
            : null,
        mode: ls.mode === 'exam' ? 'exam' : 'study',
        timestamp:
          typeof ls.timestamp === 'number' && Number.isFinite(ls.timestamp)
            ? ls.timestamp
            : Date.now(),
      };
    }
  } else if (legacySubjectId) {
    lastSession = {
      subjectId: legacySubjectId,
      lectureId: legacyLectureId,
      mode: 'study',
      timestamp: Date.now(),
    };
  }

  const sanitizeArchivedSnapshots = (
    val: unknown
  ): Record<string, import('../types/qbank.ts').ArchivedQuestionSnapshot> | undefined => {
    if (!val || typeof val !== 'object' || Array.isArray(val)) return undefined;
    const out: Record<string, import('../types/qbank.ts').ArchivedQuestionSnapshot> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const entry = v as Record<string, unknown>;
      if (!entry.question || typeof entry.question !== 'object') continue;
      if (typeof entry.subjectId !== 'string' || typeof entry.lectureId !== 'string') continue;
      out[k] = {
        question: entry.question as Question,
        subjectId: entry.subjectId,
        subjectCode: typeof entry.subjectCode === 'string' ? entry.subjectCode : entry.subjectId.toUpperCase(),
        subjectName: typeof entry.subjectName === 'string' ? entry.subjectName : entry.subjectId,
        lectureId: entry.lectureId,
        lectureCode: typeof entry.lectureCode === 'string' ? entry.lectureCode : undefined,
        lectureTitle: typeof entry.lectureTitle === 'string' ? entry.lectureTitle : undefined,
        divisionTitle: typeof entry.divisionTitle === 'string' ? entry.divisionTitle : undefined,
        savedAt: typeof entry.savedAt === 'number' && Number.isFinite(entry.savedAt) ? entry.savedAt : Date.now(),
      };
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };

  const archivedSnapshots = sanitizeArchivedSnapshots(obj.archivedSnapshots);

  return {
    version: 1,
    theme,
    lastSubjectId: lastSession?.subjectId ?? null,
    lastLectureId: lastSession?.lectureId ?? null,
    lastSession,
    answers: sanitizeStringMap(obj.answers),
    writtenGrades: sanitizeWrittenGrades(obj.writtenGrades),
    writtenAnswers: sanitizeStringMap(obj.writtenAnswers),
    saved: sanitizeBoolMap(obj.saved),
    wrongBank: sanitizeBoolMap(obj.wrongBank),
    wrongMeta: sanitizeWrongMetaMap(obj.wrongMeta),
    notes: sanitizeStringMap(obj.notes),
    customKeys: sanitizeStringMap(obj.customKeys),
    ...(archivedSnapshots ? { archivedSnapshots } : {}),
  };
}

const BACKUP_MAP_KEYS = [
  'answers',
  'writtenGrades',
  'writtenAnswers',
  'saved',
  'wrongBank',
  'wrongMeta',
  'notes',
  'customKeys',
] as const;

/**
 * Strictly validates an external JSON file imported by the student so unrelated JSON files
 * (e.g. subjects.json, subject banks, admin analytics reports, or empty objects) are rejected
 * instead of wiping existing study progress.
 */
export function validateImportedBackup(raw: unknown): PersistedState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  // Reject known non-backup JSON files (subjects index, subject question bank, admin report export)
  if (Array.isArray(obj.subjects)) return null;
  if (Array.isArray(obj.questions) || Array.isArray(obj.lectures)) return null;
  if (typeof obj.exportedAt === 'string' && obj.overview && typeof obj.overview === 'object') {
    return null;
  }

  const hasValidMapKey = BACKUP_MAP_KEYS.some(
    (k) => k in obj && obj[k] !== null && typeof obj[k] === 'object' && !Array.isArray(obj[k])
  );
  const hasSessionKey =
    ('lastSession' in obj &&
      (obj.lastSession === null ||
        (typeof obj.lastSession === 'object' && !Array.isArray(obj.lastSession)))) ||
    (typeof obj.lastSubjectId === 'string' && obj.lastSubjectId.trim().length > 0);
  const hasNumericVersion = typeof obj.version === 'number';

  if (!hasValidMapKey && !hasSessionKey && !hasNumericVersion) {
    return null;
  }

  return sanitizePersistedState(obj);
}

/**
 * Merges an imported backup into current study progress non-destructively.
 * Imported entries update matching question IDs while preserving all other local answers, stars, and notes.
 */
export function mergePersistedStates(
  current: PersistedState,
  imported: PersistedState
): PersistedState {
  const mergedWrittenGrades: Record<string, WrittenGrade> = {
    ...current.writtenGrades,
    ...imported.writtenGrades,
  };
  const mergedWrongBank: Record<string, boolean> = {
    ...current.wrongBank,
    ...imported.wrongBank,
  };
  for (const [qId, grade] of Object.entries(mergedWrittenGrades)) {
    if (grade === 'got_it') {
      delete mergedWrongBank[qId];
    }
  }

  const mergedWrongMeta: Record<string, WrongQuestionMeta> = {};
  const currentMeta = current.wrongMeta || {};
  const importedMeta = imported.wrongMeta || {};
  const allMetaIds = new Set([...Object.keys(currentMeta), ...Object.keys(importedMeta)]);
  for (const qId of allMetaIds) {
    const a = currentMeta[qId];
    const b = importedMeta[qId];
    if (a && !b) {
      mergedWrongMeta[qId] = { ...a };
    } else if (!a && b) {
      mergedWrongMeta[qId] = { ...b };
    } else if (a && b) {
      const newer = b.lastWrongAt >= a.lastWrongAt ? b : a;
      const count = Math.max(a.count, b.count);
      mergedWrongMeta[qId] = newer.lastWrongKey
        ? { count, lastWrongAt: newer.lastWrongAt, lastWrongKey: newer.lastWrongKey }
        : { count, lastWrongAt: newer.lastWrongAt };
    }
  }

  const pickSession = (() => {
    if (!current.lastSession) return imported.lastSession;
    if (!imported.lastSession) return current.lastSession;
    return imported.lastSession.timestamp >= current.lastSession.timestamp
      ? imported.lastSession
      : current.lastSession;
  })();

  const mergedSnapshots =
    current.archivedSnapshots || imported.archivedSnapshots
      ? { ...(current.archivedSnapshots || {}), ...(imported.archivedSnapshots || {}) }
      : undefined;

  return {
    version: 1,
    theme: current.theme,
    lastSubjectId: pickSession?.subjectId ?? current.lastSubjectId ?? imported.lastSubjectId,
    lastLectureId: pickSession?.lectureId ?? current.lastLectureId ?? imported.lastLectureId,
    lastSession: pickSession,
    answers: { ...current.answers, ...imported.answers },
    writtenGrades: mergedWrittenGrades,
    writtenAnswers: { ...current.writtenAnswers, ...imported.writtenAnswers },
    saved: { ...current.saved, ...imported.saved },
    wrongBank: mergedWrongBank,
    wrongMeta: mergedWrongMeta,
    notes: { ...current.notes, ...imported.notes },
    customKeys: { ...current.customKeys, ...imported.customKeys },
    ...(mergedSnapshots ? { archivedSnapshots: mergedSnapshots } : {}),
  };
}

export function summarizeBackupCounts(state: PersistedState): {
  solvedCount: number;
  savedCount: number;
  wrongCount: number;
  notesCount: number;
} {
  const solvedIds = new Set<string>([
    ...Object.keys(state.answers),
    ...Object.keys(state.writtenGrades),
  ]);
  return {
    solvedCount: solvedIds.size,
    savedCount: Object.values(state.saved).filter(Boolean).length,
    wrongCount: Object.values(state.wrongBank).filter(Boolean).length,
    notesCount: Object.values(state.notes).filter((n) => Boolean(n && n.trim())).length,
  };
}
