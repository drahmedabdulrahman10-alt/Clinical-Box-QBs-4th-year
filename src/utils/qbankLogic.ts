import type {
  ExamConfig,
  ExamResultSummary,
  FilterState,
  LastSession,
  Lecture,
  LectureBreakdown,
  PageSizeOption,
  PersistedState,
  Question,
  SubjectIndexEntry,
  WrittenGrade,
} from '../types/qbank.ts';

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
 * Applies a student's MCQ/T&F answer to persisted state and synchronizes Wrong Bank:
 * - Correct answer: automatically removes the question from Wrong Bank if present.
 * - Wrong answer: adds/keeps the question in Wrong Bank without duplicates.
 * - Unkeyed question (evaluation === null): records answer without modifying Wrong Bank.
 */
export function applyMcqAnswer(
  state: PersistedState,
  question: Pick<Question, 'id' | 'type' | 'answerKey'>,
  selectedKey: string
): { state: PersistedState; isCorrect: boolean | null } {
  const normOpt = normalizeKey(selectedKey);
  if (!normOpt) {
    return { state, isCorrect: null };
  }

  const nextAnswers = { ...state.answers, [question.id]: normOpt };
  const nextWrong = { ...state.wrongBank };
  const isCorrect = evaluateMcqAnswer(question, normOpt, state.customKeys);

  if (isCorrect === false) {
    nextWrong[question.id] = true;
  } else if (isCorrect === true) {
    delete nextWrong[question.id];
  }

  return {
    state: {
      ...state,
      answers: nextAnswers,
      wrongBank: nextWrong,
    },
    isCorrect,
  };
}

/**
 * Applies a student's Written flashcard self-grade to persisted state and synchronizes Wrong Bank:
 * - 'got_it': automatically removes the question from Wrong Bank if present.
 * - 'need_review': adds/keeps the question in Wrong Bank without duplicates.
 */
export function applyWrittenGrade(
  state: PersistedState,
  questionId: string,
  grade: WrittenGrade
): PersistedState {
  const nextGrades = { ...state.writtenGrades, [questionId]: grade };
  const nextWrong = { ...state.wrongBank };
  if (grade === 'need_review') {
    nextWrong[questionId] = true;
  } else {
    delete nextWrong[questionId];
  }

  return {
    ...state,
    writtenGrades: nextGrades,
    wrongBank: nextWrong,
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
 * Computes subject-level counts purely from question ID prefixes when a subject hasn't been lazy-loaded yet.
 * Falls back cleanly so Subjects Hub still shows live progress immediately on startup.
 */
export function computeSubjectStatsByPrefix(
  subjectId: string,
  totalQuestions: number,
  state: Pick<PersistedState, 'answers' | 'writtenGrades' | 'wrongBank' | 'saved'>
): { solved: number; wrong: number; saved: number; total: number; pct: number } {
  const prefix =
    subjectId === 'family_medicine'
      ? 'fm_'
      : subjectId === 'psychiatry'
        ? 'psy_'
        : subjectId === 'internal_medicine'
          ? 'im_'
          : subjectId === 'pediatrics'
            ? 'peds_'
            : subjectId === 'obgyn'
              ? 'obg_'
              : subjectId === 'anesthesia'
                ? 'anes_'
                : `${subjectId}_`;
  const solvedIds = new Set<string>();
  for (const id of Object.keys(state.answers)) {
    if (id.startsWith(prefix) && state.answers[id]) solvedIds.add(id);
  }
  for (const id of Object.keys(state.writtenGrades)) {
    if (id.startsWith(prefix) && state.writtenGrades[id]) solvedIds.add(id);
  }
  let wrong = 0;
  for (const [id, v] of Object.entries(state.wrongBank)) {
    if (v && id.startsWith(prefix)) wrong++;
  }
  let saved = 0;
  for (const [id, v] of Object.entries(state.saved)) {
    if (v && id.startsWith(prefix)) saved++;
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
 * Filters questions by lecture, section, status, and search query, and applies optional shuffle ordering.
 */
export function filterQuestions<T extends Question>(
  questions: T[],
  filter: FilterState,
  state: Pick<PersistedState, 'answers' | 'writtenGrades' | 'saved' | 'wrongBank' | 'notes' | 'writtenAnswers'>,
  lectures?: Pick<Lecture, 'id' | 'group'>[]
): T[] {
  const query = filter.search.trim().toLowerCase();
  const pageMatch = query.match(/^p\.?\s*(\d+)$/i);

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
        if (!state.wrongBank[q.id]) return false;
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
      const inPage = `p.${q.page}`.includes(query) || `p ${q.page}`.includes(query);
      const inContext = q.context ? q.context.toLowerCase().includes(query) : false;
      const inOptions = q.options.some(
        (opt) => opt.text.toLowerCase().includes(query) || opt.key.toLowerCase() === query
      );
      const inNote = (state.notes[q.id] || '').toLowerCase().includes(query);
      const inWritten = (state.writtenAnswers[q.id] || '').toLowerCase().includes(query);
      const inModel = (q.modelAnswer || '').toLowerCase().includes(query);
      const inExplanation = (q.explanation || '').toLowerCase().includes(query);
      if (
        !inStem &&
        !inNum &&
        !inSection &&
        !inSubsection &&
        !inExamTag &&
        !inPage &&
        !inContext &&
        !inOptions &&
        !inNote &&
        !inWritten &&
        !inModel &&
        !inExplanation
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
  const headerParts = [formatQuestionNum(q.num), q.section, `p.${q.page}`];
  if (q.subsection && !q.context) {
    headerParts.push(q.subsection);
  }
  if (q.examTag) {
    headerParts.push(q.examTag);
  }
  if (q.repeated) {
    headerParts.push(q.repeatCount > 1 ? `Repeated ×${q.repeatCount}` : 'Repeated');
  }
  if (q.incomplete) {
    headerParts.push('Incomplete in source');
  }
  lines.push(`[${headerParts.join(' · ')}]`);

  if (q.context) {
    if (q.subsection) {
      lines.push(q.subsection);
    }
    lines.push(q.context);
  }

  lines.push(q.stem);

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
 * Builds the question pool for an Exam session from ExamConfig.
 */
export function buildExamPool(
  questions: Question[],
  config: ExamConfig,
  rng: () => number = Math.random
): Question[] {
  const lecSet = new Set(config.lectureIds);
  const eligible = questions.filter((q) => {
    if (lecSet.size > 0 && !lecSet.has(q.lectureId)) return false;
    if (config.section !== 'all' && q.section !== config.section) return false;
    if (!config.includeWritten && q.type === 'written') return false;
    if (q.incomplete && q.type !== 'written' && q.options.length === 0) return false;
    return true;
  });

  const shuffled = shuffleArray(eligible, rng);
  if (config.questionCount === 'all') return shuffled;
  const count = Math.max(1, Math.min(config.questionCount, shuffled.length));
  return shuffled.slice(0, count);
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
    notes: sanitizeStringMap(obj.notes),
    customKeys: sanitizeStringMap(obj.customKeys),
  };
}

const BACKUP_MAP_KEYS = [
  'answers',
  'writtenGrades',
  'writtenAnswers',
  'saved',
  'wrongBank',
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

  const pickSession = (() => {
    if (!current.lastSession) return imported.lastSession;
    if (!imported.lastSession) return current.lastSession;
    return imported.lastSession.timestamp >= current.lastSession.timestamp
      ? imported.lastSession
      : current.lastSession;
  })();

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
    notes: { ...current.notes, ...imported.notes },
    customKeys: { ...current.customKeys, ...imported.customKeys },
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
