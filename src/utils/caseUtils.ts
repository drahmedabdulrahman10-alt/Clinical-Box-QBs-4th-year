import type {
  PersistedState,
  Question,
  QuestionOption,
  QuestionType,
  ReviewScheduleEntry,
  SubQuestion,
  SubjectData,
  SubjectIndexEntry,
  WrongQuestionMeta,
  WrittenGrade,
} from '../types/qbank.ts';
import { normalizeSourceName } from './sourceNormalization.ts';

function normKeyLocal(key: string | null | undefined): string | null {
  if (key == null) return null;
  const trimmed = String(key).trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

function formatNumLocal(num: string | number | null | undefined): string {
  if (num == null) return 'Q';
  if (typeof num === 'number') return `Q${num}`;
  const trimmed = String(num).trim();
  if (!trimmed) return 'Q';
  return /^\d+$/.test(trimmed) ? `Q${trimmed}` : trimmed;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function cleanOptionalString(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? val : null;
}

function normalizeStringArray(val: unknown): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const out = val
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
  return out.length > 0 ? out : undefined;
}

/**
 * Converts a 0-based sub-question index into an alphabetical label: 0 -> 'A', 25 -> 'Z', 26 -> 'AA'.
 */
export function indexToSubLabel(idx: number): string {
  let n = Math.max(0, Math.floor(idx));
  let label = '';
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

function normalizeOption(raw: unknown, idx: number): QuestionOption | null {
  if (!isPlainObject(raw)) return null;
  const rawKey = raw.key ?? raw.label;
  const key =
    typeof rawKey === 'string' && rawKey.trim().length > 0
      ? rawKey.trim()
      : indexToSubLabel(idx);
  const text = typeof raw.text === 'string' ? raw.text : String(raw.text ?? '');
  return { key, text };
}

function normalizeSubQuestion(
  raw: Record<string, unknown>,
  idx: number,
  parent: {
    id: string;
    displaySource: string | null;
    repeated: boolean;
    repeatCount: number;
  }
): SubQuestion {
  const label =
    typeof raw.label === 'string' && raw.label.trim().length > 0
      ? raw.label.trim().toUpperCase()
      : indexToSubLabel(idx);

  const id =
    typeof raw.id === 'string' && raw.id.trim().length > 0
      ? raw.id.trim()
      : `${parent.id}-${label.toLowerCase()}`;

  const rawType = typeof raw.type === 'string' ? raw.type.trim().toLowerCase() : 'mcq';
  const type: 'mcq' | 'tf' | 'written' =
    rawType === 'written' ? 'written' : rawType === 'tf' ? 'tf' : 'mcq';

  const rawOptions = Array.isArray(raw.options) ? raw.options : [];
  const options: QuestionOption[] = rawOptions
    .map((o, i) => normalizeOption(o, i))
    .filter((o): o is QuestionOption => Boolean(o));

  const questionText =
    typeof raw.question === 'string'
      ? raw.question
      : typeof raw.stem === 'string'
        ? raw.stem
        : '';

  const rawAnswerKey =
    raw.answerKey ?? raw.answer_key ?? raw.correct_answer ?? raw.correctAnswer;
  const answerKey =
    typeof rawAnswerKey === 'string' && rawAnswerKey.trim().length > 0
      ? rawAnswerKey.trim()
      : null;

  const rawModel = raw.modelAnswer ?? raw.model_answer;
  const modelAnswer = cleanOptionalString(rawModel);

  const explanation = cleanOptionalString(raw.explanation);

  const rawSubDisplay = raw.displaySource ?? raw.display_source ?? raw.examTag;
  const displaySource =
    typeof rawSubDisplay === 'string' && rawSubDisplay.trim().length > 0
      ? rawSubDisplay.trim()
      : parent.displaySource;

  const hasOwnRepeated = typeof raw.repeated === 'boolean';
  const repeated = hasOwnRepeated ? (raw.repeated as boolean) : parent.repeated;

  const rawRepeatCount = raw.repeatCount ?? raw.repeat_count;
  const repeatCount =
    typeof rawRepeatCount === 'number' && Number.isFinite(rawRepeatCount) && rawRepeatCount >= 0
      ? Math.floor(rawRepeatCount)
      : repeated
        ? hasOwnRepeated
          ? 1
          : Math.max(1, parent.repeatCount)
        : 1;

  const image = cleanOptionalString(raw.image);
  const table = Array.isArray(raw.table) ? (raw.table as string[][]) : null;

  return {
    id,
    label,
    type,
    question: questionText,
    options,
    answerKey,
    modelAnswer,
    explanation,
    displaySource,
    repeated,
    repeatCount,
    image,
    table,
  };
}

/**
 * Normalizes a single question record from either the repo's camelCase format
 * or the Grouped Case snake_case authoring format.
 * Handles legacy `type: 'case'` entries whose `sub_questions` are strings or absent.
 */
export function normalizeQuestion(rawInput: unknown): Question {
  const raw = isPlainObject(rawInput) ? rawInput : {};

  const id = typeof raw.id === 'string' ? raw.id.trim() : String(raw.id ?? '');
  const rawNum = raw.num ?? raw.number;
  const num: string | number =
    typeof rawNum === 'number' || typeof rawNum === 'string' ? rawNum : '';

  const lectureId =
    typeof raw.lectureId === 'string'
      ? raw.lectureId
      : typeof raw.lecture_id === 'string'
        ? raw.lecture_id
        : '';

  const section =
    typeof raw.section === 'string' && raw.section.trim().length > 0
      ? raw.section
      : 'General';

  const subsection = cleanOptionalString(raw.subsection);

  const page =
    typeof raw.page === 'number' && Number.isFinite(raw.page) && raw.page >= 0
      ? Math.floor(raw.page)
      : 0;

  const rawType = typeof raw.type === 'string' ? raw.type.trim().toLowerCase() : 'mcq';
  const type: QuestionType =
    rawType === 'case'
      ? 'case'
      : rawType === 'written'
        ? 'written'
        : rawType === 'tf'
          ? 'tf'
          : 'mcq';

  const repeated = raw.repeated === true;
  const rawRepeatCount = raw.repeatCount ?? raw.repeat_count;
  const repeatCount =
    typeof rawRepeatCount === 'number' && Number.isFinite(rawRepeatCount) && rawRepeatCount >= 0
      ? Math.floor(rawRepeatCount)
      : 1;

  const sourceTags = normalizeStringArray(raw.sourceTags ?? raw.source_tags);
  const rawDisplaySource = raw.displaySource ?? raw.display_source;
  const displaySource =
    typeof rawDisplaySource === 'string' && rawDisplaySource.trim().length > 0
      ? rawDisplaySource.trim()
      : null;

  const rawExamTag = raw.examTag ?? raw.exam_tag;
  const examTag =
    typeof rawExamTag === 'string' && rawExamTag.trim().length > 0
      ? rawExamTag.trim()
      : displaySource;

  const incomplete = raw.incomplete === true ? true : undefined;
  const context = cleanOptionalString(raw.context);
  const stem =
    typeof raw.stem === 'string'
      ? raw.stem
      : typeof raw.question === 'string'
        ? raw.question
        : '';

  const rawOptions = Array.isArray(raw.options) ? raw.options : [];
  const options: QuestionOption[] = rawOptions
    .map((o, i) => normalizeOption(o, i))
    .filter((o): o is QuestionOption => Boolean(o));

  const rawAnswerKey =
    raw.answerKey ?? raw.answer_key ?? raw.correct_answer ?? raw.correctAnswer;
  const answerKey =
    typeof rawAnswerKey === 'string' && rawAnswerKey.trim().length > 0
      ? rawAnswerKey.trim()
      : null;

  const rawModel = raw.modelAnswer ?? raw.model_answer;
  const modelAnswer = cleanOptionalString(rawModel);
  const explanation = cleanOptionalString(raw.explanation);
  const image = cleanOptionalString(raw.image);
  const table = Array.isArray(raw.table) ? (raw.table as string[][]) : null;
  const rawLegacyId = raw.legacyId ?? raw.legacy_id;
  const legacyId =
    typeof rawLegacyId === 'string' && rawLegacyId.trim().length > 0
      ? rawLegacyId.trim()
      : null;

  const rawSubArr = raw.subQuestions ?? raw.sub_questions;
  let subQuestions: SubQuestion[] | undefined;
  let legacySubQuestions: string[] | undefined;

  if (Array.isArray(rawSubArr) && rawSubArr.length > 0) {
    const hasObjectSubs = rawSubArr.some(
      (item) =>
        isPlainObject(item) &&
        (typeof item.question === 'string' ||
          typeof item.stem === 'string' ||
          typeof item.id === 'string')
    );
    if (hasObjectSubs) {
      subQuestions = rawSubArr
        .filter((item): item is Record<string, unknown> => isPlainObject(item))
        .map((item, idx) =>
          normalizeSubQuestion(item, idx, {
            id,
            displaySource: displaySource ?? examTag ?? null,
            repeated,
            repeatCount,
          })
        );
    } else {
      legacySubQuestions = normalizeStringArray(rawSubArr);
    }
  } else if (Array.isArray(raw.legacySubQuestions)) {
    legacySubQuestions = normalizeStringArray(raw.legacySubQuestions);
  }

  const normalized: Question = {
    id,
    num,
    lectureId,
    section,
    subsection,
    page,
    type,
    repeated,
    repeatCount,
    examTag: examTag ?? null,
    context,
    stem,
    options,
    answerKey,
    modelAnswer,
    explanation,
    image,
    table,
  };

  if (incomplete !== undefined) normalized.incomplete = incomplete;
  if (subQuestions && subQuestions.length > 0) normalized.subQuestions = subQuestions;
  if (legacySubQuestions && legacySubQuestions.length > 0) {
    normalized.legacySubQuestions = legacySubQuestions;
  }
  if (sourceTags && sourceTags.length > 0) normalized.sourceTags = sourceTags;
  if (displaySource) normalized.displaySource = displaySource;
  if (legacyId) normalized.legacyId = legacyId;

  // Preserve projected leaf fields if someone passes an already-expanded leaf into normalizeQuestion
  if (typeof raw.contextImage === 'string' || raw.contextImage === null) {
    normalized.contextImage = raw.contextImage;
  }
  if (Array.isArray(raw.contextTable) || raw.contextTable === null) {
    normalized.contextTable = raw.contextTable as string[][] | null;
  }
  if (typeof raw.parentCaseId === 'string') normalized.parentCaseId = raw.parentCaseId;
  if (typeof raw.parentCaseNum === 'string' || typeof raw.parentCaseNum === 'number') {
    normalized.parentCaseNum = raw.parentCaseNum;
  }
  if (typeof raw.subQuestionLabel === 'string') {
    normalized.subQuestionLabel = raw.subQuestionLabel;
  }
  if (typeof raw.subQuestionIndex === 'number') {
    normalized.subQuestionIndex = raw.subQuestionIndex;
  }
  if (typeof raw.subQuestionTotal === 'number') {
    normalized.subQuestionTotal = raw.subQuestionTotal;
  }
  if (
    raw.originType === 'mcq' ||
    raw.originType === 'tf' ||
    raw.originType === 'written' ||
    raw.originType === 'case'
  ) {
    normalized.originType = raw.originType;
  }

  return normalized;
}

/**
 * Checks whether a question is a structured Grouped Case (`type: 'case'` with object `subQuestions`).
 * Defensively checks raw `sub_questions` in case an unnormalized fixture is passed directly to pure helpers.
 */
export function isGroupedCase(q: Pick<Question, 'type' | 'subQuestions'>): boolean {
  if (!q || q.type !== 'case') return false;
  if (Array.isArray(q.subQuestions) && q.subQuestions.length > 0) return true;
  const rawSubs = (q as { sub_questions?: unknown }).sub_questions;
  return (
    Array.isArray(rawSubs) &&
    rawSubs.length > 0 &&
    rawSubs.some(
      (item) =>
        isPlainObject(item) &&
        (typeof item.question === 'string' ||
          typeof item.stem === 'string' ||
          typeof item.id === 'string')
    )
  );
}

/**
 * Checks whether a question is a legacy `type: 'case'` record (string `sub_questions` or empty/missing).
 */
export function isLegacyCase(q: Pick<Question, 'type' | 'subQuestions'>): boolean {
  if (!q || q.type !== 'case') return false;
  return !isGroupedCase(q);
}

/**
 * Checks whether a question behaves like a written flashcard (standalone written or legacy single-answer case).
 */
export function isWrittenLikeQuestion(
  q: Pick<Question, 'type' | 'subQuestions'>
): boolean {
  return q.type === 'written' || isLegacyCase(q);
}

/**
 * Checks whether a question belongs to the "Cases" filter.
 */
export function isCaseQuestion(
  q: Pick<Question, 'type' | 'section' | 'parentCaseId' | 'originType'>
): boolean {
  if (q.type === 'case' || q.originType === 'case' || Boolean(q.parentCaseId)) {
    return true;
  }
  return normalizeSourceName(q.section) === 'Clinical Cases & GD';
}

/**
 * Returns normalized sub-questions for a grouped case (handling unnormalized `sub_questions` defensively).
 */
export function getNormalizedSubQuestions(q: Question): SubQuestion[] {
  if (Array.isArray(q.subQuestions) && q.subQuestions.length > 0) {
    return q.subQuestions;
  }
  const rawSubs = (q as { sub_questions?: unknown }).sub_questions;
  if (Array.isArray(rawSubs) && rawSubs.length > 0) {
    return normalizeQuestion(q).subQuestions || [];
  }
  return [];
}

/**
 * Returns the atomic question count contributed by a single Question entry.
 * Grouped Cases contribute `subQuestions.length`; standalone questions and legacy cases contribute 1.
 */
export function getQuestionLeafCount(q: Pick<Question, 'type' | 'subQuestions'>): number {
  if (!q || q.type !== 'case') return 1;
  if (Array.isArray(q.subQuestions) && q.subQuestions.length > 0) {
    return q.subQuestions.length;
  }
  const rawSubs = (q as { sub_questions?: unknown }).sub_questions;
  if (
    Array.isArray(rawSubs) &&
    rawSubs.length > 0 &&
    rawSubs.some(
      (item) =>
        isPlainObject(item) &&
        (typeof item.question === 'string' ||
          typeof item.stem === 'string' ||
          typeof item.id === 'string')
    )
  ) {
    return rawSubs.filter((item) => isPlainObject(item)).length;
  }
  return 1;
}

/**
 * Counts total atomic questions across a list of study items (expanding grouped cases to their sub-questions).
 */
export function countAtomicQuestions(
  questions: Pick<Question, 'type' | 'subQuestions'>[]
): number {
  let total = 0;
  for (const q of questions) {
    total += getQuestionLeafCount(q);
  }
  return total;
}

/**
 * Projects a single sub-question of a Grouped Case into a full `Question`-compatible leaf object.
 * Always preserves the parent case stem, image, and table in `context` / `contextImage` / `contextTable`
 * so no sub-question can ever appear without its clinical case context.
 */
export function subQuestionToLeaf(
  parent: Question,
  sub: SubQuestion,
  index: number,
  totalOverride?: number
): Question {
  const subsCount =
    typeof totalOverride === 'number'
      ? totalOverride
      : getNormalizedSubQuestions(parent).length || 1;
  const displaySrc = sub.displaySource ?? parent.displaySource ?? parent.examTag ?? null;
  const repeated = typeof sub.repeated === 'boolean' ? sub.repeated : parent.repeated;
  const repeatCount =
    typeof sub.repeatCount === 'number' && Number.isFinite(sub.repeatCount)
      ? sub.repeatCount
      : repeated
        ? Math.max(1, parent.repeatCount)
        : 1;

  return {
    id: sub.id,
    num: `${formatNumLocal(parent.num)} · ${sub.label}`,
    lectureId: parent.lectureId,
    section: parent.section,
    subsection: parent.subsection || `Clinical Case ${formatNumLocal(parent.num)}`,
    page: parent.page,
    type: sub.type,
    repeated,
    repeatCount,
    examTag: displaySrc,
    displaySource: displaySrc,
    sourceTags: parent.sourceTags,
    context: parent.stem,
    contextImage: parent.image ?? null,
    contextTable: parent.table ?? null,
    stem: sub.question,
    options: sub.options,
    answerKey: sub.answerKey,
    modelAnswer: sub.modelAnswer,
    explanation: sub.explanation,
    image: sub.image ?? null,
    table: sub.table ?? null,
    parentCaseId: parent.id,
    parentCaseNum: parent.num,
    subQuestionLabel: sub.label,
    subQuestionIndex: index,
    subQuestionTotal: subsCount,
    originType: 'case',
  };
}

/**
 * Expands a single Question into atomic leaf questions:
 * - Grouped Case -> array of leaf sub-questions (carrying parent stem & media as context)
 * - Legacy Case -> single leaf with `type: 'written'` and `originType: 'case'`
 * - Standalone Question -> `[q]`
 */
export function expandQuestionToLeaves(q: Question): Question[] {
  if (isGroupedCase(q)) {
    const subs = getNormalizedSubQuestions(q);
    return subs.map((sub, idx) => subQuestionToLeaf(q, sub, idx, subs.length));
  }
  if (isLegacyCase(q)) {
    const normalized = Array.isArray(q.legacySubQuestions) ? q : normalizeQuestion(q);
    return [
      {
        ...normalized,
        type: 'written',
        originType: 'case',
      },
    ];
  }
  return [q];
}

/**
 * Expands a list of Question items into flat atomic leaf questions.
 */
export function expandQuestionsToLeaves(questions: Question[]): Question[] {
  const out: Question[] = [];
  for (const q of questions) {
    const leaves = expandQuestionToLeaves(q);
    for (const leaf of leaves) {
      out.push(leaf);
    }
  }
  return out;
}

/**
 * Normalizes an entire SubjectData payload and dynamically recomputes subject-level counts
 * from the expanded atomic leaf questions.
 */
export function normalizeSubjectData(raw: SubjectData): SubjectData {
  const rawQuestions = Array.isArray(raw.questions) ? raw.questions : [];
  const questions = rawQuestions.map((q) => normalizeQuestion(q));
  const leaves = expandQuestionsToLeaves(questions);
  let mcqCount = 0;
  let writtenCount = 0;
  for (const leaf of leaves) {
    if (leaf.type === 'written') writtenCount += 1;
    else mcqCount += 1;
  }

  return {
    ...raw,
    subject: {
      ...raw.subject,
      totalLectures: raw.lectures.length,
      totalQuestions: leaves.length,
      mcqCount,
      writtenCount,
    },
    questions,
  };
}

/**
 * Computes subject question counts dynamically from loaded data when available,
 * falling back to the SubjectIndexEntry counts before a subject is lazy-loaded.
 */
export function getSubjectQuestionCounts(
  entry: SubjectIndexEntry,
  loadedData?: SubjectData
): { totalQuestions: number; mcqCount: number; writtenCount: number } {
  if (!loadedData) {
    return {
      totalQuestions: entry.totalQuestions,
      mcqCount: entry.mcqCount,
      writtenCount: entry.writtenCount,
    };
  }
  const leaves = expandQuestionsToLeaves(loadedData.questions);
  let mcqCount = 0;
  let writtenCount = 0;
  for (const leaf of leaves) {
    if (leaf.type === 'written') writtenCount += 1;
    else mcqCount += 1;
  }
  return {
    totalQuestions: leaves.length,
    mcqCount,
    writtenCount,
  };
}

/**
 * Computes live per-sub-question progress summary for a Grouped Case.
 */
export function getCaseProgress(
  q: Question,
  state: Pick<PersistedState, 'answers' | 'writtenGrades' | 'wrongBank' | 'saved' | 'customKeys'>
): { total: number; solved: number; correct: number; wrong: number; saved: number } {
  if (!isGroupedCase(q)) {
    const solved =
      isWrittenLikeQuestion(q)
        ? Boolean(state.writtenGrades[q.id])
        : Boolean(normKeyLocal(state.answers[q.id]));
    let correct = 0;
    let wrong = 0;
    if (isWrittenLikeQuestion(q)) {
      if (state.writtenGrades[q.id] === 'got_it') correct = 1;
      else if (state.writtenGrades[q.id] === 'need_review') wrong = 1;
    } else if (state.answers[q.id]) {
      const picked = normKeyLocal(state.answers[q.id]);
      const eff = normKeyLocal(state.customKeys[q.id]) || normKeyLocal(q.answerKey);
      if (picked && eff) {
        if (picked === eff) correct = 1;
        else wrong = 1;
      }
    }
    return {
      total: 1,
      solved: solved ? 1 : 0,
      correct,
      wrong,
      saved: state.saved[q.id] ? 1 : 0,
    };
  }

  const subs = getNormalizedSubQuestions(q);
  let solved = 0;
  let correct = 0;
  let wrong = 0;
  let saved = 0;

  for (const sub of subs) {
    if (state.saved[sub.id]) saved += 1;
    if (sub.type === 'written') {
      const g = state.writtenGrades[sub.id];
      if (g) {
        solved += 1;
        if (g === 'got_it') correct += 1;
        else wrong += 1;
      } else if (state.wrongBank[sub.id]) {
        wrong += 1;
      }
    } else {
      const picked = normKeyLocal(state.answers[sub.id]);
      if (picked) {
        solved += 1;
        const eff = normKeyLocal(state.customKeys[sub.id]) || normKeyLocal(sub.answerKey);
        if (eff) {
          if (picked === eff) correct += 1;
          else wrong += 1;
        } else if (state.wrongBank[sub.id]) {
          wrong += 1;
        }
      } else if (state.wrongBank[sub.id]) {
        wrong += 1;
      }
    }
  }

  return { total: subs.length, solved, correct, wrong, saved };
}

/**
 * Finds the study item index (and optional matching sub-question ID) for any deep-linked ID
 * (whether a standalone question ID, a parent case ID, or a sub-question ID).
 */
export function findStudyItemForQuestionId(
  items: Question[],
  targetId: string
): { itemIndex: number; subQuestionId: string | null } {
  for (let i = 0; i < items.length; i++) {
    const q = items[i];
    if (q.id === targetId) {
      return { itemIndex: i, subQuestionId: null };
    }
    if (isGroupedCase(q)) {
      const subs = getNormalizedSubQuestions(q);
      const matched = subs.find((s) => s.id === targetId);
      if (matched) {
        return { itemIndex: i, subQuestionId: matched.id };
      }
    }
  }
  return { itemIndex: -1, subQuestionId: null };
}

function shuffleBlocks<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Orders exam leaf questions so sub-questions sharing the same `parentCaseId`
 * ALWAYS stay contiguous and sorted by ascending `subQuestionIndex`.
 * When `shuffle` is true, blocks (case groups & standalone questions) are shuffled as intact units.
 */
export function orderExamQuestionsKeepingCasesGrouped<T extends Question>(
  questions: T[],
  shuffle: boolean,
  rng: () => number = Math.random
): T[] {
  if (questions.length <= 1) return [...questions];

  const blocks: T[][] = [];
  const blockIndexByCaseId = new Map<string, number>();

  for (const q of questions) {
    if (q.parentCaseId) {
      const existingIdx = blockIndexByCaseId.get(q.parentCaseId);
      if (existingIdx !== undefined) {
        blocks[existingIdx].push(q);
      } else {
        blockIndexByCaseId.set(q.parentCaseId, blocks.length);
        blocks.push([q]);
      }
    } else {
      blocks.push([q]);
    }
  }

  // Ensure sub-questions within every case block are ordered A, B, C...
  for (const block of blocks) {
    if (block.length > 1) {
      block.sort((a, b) => (a.subQuestionIndex ?? 0) - (b.subQuestionIndex ?? 0));
    }
  }

  const orderedBlocks = shuffle ? shuffleBlocks(blocks, rng) : blocks;
  return orderedBlocks.flat();
}

/**
 * One-time, idempotent migration of student progress from legacy parent case IDs
 * (`parent.id` or `parent.legacyId`) to all individual sub-questions of a Grouped Case.
 *
 * - Never overwrites existing progress already recorded on a sub-question.
 * - Cleans up migrated parent keys across all persisted maps to prevent double counting.
 * - Marks each migrated parent key in `state.migratedCaseParents` so future resets of a
 *   sub-question will NEVER trigger re-migration.
 * - Returns the exact original `state` reference when nothing needed migration.
 */
export function migrateLegacyCaseProgress(
  state: PersistedState,
  questions: Question[]
): PersistedState {
  const groupedCases = questions.filter((q) => isGroupedCase(q));
  if (groupedCases.length === 0) return state;

  const prevMigrated = state.migratedCaseParents || {};

  let anyMigrated = false;
  const nextMigrated: Record<string, boolean> = { ...prevMigrated };
  const nextAnswers: Record<string, string> = { ...state.answers };
  const nextWrittenGrades: Record<string, WrittenGrade> = { ...state.writtenGrades };
  const nextWrittenAnswers: Record<string, string> = { ...state.writtenAnswers };
  const nextSaved: Record<string, boolean> = { ...state.saved };
  const nextWrongBank: Record<string, boolean> = { ...state.wrongBank };
  const nextWrongMeta: Record<string, WrongQuestionMeta> = { ...(state.wrongMeta || {}) };
  const nextNotes: Record<string, string> = { ...state.notes };
  const nextCustomKeys: Record<string, string> = { ...state.customKeys };
  const nextConfidence = { ...(state.confidence || {}) };
  const nextReviewSchedule: Record<string, ReviewScheduleEntry> = {
    ...(state.reviewSchedule || {}),
  };
  let nextLastSession = state.lastSession ? { ...state.lastSession } : null;

  for (const parent of groupedCases) {
    const subs = getNormalizedSubQuestions(parent);
    if (subs.length === 0) continue;

    const candidateKeys = [parent.id];
    if (parent.legacyId && parent.legacyId !== parent.id) {
      candidateKeys.push(parent.legacyId);
    }

    for (const parentKey of candidateKeys) {
      if (nextMigrated[parentKey]) continue;

      const parentAnswer = nextAnswers[parentKey];
      const parentWrittenGrade = nextWrittenGrades[parentKey];
      const parentWrittenAnswer = nextWrittenAnswers[parentKey];
      const parentSaved = Boolean(nextSaved[parentKey]);
      const parentWrong = Boolean(nextWrongBank[parentKey]);
      const parentWrongMeta = nextWrongMeta[parentKey];
      const parentNote = nextNotes[parentKey];
      const parentCustomKey = nextCustomKeys[parentKey];
      const parentConfidence = nextConfidence[parentKey];
      const parentSchedule = nextReviewSchedule[parentKey];

      const hasAnyProgress = Boolean(
        parentAnswer ||
          parentWrittenGrade ||
          (parentWrittenAnswer && parentWrittenAnswer.trim()) ||
          parentSaved ||
          parentWrong ||
          parentWrongMeta ||
          (parentNote && parentNote.trim()) ||
          parentCustomKey ||
          parentConfidence ||
          parentSchedule
      );

      if (!hasAnyProgress) continue;

      anyMigrated = true;
      const isParentMastered =
        parentWrittenGrade === 'got_it' || Boolean(parentSchedule?.mastered);
      const isParentWrong = parentWrittenGrade === 'need_review' || parentWrong;
      const hasWrittenSubs = subs.some((s) => s.type === 'written');

      for (const sub of subs) {
        const subId = sub.id;

        if (isParentMastered) {
          if (sub.type === 'written') {
            if (!nextWrittenGrades[subId]) {
              nextWrittenGrades[subId] = 'got_it';
              delete nextWrongBank[subId];
            }
          } else {
            const effKey = normKeyLocal(sub.answerKey);
            if (!nextAnswers[subId] && effKey) {
              nextAnswers[subId] = effKey;
              delete nextWrongBank[subId];
            }
          }
          if (parentSchedule?.mastered && !nextReviewSchedule[subId]) {
            nextReviewSchedule[subId] = { ...parentSchedule };
          }
        }

        if (isParentWrong && !isParentMastered) {
          const subAlreadySolvedCorrect =
            sub.type === 'written'
              ? nextWrittenGrades[subId] === 'got_it'
              : Boolean(
                  normKeyLocal(nextAnswers[subId]) &&
                    (normKeyLocal(nextCustomKeys[subId]) || normKeyLocal(sub.answerKey)) &&
                    normKeyLocal(nextAnswers[subId]) ===
                      (normKeyLocal(nextCustomKeys[subId]) || normKeyLocal(sub.answerKey))
                );

          if (!subAlreadySolvedCorrect) {
            if (sub.type === 'written' && !nextWrittenGrades[subId]) {
              nextWrittenGrades[subId] = 'need_review';
            }
            nextWrongBank[subId] = true;
            if (parentWrongMeta && !nextWrongMeta[subId]) {
              // Omit lastWrongKey because parent was a single legacy card, not this MCQ option
              nextWrongMeta[subId] = {
                count: parentWrongMeta.count,
                lastWrongAt: parentWrongMeta.lastWrongAt,
              };
            }
          }
        }

        if (parentSaved && !nextSaved[subId]) {
          nextSaved[subId] = true;
        }

        if (parentNote && parentNote.trim() && !(nextNotes[subId] || '').trim()) {
          nextNotes[subId] = parentNote;
        }

        if (parentWrittenAnswer && parentWrittenAnswer.trim()) {
          if (sub.type === 'written') {
            if (!(nextWrittenAnswers[subId] || '').trim()) {
              nextWrittenAnswers[subId] = parentWrittenAnswer;
            }
          } else if (!hasWrittenSubs) {
            const existingNote = (nextNotes[subId] || '').trim();
            if (!existingNote) {
              nextNotes[subId] = parentWrittenAnswer;
            } else if (!existingNote.includes(parentWrittenAnswer.trim())) {
              nextNotes[subId] = `${existingNote}\n\n${parentWrittenAnswer}`;
            }
          }
        }

        if (parentConfidence && !nextConfidence[subId]) {
          nextConfidence[subId] = parentConfidence;
        }

        if (parentSchedule && !parentSchedule.mastered && !nextReviewSchedule[subId]) {
          nextReviewSchedule[subId] = { ...parentSchedule };
        }
      }

      if (nextLastSession?.questionId === parentKey) {
        nextLastSession.questionId = subs[0].id;
      }

      // Delete parent key from every map so parent + sub-questions are never double-counted
      delete nextAnswers[parentKey];
      delete nextWrittenGrades[parentKey];
      delete nextWrittenAnswers[parentKey];
      delete nextSaved[parentKey];
      delete nextWrongBank[parentKey];
      delete nextWrongMeta[parentKey];
      delete nextNotes[parentKey];
      delete nextCustomKeys[parentKey];
      delete nextConfidence[parentKey];
      delete nextReviewSchedule[parentKey];

      nextMigrated[parentKey] = true;
    }
  }

  if (!anyMigrated) return state;

  const result: PersistedState = {
    ...state,
    lastSession: nextLastSession,
    answers: nextAnswers,
    writtenGrades: nextWrittenGrades,
    writtenAnswers: nextWrittenAnswers,
    saved: nextSaved,
    wrongBank: nextWrongBank,
    wrongMeta: nextWrongMeta,
    notes: nextNotes,
    customKeys: nextCustomKeys,
    migratedCaseParents: nextMigrated,
  };

  if (Object.keys(nextConfidence).length > 0) {
    result.confidence = nextConfidence;
  } else {
    delete result.confidence;
  }

  if (Object.keys(nextReviewSchedule).length > 0) {
    result.reviewSchedule = nextReviewSchedule;
  } else {
    delete result.reviewSchedule;
  }

  return result;
}
