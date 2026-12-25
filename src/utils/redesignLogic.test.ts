import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_PERSISTED_STATE,
  formatQuestionForCopy,
  gradeExamSession,
  markQuestionMastered,
  mergePersistedStates,
  sanitizePersistedState,
  validateImportedBackup,
} from './qbankLogic.ts';
import {
  formatValidPage,
  getCompactLectureRowTag,
  normalizeExamTag,
  normalizeSourceName,
} from './sourceNormalization.ts';
import {
  addLocalDays,
  buildReviewHubQueues,
  buildWeaknessExamQuestions,
  computeStudentProgressSummary,
  markScheduleMastered,
  scheduleQuestionReview,
  scheduleSavedQuestion,
} from './smartReview.ts';
import { buildHashRoute, formatQuestionReportSnippet, parseHashRoute } from './routing.ts';
import { getSubjectTheme } from './subjectTheme.ts';
import type { Lecture, PersistedState, Question, SubjectData, SubjectIndexEntry } from '../types/qbank.ts';

describe('Redesign core logic', () => {
  it('unifies all 25 real dataset section values into clean display labels and hides p.0', () => {
    const dataDir = path.resolve(import.meta.dirname, '../../public/data');
    const idx = JSON.parse(fs.readFileSync(path.join(dataDir, 'subjects.json'), 'utf8')) as {
      subjects: SubjectIndexEntry[];
    };
    let total = 0;
    const unified = new Set<string>();
    for (const s of idx.subjects) {
      const bank = JSON.parse(fs.readFileSync(path.resolve(dataDir, '..', s.file), 'utf8')) as SubjectData;
      total += bank.questions.length;
      for (const q of bank.questions) {
        unified.add(normalizeSourceName(q.section));
      }
    }
    assert.equal(total, 7290);
    assert.equal(unified.size, 7);
    assert.equal(normalizeSourceName('Previous exams'), 'Previous Exams');
    assert.equal(normalizeSourceName("Exam Qs Don't Skip"), 'Previous Exams');
    assert.equal(normalizeSourceName('Quizzes and formatives'), 'Quizzes & Formatives');
    assert.equal(normalizeSourceName('Lecture’s questions'), 'Lecture Questions');
    assert.equal(normalizeSourceName('GD'), 'Clinical Cases & GD');
    assert.equal(normalizeSourceName('Kaplan Questions on GD1'), 'Clinical Cases & GD');
    assert.equal(normalizeSourceName("Professor's Question Bank"), 'Question Bank');

    assert.equal(formatValidPage(0), null);
    assert.equal(formatValidPage(null), null);
    assert.equal(formatValidPage(-3), null);
    assert.equal(formatValidPage(14), 'p.14');

    assert.equal(normalizeExamTag('Mid62', 'Previous Exams'), 'Mid 62');
    assert.equal(normalizeExamTag('Previous Exams', 'Previous Exams'), null);
    assert.equal(normalizeExamTag('Quiz', 'Quizzes & Formatives'), null);
    assert.equal(normalizeExamTag('Written File', 'Written Questions'), null);
    assert.equal(normalizeExamTag('Summer midterm 61', 'Previous Exams'), 'Mid 61 Summer');

    const compact = getCompactLectureRowTag({
      type: 'mcq',
      section: 'Previous exams',
      examTag: 'Mid59',
      repeated: true,
      repeatCount: 3,
    });
    assert.equal(compact, 'Mid 59 · ×3');
  });

  it('omits p.0 from copied question headers', () => {
    const q: Question = {
      id: 'im_q_p0',
      num: 5,
      lectureId: 'im_lec_1',
      section: 'Previous exams',
      page: 0,
      type: 'mcq',
      repeated: false,
      repeatCount: 1,
      context: null,
      stem: 'Sample stem?',
      options: [{ key: 'a', text: 'One' }],
      answerKey: 'a',
      modelAnswer: null,
      explanation: null,
    };
    const text = formatQuestionForCopy(q, true, {}, {});
    assert.ok(text.includes('Previous Exams'));
    assert.ok(!text.includes('p.0'));
  });

  it('schedules Smart Review SRS transitions accurately and removes mastered items', () => {
    const now = new Date(2026, 11, 25, 12, 0, 0).getTime();

    const wrongEntry = scheduleQuestionReview({
      prev: undefined,
      isCorrect: false,
      confidence: 'sure',
      now,
    });
    assert.ok(wrongEntry);
    assert.equal(wrongEntry.intervalDays, 1);
    assert.equal(wrongEntry.dueAt, addLocalDays(now, 1));
    assert.equal(wrongEntry.reason, 'wrong');

    const guessedEntry = scheduleQuestionReview({
      prev: undefined,
      isCorrect: true,
      confidence: 'guessed',
      now,
    });
    assert.ok(guessedEntry);
    assert.equal(guessedEntry.intervalDays, 1);
    assert.equal(guessedEntry.dueAt, addLocalDays(now, 1));
    assert.equal(guessedEntry.reason, 'guessed');

    const hesitantEntry = scheduleQuestionReview({
      prev: undefined,
      isCorrect: true,
      confidence: 'hesitant',
      now,
    });
    assert.ok(hesitantEntry);
    assert.equal(hesitantEntry.intervalDays, 3);
    assert.equal(hesitantEntry.dueAt, addLocalDays(now, 3));

    const sure1 = scheduleQuestionReview({
      prev: undefined,
      isCorrect: true,
      confidence: 'sure',
      now,
    });
    assert.ok(sure1);
    assert.equal(sure1.intervalDays, 7);
    assert.equal(sure1.sureStreak, 1);
    assert.equal(sure1.dueAt, addLocalDays(now, 7));

    const sure2 = scheduleQuestionReview({
      prev: sure1,
      isCorrect: true,
      confidence: 'sure',
      now,
    });
    assert.ok(sure2);
    assert.equal(sure2.intervalDays, 30);
    assert.equal(sure2.sureStreak, 2);
    assert.equal(sure2.dueAt, addLocalDays(now, 30));

    // Fresh correct question with no confidence and not in wrong/saved does NOT enter Smart Review
    const skipNew = scheduleQuestionReview({
      prev: undefined,
      isCorrect: true,
      inWrongOrSaved: false,
      now,
    });
    assert.equal(skipNew, null);

    const savedMap = scheduleSavedQuestion({}, 'q_saved', true, now);
    assert.equal(savedMap.q_saved.dueAt, addLocalDays(now, 1));
    assert.equal(savedMap.q_saved.reason, 'saved');

    const masteredMap = markScheduleMastered(savedMap, 'q_saved', now);
    assert.equal(masteredMap.q_saved.mastered, true);
  });

  it('seeds legacy wrongBank and saved questions into dueToday and exits on أتقنته', () => {
    const now = new Date(2026, 11, 25, 12, 0, 0).getTime();
    const subjectEntry: SubjectIndexEntry = {
      id: 'internal_medicine',
      code: 'IM',
      name: 'Internal Medicine',
      subtitle: 'IM',
      file: 'data/internal_medicine.json',
      totalLectures: 1,
      totalQuestions: 2,
      mcqCount: 2,
      writtenCount: 0,
    };
    const lectures: Lecture[] = [
      { id: 'im_lec_1', group: 'Endocrine', code: 'L1', title: 'DM', shortTitle: 'DM', startPage: 1, videoUrl: null },
    ];
    const questions: Question[] = [
      {
        id: 'im_q1',
        num: 1,
        lectureId: 'im_lec_1',
        section: 'Previous Exams',
        page: 1,
        type: 'mcq',
        repeated: false,
        repeatCount: 1,
        context: null,
        stem: 'Q1?',
        options: [{ key: 'a', text: 'A' }, { key: 'b', text: 'B' }],
        answerKey: 'a',
        modelAnswer: null,
        explanation: null,
      },
      {
        id: 'im_q2',
        num: 2,
        lectureId: 'im_lec_1',
        section: 'Quizzes',
        page: 0,
        type: 'mcq',
        repeated: false,
        repeatCount: 1,
        context: null,
        stem: 'Q2?',
        options: [{ key: 'a', text: 'A' }, { key: 'b', text: 'B' }],
        answerKey: 'b',
        modelAnswer: null,
        explanation: null,
      },
    ];
    const loaded: Record<string, SubjectData> = {
      internal_medicine: { subject: subjectEntry, lectures, questions },
    };

    const legacyState: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      wrongBank: { im_q1: true },
      saved: { im_q2: true },
    };

    const queues = buildReviewHubQueues([subjectEntry], loaded, legacyState, now);
    assert.equal(queues.dueToday.length, 2);
    assert.equal(queues.dueToday[0].dueReason, 'wrong');
    assert.equal(queues.dueToday[1].dueReason, 'saved_due');

    const masteredState = markQuestionMastered(legacyState, 'im_q1', 'mcq');
    const queuesAfter = buildReviewHubQueues([subjectEntry], loaded, masteredState, now);
    assert.equal(queuesAfter.dueToday.length, 1);
    assert.equal(queuesAfter.dueToday[0].question.id, 'im_q2');

    // A wrong question scheduled for tomorrow that is marked mastered and pinned for Undo
    // must remain in wrongItems for Undo without leaking into dueToday.
    const tomorrowScheduledMastered: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      reviewSchedule: {
        im_q1: {
          dueAt: addLocalDays(now, 1),
          intervalDays: 1,
          reason: 'wrong',
          sureStreak: 0,
          updatedAt: now,
          mastered: true,
        },
      },
    };
    const queuesPinned = buildReviewHubQueues(
      [subjectEntry],
      loaded,
      tomorrowScheduledMastered,
      now,
      new Set(['im_q1'])
    );
    assert.equal(queuesPinned.wrongItems.some((q) => q.id === 'im_q1'), true);
    assert.equal(queuesPinned.dueToday.some((i) => i.question.id === 'im_q1'), false);
  });

  it('starts streak and 7-day bars at 0 with zero fabricated history and computes real weakness exam', () => {
    const now = new Date(2026, 11, 25, 12, 0, 0).getTime();
    const subjectEntry: SubjectIndexEntry = {
      id: 'pediatrics',
      code: 'PEDS',
      name: 'Pediatrics',
      subtitle: 'PEDS',
      file: 'data/pediatrics.json',
      totalLectures: 1,
      totalQuestions: 2,
      mcqCount: 2,
      writtenCount: 0,
    };
    const lectures: Lecture[] = [
      { id: 'peds_l1', group: 'lectures', code: 'L1', title: 'Neonatology', shortTitle: 'Neonatology', startPage: 1, videoUrl: null },
    ];
    const questions: Question[] = [
      {
        id: 'peds_q1', num: 1, lectureId: 'peds_l1', section: 'Previous exams', page: 2, type: 'mcq',
        repeated: false, repeatCount: 1, context: null, stem: 'S1',
        options: [{ key: 'a', text: 'A' }, { key: 'b', text: 'B' }], answerKey: 'a', modelAnswer: null, explanation: null,
      },
      {
        id: 'peds_q2', num: 2, lectureId: 'peds_l1', section: 'Quizzes', page: 3, type: 'mcq',
        repeated: false, repeatCount: 1, context: null, stem: 'S2',
        options: [{ key: 'a', text: 'A' }, { key: 'b', text: 'B' }], answerKey: 'b', modelAnswer: null, explanation: null,
      },
    ];
    const loaded: Record<string, SubjectData> = {
      pediatrics: { subject: subjectEntry, lectures, questions },
    };

    const untimestamped: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      answers: { peds_q1: 'b' }, // wrong, no timestamped dailyActivity
      wrongBank: { peds_q1: true },
    };
    const summary = computeStudentProgressSummary([subjectEntry], loaded, untimestamped, null, now);
    assert.equal(summary.totalSolved, 1);
    assert.equal(summary.streakDays, 0);
    assert.equal(summary.last7DaysAccuracy, null);
    assert.equal(summary.hasTimestampedHistory, false);
    assert.equal(summary.last7Days.every((d) => d.solved === 0), true);
    assert.equal(summary.weakTopics.length, 1);
    assert.equal(summary.weakTopics[0].accuracy, 0);

    const weakPool = buildWeaknessExamQuestions([subjectEntry], loaded, untimestamped, 10);
    assert.equal(weakPool[0].id, 'peds_q1');
  });

  it('migrates legacy v1 backups cleanly and merges new optional fields without data loss', () => {
    const legacy = validateImportedBackup({
      version: 1,
      theme: 'dark',
      lastSubjectId: 'internal_medicine',
      lastLectureId: 'im_lec_2',
      answers: { im_q_1: 'a' },
      saved: { im_q_2: true },
      wrongBank: { im_q_3: true },
      notes: { im_q_1: 'old note' },
    });
    assert.ok(legacy);
    assert.equal(legacy.answers.im_q_1, 'a');
    assert.equal(legacy.lastSession?.subjectId, 'internal_medicine');
    assert.equal(legacy.lastSession?.lectureId, 'im_lec_2');

    const modern = sanitizePersistedState({
      version: 1,
      fontSize: 'lg',
      lastSession: {
        subjectId: 'internal_medicine',
        lectureId: 'im_lec_2',
        questionId: 'im_q_9',
        viewMode: 'focus',
        filters: { section: 'Previous Exams', status: 'unanswered', search: 'dka' },
        mode: 'study',
        timestamp: 2000,
      },
      confidence: { im_q_9: 'hesitant' },
      dailyActivity: { '2026-12-25': { solved: 5, correct: 4, graded: 5 } },
    });
    assert.ok(modern);
    assert.equal(modern.fontSize, 'lg');
    assert.equal(modern.lastSession?.questionId, 'im_q_9');
    assert.equal(modern.lastSession?.filters?.section, 'Previous Exams');

    const merged = mergePersistedStates(legacy, modern);
    assert.equal(merged.answers.im_q_1, 'a');
    assert.equal(merged.notes.im_q_1, 'old note');
    assert.equal(merged.confidence?.im_q_9, 'hesitant');
    assert.equal(merged.fontSize, 'lg');
    assert.equal(merged.dailyActivity?.['2026-12-25']?.solved, 5);
  });

  it('round-trips hash routes and builds report snippet without p.0', () => {
    const qRoute = {
      view: 'question' as const,
      subjectId: 'internal_medicine',
      lectureId: 'im_lec_1',
      questionId: 'im_im_lec_1_q14_eeaf4bce',
      section: 'Previous Exams',
    };
    const hash = buildHashRoute(qRoute);
    const parsed = parseHashRoute(hash);
    assert.equal(parsed.view, 'question');
    if (parsed.view === 'question') {
      assert.equal(parsed.subjectId, 'internal_medicine');
      assert.equal(parsed.lectureId, 'im_lec_1');
      assert.equal(parsed.questionId, 'im_im_lec_1_q14_eeaf4bce');
      assert.equal(parsed.section, 'Previous Exams');
    }
    assert.equal(parseHashRoute('#/admin').view, 'admin');
    assert.equal(parseHashRoute('#/review?tab=wrong&subject=obgyn').view, 'review');

    const snippet = formatQuestionReportSnippet({
      subjectId: 'internal_medicine',
      subjectCode: 'IM',
      subjectName: 'Internal Medicine',
      lectureId: 'im_lec_1',
      lectureCode: 'L1',
      lectureTitle: 'DM',
      questionId: 'im_q14',
      questionNum: 14,
      rawSection: 'Previous exams',
      examTag: 'Mid62',
      page: 0,
    });
    assert.ok(snippet.includes('Previous Exams'));
    assert.ok(snippet.includes('Mid 62'));
    assert.ok(!snippet.includes('p.0'));
    assert.ok(snippet.includes('#/s/internal_medicine/l/im_lec_1/q/im_q14'));
  });

  it('grades exam with division and unified source breakdowns and provides consistent subject themes', () => {
    const lectures: Lecture[] = [
      { id: 'l1', group: 'Endocrine', code: 'L1', title: 'DM', shortTitle: 'DM', startPage: 1, videoUrl: null },
      { id: 'l2', group: 'GIT', code: 'L2', title: 'UGIB', shortTitle: 'UGIB', startPage: 10, videoUrl: null },
    ];
    const questions: Question[] = [
      {
        id: 'q1', num: 1, lectureId: 'l1', section: 'Previous exams', page: 2, type: 'mcq',
        repeated: false, repeatCount: 1, context: null, stem: 'S1',
        options: [{ key: 'a', text: 'A' }, { key: 'b', text: 'B' }], answerKey: 'a', modelAnswer: null, explanation: null,
      },
      {
        id: 'q2', num: 2, lectureId: 'l2', section: 'Quiz', page: 0, type: 'mcq',
        repeated: false, repeatCount: 1, context: null, stem: 'S2',
        options: [{ key: 'a', text: 'A' }, { key: 'b', text: 'B' }], answerKey: 'b', modelAnswer: null, explanation: null,
      },
    ];
    const result = gradeExamSession('internal_medicine', 'IM', questions, lectures, { q1: 'a', q2: 'a' }, {}, {}, 95);
    assert.equal(result.divisionBreakdown?.length, 2);
    assert.equal(result.sourceBreakdown?.length, 2);
    assert.equal(result.sourceBreakdown?.find((s) => s.label === 'Previous Exams')?.accuracy, 100);
    assert.equal(result.sourceBreakdown?.find((s) => s.label === 'Quizzes & Formatives')?.accuracy, 0);

    const pedsLight = getSubjectTheme('pediatrics', 'light');
    const pedsByCode = getSubjectTheme('PEDS', 'dark');
    assert.equal(pedsLight.iconKey, 'baby');
    assert.equal(pedsByCode.iconKey, 'baby');
  });
});
