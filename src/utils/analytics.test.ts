import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  AdminReport,
  AnalyticsStore,
  PersistedState,
  SubjectData,
  SubjectIndexEntry,
} from '../types/qbank.ts';
import { DEFAULT_PERSISTED_STATE } from './qbankLogic.ts';
import {
  buildAdminReportCsv,
  buildQuestionReferenceText,
  buildWeb3FormsPayload,
  computeAdminOverview,
  computeDailyActivity,
  computeMostStudiedRanking,
  computeSubjectAndDivisionBreakdown,
  computeTopMissedQuestions,
  escapeCsvCell,
  toLocalDateKey,
  verifyAdminPasscode,
} from './analytics.ts';

const MOCK_INDEX: SubjectIndexEntry[] = [
  {
    id: 'internal_medicine',
    code: 'IM',
    name: 'Internal Medicine',
    subtitle: 'Endocrine, GIT & Tropical',
    divisions: ['Endocrine & Rheumatology', 'GIT', 'Tropical Medicine'],
    file: 'internal_medicine.json',
    totalLectures: 3,
    totalQuestions: 4,
    mcqCount: 3,
    writtenCount: 1,
  },
  {
    id: 'obgyn',
    code: 'OBG',
    name: 'Obstetrics & Gynecology',
    subtitle: 'OB & GYN',
    divisions: ['Obstetrics', 'Gynecology'],
    file: 'obgyn.json',
    totalLectures: 2,
    totalQuestions: 2,
    mcqCount: 1,
    writtenCount: 1,
  },
];

const MOCK_LOADED: Record<string, SubjectData> = {
  internal_medicine: {
    subject: {
      id: 'internal_medicine',
      code: 'IM',
      name: 'Internal Medicine',
      subtitle: 'Endocrine, GIT & Tropical',
      divisions: ['Endocrine & Rheumatology', 'GIT', 'Tropical Medicine'],
      totalLectures: 3,
      totalQuestions: 4,
      mcqCount: 3,
      writtenCount: 1,
    },
    lectures: [
      { id: 'im_l1', group: 'Endocrine & Rheumatology', code: 'L1', title: 'Diabetes', shortTitle: 'Diabetes', startPage: 1, videoUrl: null },
      { id: 'im_l2', group: 'GIT', code: 'L2', title: 'Liver', shortTitle: 'Liver', startPage: 10, videoUrl: null },
      { id: 'im_l3', group: 'Tropical Medicine', code: 'L3', title: 'Malaria', shortTitle: 'Malaria', startPage: 20, videoUrl: null },
    ],
    questions: [
      {
        id: 'im_q1',
        num: 1,
        lectureId: 'im_l1',
        section: 'MCQ',
        page: 1,
        type: 'mcq',
        repeated: true,
        repeatCount: 3,
        context: null,
        stem: 'First-line drug for T2DM?',
        options: [{ key: 'a', text: 'Metformin' }, { key: 'b', text: 'Insulin' }],
        answerKey: 'a',
        modelAnswer: null,
        explanation: null,
        image: 'data:image/png;base64,AAA',
      },
      {
        id: 'im_q2',
        num: 2,
        lectureId: 'im_l2',
        section: 'MCQ',
        page: 10,
        type: 'mcq',
        repeated: false,
        repeatCount: 0,
        context: null,
        stem: 'Cause of spider angioma?',
        options: [{ key: 'a', text: 'Estrogen' }, { key: 'b', text: 'Cortisol' }],
        answerKey: 'a',
        modelAnswer: null,
        explanation: null,
      },
      {
        id: 'im_q3',
        num: 3,
        lectureId: 'im_l3',
        section: 'MCQ',
        page: 20,
        type: 'mcq',
        repeated: true,
        repeatCount: 2,
        context: null,
        stem: 'Severe malaria drug of choice?',
        options: [{ key: 'a', text: 'IV Artesunate' }, { key: 'b', text: 'Chloroquine' }],
        answerKey: 'a',
        modelAnswer: null,
        explanation: null,
      },
      {
        id: 'im_w1',
        num: 'W1',
        lectureId: 'im_l1',
        section: 'Written',
        page: 5,
        type: 'written',
        repeated: false,
        repeatCount: 0,
        context: null,
        stem: 'Enumerate complications of DKA',
        options: [],
        answerKey: null,
        modelAnswer: 'Cerebral edema\nHypokalemia',
        explanation: null,
      },
    ],
  },
  obgyn: {
    subject: {
      id: 'obgyn',
      code: 'OBG',
      name: 'Obstetrics & Gynecology',
      subtitle: 'OB & GYN',
      divisions: ['Obstetrics', 'Gynecology'],
      totalLectures: 2,
      totalQuestions: 2,
      mcqCount: 1,
      writtenCount: 1,
    },
    lectures: [
      { id: 'ob_l1', group: 'Obstetrics', code: 'OB1', title: 'Preeclampsia', shortTitle: 'Preeclampsia', startPage: 1, videoUrl: null },
      { id: 'ob_l2', group: 'Gynecology', code: 'GYN1', title: 'PCOS', shortTitle: 'PCOS', startPage: 15, videoUrl: null },
    ],
    questions: [
      {
        id: 'ob_q1',
        num: 1,
        lectureId: 'ob_l1',
        section: 'MCQ',
        page: 1,
        type: 'mcq',
        repeated: false,
        repeatCount: 0,
        context: null,
        stem: 'Drug of choice for eclampsia seizures?',
        options: [{ key: 'a', text: 'MgSO4' }, { key: 'b', text: 'Phenytoin' }],
        answerKey: 'a',
        modelAnswer: null,
        explanation: null,
        image: 'data:image/jpeg;base64,BBB',
      },
      {
        id: 'ob_w1',
        num: 'W1',
        lectureId: 'ob_l2',
        section: 'Written',
        page: 16,
        type: 'written',
        repeated: true,
        repeatCount: 2,
        context: null,
        stem: 'Rotterdam criteria for PCOS',
        options: [],
        answerKey: null,
        modelAnswer: '2 of 3 criteria',
        explanation: null,
      },
    ],
  },
};

test('verifyAdminPasscode accepts CB2026 (case-insensitive & Arabic numerals) and rejects wrong values', () => {
  assert.equal(verifyAdminPasscode('CB2026'), true);
  assert.equal(verifyAdminPasscode('cb2026'), true);
  assert.equal(verifyAdminPasscode('  Cb٢٠٢٦  '), true);
  assert.equal(verifyAdminPasscode('MySecret99', 'MySecret99'), true);
  assert.equal(verifyAdminPasscode('mysecret99', 'MySecret99'), true);
  assert.equal(verifyAdminPasscode('wrong'), false);
  assert.equal(verifyAdminPasscode(''), false);
});

test('buildQuestionReferenceText & buildWeb3FormsPayload format clean report payload', () => {
  const ref = buildQuestionReferenceText({
    subjectId: 'internal_medicine',
    subjectCode: 'IM',
    subjectName: 'Internal Medicine',
    lectureId: 'im_l1',
    lectureCode: 'L1',
    lectureTitle: 'Diabetes',
    questionId: 'im_q1',
    questionNum: 'Q1',
    stemPreview: 'First-line drug for T2DM?',
  });
  assert.match(ref, /Internal Medicine \(IM\)/);
  assert.match(ref, /L1 — Diabetes/);
  assert.match(ref, /ID: im_q1/);

  const payload = buildWeb3FormsPayload({
    studentName: '',
    category: 'Report Error in Question',
    questionRefText: ref,
    message: 'Option B typo',
  });
  assert.equal(payload.from_name, 'Clinical Box Student');
  assert.equal(payload.subject, '[Clinical Box QBank] Report Error in Question');
  assert.match(payload.message, /Option B typo/);
  assert.equal(payload.botcheck, '');
  assert.ok(payload.access_key.length > 10);
});

test('computeAdminOverview counts repeated, embedded images, MCQ/written, sessions, and accuracy', () => {
  const persisted: PersistedState = {
    ...DEFAULT_PERSISTED_STATE,
    answers: { im_q2: 'b' }, // wrong (not in analytics events -> should be counted once)
    writtenGrades: { ob_w1: 'got_it' }, // correct (not in analytics events -> counted once)
  };

  const now = Date.now();
  const analytics: AnalyticsStore = {
    version: 1,
    events: [
      { id: 'e1', type: 'session_started', timestamp: now, dateKey: toLocalDateKey(now), sessionId: 's1', subjectId: 'internal_medicine' },
      { id: 'e2', type: 'question_answered', timestamp: now, dateKey: toLocalDateKey(now), sessionId: 's1', subjectId: 'internal_medicine', lectureId: 'im_l1', questionId: 'im_q1', isCorrect: true },
      { id: 'e3', type: 'question_answered', timestamp: now, dateKey: toLocalDateKey(now), sessionId: 's1', subjectId: 'internal_medicine', lectureId: 'im_l3', questionId: 'im_q3', isCorrect: false },
    ],
  };

  const reports: AdminReport[] = [
    {
      id: 'r1',
      createdAt: now,
      studentName: 'Ahmed',
      category: 'Report Error in Question',
      questionRefText: 'IM Q1',
      message: 'Check key',
      status: 'open',
      deliveryStatus: 'sent',
    },
  ];

  const overview = computeAdminOverview(MOCK_INDEX, MOCK_LOADED, persisted, analytics, reports);
  assert.equal(overview.totalSubjects, 2);
  assert.equal(overview.totalLectures, 5);
  assert.equal(overview.totalQuestions, 6);
  assert.equal(overview.mcqCount, 4);
  assert.equal(overview.writtenCount, 2);
  assert.equal(overview.repeatedCount, 3);
  assert.equal(overview.embeddedImagesCount, 2);
  assert.equal(overview.activeSessions, 1);
  // 4 total attempts: im_q1 (T), im_q3 (F), im_q2 (F), ob_w1 (T) => 2/4 = 50%
  assert.equal(overview.totalAttempts, 4);
  assert.equal(overview.correctAttempts, 2);
  assert.equal(overview.overallAccuracy, 50);
  assert.equal(overview.openReportsCount, 1);
});

test('computeSubjectAndDivisionBreakdown expands IM 3 divisions and OB/GYN 2 divisions', () => {
  const analytics: AnalyticsStore = { version: 1, events: [] };
  const persisted: PersistedState = {
    ...DEFAULT_PERSISTED_STATE,
    answers: { im_q1: 'a', ob_q1: 'b' },
  };
  const breakdown = computeSubjectAndDivisionBreakdown(MOCK_INDEX, MOCK_LOADED, persisted, analytics);
  assert.equal(breakdown.length, 2);

  const im = breakdown[0];
  assert.equal(im.divisions.length, 3);
  assert.deepEqual(
    im.divisions.map((d) => d.label),
    ['Endocrine & Rheumatology', 'GIT', 'Tropical Medicine']
  );
  assert.equal(im.divisions[0].totalQuestions, 2);
  assert.equal(im.divisions[0].accuracy, 100);

  const obg = breakdown[1];
  assert.equal(obg.divisions.length, 2);
  assert.deepEqual(
    obg.divisions.map((d) => d.label),
    ['Obstetrics', 'Gynecology']
  );
  assert.equal(obg.divisions[0].accuracy, 0);
});

test('computeTopMissedQuestions sorts by wrong rate then wrong count', () => {
  const now = Date.now();
  const analytics: AnalyticsStore = {
    version: 1,
    events: [
      // im_q1: 1 wrong / 2 attempts = 50%
      { id: 'e1', type: 'question_answered', timestamp: now, dateKey: toLocalDateKey(now), sessionId: 's1', questionId: 'im_q1', isCorrect: false },
      { id: 'e2', type: 'question_answered', timestamp: now, dateKey: toLocalDateKey(now), sessionId: 's1', questionId: 'im_q1', isCorrect: true },
      // im_q3: 2 wrong / 2 attempts = 100%
      { id: 'e3', type: 'question_answered', timestamp: now, dateKey: toLocalDateKey(now), sessionId: 's1', questionId: 'im_q3', isCorrect: false },
      { id: 'e4', type: 'question_answered', timestamp: now, dateKey: toLocalDateKey(now), sessionId: 's1', questionId: 'im_q3', isCorrect: false },
    ],
  };

  const hardest = computeTopMissedQuestions(MOCK_INDEX, MOCK_LOADED, DEFAULT_PERSISTED_STATE, analytics, 20);
  assert.equal(hardest.length, 2);
  assert.equal(hardest[0].questionId, 'im_q3');
  assert.equal(hardest[0].wrongRate, 100);
  assert.equal(hardest[0].wrongCount, 2);
  assert.equal(hardest[1].questionId, 'im_q1');
  assert.equal(hardest[1].wrongRate, 50);
});

test('computeDailyActivity generates exactly 14 days and bins events properly', () => {
  const baseNow = new Date(2026, 4, 15, 12, 0, 0).getTime(); // May 15, 2026 local
  const todayKey = toLocalDateKey(baseNow);
  const twoDaysAgoKey = toLocalDateKey(baseNow - 2 * 86400000);

  const analytics: AnalyticsStore = {
    version: 1,
    events: [
      { id: '1', type: 'question_answered', timestamp: baseNow, dateKey: todayKey, sessionId: 's1', isCorrect: true },
      { id: '2', type: 'question_answered', timestamp: baseNow, dateKey: todayKey, sessionId: 's1', isCorrect: false },
      { id: '3', type: 'session_started', timestamp: baseNow - 2 * 86400000, dateKey: twoDaysAgoKey, sessionId: 's2' },
    ],
  };

  const points = computeDailyActivity(analytics, 14, baseNow);
  assert.equal(points.length, 14);
  assert.equal(points[13].dateKey, todayKey);
  assert.equal(points[13].answers, 2);
  assert.equal(points[11].dateKey, twoDaysAgoKey);
  assert.equal(points[11].sessions, 1);
});

test('computeMostStudiedRanking orders most active subjects and lectures first', () => {
  const now = Date.now();
  const analytics: AnalyticsStore = {
    version: 1,
    events: [
      { id: '1', type: 'question_answered', timestamp: now, dateKey: toLocalDateKey(now), sessionId: 's1', questionId: 'im_q1', isCorrect: true },
      { id: '2', type: 'question_answered', timestamp: now, dateKey: toLocalDateKey(now), sessionId: 's1', questionId: 'im_q1', isCorrect: true },
      { id: '3', type: 'question_answered', timestamp: now, dateKey: toLocalDateKey(now), sessionId: 's1', questionId: 'ob_q1', isCorrect: false },
    ],
  };
  const ranking = computeMostStudiedRanking(MOCK_INDEX, MOCK_LOADED, DEFAULT_PERSISTED_STATE, analytics);
  assert.equal(ranking.subjects[0].subjectId, 'internal_medicine');
  assert.equal(ranking.lectures[0].label, 'Diabetes');
  assert.equal(ranking.lectures[0].studyCount, 2);
});

test('escapeCsvCell and buildAdminReportCsv neutralize formula injection', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A5)'), `"'=SUM(A1:A5)"`);
  assert.equal(escapeCsvCell('Normal "quoted" text'), `"Normal ""quoted"" text"`);

  const overview = computeAdminOverview(MOCK_INDEX, MOCK_LOADED, DEFAULT_PERSISTED_STATE, { version: 1, events: [] }, []);
  const breakdown = computeSubjectAndDivisionBreakdown(MOCK_INDEX, MOCK_LOADED, DEFAULT_PERSISTED_STATE, { version: 1, events: [] });
  const csv = buildAdminReportCsv({
    overview,
    breakdown,
    hardestQuestions: [],
    reports: [
      {
        id: 'rep_1',
        createdAt: Date.now(),
        studentName: '+MALICIOUS',
        category: 'General Message',
        questionRefText: '',
        message: 'Hello',
        status: 'open',
        deliveryStatus: 'sent',
      },
    ],
  });
  assert.match(csv, /"'\+MALICIOUS"/);
  assert.match(csv, /"IM · DIV","Endocrine & Rheumatology"/);
});
