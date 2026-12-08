import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExamPool,
  computeSubjectStats,
  computeSubjectStatsByPrefix,
  DEFAULT_PERSISTED_STATE,
  evaluateMcqAnswer,
  filterQuestions,
  formatQuestionForCopy,
  formatTimer,
  formatTopicForCopy,
  getEffectiveAnswerKey,
  getUniqueSections,
  gradeExamSession,
  paginateItems,
  sanitizePersistedState,
} from './qbankLogic.ts';
import type { FilterState, Lecture, PersistedState, Question } from '../types/qbank.ts';

const sampleLectures: Lecture[] = [
  {
    id: 'lec_1',
    group: 'lectures',
    code: 'L1',
    title: 'Lecture 1 — Principles',
    shortTitle: 'Principles',
    startPage: 2,
    videoUrl: null,
  },
  {
    id: 'lec_2',
    group: 'quizzes',
    code: 'Q1',
    title: 'Quiz 1 — Acute Care',
    shortTitle: 'Acute Care',
    startPage: 14,
    videoUrl: null,
  },
];

const sampleQuestions: Question[] = [
  {
    id: 'fm_q_1',
    num: 'Q1',
    lectureId: 'lec_1',
    section: 'Quizzes',
    page: 2,
    type: 'mcq',
    repeated: true,
    repeatCount: 3,
    context: null,
    stem: 'What is the core pillar of family medicine?',
    options: [
      { key: 'a', text: 'Continuity of care' },
      { key: 'b', text: 'Tertiary surgery' },
    ],
    answerKey: 'a',
    modelAnswer: null,
    explanation: 'Continuity of care is foundational.',
  },
  {
    id: 'fm_q_2',
    num: 'Q2',
    lectureId: 'lec_1',
    section: 'Formatives',
    page: 5,
    type: 'written',
    repeated: false,
    repeatCount: 1,
    context: 'Case: 45-year-old male with chronic hypertension.',
    stem: 'Outline three principles of preventive counseling.',
    options: [],
    answerKey: null,
    modelAnswer: null,
    explanation: null,
  },
  {
    id: 'fm_q_3',
    num: 'Q3',
    lectureId: 'lec_2',
    section: 'Previous Exams',
    page: 14,
    type: 'tf',
    repeated: false,
    repeatCount: 1,
    context: null,
    stem: 'Screening is secondary prevention.',
    options: [
      { key: 'a', text: 'True' },
      { key: 'b', text: 'False' },
    ],
    answerKey: 'A',
    modelAnswer: null,
    explanation: null,
  },
  {
    id: 'fm_q_4',
    num: 'Q4',
    lectureId: 'lec_2',
    section: 'Quizzes',
    page: 16,
    type: 'mcq',
    repeated: false,
    repeatCount: 1,
    context: null,
    stem: 'Unkeyed clinical vignette question.',
    options: [
      { key: 'a', text: 'Option Alpha' },
      { key: 'b', text: 'Option Beta' },
    ],
    answerKey: null,
    modelAnswer: null,
    explanation: null,
  },
];

describe('Clinical Box QBank pure logic', () => {
  it('resolves effective answer keys with case normalization and custom overrides', () => {
    assert.equal(getEffectiveAnswerKey(sampleQuestions[2], {}), 'a');
    assert.equal(getEffectiveAnswerKey(sampleQuestions[3], {}), null);
    assert.equal(getEffectiveAnswerKey(sampleQuestions[3], { fm_q_4: 'B' }), 'b');
    assert.equal(getEffectiveAnswerKey(sampleQuestions[0], { fm_q_1: 'b' }), 'b');
  });

  it('evaluates MCQ and T/F answers accurately', () => {
    assert.equal(evaluateMcqAnswer(sampleQuestions[0], 'A', {}), true);
    assert.equal(evaluateMcqAnswer(sampleQuestions[0], 'b', {}), false);
    assert.equal(evaluateMcqAnswer(sampleQuestions[3], 'a', {}), null);
    assert.equal(evaluateMcqAnswer(sampleQuestions[3], 'b', { fm_q_4: 'b' }), true);
    assert.equal(evaluateMcqAnswer(sampleQuestions[1], 'a', {}), null);
  });

  it('filters questions by lecture, section, status, page search, and notes', () => {
    const state: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      answers: { fm_q_1: 'b' },
      writtenGrades: { fm_q_2: 'got_it' },
      wrongBank: { fm_q_1: true },
      saved: { fm_q_2: true },
      notes: { fm_q_3: 'Remember USPSTF' },
      writtenAnswers: { fm_q_2: 'Lifestyle, screening, adherence' },
    };

    const baseFilter: FilterState = {
      lectureId: 'all',
      section: 'all',
      status: 'all',
      search: '',
      shuffledIds: null,
    };

    assert.equal(filterQuestions(sampleQuestions, baseFilter, state).length, 4);
    assert.equal(filterQuestions(sampleQuestions, { ...baseFilter, status: 'written' }, state).length, 1);
    assert.equal(filterQuestions(sampleQuestions, { ...baseFilter, status: 'mcq' }, state).length, 3);
    assert.equal(filterQuestions(sampleQuestions, { ...baseFilter, status: 'repeated' }, state).length, 1);
    assert.equal(filterQuestions(sampleQuestions, { ...baseFilter, status: 'wrong' }, state).length, 1);
    assert.equal(filterQuestions(sampleQuestions, { ...baseFilter, status: 'saved' }, state).length, 1);
    assert.equal(filterQuestions(sampleQuestions, { ...baseFilter, status: 'unanswered' }, state).length, 2);
    assert.equal(filterQuestions(sampleQuestions, { ...baseFilter, status: 'notes' }, state).length, 1);
    assert.equal(filterQuestions(sampleQuestions, { ...baseFilter, search: 'p.14' }, state)[0]?.id, 'fm_q_3');
    assert.equal(filterQuestions(sampleQuestions, { ...baseFilter, search: 'uspstf' }, state)[0]?.id, 'fm_q_3');
    assert.equal(filterQuestions(sampleQuestions, { ...baseFilter, search: 'hypertension' }, state)[0]?.id, 'fm_q_2');
  });

  it('paginates large banks safely for 25, 50, and All', () => {
    const items = Array.from({ length: 120 }, (_, i) => i + 1);
    const p1 = paginateItems(items, 1, 25);
    assert.equal(p1.totalPages, 5);
    assert.equal(p1.items.length, 25);
    assert.equal(p1.startIndex, 1);
    assert.equal(p1.endIndex, 25);

    const pLast = paginateItems(items, 99, 50);
    assert.equal(pLast.page, 3);
    assert.equal(pLast.items.length, 20);
    assert.equal(pLast.startIndex, 101);
    assert.equal(pLast.endIndex, 120);

    const pAll = paginateItems(items, 2, 'all');
    assert.equal(pAll.page, 1);
    assert.equal(pAll.items.length, 120);
  });

  it('formats questions and topics for copy with and without answers', () => {
    const noAns = formatQuestionForCopy(sampleQuestions[0], false, {}, {});
    assert.ok(noAns.includes('Continuity of care'));
    assert.ok(!noAns.includes('Answer:'));

    const withAns = formatQuestionForCopy(sampleQuestions[0], true, {}, {});
    assert.ok(withAns.includes('Answer: A — Continuity of care'));
    assert.ok(withAns.includes('Explanation: Continuity of care is foundational.'));

    const writtenWithUserAns = formatQuestionForCopy(sampleQuestions[1], true, {}, { fm_q_2: 'My model points' });
    assert.ok(writtenWithUserAns.includes('Model Answer: My model points'));

    const topicText = formatTopicForCopy('L1 Principles', [sampleQuestions[0], sampleQuestions[1]], true, {}, {});
    assert.ok(topicText.includes('Clinical Box QBank — L1 Principles (2 Qs)'));
  });

  it('builds exam pools and grades exam sessions with lecture breakdown', () => {
    const pool = buildExamPool(
      sampleQuestions,
      {
        lectureIds: ['lec_1', 'lec_2'],
        questionCount: 'all',
        section: 'all',
        includeWritten: true,
        timed: true,
        durationMinutes: 10,
      },
      () => 0.5
    );
    assert.equal(pool.length, 4);

    const summary = gradeExamSession(
      'family_medicine',
      'Family Medicine',
      sampleQuestions,
      sampleLectures,
      { fm_q_1: 'a', fm_q_3: 'b' },
      { fm_q_2: 'got_it' },
      {},
      125
    );
    assert.equal(summary.correct, 2);
    assert.equal(summary.wrong, 1);
    assert.equal(summary.skipped, 1);
    assert.deepEqual(summary.wrongQuestionIds, ['fm_q_3']);
    assert.equal(summary.accuracy, 50);
    assert.equal(summary.breakdown.length, 2);
    assert.equal(formatTimer(125), '02:05');
    assert.equal(formatTimer(3665), '1:01:05');
  });

  it('computes subject stats and extracts unique sections', () => {
    assert.deepEqual(getUniqueSections(sampleQuestions), ['Quizzes', 'Formatives', 'Previous Exams']);
    const stats = computeSubjectStats(sampleQuestions, {
      answers: { fm_q_1: 'a' },
      writtenGrades: { fm_q_2: 'need_review' },
      wrongBank: { fm_q_2: true },
      saved: { fm_q_1: true, fm_q_3: true },
    });
    assert.deepEqual(stats, { solved: 2, wrong: 1, saved: 2, total: 4, pct: 50 });

    const prefixStats = computeSubjectStatsByPrefix('family_medicine', 4, {
      answers: { fm_q_1: 'a', psy_q_1: 'b' },
      writtenGrades: { fm_q_2: 'got_it' },
      wrongBank: { fm_q_3: true, psy_q_2: true },
      saved: { fm_q_1: true },
    });
    assert.deepEqual(prefixStats, { solved: 2, wrong: 1, saved: 1, total: 4, pct: 50 });
  });

  it('sanitizes imported JSON backups safely', () => {
    assert.equal(sanitizePersistedState(null), null);
    const cleaned = sanitizePersistedState({
      theme: 'dark',
      answers: { fm_q_1: 'a', bad: 123 },
      writtenGrades: { fm_q_2: 'got_it', bad: 'invalid' },
      saved: { fm_q_1: true, fm_q_2: false },
      wrongBank: { fm_q_3: true },
      notes: { fm_q_1: 'Note' },
      customKeys: { fm_q_4: 'b' },
    });
    assert.ok(cleaned);
    assert.equal(cleaned.theme, 'dark');
    assert.deepEqual(cleaned.answers, { fm_q_1: 'a' });
    assert.deepEqual(cleaned.writtenGrades, { fm_q_2: 'got_it' });
    assert.deepEqual(cleaned.saved, { fm_q_1: true });
    assert.deepEqual(cleaned.customKeys, { fm_q_4: 'b' });
  });
});
