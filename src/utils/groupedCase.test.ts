import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyExamResultsToState,
  applyMcqAnswer,
  applyWrittenGrade,
  buildExamPool,
  computeExamPoolCounts,
  computeSubjectStats,
  countAtomicQuestions,
  countLectureProgress,
  DEFAULT_PERSISTED_STATE,
  expandQuestionsToLeaves,
  expandQuestionToLeaves,
  filterQuestions,
  findStudyItemForQuestionId,
  formatQuestionForCopy,
  getCaseProgress,
  getQuestionLeafCount,
  getSubjectQuestionCounts,
  gradeExamSession,
  isCaseQuestion,
  isGroupedCase,
  isLegacyCase,
  isWrittenLikeQuestion,
  mergePersistedStates,
  migrateLegacyCaseProgress,
  normalizeQuestion,
  normalizeSubjectData,
  orderExamQuestionsKeepingCasesGrouped,
  resetLectureProgress,
  sanitizePersistedState,
} from './qbankLogic.ts';
import {
  computeAdminOverview,
  computeSubjectAndDivisionBreakdown,
  computeTopMissedQuestions,
} from './analytics.ts';
import {
  buildReviewHubQueues,
  buildWeaknessExamQuestions,
  computeStudentProgressSummary,
  computeWeakestTopics,
} from './smartReview.ts';
import { buildHashRoute, parseHashRoute } from './routing.ts';
import {
  FIXTURE_LEGACY_STRING_CASE,
  FIXTURE_MIXED_CASE,
  FIXTURE_PITUITARY_6_MCQ_CASE,
} from '../fixtures/groupedCaseFixtures.ts';
import type {
  AnalyticsStore,
  FilterState,
  Lecture,
  PersistedState,
  Question,
  SubjectData,
  SubjectIndexEntry,
} from '../types/qbank.ts';

const EMPTY_FILTER: FilterState = {
  division: 'all',
  lectureId: 'all',
  section: 'all',
  status: 'all',
  search: '',
  shuffledIds: null,
  wrongSort: 'lecture_order',
};

const EMPTY_ANALYTICS: AnalyticsStore = {
  version: 1,
  events: [],
};

const LECTURE_PIT: Lecture = {
  id: 'im_lec_5',
  code: 'L5',
  title: 'Pituitary Disorders',
  shortTitle: 'Pituitary',
  group: 'endocrine',
  startPage: 1,
  videoUrl: null,
};

const STANDALONE_MCQ: Question = {
  id: 'im_im_lec_5_q1',
  num: 1,
  lectureId: 'im_lec_5',
  section: 'MCQ',
  page: 1,
  type: 'mcq',
  repeated: false,
  repeatCount: 1,
  context: null,
  stem: 'Standalone question about thyroid storm',
  options: [
    { key: 'a', text: 'Propranolol' },
    { key: 'b', text: 'Levothyroxine' },
  ],
  answerKey: 'a',
  modelAnswer: null,
  explanation: null,
};

const EXISTING_WRITTEN_CLINICAL_CASE: Question = {
  id: 'im_im_lec_5_q23_e2dd8b62',
  num: 23,
  lectureId: 'im_lec_5',
  section: 'Clinical Cases',
  page: 12,
  type: 'written',
  repeated: false,
  repeatCount: 1,
  examTag: 'GD',
  context: null,
  stem: 'Existing written clinical case stored as type=written',
  options: [],
  answerKey: null,
  modelAnswer: 'Acromegaly diagnosis and IGF-1 initial test.',
  explanation: null,
};

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function makeSubjectEntry(overrides?: Partial<SubjectIndexEntry>): SubjectIndexEntry {
  return {
    id: 'internal_medicine',
    code: 'IM',
    name: 'Internal Medicine',
    subtitle: 'Internal Med',
    file: 'data/internal_medicine.json',
    totalLectures: 1,
    totalQuestions: 0,
    mcqCount: 0,
    writtenCount: 0,
    ...overrides,
  };
}

function makeFixtureSubjectData(rawQuestions: unknown[]): SubjectData {
  return normalizeSubjectData({
    subject: {
      id: 'internal_medicine',
      code: 'IM',
      name: 'Internal Medicine',
      subtitle: 'Internal Med',
      totalLectures: 1,
      totalQuestions: 0,
      mcqCount: 0,
      writtenCount: 0,
      divisions: ['endocrine'],
    },
    lectures: [LECTURE_PIT],
    questions: rawQuestions as Question[],
  });
}

describe('Grouped Case schema normalization & inheritance', () => {
  it('normalizes snake_case 6-MCQ case with 3 and 4 options accurately', () => {
    const q = normalizeQuestion(FIXTURE_PITUITARY_6_MCQ_CASE);
    assert.equal(isGroupedCase(q), true);
    assert.equal(isLegacyCase(q), false);
    assert.equal(isWrittenLikeQuestion(q), false);
    assert.equal(isCaseQuestion(q), true);
    assert.equal(q.num, 24);
    assert.equal(q.displaySource, 'GD');
    assert.deepEqual(q.sourceTags, ['Midterm GD', 'Endo & Rheum Collective']);
    assert.equal(q.subQuestions?.length, 6);
    assert.deepEqual(
      q.subQuestions?.map((s) => s.label),
      ['A', 'B', 'C', 'D', 'E', 'F']
    );
    assert.equal(q.subQuestions?.[0].options.length, 4);
    assert.equal(q.subQuestions?.[2].options.length, 3);
    assert.equal(q.subQuestions?.[3].options.length, 3);
    assert.equal(q.subQuestions?.[0].answerKey, 'A');
    assert.match(q.subQuestions?.[0].explanation || '', /IGF-1/);
  });

  it('normalizes camelCase grouped case and supports 5 options, inheritance, overrides, and images', () => {
    const mixed = normalizeQuestion(FIXTURE_MIXED_CASE);
    assert.equal(isGroupedCase(mixed), true);
    assert.equal(mixed.repeated, true);
    assert.ok(mixed.image && mixed.image.startsWith('data:image/svg+xml'));

    const leaves = expandQuestionToLeaves(mixed);
    assert.equal(leaves.length, 4);

    // Sub A: 5-option MCQ inherits GD & repeated=true & parent image
    assert.equal(leaves[0].options.length, 5);
    assert.equal(leaves[0].displaySource, 'GD');
    assert.equal(leaves[0].repeated, true);
    assert.equal(leaves[0].contextImage, mixed.image);
    assert.equal(leaves[0].image, null);
    assert.equal(leaves[0].context, mixed.stem);

    // Sub B: written overrides display_source and repeated=false
    assert.equal(leaves[1].type, 'written');
    assert.equal(leaves[1].displaySource, 'Final 62');
    assert.equal(leaves[1].repeated, false);
    assert.ok((leaves[1].modelAnswer || '').includes('stalk'));

    // Sub C: MCQ carries sub-question image AND parent contextImage
    assert.equal(leaves[2].type, 'mcq');
    assert.ok(leaves[2].image && leaves[2].image.startsWith('data:image/svg+xml'));
    assert.equal(leaves[2].contextImage, mixed.image);
    assert.equal(leaves[2].displaySource, 'GD');
    assert.equal(leaves[2].repeated, true);

    // CamelCase check
    const camel = normalizeQuestion({
      id: 'camel-case-1',
      type: 'case',
      section: 'case',
      lectureId: 'im_lec_5',
      num: 10,
      stem: 'CamelCase parent stem',
      displaySource: 'Midterm',
      repeated: true,
      subQuestions: [
        {
          id: 'camel-case-1-a',
          type: 'mcq',
          question: 'Pick one',
          options: [
            { key: 'A', text: 'One' },
            { key: 'B', text: 'Two' },
            { key: 'C', text: 'Three' },
          ],
          answerKey: 'C',
          explanation: 'Three is correct',
        },
      ],
    });
    assert.equal(isGroupedCase(camel), true);
    assert.equal(camel.subQuestions?.[0].answerKey, 'C');
    assert.equal(camel.subQuestions?.[0].displaySource, 'Midterm');
    assert.equal(camel.subQuestions?.[0].repeated, true);
  });
});

describe('Legacy case compatibility fallback', () => {
  it('treats legacy type="case" with string sub_questions as a single written flashcard', () => {
    const legacy = normalizeQuestion(FIXTURE_LEGACY_STRING_CASE);
    assert.equal(isGroupedCase(legacy), false);
    assert.equal(isLegacyCase(legacy), true);
    assert.equal(isWrittenLikeQuestion(legacy), true);
    assert.equal(isCaseQuestion(legacy), true);
    assert.equal(legacy.legacySubQuestions?.length, 3);
    assert.equal(getQuestionLeafCount(legacy), 1);

    const leaves = expandQuestionToLeaves(legacy);
    assert.equal(leaves.length, 1);
    assert.equal(leaves[0].type, 'written');
    assert.equal(leaves[0].originType, 'case');
    assert.equal(leaves[0].modelAnswer, FIXTURE_LEGACY_STRING_CASE.model_answer);
  });

  it('handles type="case" with missing or empty sub_questions safely', () => {
    const empty = normalizeQuestion({
      id: 'legacy-empty-1',
      type: 'case',
      section: 'case',
      lectureId: 'im_lec_5',
      number: 99,
      stem: 'No sub questions provided',
      model_answer: 'Single answer text',
    });
    assert.equal(isGroupedCase(empty), false);
    assert.equal(isLegacyCase(empty), true);
    assert.equal(getQuestionLeafCount(empty), 1);
    assert.equal(expandQuestionToLeaves(empty).length, 1);
  });

  it('keeps existing type="written" Clinical Cases working unchanged', () => {
    const q = normalizeQuestion(EXISTING_WRITTEN_CLINICAL_CASE);
    assert.equal(isGroupedCase(q), false);
    assert.equal(isLegacyCase(q), false);
    assert.equal(isWrittenLikeQuestion(q), true);
    assert.equal(isCaseQuestion(q), true);
    assert.equal(getQuestionLeafCount(q), 1);
  });
});

describe('Dynamic counts, progress, analytics & reset', () => {
  it('counts sub-questions individually across lecture/subject/site totals and deduplicates parent image counts', () => {
    const data = makeFixtureSubjectData([
      STANDALONE_MCQ,
      EXISTING_WRITTEN_CLINICAL_CASE,
      FIXTURE_PITUITARY_6_MCQ_CASE,
      FIXTURE_MIXED_CASE,
      FIXTURE_LEGACY_STRING_CASE,
    ]);
    // Atomic leaves: 1 (standalone MCQ) + 1 (existing written case) + 6 + 4 + 1 = 13
    assert.equal(data.questions.length, 5);
    assert.equal(countAtomicQuestions(data.questions), 13);
    assert.equal(data.subject.totalQuestions, 13);
    // MCQ leaves: 1 + 6 + 2 = 9; Written leaves: 1 + 2 + 1 = 4
    assert.equal(data.subject.mcqCount, 9);
    assert.equal(data.subject.writtenCount, 4);

    const entry = makeSubjectEntry({ totalQuestions: 5, mcqCount: 2, writtenCount: 3 });
    const dynamicCounts = getSubjectQuestionCounts(entry, data);
    assert.deepEqual(dynamicCounts, { totalQuestions: 13, mcqCount: 9, writtenCount: 4 });

    let state: PersistedState = { ...DEFAULT_PERSISTED_STATE };
    const leaves = expandQuestionsToLeaves(data.questions);
    const subA = leaves.find((l) => l.id === 'q-fixture-pituitary-23-a')!;
    const subB = leaves.find((l) => l.id === 'q-fixture-pituitary-23-b')!;
    const mixedW = leaves.find((l) => l.id === 'q-fixture-mixed-25-b')!;
    state = applyMcqAnswer(state, subA, 'a').state; // correct
    state = applyMcqAnswer(state, subB, 'a').state; // wrong
    state = applyWrittenGrade(state, mixedW.id, 'got_it'); // correct
    state = { ...state, saved: { [subA.id]: true } };

    assert.equal(countLectureProgress(data.questions, 'im_lec_5', state), 3);
    const subjStats = computeSubjectStats(data.questions, state);
    assert.equal(subjStats.total, 13);
    assert.equal(subjStats.solved, 3);
    assert.equal(subjStats.wrong, 1);
    assert.equal(subjStats.saved, 1);

    const sixCase = data.questions.find((q) => q.id === 'q-fixture-pituitary-23')!;
    const cp = getCaseProgress(sixCase, state);
    assert.deepEqual(cp, { total: 6, solved: 2, correct: 1, wrong: 1, saved: 1 });

    // Smart Review summary & weakest topics
    const progressSummary = computeStudentProgressSummary([entry], { internal_medicine: data }, state);
    assert.equal(progressSummary.totalQuestions, 13);
    assert.equal(progressSummary.totalSolved, 3);
    assert.equal(progressSummary.overallAccuracy, 67);

    const weakest = computeWeakestTopics([entry], { internal_medicine: data }, state);
    assert.equal(weakest.length, 1);
    assert.equal(weakest[0].wrong, 1);
    assert.equal(weakest[0].attempted, 3);

    // Admin overview counts sub-questions individually and counts parent case image ONCE
    const overview = computeAdminOverview([entry], { internal_medicine: data }, state, EMPTY_ANALYTICS, []);
    assert.equal(overview.totalQuestions, 13);
    assert.equal(overview.mcqCount, 9);
    assert.equal(overview.writtenCount, 4);
    // 1 parent image on FIXTURE_MIXED_CASE + 1 sub-question image on sub C = 2 (NOT 4 + 1 = 5)
    assert.equal(overview.embeddedImagesCount, 2);

    const breakdown = computeSubjectAndDivisionBreakdown([entry], { internal_medicine: data }, state, EMPTY_ANALYTICS);
    assert.equal(breakdown[0].totalQuestions, 13);
    assert.equal(breakdown[0].attempts, 3);
    assert.equal(breakdown[0].imagesCount, 2);
    assert.equal(breakdown[0].divisions.length, 0);

    // Multi-division breakdown counts atomic leaves & deduplicates parent image per division
    const twoDivData = normalizeSubjectData({
      ...data,
      subject: {
        ...data.subject,
        divisions: ['endocrine', 'cardiology'],
      },
      lectures: [
        LECTURE_PIT,
        { id: 'im_lec_6', code: 'L6', title: 'Heart Failure', shortTitle: 'HF', group: 'cardiology', startPage: 20, videoUrl: null },
      ],
      questions: [
        ...data.questions,
        { ...STANDALONE_MCQ, id: 'im_lec_6_q1', lectureId: 'im_lec_6' },
      ],
    });
    const twoDivBreakdown = computeSubjectAndDivisionBreakdown(
      [entry],
      { internal_medicine: twoDivData },
      state,
      EMPTY_ANALYTICS
    );
    const endoDiv = twoDivBreakdown[0].divisions.find((d) => d.group === 'endocrine');
    const cardioDiv = twoDivBreakdown[0].divisions.find((d) => d.group === 'cardiology');
    assert.equal(endoDiv?.totalQuestions, 13);
    assert.equal(endoDiv?.imagesCount, 2);
    assert.equal(cardioDiv?.totalQuestions, 1);

    const missed = computeTopMissedQuestions([entry], { internal_medicine: data }, state, EMPTY_ANALYTICS);
    assert.equal(missed.length, 1);
    assert.equal(missed[0].questionId, 'q-fixture-pituitary-23-b');

    // Reset clears sub-question answers/grades while keeping saved/wrongBank
    const afterReset = resetLectureProgress(state, data.questions, 'im_lec_5');
    assert.equal(countLectureProgress(data.questions, 'im_lec_5', afterReset), 0);
    assert.equal(afterReset.saved[subA.id], true);
    assert.equal(afterReset.wrongBank[subB.id], true);
  });
});

describe('Filtering & Search across grouped and legacy cases', () => {
  it('filters cases, mcq (preserving labels), written (preserving labels), wrong/saved/notes/repeated, and searches stem/sub/options', () => {
    const data = makeFixtureSubjectData([
      STANDALONE_MCQ,
      EXISTING_WRITTEN_CLINICAL_CASE,
      FIXTURE_PITUITARY_6_MCQ_CASE,
      FIXTURE_MIXED_CASE,
      FIXTURE_LEGACY_STRING_CASE,
    ]);

    const state: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      wrongBank: { 'q-fixture-mixed-25-c': true },
      saved: { 'q-fixture-mixed-25-d': true },
      notes: { 'q-fixture-pituitary-23-e': 'Check colonoscopy interval' },
      answers: { 'q-fixture-pituitary-23-a': 'a' },
    };

    const casesOnly = filterQuestions(data.questions, { ...EMPTY_FILTER, status: 'cases' }, state);
    assert.equal(casesOnly.length, 4);
    assert.equal(casesOnly.some((q) => q.id === STANDALONE_MCQ.id), false);

    const mcqOnly = filterQuestions(data.questions, { ...EMPTY_FILTER, status: 'mcq' }, state);
    const mixedMcq = mcqOnly.find((q) => q.id === 'q-fixture-mixed-25');
    assert.ok(mixedMcq);
    assert.deepEqual(
      mixedMcq.subQuestions?.map((s) => s.label),
      ['A', 'C']
    );

    const writtenOnly = filterQuestions(data.questions, { ...EMPTY_FILTER, status: 'written' }, state);
    const mixedWritten = writtenOnly.find((q) => q.id === 'q-fixture-mixed-25');
    assert.ok(mixedWritten);
    assert.deepEqual(
      mixedWritten.subQuestions?.map((s) => s.label),
      ['B', 'D']
    );
    assert.ok(writtenOnly.some((q) => q.id === FIXTURE_LEGACY_STRING_CASE.id));
    assert.ok(writtenOnly.some((q) => q.id === EXISTING_WRITTEN_CLINICAL_CASE.id));

    const wrongOnly = filterQuestions(data.questions, { ...EMPTY_FILTER, status: 'wrong' }, state);
    assert.equal(wrongOnly.length, 1);
    assert.deepEqual(wrongOnly[0].subQuestions?.map((s) => s.label), ['C']);

    const savedOnly = filterQuestions(data.questions, { ...EMPTY_FILTER, status: 'saved' }, state);
    assert.equal(savedOnly.length, 1);
    assert.deepEqual(savedOnly[0].subQuestions?.map((s) => s.label), ['D']);

    const repeatedOnly = filterQuestions(data.questions, { ...EMPTY_FILTER, status: 'repeated' }, state);
    assert.equal(repeatedOnly.length, 1);
    assert.deepEqual(repeatedOnly[0].subQuestions?.map((s) => s.label), ['A', 'C', 'D']);

    const notesOnly = filterQuestions(data.questions, { ...EMPTY_FILTER, status: 'notes' }, state);
    assert.equal(notesOnly.length, 1);
    assert.deepEqual(notesOnly[0].subQuestions?.map((s) => s.label), ['E']);

    const unanswered = filterQuestions(data.questions, { ...EMPTY_FILTER, status: 'unanswered' }, state);
    const pitUnans = unanswered.find((q) => q.id === 'q-fixture-pituitary-23');
    assert.equal(pitUnans?.subQuestions?.length, 5);

    // Search parent stem
    const byParent = filterQuestions(data.questions, { ...EMPTY_FILTER, search: 'pansystolic murmur' }, state);
    assert.equal(byParent.length, 1);
    assert.equal(byParent[0].id, 'q-fixture-pituitary-23');

    // Search sub-question stem
    const bySub = filterQuestions(data.questions, { ...EMPTY_FILTER, search: 'carpal tunnel syndrome' }, state);
    assert.equal(bySub.length, 1);
    assert.deepEqual(bySub[0].subQuestions?.map((s) => s.label), ['D']);

    // Search option text
    const byOption = filterQuestions(data.questions, { ...EMPTY_FILTER, search: 'pegvisomant' }, state);
    assert.equal(byOption.length, 1);
    assert.deepEqual(byOption[0].subQuestions?.map((s) => s.label), ['D']);

    const byMcqOpt = filterQuestions(data.questions, { ...EMPTY_FILTER, search: 'meyer loop' }, state);
    assert.equal(byMcqOpt.length, 1);
    assert.deepEqual(byMcqOpt[0].subQuestions?.map((s) => s.label), ['A']);

    // Search legacy string sub_questions
    const byLegacySub = filterQuestions(data.questions, { ...EMPTY_FILTER, search: 'important etiologies' }, state);
    assert.equal(byLegacySub.length, 1);
    assert.equal(byLegacySub[0].id, FIXTURE_LEGACY_STRING_CASE.id);
  });
});

describe('Wrong Bank, Review Hub & copy formatting', () => {
  it('enters only the wrong sub-question into Wrong Bank / Review Hub with full parent context and image', () => {
    const data = makeFixtureSubjectData([FIXTURE_MIXED_CASE]);
    const entry = makeSubjectEntry();
    const leaves = expandQuestionsToLeaves(data.questions);
    const subC = leaves.find((l) => l.id === 'q-fixture-mixed-25-c')!;

    const state = applyMcqAnswer(DEFAULT_PERSISTED_STATE, subC, 'd').state;
    assert.deepEqual(Object.keys(state.wrongBank), ['q-fixture-mixed-25-c']);

    const queues = buildReviewHubQueues([entry], { internal_medicine: data }, state);
    assert.equal(queues.wrongItems.length, 1);
    assert.equal(queues.wrongItems[0].id, 'q-fixture-mixed-25-c');
    assert.equal(queues.wrongItems[0].context, FIXTURE_MIXED_CASE.stem);
    assert.equal(queues.wrongItems[0].contextImage, FIXTURE_MIXED_CASE.image);
    assert.ok(queues.wrongItems[0].image?.startsWith('data:image/svg+xml'));

    const copied = formatQuestionForCopy(data.questions[0], true, {}, {});
    assert.ok(copied.includes('A. '));
    assert.ok(copied.includes('Model Answer:'));
  });
});

describe('Exam Mode grouping, ordering & independent grading', () => {
  it('expands grouped cases, respects includeWritten and cap, keeps same-case subs contiguous and ordered when shuffled', () => {
    const data = makeFixtureSubjectData([
      STANDALONE_MCQ,
      FIXTURE_PITUITARY_6_MCQ_CASE,
      FIXTURE_MIXED_CASE,
      FIXTURE_LEGACY_STRING_CASE,
    ]);

    const countsAll = computeExamPoolCounts(
      data.questions,
      { lectureIds: ['im_lec_5'], section: 'all', includeWritten: true },
      DEFAULT_PERSISTED_STATE
    );
    assert.equal(countsAll.all, 12);

    const countsMcqOnly = computeExamPoolCounts(
      data.questions,
      { lectureIds: ['im_lec_5'], section: 'all', includeWritten: false },
      DEFAULT_PERSISTED_STATE
    );
    assert.equal(countsMcqOnly.all, 9);

    const mcqPool = buildExamPool(
      data.questions,
      {
        lectureIds: ['im_lec_5'],
        section: 'all',
        includeWritten: false,
        questionCount: 'all',
        timed: false,
        durationMinutes: 15,
        shuffle: true,
      },
      DEFAULT_PERSISTED_STATE,
      makeSeededRng(42)
    );
    assert.equal(mcqPool.length, 9);
    assert.equal(mcqPool.every((q) => q.type !== 'written'), true);

    // Check contiguity and ascending order across 5 different seeds
    for (let seed = 1; seed <= 5; seed++) {
      const pool = buildExamPool(
        data.questions,
        {
          lectureIds: ['im_lec_5'],
          section: 'all',
          includeWritten: true,
          questionCount: 'all',
          timed: true,
          durationMinutes: 20,
          shuffle: true,
        },
        DEFAULT_PERSISTED_STATE,
        makeSeededRng(seed * 97)
      );
      const seenFinished = new Set<string>();
      let prevCaseId: string | null = null;
      let prevSubIdx = -1;
      for (const item of pool) {
        const cid = item.parentCaseId || null;
        if (cid) {
          if (cid === prevCaseId) {
            assert.ok((item.subQuestionIndex ?? 0) > prevSubIdx);
          } else {
            assert.equal(seenFinished.has(cid), false, `Case ${cid} was split on seed ${seed}`);
            if (prevCaseId) seenFinished.add(prevCaseId);
          }
          prevSubIdx = item.subQuestionIndex ?? 0;
        } else {
          if (prevCaseId) seenFinished.add(prevCaseId);
          prevSubIdx = -1;
        }
        prevCaseId = cid;
      }
    }

    // Cap respected
    const capped = buildExamPool(
      data.questions,
      {
        lectureIds: ['im_lec_5'],
        section: 'all',
        includeWritten: true,
        questionCount: 4,
        timed: false,
        durationMinutes: 10,
        shuffle: false,
      },
      DEFAULT_PERSISTED_STATE
    );
    assert.equal(capped.length, 4);

    // orderExamQuestionsKeepingCasesGrouped groups scattered subs back together in A,B,C order
    const leaves = expandQuestionsToLeaves(data.questions);
    const scattered = [
      leaves.find((l) => l.id === 'q-fixture-mixed-25-d')!,
      STANDALONE_MCQ,
      leaves.find((l) => l.id === 'q-fixture-mixed-25-a')!,
      leaves.find((l) => l.id === 'q-fixture-mixed-25-c')!,
    ];
    const regrouped = orderExamQuestionsKeepingCasesGrouped(scattered, false);
    assert.deepEqual(
      regrouped.map((q) => q.id),
      ['q-fixture-mixed-25-a', 'q-fixture-mixed-25-c', 'q-fixture-mixed-25-d', STANDALONE_MCQ.id]
    );

    // Per-sub independent grading
    const examQs = expandQuestionsToLeaves([data.questions[2]]); // mixed case (4 subs)
    const summary = gradeExamSession(
      'internal_medicine',
      'Internal Medicine',
      examQs,
      [LECTURE_PIT],
      { 'q-fixture-mixed-25-a': 'b', 'q-fixture-mixed-25-c': 'd' },
      { 'q-fixture-mixed-25-b': 'got_it' },
      {},
      120
    );
    assert.equal(summary.total, 4);
    assert.equal(summary.correct, 2);
    assert.equal(summary.wrong, 1);
    assert.equal(summary.skipped, 1);
    assert.deepEqual(summary.wrongQuestionIds, ['q-fixture-mixed-25-c']);
    assert.deepEqual(summary.skippedQuestionIds, ['q-fixture-mixed-25-d']);

    const synced = applyExamResultsToState(
      DEFAULT_PERSISTED_STATE,
      examQs,
      { 'q-fixture-mixed-25-a': 'b', 'q-fixture-mixed-25-c': 'd' },
      { 'q-fixture-mixed-25-b': 'got_it' },
      summary.wrongQuestionIds
    );
    assert.deepEqual(Object.keys(synced.wrongBank), ['q-fixture-mixed-25-c']);

    // Weakness exam preserves grouping
    const entry = makeSubjectEntry();
    const weakState: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      wrongBank: {
        'q-fixture-mixed-25-c': true,
        'q-fixture-mixed-25-a': true,
      },
      answers: {
        'q-fixture-mixed-25-c': 'd',
        'q-fixture-mixed-25-a': 'e',
      },
    };
    const weakPool = buildWeaknessExamQuestions([entry], { internal_medicine: data }, weakState, 10);
    const mixedIdx = weakPool
      .map((q, i) => (q.parentCaseId === 'q-fixture-mixed-25' ? i : -1))
      .filter((i) => i >= 0);
    assert.ok(mixedIdx.length >= 2);
    for (let i = 1; i < mixedIdx.length; i++) {
      assert.equal(mixedIdx[i], mixedIdx[i - 1] + 1);
    }
  });
});

describe('Deep linking to grouped case sub-questions', () => {
  it('round-trips ?sub= and resolves bare /q/<subId> and parent IDs', () => {
    const hashWithSub = buildHashRoute({
      view: 'question',
      subjectId: 'internal_medicine',
      lectureId: 'im_lec_5',
      questionId: 'q-fixture-pituitary-23',
      subQuestionId: 'q-fixture-pituitary-23-d',
    });
    assert.equal(
      hashWithSub,
      '#/s/internal_medicine/l/im_lec_5/q/q-fixture-pituitary-23?sub=q-fixture-pituitary-23-d'
    );
    const parsed = parseHashRoute(hashWithSub);
    assert.equal(parsed.view, 'question');
    if (parsed.view === 'question') {
      assert.equal(parsed.questionId, 'q-fixture-pituitary-23');
      assert.equal(parsed.subQuestionId, 'q-fixture-pituitary-23-d');
    }

    const items = [
      normalizeQuestion(STANDALONE_MCQ),
      normalizeQuestion(FIXTURE_PITUITARY_6_MCQ_CASE),
    ];
    assert.deepEqual(findStudyItemForQuestionId(items, STANDALONE_MCQ.id), {
      itemIndex: 0,
      subQuestionId: null,
    });
    assert.deepEqual(findStudyItemForQuestionId(items, 'q-fixture-pituitary-23'), {
      itemIndex: 1,
      subQuestionId: null,
    });
    assert.deepEqual(findStudyItemForQuestionId(items, 'q-fixture-pituitary-23-d'), {
      itemIndex: 1,
      subQuestionId: 'q-fixture-pituitary-23-d',
    });
  });
});

describe('Legacy parent case progress migration', () => {
  it('migrates got_it, saved, notes, writtenAnswers, confidence, reviewSchedule, and lastSession cleanly without overwriting or double-counting', () => {
    const mixed = normalizeQuestion({
      ...FIXTURE_MIXED_CASE,
      legacyId: 'im_im_lec_5_q25_old',
    });
    const oldState: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      lastSession: {
        subjectId: 'internal_medicine',
        lectureId: 'im_lec_5',
        questionId: 'im_im_lec_5_q25_old',
        mode: 'study',
        timestamp: 1000,
      },
      answers: { 'q-fixture-mixed-25-a': 'e' }, // existing sub progress must NOT be overwritten
      writtenGrades: { 'im_im_lec_5_q25_old': 'got_it' },
      writtenAnswers: { 'im_im_lec_5_q25_old': 'Old draft answer' },
      saved: { 'im_im_lec_5_q25_old': true },
      notes: { 'im_im_lec_5_q25_old': 'Legacy pearl' },
      confidence: { 'im_im_lec_5_q25_old': 'sure' },
      reviewSchedule: {
        'im_im_lec_5_q25_old': {
          dueAt: 5000,
          intervalDays: 7,
          reason: 'review',
          sureStreak: 2,
          updatedAt: 4000,
          mastered: true,
        },
      },
    };

    const migrated = migrateLegacyCaseProgress(oldState, [mixed]);

    // Existing sub A answer kept
    assert.equal(migrated.answers['q-fixture-mixed-25-a'], 'e');
    // Unanswered MCQ sub C received its correct answerKey
    assert.equal(migrated.answers['q-fixture-mixed-25-c'], 'a');
    // Written subs received got_it and writtenAnswers
    assert.equal(migrated.writtenGrades['q-fixture-mixed-25-b'], 'got_it');
    assert.equal(migrated.writtenGrades['q-fixture-mixed-25-d'], 'got_it');
    assert.equal(migrated.writtenAnswers['q-fixture-mixed-25-b'], 'Old draft answer');
    assert.equal(migrated.writtenAnswers['q-fixture-mixed-25-d'], 'Old draft answer');

    // Saved, notes, confidence, schedule copied to all 4 subs
    for (const subId of ['q-fixture-mixed-25-a', 'q-fixture-mixed-25-b', 'q-fixture-mixed-25-c', 'q-fixture-mixed-25-d']) {
      assert.equal(migrated.saved[subId], true);
      assert.equal(migrated.notes[subId], 'Legacy pearl');
      assert.equal(migrated.confidence?.[subId], 'sure');
      assert.equal(migrated.reviewSchedule?.[subId]?.mastered, true);
    }

    // Parent key deleted from all maps & marked migrated & lastSession updated
    assert.equal(migrated.writtenGrades['im_im_lec_5_q25_old'], undefined);
    assert.equal(migrated.writtenAnswers['im_im_lec_5_q25_old'], undefined);
    assert.equal(migrated.saved['im_im_lec_5_q25_old'], undefined);
    assert.equal(migrated.notes['im_im_lec_5_q25_old'], undefined);
    assert.equal(migrated.confidence?.['im_im_lec_5_q25_old'], undefined);
    assert.equal(migrated.reviewSchedule?.['im_im_lec_5_q25_old'], undefined);
    assert.equal(migrated.migratedCaseParents?.['im_im_lec_5_q25_old'], true);
    assert.equal(migrated.lastSession?.questionId, 'q-fixture-mixed-25-a');

    // Idempotent: re-running returns the exact same reference
    assert.equal(migrateLegacyCaseProgress(migrated, [mixed]), migrated);

    // Even if a student resets sub C and parent key reappears, migration flag blocks re-migration
    const resetSub: PersistedState = {
      ...migrated,
      answers: { ...migrated.answers },
      writtenGrades: { ...migrated.writtenGrades, 'im_im_lec_5_q25_old': 'got_it' },
    };
    delete resetSub.answers['q-fixture-mixed-25-c'];
    const afterReRun = migrateLegacyCaseProgress(resetSub, [mixed]);
    assert.equal(afterReRun.answers['q-fixture-mixed-25-c'], undefined);
    assert.equal(afterReRun, resetSub);
  });

  it('migrates need_review / wrongBank without inventing fake MCQ answers, and copies writtenAnswers to notes for all-MCQ cases', () => {
    const allMcq = normalizeQuestion(FIXTURE_PITUITARY_6_MCQ_CASE);
    const oldState: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      writtenGrades: { 'q-fixture-pituitary-23': 'need_review' },
      writtenAnswers: { 'q-fixture-pituitary-23': 'My recall summary' },
      wrongBank: { 'q-fixture-pituitary-23': true },
      wrongMeta: {
        'q-fixture-pituitary-23': { count: 2, lastWrongAt: 12345, lastWrongKey: 'z' },
      },
    };

    const migrated = migrateLegacyCaseProgress(oldState, [allMcq]);
    for (const sub of allMcq.subQuestions!) {
      assert.equal(migrated.answers[sub.id], undefined);
      assert.equal(migrated.wrongBank[sub.id], true);
      assert.equal(migrated.wrongMeta?.[sub.id]?.count, 2);
      assert.equal(migrated.wrongMeta?.[sub.id]?.lastWrongKey, undefined);
      assert.equal(migrated.notes[sub.id], 'My recall summary');
    }
    assert.equal(migrated.wrongBank['q-fixture-pituitary-23'], undefined);
    assert.equal(migrated.writtenGrades['q-fixture-pituitary-23'], undefined);
    assert.equal(migrated.migratedCaseParents?.['q-fixture-pituitary-23'], true);
  });

  it('preserves migratedCaseParents and "cases" status filter across sanitize & merge', () => {
    const raw = {
      ...DEFAULT_PERSISTED_STATE,
      migratedCaseParents: { 'q-old-1': true },
      lastSession: {
        subjectId: 'internal_medicine',
        lectureId: 'im_lec_5',
        mode: 'study',
        timestamp: 2000,
        filters: { status: 'cases' },
      },
    };
    const sanitized = sanitizePersistedState(raw);
    assert.ok(sanitized);
    assert.deepEqual(sanitized.migratedCaseParents, { 'q-old-1': true });
    assert.equal(sanitized.lastSession?.filters?.status, 'cases');

    const merged = mergePersistedStates(
      { ...DEFAULT_PERSISTED_STATE, migratedCaseParents: { 'q-old-a': true } },
      sanitized
    );
    assert.deepEqual(merged.migratedCaseParents, { 'q-old-a': true, 'q-old-1': true });
  });
});
