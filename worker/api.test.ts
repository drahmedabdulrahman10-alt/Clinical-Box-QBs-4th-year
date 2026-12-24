import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createNodeSqliteAdapter } from './localSqlite.ts';
import { hashPasscode } from './auth.ts';
import { handleApiRequest } from './router.ts';
import type { PersistedState, SubjectData, SubjectsIndex } from '../src/types/qbank.ts';
import { applyMcqAnswer, DEFAULT_PERSISTED_STATE } from '../src/utils/qbankLogic.ts';

const PUBLIC_ROOT = path.resolve(import.meta.dirname, '../public');
const API_TOKEN = 'test-bearer-token-9f8e7d6c5b4a';
const TEST_PASSCODE = 'SecAdm2026';

async function loadStaticAsset(assetPath: string): Promise<string | null> {
  const clean = assetPath.replace(/^\/+/, '').split('?')[0];
  try {
    return await fs.readFile(path.join(PUBLIC_ROOT, clean), 'utf8');
  } catch {
    return null;
  }
}

async function createTestServer() {
  const { db, close } = createNodeSqliteAdapter(':memory:');
  const passcodeHash = await hashPasscode(TEST_PASSCODE, '00112233445566778899aabbccddeeff', 10000);
  const env = {
    ADMIN_PASSCODE_HASH: passcodeHash,
    ADMIN_API_TOKEN: API_TOKEN,
    ADMIN_SESSION_SECRET: 'test-session-secret-xyz',
  };

  async function req(
    pathname: string,
    init: RequestInit & { token?: string; cookie?: string; ip?: string } = {}
  ): Promise<Response> {
    const headers = new Headers(init.headers);
    if (init.token) headers.set('Authorization', `Bearer ${init.token}`);
    if (init.cookie) headers.set('Cookie', init.cookie);
    if (init.ip) headers.set('CF-Connecting-IP', init.ip);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const request = new Request(`https://qbank.test${pathname}`, {
      ...init,
      headers,
    });
    return handleApiRequest(request, env, db, loadStaticAsset);
  }

  return { req, db, close };
}

test('End-to-end acceptance tests (1-9) + auth security, rate limiting, archives, and server telemetry', async () => {
  const { req, close } = await createTestServer();
  try {
    // Baseline catalog counts
    const baseIdx = (await (await req('/api/catalog/subjects')).json()) as SubjectsIndex;
    const baseTotal = baseIdx.subjects.reduce((s, x) => s + x.totalQuestions, 0);
    const baseIM = (await (await req('/api/catalog/subjects/internal_medicine')).json()) as SubjectData;
    const l1Before = baseIM.questions.filter((q) => q.lectureId === 'im_lec_1');
    assert.ok(l1Before.length > 3, 'IM L1 should have more than 3 questions initially');
    const removedStudentQuestion = l1Before[0]; // Will be removed by replace below

    // Acceptance Test 9a: unauthenticated & wrong-token requests rejected
    const noTokenRes = await req('/api/admin/lecture-questions?subject=IM&lecture_code=L1');
    assert.equal(noTokenRes.status, 401);

    const wrongTokenRes = await req('/api/admin/lecture-questions?subject=IM&lecture_code=L1', {
      token: 'wrong-token',
      ip: '10.0.0.1',
    });
    assert.equal(wrongTokenRes.status, 401);

    // Acceptance Test 9b: dry_run returns diff without publishing
    const replacePayload = {
      subject: 'Internal Medicine',
      division: 'Endocrine & Rheumatology',
      lecture_code: 'L1',
      lecture_title: 'Diabetes mellitus: Classification & diagnosis',
      mode: 'replace',
      extra_field_ignored: true,
      questions: [
        {
          id: 'stable_dm_1',
          type: 'mcq',
          stem: 'Which test confirms diabetes diagnosis?',
          options: [
            { label: 'A', text: 'Fasting glucose >= 126 mg/dL' },
            { label: 'B', text: 'Random glucose 120 mg/dL' },
          ],
          correct_answer: 'A',
          source_tags: ['Mid 62', 'Endo Collective'],
          explanation: 'ADA standard criteria.',
        },
        {
          id: 'stable_dm_2',
          type: 'written',
          stem: 'Enumerate 2 diagnostic criteria for DM.',
          model_answer: 'HbA1c >= 6.5%, FPG >= 126 mg/dL.',
          source_tags: ['Final 61 P1'],
        },
        {
          id: 'stable_dm_3',
          type: 'case',
          stem: 'A 45-year-old presents with polydipsia.',
          sub_questions: ['A. Initial test?', 'B. Management?'],
          model_answer: 'A. HbA1c\nB. Metformin',
          source_tags: ['Midterm GD'],
          image_missing: true,
        },
      ],
    };

    const dryRunRes = await req('/api/admin/lecture-questions?dry_run=1', {
      method: 'POST',
      token: API_TOKEN,
      body: JSON.stringify(replacePayload),
    });
    assert.equal(dryRunRes.status, 200);
    const dryRunJson = (await dryRunRes.json()) as {
      ok: boolean;
      dryRun: boolean;
      diff: { currentCount: number; newCount: number; addedCount: number; removedCount: number };
    };
    assert.equal(dryRunJson.dryRun, true);
    assert.equal(dryRunJson.diff.currentCount, l1Before.length);
    assert.equal(dryRunJson.diff.newCount, 3);
    assert.equal(dryRunJson.diff.addedCount, 3);
    assert.equal(dryRunJson.diff.removedCount, l1Before.length);

    // Ensure dry-run did NOT mutate catalog
    const stillUnchanged = (await (await req('/api/catalog/subjects/internal_medicine')).json()) as SubjectData;
    assert.equal(stillUnchanged.questions.filter((q) => q.lectureId === 'im_lec_1').length, l1Before.length);

    // Acceptance Test 1: replace with 3 questions -> live counts updated for every visitor
    const pubRes = await req('/api/admin/lecture-questions', {
      method: 'POST',
      token: API_TOKEN,
      body: JSON.stringify(replacePayload),
    });
    assert.equal(pubRes.status, 200);
    const pubJson = (await pubRes.json()) as { revisionId: string; contentVersion: string; published: boolean };
    assert.equal(pubJson.published, true);
    assert.ok(pubJson.revisionId);
    assert.ok(pubJson.contentVersion);

    const afterVer = (await (await req('/api/catalog/version')).json()) as { contentVersion: string };
    assert.equal(afterVer.contentVersion, pubJson.contentVersion);

    const afterIdx = (await (await req('/api/catalog/subjects')).json()) as SubjectsIndex;
    const afterTotal = afterIdx.subjects.reduce((s, x) => s + x.totalQuestions, 0);
    assert.equal(afterTotal, baseTotal - l1Before.length + 3);

    const afterIM = (await (await req('/api/catalog/subjects/internal_medicine')).json()) as SubjectData;
    const l1After = afterIM.questions.filter((q) => q.lectureId === 'im_lec_1');
    assert.equal(l1After.length, 3);
    assert.equal(l1After[0].id, 'stable_dm_1');
    assert.equal(l1After[0].repeated, true); // 2+ source tags auto-flagged
    assert.equal(l1After[2].isCase, true);
    assert.equal(l1After[2].imageMissing, true);

    // Verify removed question is resolvable from /api/questions/archived
    const archRes = await req('/api/questions/archived', {
      method: 'POST',
      body: JSON.stringify({ ids: [removedStudentQuestion.id] }),
    });
    assert.equal(archRes.status, 200);
    const archJson = (await archRes.json()) as { archived: Record<string, { question: { id: string; archived?: boolean; stem: string } }> };
    assert.equal(archJson.archived[removedStudentQuestion.id].question.archived, true);
    assert.equal(archJson.archived[removedStudentQuestion.id].question.stem, removedStudentQuestion.stem);

    // Acceptance Test 2: re-import same file -> 0 added / 0 removed (idempotent)
    const idemRes = await req('/api/admin/lecture-questions?dry_run=1', {
      method: 'POST',
      token: API_TOKEN,
      body: JSON.stringify(replacePayload),
    });
    const idemJson = (await idemRes.json()) as { diff: { addedCount: number; removedCount: number; unchangedCount: number } };
    assert.equal(idemJson.diff.addedCount, 0);
    assert.equal(idemJson.diff.removedCount, 0);
    assert.equal(idemJson.diff.unchangedCount, 3);

    // Acceptance Test 7: student progress stays attached to stable IDs even when order changes
    let studentState: PersistedState = {
      ...DEFAULT_PERSISTED_STATE,
      saved: { stable_dm_1: true },
    };
    studentState = applyMcqAnswer(studentState, l1After[0], 'a').state;
    const reorderedPayload = {
      ...replacePayload,
      questions: [replacePayload.questions[2], replacePayload.questions[1], replacePayload.questions[0]],
    };
    const reorderRes = await req('/api/admin/lecture-questions', {
      method: 'POST',
      token: API_TOKEN,
      body: JSON.stringify(reorderedPayload),
    });
    assert.equal(reorderRes.status, 200);
    const reorderedIM = (await (await req('/api/catalog/subjects/internal_medicine')).json()) as SubjectData;
    const movedQ = reorderedIM.questions.find((q) => q.id === 'stable_dm_1');
    assert.ok(movedQ);
    assert.equal(studentState.answers[movedQ.id], 'a');
    assert.equal(studentState.saved[movedQ.id], true);

    // Acceptance Test 3: append 1 existing + 1 new -> only new added
    const appendRes = await req('/api/admin/lecture-questions', {
      method: 'POST',
      token: API_TOKEN,
      body: JSON.stringify({
        subject: 'Internal Medicine',
        division: 'Endocrine & Rheumatology',
        lecture_code: 'L1',
        mode: 'append',
        questions: [
          replacePayload.questions[0],
          {
            id: 'stable_dm_4',
            type: 'mcq',
            stem: 'Is metformin safe in severe renal failure (eGFR < 30)?',
            options: [
              { label: 'A', text: 'True' },
              { label: 'B', text: 'False' },
            ],
            correct_answer: 'B',
            source_tags: ['Quiz 2'],
          },
        ],
      }),
    });
    assert.equal(appendRes.status, 200);
    const appendJson = (await appendRes.json()) as { diff: { addedCount: number; removedCount: number; newCount: number } };
    assert.equal(appendJson.diff.addedCount, 1);
    assert.equal(appendJson.diff.removedCount, 0);
    assert.equal(appendJson.diff.newCount, 4);

    // Acceptance Test 5: export lecture & re-import unchanged -> no diff
    const expRes = await req('/api/admin/lecture-questions?subject=Internal+Medicine&lecture_code=L1', {
      token: API_TOKEN,
    });
    assert.equal(expRes.status, 200);
    const exportedJson = await expRes.json();
    const roundTripRes = await req('/api/admin/lecture-questions?dry_run=1', {
      method: 'POST',
      token: API_TOKEN,
      body: JSON.stringify(exportedJson),
    });
    const roundTripJson = (await roundTripRes.json()) as { diff: { addedCount: number; removedCount: number; unchangedCount: number } };
    assert.equal(roundTripJson.diff.addedCount, 0);
    assert.equal(roundTripJson.diff.removedCount, 0);
    assert.equal(roundTripJson.diff.unchangedCount, 4);

    // Acceptance Test 4: create brand-new lecture via import
    const newLecRes = await req('/api/admin/lecture-questions', {
      method: 'POST',
      token: API_TOKEN,
      body: JSON.stringify({
        subject: 'Internal Medicine',
        division: 'Endocrine & Rheumatology',
        lecture_code: 'L99',
        lecture_title: 'Thyroid Storm Emergency',
        mode: 'replace',
        questions: [
          {
            type: 'mcq',
            stem: 'First drug to give in thyroid storm?',
            options: [
              { label: 'A', text: 'PTU' },
              { label: 'B', text: 'Iodine before thionamide' },
            ],
            correct_answer: 'A',
          },
        ],
      }),
    });
    assert.equal(newLecRes.status, 200);
    const newLecJson = (await newLecRes.json()) as { isNewLecture: boolean; lectureId: string; revisionId: string };
    assert.equal(newLecJson.isNewLecture, true);

    const withNewIM = (await (await req('/api/catalog/subjects/internal_medicine')).json()) as SubjectData;
    assert.equal(withNewIM.lectures.length, baseIM.lectures.length + 1);
    assert.equal(withNewIM.questions.filter((q) => q.lectureId === newLecJson.lectureId).length, 1);

    // Acceptance Test 6: rollback new lecture + rollback original L1 replace back to base count
    const rbNewRes = await req('/api/admin/lecture-rollback', {
      method: 'POST',
      token: API_TOKEN,
      body: JSON.stringify({ revisionId: newLecJson.revisionId }),
    });
    assert.equal(rbNewRes.status, 200);
    const afterRbNewIM = (await (await req('/api/catalog/subjects/internal_medicine')).json()) as SubjectData;
    assert.equal(afterRbNewIM.lectures.length, baseIM.lectures.length);

    const rbL1Res = await req('/api/admin/lecture-rollback', {
      method: 'POST',
      token: API_TOKEN,
      body: JSON.stringify({ revisionId: pubJson.revisionId }),
    });
    assert.equal(rbL1Res.status, 200);
    const restoredIM = (await (await req('/api/catalog/subjects/internal_medicine')).json()) as SubjectData;
    assert.equal(restoredIM.questions.filter((q) => q.lectureId === 'im_lec_1').length, l1Before.length);

    // Acceptance Test 8: invalid JSON & schema errors rejected, nothing published
    const invalidJsonRes = await req('/api/admin/lecture-questions', {
      method: 'POST',
      token: API_TOKEN,
      body: '{ not valid json',
    });
    assert.equal(invalidJsonRes.status, 400);

    const schemaErrRes = await req('/api/admin/lecture-questions', {
      method: 'POST',
      token: API_TOKEN,
      body: JSON.stringify({
        subject: 'Internal Medicine',
        lecture_code: 'L1',
        questions: [{ type: 'mcq', stem: 'Missing key', options: [{ label: 'A', text: '1' }, { label: 'B', text: '2' }] }],
      }),
    });
    assert.equal(schemaErrRes.status, 400);
    const schemaErrJson = (await schemaErrRes.json()) as { valid: boolean; errors: unknown[] };
    assert.equal(schemaErrJson.valid, false);
    assert.ok(schemaErrJson.errors.length >= 1);

    // Passcode login + HttpOnly cookie session + bad-bearer does NOT fall back to cookie
    const loginRes = await req('/api/admin/auth/login', {
      method: 'POST',
      ip: '10.0.0.2',
      body: JSON.stringify({ passcode: TEST_PASSCODE }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('Set-Cookie') || '';
    assert.match(setCookie, /HttpOnly/i);
    const cookieHeader = setCookie.split(';')[0];

    const sessionHistoryRes = await req('/api/admin/lecture-history', { cookie: cookieHeader });
    assert.equal(sessionHistoryRes.status, 200);

    const badBearerWithGoodCookie = await req('/api/admin/lecture-history', {
      cookie: cookieHeader,
      token: 'invalid-bearer',
      ip: '10.0.0.3',
    });
    assert.equal(badBearerWithGoodCookie.status, 401);

    // Rate limiting lockout after 5 failed passcode logins
    for (let i = 0; i < 4; i++) {
      const fail = await req('/api/admin/auth/login', {
        method: 'POST',
        ip: '10.0.0.99',
        body: JSON.stringify({ passcode: 'wrong' }),
      });
      assert.equal(fail.status, 401);
    }
    const locked = await req('/api/admin/auth/login', {
      method: 'POST',
      ip: '10.0.0.99',
      body: JSON.stringify({ passcode: 'wrong' }),
    });
    assert.equal(locked.status, 429);
    assert.ok(locked.headers.get('Retry-After'));

    // Server-side telemetry & reports ingestion and retrieval
    const evRes = await req('/api/telemetry/event', {
      method: 'POST',
      body: JSON.stringify({
        id: 'ev_test_1',
        type: 'question_answered',
        timestamp: Date.now(),
        dateKey: '2026-12-24',
        sessionId: 'sess_cross_device_1',
        subjectId: 'internal_medicine',
        lectureId: 'im_lec_1',
        questionId: 'im_q_1',
        isCorrect: true,
        mode: 'study',
      }),
    });
    assert.equal(evRes.status, 201);

    const repRes = await req('/api/reports', {
      method: 'POST',
      body: JSON.stringify({
        id: 'rep_test_1',
        createdAt: Date.now(),
        studentName: 'Test Student',
        category: 'Report Error in Question',
        questionRefText: 'IM L1 Q1',
        message: 'Check option B',
        status: 'open',
        deliveryStatus: 'sent',
      }),
    });
    assert.equal(repRes.status, 201);

    const telRes = await req('/api/admin/telemetry', { cookie: cookieHeader });
    assert.equal(telRes.status, 200);
    const telJson = (await telRes.json()) as { events: { id: string }[]; reports: { id: string }[] };
    assert.ok(telJson.events.some((e) => e.id === 'ev_test_1'));
    assert.ok(telJson.reports.some((r) => r.id === 'rep_test_1'));

    const toggleRes = await req('/api/admin/reports/rep_test_1', {
      method: 'PATCH',
      cookie: cookieHeader,
    });
    assert.equal(toggleRes.status, 200);
    const toggleJson = (await toggleRes.json()) as { report: { status: string } };
    assert.equal(toggleJson.report.status, 'resolved');
  } finally {
    close();
  }
});
