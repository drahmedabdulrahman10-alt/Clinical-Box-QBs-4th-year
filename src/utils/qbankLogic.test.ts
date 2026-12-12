import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMcqAnswer,
  applyWrittenGrade,
  buildExamPool,
  cleanLectureNoteText,
  computeSubjectStats,
  computeSubjectStatsByPrefix,
  countLectureProgress,
  DEFAULT_PERSISTED_STATE,
  evaluateMcqAnswer,
  filterQuestions,
  formatQuestionForCopy,
  formatQuestionNum,
  formatTimer,
  formatTopicForCopy,
  getEffectiveAnswerKey,
  getLectureDivisions,
  getUniqueSections,
  gradeExamSession,
  mergePersistedStates,
  paginateItems,
  resetLectureProgress,
  resolveValidLastSession,
  sanitizePersistedState,
  summarizeBackupCounts,
  validateImportedBackup,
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
      division: 'all',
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

  it('sanitizes imported JSON backups safely and rejects foreign JSON schemas', () => {
    assert.equal(sanitizePersistedState(null), null);
    assert.equal(sanitizePersistedState([]), null);
    assert.equal(validateImportedBackup([]), null);
    assert.equal(validateImportedBackup({}), null);
    assert.equal(validateImportedBackup({ brand: 'Clinical Box', subjects: [] }), null);
    assert.equal(validateImportedBackup({ subject: {}, lectures: [], questions: [] }), null);
    assert.equal(
      validateImportedBackup({ exportedAt: '2026-12-10T00:00:00Z', overview: { totalSubjects: 6 } }),
      null
    );

    const cleaned = validateImportedBackup({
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

    const current: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      theme: 'light',
      answers: { im_q_1: 'c' },
      saved: { im_q_1: true },
      wrongBank: { fm_q_2: true },
      notes: { im_q_1: 'Keep local note' },
    };
    const merged = mergePersistedStates(current, cleaned);
    assert.equal(merged.theme, 'light');
    assert.deepEqual(merged.answers, { im_q_1: 'c', fm_q_1: 'a' });
    assert.deepEqual(merged.saved, { im_q_1: true, fm_q_1: true });
    // fm_q_2 was marked got_it in imported backup, so it is cleared from wrongBank
    assert.deepEqual(merged.wrongBank, { fm_q_3: true });
    assert.deepEqual(merged.notes, { im_q_1: 'Keep local note', fm_q_1: 'Note' });
    assert.deepEqual(summarizeBackupCounts(merged), {
      solvedCount: 3,
      savedCount: 2,
      wrongCount: 1,
      notesCount: 2,
    });
  });

  it('groups custom divisions, formats numeric question numbers, filters by division, and excludes incomplete MCQs from exams', () => {
    const imLectures: Lecture[] = [
      { id: 'im_1', group: 'Endocrine & Rheumatology', code: 'L1', title: 'DM', shortTitle: 'DM', startPage: 1, videoUrl: null },
      { id: 'im_2', group: 'GIT', code: 'GIT-1', title: 'GERD', shortTitle: 'GERD', startPage: 20, videoUrl: null },
      { id: 'im_3', group: 'Tropical Medicine', code: 'TROP-1', title: 'Fever', shortTitle: 'Fever', startPage: 40, videoUrl: null },
    ];
    const imQuestions: Question[] = [
      {
        id: 'im_q_1',
        num: 'Q1',
        lectureId: 'im_1',
        section: 'Previous exams',
        page: 1,
        type: 'mcq',
        repeated: false,
        repeatCount: 1,
        examTag: 'Mid 61',
        context: null,
        stem: 'Thyroid storm case',
        options: [{ key: 'a', text: 'PTU' }, { key: 'b', text: 'Levothyroxine' }],
        answerKey: 'a',
        modelAnswer: null,
        explanation: null,
      },
      {
        id: 'im_q_2',
        num: 2,
        lectureId: 'im_2',
        section: 'GIT MCQ',
        page: 21,
        type: 'mcq',
        repeated: false,
        repeatCount: 1,
        context: null,
        stem: 'Barrett esophagus metaplasia',
        options: [{ key: 'a', text: 'Columnar' }, { key: 'b', text: 'Squamous' }],
        answerKey: 'a',
        modelAnswer: null,
        explanation: null,
      },
      {
        id: 'im_q_3',
        num: 3,
        lectureId: 'im_3',
        section: 'Tropical',
        page: 41,
        type: 'mcq',
        repeated: false,
        repeatCount: 1,
        incomplete: true,
        context: null,
        stem: 'Incomplete source question',
        options: [],
        answerKey: null,
        modelAnswer: null,
        explanation: null,
      },
    ];

    assert.equal(formatQuestionNum('Q12'), 'Q12');
    assert.equal(formatQuestionNum(5), 'Q5');
    assert.equal(formatQuestionNum('42'), 'Q42');
    assert.equal(cleanLectureNoteText('(cid:127) Item A\r\n(cid:127) Item B'), '• Item A\n• Item B');

    const divs = getLectureDivisions(imLectures, imQuestions, ['Endocrine & Rheumatology', 'GIT', 'Tropical Medicine']);
    assert.equal(divs.length, 3);
    assert.equal(divs[0].label, 'Endocrine & Rheumatology');
    assert.equal(divs[1].questionCount, 1);

    const gitOnly = filterQuestions(
      imQuestions,
      { division: 'GIT', lectureId: 'all', section: 'all', status: 'all', search: '', shuffledIds: null },
      DEFAULT_PERSISTED_STATE,
      imLectures
    );
    assert.deepEqual(gitOnly.map((q) => q.id), ['im_q_2']);

    // Search works safely on numeric num and examTag
    const byNum = filterQuestions(
      imQuestions,
      { division: 'all', lectureId: 'all', section: 'all', status: 'all', search: 'q2', shuffledIds: null },
      DEFAULT_PERSISTED_STATE,
      imLectures
    );
    assert.deepEqual(byNum.map((q) => q.id), ['im_q_2']);

    const byTag = filterQuestions(
      imQuestions,
      { division: 'all', lectureId: 'all', section: 'all', status: 'all', search: 'mid 61', shuffledIds: null },
      DEFAULT_PERSISTED_STATE,
      imLectures
    );
    assert.deepEqual(byTag.map((q) => q.id), ['im_q_1']);

    // Incomplete MCQ with no options excluded from exam pool
    const examPool = buildExamPool(
      imQuestions,
      { lectureIds: ['im_1', 'im_2', 'im_3'], questionCount: 'all', section: 'all', includeWritten: false, timed: false, durationMinutes: 10 },
      () => 0.5
    );
    assert.equal(examPool.length, 2);
    assert.ok(!examPool.some((q) => q.id === 'im_q_3'));

    // Internal Medicine prefix mapping
    const imStats = computeSubjectStatsByPrefix('internal_medicine', 1639, {
      answers: { im_q_1: 'a', fm_q_1: 'b' },
      writtenGrades: { im_q_9: 'got_it' },
      wrongBank: { im_q_2: true },
      saved: { im_q_1: true },
    });
    assert.equal(imStats.solved, 2);
    assert.equal(imStats.wrong, 1);
    assert.equal(imStats.saved, 1);

    // Pediatrics prefix mapping
    const pedsStats = computeSubjectStatsByPrefix('pediatrics', 581, {
      answers: { peds_q_1: 'c', im_q_1: 'a' },
      writtenGrades: { peds_q_22: 'got_it' },
      wrongBank: { peds_q_2: true },
      saved: { peds_q_3: true, peds_q_4: true },
    });
    assert.equal(pedsStats.solved, 2);
    assert.equal(pedsStats.wrong, 1);
    assert.equal(pedsStats.saved, 2);

    // OB/GYN prefix mapping, divisions, and EMQ copy formatting
    const obgStats = computeSubjectStatsByPrefix('obgyn', 1353, {
      answers: { obg_q_1: 'a', obg_q_8: 'b', peds_q_1: 'c' },
      writtenGrades: { obg_q_932: 'got_it' },
      wrongBank: { obg_q_8: true },
      saved: { obg_q_1: true, obg_q_932: true },
    });
    assert.equal(obgStats.solved, 3);
    assert.equal(obgStats.wrong, 1);
    assert.equal(obgStats.saved, 2);

    const obgLectures: Lecture[] = [
      { id: 'obg_obs_8', group: 'Obstetrics', code: 'OBS 8', title: 'Hypertensive Complications', shortTitle: 'Hypertensive Complications', startPage: 1, videoUrl: null },
      { id: 'obg_gyn_1', group: 'Gynecology', code: 'GYN 1', title: 'Pelvic Anatomy', shortTitle: 'Pelvic Anatomy', startPage: 1, videoUrl: null },
    ];
    const obgQuestions: Question[] = [
      {
        id: 'obg_q_500',
        num: 'EMQ 3.1',
        lectureId: 'obg_obs_8',
        section: "Professor's Bank",
        subsection: 'Theme 3: Antihypertensive Drug Therapy',
        examTag: 'EMQ',
        page: 12,
        type: 'mcq',
        repeated: false,
        repeatCount: 1,
        context: 'Instruction: For each clinical scenario, choose the most appropriate drug.',
        stem: 'Severe pre-eclampsia with acute severe hypertension.',
        options: [{ key: 'a', text: 'Labetalol' }, { key: 'b', text: 'ACE inhibitor' }],
        answerKey: 'a',
        modelAnswer: null,
        explanation: null,
      },
      {
        id: 'obg_q_984',
        num: 'Q13',
        lectureId: 'obg_gyn_1',
        section: 'MCQ',
        page: 5,
        type: 'mcq',
        repeated: false,
        repeatCount: 1,
        context: null,
        stem: 'Identify the uterine support ligament.',
        options: [{ key: 'a', text: 'Cardinal ligament' }, { key: 'b', text: 'Round ligament' }],
        answerKey: 'a',
        modelAnswer: null,
        explanation: null,
      },
    ];
    const obgDivs = getLectureDivisions(obgLectures, obgQuestions, ['Obstetrics', 'Gynecology']);
    assert.deepEqual(obgDivs.map((d) => [d.label, d.questionCount]), [
      ['Obstetrics', 1],
      ['Gynecology', 1],
    ]);
    const gynOnly = filterQuestions(
      obgQuestions,
      { division: 'Gynecology', lectureId: 'all', section: 'all', status: 'all', search: '', shuffledIds: null },
      DEFAULT_PERSISTED_STATE,
      obgLectures
    );
    assert.deepEqual(gynOnly.map((q) => q.id), ['obg_q_984']);

    const copiedEmq = formatQuestionForCopy(obgQuestions[0], true, {}, {});
    assert.ok(copiedEmq.includes('Theme 3: Antihypertensive Drug Therapy'));
    assert.ok(copiedEmq.includes('Instruction: For each clinical scenario'));
    assert.ok(copiedEmq.includes('EMQ'));

    // Anesthesia prefix mapping
    const anesStats = computeSubjectStatsByPrefix('anesthesia', 331, {
      answers: { anes_q_10: 'b', obg_q_1: 'a' },
      writtenGrades: { anes_q_1: 'got_it' },
      wrongBank: { anes_q_11: true },
      saved: { anes_q_1: true, anes_q_10: true },
    });
    assert.equal(anesStats.solved, 2);
    assert.equal(anesStats.wrong, 1);
    assert.equal(anesStats.saved, 2);
  });

  it('resolves valid lastSession strictly without falling back to the first subject', () => {
    const subjects = [
      {
        id: 'family_medicine',
        code: 'FM',
        name: 'Family Medicine',
        subtitle: 'FM',
        file: 'data/family_medicine.json',
        totalLectures: 16,
        totalQuestions: 346,
        mcqCount: 290,
        writtenCount: 56,
      },
      {
        id: 'internal_medicine',
        code: 'IM',
        name: 'Internal Medicine',
        subtitle: 'IM',
        file: 'data/internal_medicine.json',
        totalLectures: 55,
        totalQuestions: 1639,
        mcqCount: 1368,
        writtenCount: 271,
      },
    ];

    assert.equal(resolveValidLastSession(null, subjects), null);
    assert.equal(
      resolveValidLastSession(
        { subjectId: 'deleted_subject', lectureId: null, mode: 'study', timestamp: 123 },
        subjects
      ),
      null
    );

    const valid = resolveValidLastSession(
      { subjectId: 'internal_medicine', lectureId: 'im_lec_2', mode: 'exam', timestamp: 999 },
      subjects
    );
    assert.ok(valid);
    assert.equal(valid.subject.id, 'internal_medicine');
    assert.equal(valid.session.lectureId, 'im_lec_2');
    assert.equal(valid.session.mode, 'exam');

    const freshSanitized = sanitizePersistedState({});
    assert.ok(freshSanitized);
    assert.equal(freshSanitized.lastSession, null);

    const savedSanitized = sanitizePersistedState({
      lastSession: { subjectId: 'internal_medicine', lectureId: 'im_lec_2', mode: 'exam', timestamp: 1700000000000 },
    });
    assert.ok(savedSanitized);
    assert.deepEqual(savedSanitized.lastSession, {
      subjectId: 'internal_medicine',
      lectureId: 'im_lec_2',
      mode: 'exam',
      timestamp: 1700000000000,
    });
  });

  it('resetLectureProgress clears only target lecture answers & written mastery while preserving Wrong Bank, Saved, Notes, and other lectures/subjects', () => {
    const initialState: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      theme: 'dark',
      lastSubjectId: 'family_medicine',
      lastLectureId: 'lec_1',
      lastSession: {
        subjectId: 'family_medicine',
        lectureId: 'lec_1',
        mode: 'study',
        timestamp: 1700000000000,
      },
      // lec_1: fm_q_1 (mcq), fm_q_2 (written); lec_2: fm_q_3 (tf); other subject: psy_q_1
      answers: { fm_q_1: 'b', fm_q_3: 'a', psy_q_1: 'c' },
      writtenGrades: { fm_q_2: 'got_it', psy_q_2: 'need_review' },
      writtenAnswers: { fm_q_2: 'My custom written model answer' },
      wrongBank: { fm_q_1: true, fm_q_3: true, psy_q_2: true },
      saved: { fm_q_1: true, fm_q_2: true, fm_q_3: true },
      notes: { fm_q_1: 'High yield principle', fm_q_2: 'Remember 3 pillars', fm_q_3: 'Secondary prev' },
      customKeys: { fm_q_1: 'a', fm_q_4: 'b' },
    };

    assert.equal(countLectureProgress(sampleQuestions, 'lec_1', initialState), 2);
    assert.equal(countLectureProgress(sampleQuestions, 'lec_2', initialState), 1);

    const afterReset = resetLectureProgress(initialState, sampleQuestions, 'lec_1');

    // Target lecture (lec_1) MCQ answers & Written grades are cleared
    assert.equal(afterReset.answers.fm_q_1, undefined);
    assert.equal(afterReset.writtenGrades.fm_q_2, undefined);
    assert.equal(countLectureProgress(sampleQuestions, 'lec_1', afterReset), 0);

    // Other lecture (lec_2) and other subject (psy) answers & written grades remain untouched
    assert.deepEqual(afterReset.answers, { fm_q_3: 'a', psy_q_1: 'c' });
    assert.deepEqual(afterReset.writtenGrades, { psy_q_2: 'need_review' });
    assert.equal(countLectureProgress(sampleQuestions, 'lec_2', afterReset), 1);

    // Wrong Bank, Saved, Notes, custom writtenAnswers, customKeys, and session metadata remain untouched
    assert.deepEqual(afterReset.wrongBank, initialState.wrongBank);
    assert.deepEqual(afterReset.saved, initialState.saved);
    assert.deepEqual(afterReset.notes, initialState.notes);
    assert.deepEqual(afterReset.writtenAnswers, initialState.writtenAnswers);
    assert.deepEqual(afterReset.customKeys, initialState.customKeys);
    assert.deepEqual(afterReset.lastSession, initialState.lastSession);
    assert.equal(afterReset.theme, 'dark');

    // Subject stats reflect the reset immediately (solved drops from 3 to 1; wrong & saved stay unchanged)
    const statsAfter = computeSubjectStats(sampleQuestions, afterReset);
    assert.deepEqual(statsAfter, { solved: 1, wrong: 2, saved: 3, total: 4, pct: 25 });

    // No-op when resetting a lecture with no recorded progress
    assert.equal(resetLectureProgress(afterReset, sampleQuestions, 'lec_1'), afterReset);
    assert.equal(resetLectureProgress(afterReset, sampleQuestions, 'nonexistent_lec'), afterReset);
  });

  it('synchronizes Wrong Bank transitions accurately when re-solving questions after resetting a lecture', () => {
    const mcqCorrectInitially = sampleQuestions[0]; // fm_q_1, lec_1, answerKey 'a'
    const writtenQ = sampleQuestions[1]; // fm_q_2, lec_1, written
    const tfWrongInitially = sampleQuestions[2]; // fm_q_3, lec_2, answerKey 'A'

    // Start with fm_q_1 answered correctly (not in wrongBank), fm_q_2 marked need_review (in wrongBank),
    // and fm_q_3 answered wrong (in wrongBank).
    let state: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      answers: { fm_q_1: 'a', fm_q_3: 'b' },
      writtenGrades: { fm_q_2: 'need_review' },
      wrongBank: { fm_q_2: true, fm_q_3: true },
    };

    // Reset both lectures — Wrong Bank entries must stay intact
    state = resetLectureProgress(state, sampleQuestions, 'lec_1');
    state = resetLectureProgress(state, sampleQuestions, 'lec_2');
    assert.deepEqual(state.answers, {});
    assert.deepEqual(state.writtenGrades, {});
    assert.deepEqual(state.wrongBank, { fm_q_2: true, fm_q_3: true });

    // Case (b): Previously in Wrong Bank -> answered WRONG again -> kept in Wrong Bank as-is (no duplicates)
    const wrongAgain = applyMcqAnswer(state, tfWrongInitially, 'b');
    assert.equal(wrongAgain.isCorrect, false);
    state = wrongAgain.state;
    assert.equal(state.wrongBank.fm_q_3, true);
    assert.deepEqual(Object.keys(state.wrongBank).sort(), ['fm_q_2', 'fm_q_3']);

    // Same for written flashcard: previously in Wrong Bank -> graded need_review again -> kept without duplicates
    state = applyWrittenGrade(state, writtenQ.id, 'need_review');
    assert.equal(state.wrongBank.fm_q_2, true);
    assert.deepEqual(Object.keys(state.wrongBank).sort(), ['fm_q_2', 'fm_q_3']);

    // Case (a): Previously in Wrong Bank -> answered CORRECTLY now -> automatically removed from Wrong Bank
    const fixedMcq = applyMcqAnswer(state, tfWrongInitially, 'a');
    assert.equal(fixedMcq.isCorrect, true);
    state = fixedMcq.state;
    assert.equal(state.wrongBank.fm_q_3, undefined);
    assert.deepEqual(Object.keys(state.wrongBank), ['fm_q_2']);

    // Same for written flashcard: previously in Wrong Bank -> graded got_it -> automatically removed
    state = applyWrittenGrade(state, writtenQ.id, 'got_it');
    assert.equal(state.wrongBank.fm_q_2, undefined);
    assert.deepEqual(state.wrongBank, {});

    // Case (c): Previously answered correctly (not in Wrong Bank) -> answered WRONG now -> added to Wrong Bank
    const nowWrong = applyMcqAnswer(state, mcqCorrectInitially, 'b');
    assert.equal(nowWrong.isCorrect, false);
    state = nowWrong.state;
    assert.equal(state.wrongBank.fm_q_1, true);
    assert.deepEqual(state.wrongBank, { fm_q_1: true });

    // Same for written flashcard: previously mastered (not in Wrong Bank) -> reset -> graded need_review -> added
    state = resetLectureProgress(state, sampleQuestions, 'lec_1');
    state = applyWrittenGrade(state, writtenQ.id, 'need_review');
    assert.deepEqual(state.wrongBank, { fm_q_1: true, fm_q_2: true });
  });
});
