import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { SubjectData, SubjectIndexEntry } from '../types/qbank.ts';
import {
  applyLectureOverridesToSubject,
  exportLectureToSchema,
  sha256Hex,
  validateAndNormalizeLectureImport,
} from '../../shared/lectureImport.ts';

const MOCK_INDEX: SubjectIndexEntry[] = [
  {
    id: 'internal_medicine',
    code: 'IM',
    name: 'Internal Medicine',
    subtitle: 'Endocrine & Rheumatology · GIT · Tropical Medicine',
    divisions: ['Endocrine & Rheumatology', 'GIT', 'Tropical Medicine'],
    file: 'data/internal_medicine.json',
    totalLectures: 2,
    totalQuestions: 3,
    mcqCount: 2,
    writtenCount: 1,
  },
];

const MOCK_SUBJECT: SubjectData = {
  subject: {
    id: 'internal_medicine',
    code: 'IM',
    name: 'Internal Medicine',
    subtitle: 'Endocrine & Rheumatology · GIT · Tropical Medicine',
    divisions: ['Endocrine & Rheumatology', 'GIT', 'Tropical Medicine'],
    totalLectures: 2,
    totalQuestions: 3,
    mcqCount: 2,
    writtenCount: 1,
  },
  lectures: [
    {
      id: 'im_lec_1',
      group: 'Endocrine & Rheumatology',
      code: 'L1',
      title: 'Diabetes mellitus: Classification & diagnosis',
      shortTitle: 'Diabetes mellitus: Classification & diagnosis',
      startPage: 2,
      videoUrl: null,
      notes: [],
    },
    {
      id: 'im_lec_2',
      group: 'GIT',
      code: 'L2',
      title: 'Acute hepatitis',
      shortTitle: 'Acute hepatitis',
      startPage: 10,
      videoUrl: null,
      notes: [],
    },
  ],
  questions: [
    {
      id: 'im_q_1',
      num: 'Q1',
      lectureId: 'im_lec_1',
      section: 'Question Bank',
      page: 2,
      type: 'mcq',
      repeated: false,
      repeatCount: 1,
      examTag: 'Mid 59',
      context: null,
      stem: 'First-line drug for Type 2 DM?',
      options: [
        { key: 'a', text: 'Metformin' },
        { key: 'b', text: 'Sulfonylurea' },
        { key: 'c', text: 'Insulin' },
        { key: 'd', text: 'Acarbose' },
      ],
      answerKey: 'a',
      modelAnswer: null,
      explanation: 'Metformin reduces hepatic gluconeogenesis.',
      image: null,
      table: null,
    },
    {
      id: 'im_q_2',
      num: 'Q2',
      lectureId: 'im_lec_1',
      section: 'Written Questions',
      page: 3,
      type: 'written',
      repeated: false,
      repeatCount: 1,
      context: null,
      stem: 'List the ADA diagnostic criteria for diabetes mellitus.',
      options: [],
      answerKey: null,
      modelAnswer: 'FPG >= 126 mg/dL, HbA1c >= 6.5%, 2h PG >= 200 mg/dL, random PG >= 200 with symptoms.',
      explanation: null,
      image: null,
      table: null,
    },
    {
      id: 'im_q_3',
      num: 'Q1',
      lectureId: 'im_lec_2',
      section: 'Question Bank',
      page: 10,
      type: 'mcq',
      repeated: false,
      repeatCount: 1,
      context: null,
      stem: 'Most common cause of acute viral hepatitis in Egypt?',
      options: [
        { key: 'a', text: 'HAV' },
        { key: 'b', text: 'HBV' },
      ],
      answerKey: 'a',
      modelAnswer: null,
      explanation: null,
      image: null,
      table: null,
    },
  ],
};

test('sha256Hex matches Node crypto SHA-256 exactly including Unicode text', () => {
  for (const sample of ['', 'abc', 'diabetes mellitus — السكري', 'x'.repeat(250)]) {
    const expected = createHash('sha256').update(sample, 'utf8').digest('hex');
    assert.equal(sha256Hex(sample), expected);
  }
});

test('validateAndNormalizeLectureImport ignores extra fields, handles TF, case, source_tags, auto repeated, and image_missing', () => {
  const payload = {
    subject: 'Internal Medicine',
    division: 'Endocrine & Rheumatology',
    lecture_code: 'L1',
    lecture_title: 'Diabetes mellitus: Classification & diagnosis',
    extra_root_field: 'ignored',
    questions: [
      {
        type: 'mcq',
        stem: 'First-line drug for Type 2 DM?',
        options: [
          { label: 'A', text: 'Metformin', extra_opt: 123 },
          { label: 'B', text: 'Sulfonylurea' },
          { label: 'C', text: 'Insulin' },
          { label: 'D', text: 'Acarbose' },
        ],
        correct_answer: 'A',
        source_tags: ['Mid 62', 'Final 61'],
        display_source: 'Mid62 + Final61',
        extra_question_meta: { foo: 'bar' },
      },
      {
        type: 'mcq',
        stem: 'HbA1c reflects glycemic control over 3 months.',
        options: [
          { label: 'A', text: 'True' },
          { label: 'B', text: 'False' },
        ],
        correct_answer: 'A',
        source_tags: ['Quiz 1'],
        image_missing: true,
      },
      {
        type: 'case',
        stem: 'A 50-year-old obese man presents with polyuria and polydipsia.',
        sub_questions: ['A. What is the initial lab test?', 'B. First-line pharmacotherapy?'],
        model_answer: 'A. Fasting plasma glucose or HbA1c.\nB. Metformin.',
        source_tags: ['Midterm GD'],
        image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
      },
    ],
  };

  const res = validateAndNormalizeLectureImport(payload, MOCK_INDEX, MOCK_SUBJECT);
  assert.equal(res.valid, true);
  assert.equal(res.errors.length, 0);
  assert.equal(res.mode, 'replace');
  assert.equal(res.isNewLecture, false);
  assert.equal(res.finalQuestions.length, 3);

  // First question reuses legacy ID im_q_1 via fingerprint match and auto-sets repeated from 2+ tags
  assert.equal(res.finalQuestions[0].id, 'im_q_1');
  assert.equal(res.finalQuestions[0].repeated, true);
  assert.equal(res.finalQuestions[0].repeatCount, 2);
  assert.equal(res.finalQuestions[0].displaySource, 'Mid62 + Final61');
  assert.deepEqual(res.finalQuestions[0].sourceTags, ['Mid 62', 'Final 61']);

  // True/False 2-option MCQ maps to internal type 'tf' and keeps imageMissing
  assert.equal(res.finalQuestions[1].type, 'tf');
  assert.equal(res.finalQuestions[1].repeated, false);
  assert.equal(res.finalQuestions[1].imageMissing, true);

  // Case maps to Written Flashcard with isCase + subQuestions + inline image
  assert.equal(res.finalQuestions[2].type, 'written');
  assert.equal(res.finalQuestions[2].isCase, true);
  assert.deepEqual(res.finalQuestions[2].subQuestions, [
    'A. What is the initial lab test?',
    'B. First-line pharmacotherapy?',
  ]);
  assert.equal(res.finalQuestions[2].image, 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB');

  // Diff vs existing 2 questions (im_q_1 unchanged, im_q_2 removed, 2 added)
  assert.equal(res.diff?.currentCount, 2);
  assert.equal(res.diff?.newCount, 3);
  assert.equal(res.diff?.unchangedCount, 1);
  assert.equal(res.diff?.removedCount, 1);
  assert.equal(res.diff?.addedCount, 2);
});

test('exportLectureToSchema round-trips unchanged with 0 diff (including case and tf)', () => {
  const updated = validateAndNormalizeLectureImport(
    {
      subject: 'Internal Medicine',
      division: 'Endocrine & Rheumatology',
      lecture_code: 'L1',
      lecture_title: 'Diabetes mellitus: Classification & diagnosis',
      mode: 'replace',
      questions: [
        {
          type: 'mcq',
          stem: 'True or false: DKA occurs mainly in T1DM.',
          options: [
            { label: 'A', text: 'True' },
            { label: 'B', text: 'False' },
          ],
          correct_answer: 'A',
          source_tags: ['Mid 60'],
        },
        {
          type: 'case',
          stem: 'Young woman with fruity breath odor.',
          sub_questions: ['A. Diagnosis?', 'B. Initial fluid?'],
          model_answer: 'A. DKA\nB. 0.9% Normal Saline',
          source_tags: ['Final 61', 'GD 2'],
        },
      ],
    },
    MOCK_INDEX,
    MOCK_SUBJECT
  );
  assert.equal(updated.valid, true);

  const merged = applyLectureOverridesToSubject(MOCK_SUBJECT, [
    {
      subjectId: 'internal_medicine',
      lectureId: updated.lecture!.id,
      lecture: updated.lecture!,
      isNew: false,
      updatedAt: 1000,
      questions: updated.finalQuestions,
    },
  ]);

  const exported = exportLectureToSchema(merged, updated.lecture!);
  assert.equal(exported.questions[0].type, 'mcq');
  assert.equal(exported.questions[1].type, 'case');
  assert.deepEqual(exported.questions[1].sub_questions, ['A. Diagnosis?', 'B. Initial fluid?']);

  const reimport = validateAndNormalizeLectureImport(exported, MOCK_INDEX, merged);
  assert.equal(reimport.valid, true);
  assert.equal(reimport.diff?.addedCount, 0);
  assert.equal(reimport.diff?.removedCount, 0);
  assert.equal(reimport.diff?.unchangedCount, 2);
});

test('validateAndNormalizeLectureImport reports per-question schema errors clearly', () => {
  const bad = validateAndNormalizeLectureImport(
    {
      subject: 'Internal Medicine',
      division: 'Endocrine & Rheumatology',
      lecture_code: 'L1',
      mode: 'replace',
      questions: [
        { type: 'mcq', stem: '', options: [{ label: 'A', text: 'X' }, { label: 'B', text: 'Y' }], correct_answer: 'A' },
        { type: 'mcq', stem: 'No key question?', options: [{ label: 'A', text: 'X' }, { label: 'B', text: 'Y' }] },
        { type: 'written', stem: 'Duplicate stem here' },
        { type: 'written', stem: '  duplicate   stem here ' },
        { type: 'case', stem: 'Case without sub-questions' },
        { type: 'mcq', stem: 'Bad image?', options: [{ label: 'A', text: '1' }, { label: 'B', text: '2' }], correct_answer: 'Z', image: 'javascript:alert(1)' },
      ],
    },
    MOCK_INDEX,
    MOCK_SUBJECT
  );

  assert.equal(bad.valid, false);
  assert.ok(bad.errors.some((e) => e.questionIndex === 1 && e.field === 'stem'));
  assert.ok(bad.errors.some((e) => e.questionIndex === 2 && e.field === 'correct_answer'));
  assert.ok(bad.errors.some((e) => e.questionIndex === 4 && e.field === 'stem' && /duplicate/i.test(e.message)));
  assert.ok(bad.errors.some((e) => e.questionIndex === 5 && e.field === 'sub_questions'));
  assert.ok(bad.errors.some((e) => e.questionIndex === 6 && e.field === 'correct_answer'));
  assert.ok(bad.errors.some((e) => e.questionIndex === 6 && e.field === 'image'));
});

test('append mode skips existing questions (by fingerprint or id) and adds only new ones', () => {
  const res = validateAndNormalizeLectureImport(
    {
      subject: 'Internal Medicine',
      division: 'Endocrine & Rheumatology',
      lecture_code: 'L1',
      mode: 'append',
      questions: [
        {
          type: 'mcq',
          stem: 'First-line drug for Type 2 DM?',
          options: [
            { label: 'A', text: 'Metformin' },
            { label: 'B', text: 'Sulfonylurea' },
            { label: 'C', text: 'Insulin' },
            { label: 'D', text: 'Acarbose' },
          ],
          correct_answer: 'A',
        },
        {
          type: 'written',
          stem: 'Brand new DM question?',
          model_answer: 'Answer.',
        },
      ],
    },
    MOCK_INDEX,
    MOCK_SUBJECT
  );

  assert.equal(res.valid, true);
  assert.equal(res.diff?.currentCount, 2);
  assert.equal(res.diff?.newCount, 3);
  assert.equal(res.diff?.addedCount, 1);
  assert.equal(res.diff?.removedCount, 0);
  assert.equal(res.diff?.unchangedCount, 2);
});
