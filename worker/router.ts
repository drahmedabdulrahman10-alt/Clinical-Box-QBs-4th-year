import type {
  AdminReport,
  AnalyticsEvent,
  AnalyticsEventType,
  ReportCategory,
  SubjectData,
  SubjectsIndex,
} from '../src/types/qbank.ts';
import {
  applyLectureOverridesToIndex,
  applyLectureOverridesToSubject,
  exportLectureToSchema,
  resolveLectureFromSubject,
  resolveSubjectFromCatalog,
  validateAndNormalizeLectureImport,
} from '../shared/lectureImport.ts';
import {
  authenticateAdminRequest,
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  verifyAdminLogin,
  type AuthEnv,
} from './auth.ts';
import type { SqlDatabase } from './db.ts';
import {
  getAllOverrides,
  getArchivedQuestionsByIds,
  getCatalogVersions,
  getSubjectOverrides,
  insertAnalyticsEvent,
  listAnalyticsEvents,
  listLectureRevisions,
  listStudentReports,
  publishLectureUpdate,
  rollbackLectureRevision,
  toggleStudentReportStatus,
  upsertStudentReport,
} from './store.ts';

export type StaticAssetLoader = (assetPath: string) => Promise<string | null>;

const VALID_EVENT_TYPES = new Set<AnalyticsEventType>([
  'session_started',
  'question_answered',
  'report_submitted',
]);

const VALID_REPORT_CATEGORIES = new Set<ReportCategory>([
  'Report Error in Question',
  'Missing/Unclear Answer',
  'Suggestion / Feature Request',
  'General Message',
]);

function jsonResponse(
  data: unknown,
  status: number = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders || {}),
    },
  });
}

function authErrorResponse(result: {
  status: 401 | 429 | 503;
  error: string;
  retryAfterSeconds?: number;
}): Response {
  const headers: Record<string, string> = {};
  if (result.retryAfterSeconds) {
    headers['Retry-After'] = String(result.retryAfterSeconds);
  }
  return jsonResponse({ ok: false, error: result.error }, result.status, headers);
}

async function parseJsonBody(request: Request): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  try {
    const text = await request.text();
    if (!text.trim()) {
      return { ok: false, error: 'Request body is empty.' };
    }
    const data = JSON.parse(text);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON: ${err instanceof Error ? err.message : 'Unable to parse body'}`,
    };
  }
}

async function loadBaseSubjectsIndex(loadStaticAsset: StaticAssetLoader): Promise<SubjectsIndex> {
  const raw = await loadStaticAsset('data/subjects.json');
  if (!raw) throw new Error('Base subjects.json could not be loaded.');
  return JSON.parse(raw) as SubjectsIndex;
}

async function loadBaseSubjectData(
  filePath: string,
  loadStaticAsset: StaticAssetLoader
): Promise<SubjectData> {
  const clean = filePath.replace(/^\/+/, '').split('?')[0];
  const raw = await loadStaticAsset(clean);
  if (!raw) throw new Error(`Base subject file "${clean}" could not be loaded.`);
  return JSON.parse(raw) as SubjectData;
}

export async function handleApiRequest(
  request: Request,
  env: AuthEnv,
  db: SqlDatabase,
  loadStaticAsset: StaticAssetLoader
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  try {
    // ----------------------------------------------------------
    // Public Catalog Version & Live Question Endpoints
    // ----------------------------------------------------------
    if (method === 'GET' && path === '/api/catalog/version') {
      const versions = await getCatalogVersions(db);
      return jsonResponse(versions, 200, { 'Cache-Control': 'no-store' });
    }

    if (method === 'GET' && path === '/api/catalog/subjects') {
      const [baseIndex, overrides, versions] = await Promise.all([
        loadBaseSubjectsIndex(loadStaticAsset),
        getAllOverrides(db),
        getCatalogVersions(db),
      ]);

      const overriddenSubjectIds = Array.from(new Set(overrides.map((o) => o.subjectId)));
      const baseSubjectsById: Record<string, SubjectData> = {};
      await Promise.all(
        overriddenSubjectIds.map(async (sid) => {
          const entry = baseIndex.subjects.find((s) => s.id === sid);
          if (!entry) return;
          baseSubjectsById[sid] = await loadBaseSubjectData(entry.file, loadStaticAsset);
        })
      );

      const mergedIndex = applyLectureOverridesToIndex(
        baseIndex,
        baseSubjectsById,
        overrides,
        versions
      );
      return jsonResponse(mergedIndex, 200, {
        'Cache-Control': 'public, max-age=0, must-revalidate',
        'X-Content-Version': versions.contentVersion,
      });
    }

    if (method === 'GET' && path.startsWith('/api/catalog/subjects/')) {
      const subjectId = decodeURIComponent(path.slice('/api/catalog/subjects/'.length));
      if (!subjectId || subjectId.includes('/')) {
        return jsonResponse({ ok: false, error: 'Invalid subject ID.' }, 400);
      }

      const baseIndex = await loadBaseSubjectsIndex(loadStaticAsset);
      const entry = baseIndex.subjects.find((s) => s.id === subjectId);
      if (!entry) {
        return jsonResponse({ ok: false, error: `Unknown subject "${subjectId}".` }, 404);
      }

      const [baseData, overrides, versions] = await Promise.all([
        loadBaseSubjectData(entry.file, loadStaticAsset),
        getSubjectOverrides(db, entry.id),
        getCatalogVersions(db),
      ]);

      const merged = applyLectureOverridesToSubject(baseData, overrides);
      const subjectVersion = versions.subjectVersions[entry.id] || versions.contentVersion;
      return jsonResponse(merged, 200, {
        'Cache-Control': 'public, max-age=0, must-revalidate',
        'X-Content-Version': subjectVersion,
      });
    }

    if (method === 'POST' && path === '/api/questions/archived') {
      const body = await parseJsonBody(request);
      if (!body.ok || !body.data || typeof body.data !== 'object') {
        return jsonResponse({ ok: false, error: 'Expected JSON body with "ids" array.' }, 400);
      }
      const rawIds = (body.data as { ids?: unknown }).ids;
      if (!Array.isArray(rawIds)) {
        return jsonResponse({ ok: false, error: '"ids" must be an array of question IDs.' }, 400);
      }
      const ids = rawIds.filter((id): id is string => typeof id === 'string');
      const archived = await getArchivedQuestionsByIds(db, ids);
      return jsonResponse({ ok: true, archived });
    }

    // ----------------------------------------------------------
    // Public Anonymous Telemetry & Student Reports Ingestion
    // ----------------------------------------------------------
    if (method === 'POST' && path === '/api/telemetry/event') {
      const body = await parseJsonBody(request);
      if (!body.ok || !body.data || typeof body.data !== 'object') {
        return jsonResponse({ ok: false, error: 'Invalid telemetry payload.' }, 400);
      }
      const ev = body.data as Partial<AnalyticsEvent>;
      if (
        typeof ev.id !== 'string' ||
        !ev.id.trim() ||
        typeof ev.type !== 'string' ||
        !VALID_EVENT_TYPES.has(ev.type as AnalyticsEventType) ||
        typeof ev.sessionId !== 'string' ||
        !ev.sessionId.trim()
      ) {
        return jsonResponse({ ok: false, error: 'Missing required telemetry event fields.' }, 400);
      }
      const ts =
        typeof ev.timestamp === 'number' && Number.isFinite(ev.timestamp)
          ? ev.timestamp
          : Date.now();
      const dateKey =
        typeof ev.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ev.dateKey)
          ? ev.dateKey
          : new Date(ts).toISOString().slice(0, 10);

      await insertAnalyticsEvent(db, {
        id: ev.id.trim().slice(0, 120),
        type: ev.type as AnalyticsEventType,
        timestamp: ts,
        dateKey,
        sessionId: ev.sessionId.trim().slice(0, 120),
        subjectId: typeof ev.subjectId === 'string' ? ev.subjectId.slice(0, 80) : undefined,
        lectureId: typeof ev.lectureId === 'string' ? ev.lectureId.slice(0, 120) : undefined,
        questionId: typeof ev.questionId === 'string' ? ev.questionId.slice(0, 160) : undefined,
        questionType:
          ev.questionType === 'mcq' || ev.questionType === 'tf' || ev.questionType === 'written'
            ? ev.questionType
            : undefined,
        isCorrect: typeof ev.isCorrect === 'boolean' ? ev.isCorrect : null,
        mode: ev.mode === 'exam' || ev.mode === 'study' ? ev.mode : undefined,
        category:
          typeof ev.category === 'string' &&
          VALID_REPORT_CATEGORIES.has(ev.category as ReportCategory)
            ? (ev.category as ReportCategory)
            : undefined,
      });
      return jsonResponse({ ok: true }, 201);
    }

    if (method === 'POST' && path === '/api/reports') {
      const body = await parseJsonBody(request);
      if (!body.ok || !body.data || typeof body.data !== 'object') {
        return jsonResponse({ ok: false, error: 'Invalid report payload.' }, 400);
      }
      const r = body.data as Partial<AdminReport>;
      if (
        typeof r.id !== 'string' ||
        !r.id.trim() ||
        typeof r.message !== 'string' ||
        !r.message.trim()
      ) {
        return jsonResponse({ ok: false, error: 'Report id and message are required.' }, 400);
      }
      const category: ReportCategory =
        typeof r.category === 'string' && VALID_REPORT_CATEGORIES.has(r.category as ReportCategory)
          ? (r.category as ReportCategory)
          : 'General Message';

      await upsertStudentReport(db, {
        id: r.id.trim().slice(0, 120),
        createdAt:
          typeof r.createdAt === 'number' && Number.isFinite(r.createdAt)
            ? r.createdAt
            : Date.now(),
        studentName:
          typeof r.studentName === 'string' && r.studentName.trim()
            ? r.studentName.trim().slice(0, 160)
            : 'Clinical Box Student',
        category,
        questionRefText:
          typeof r.questionRefText === 'string' ? r.questionRefText.trim().slice(0, 500) : '',
        message: r.message.trim().slice(0, 4000),
        status: r.status === 'resolved' ? 'resolved' : 'open',
        deliveryStatus: r.deliveryStatus === 'saved_offline' ? 'saved_offline' : 'sent',
        subjectId: typeof r.subjectId === 'string' ? r.subjectId.slice(0, 80) : undefined,
        subjectCode: typeof r.subjectCode === 'string' ? r.subjectCode.slice(0, 20) : undefined,
        subjectName: typeof r.subjectName === 'string' ? r.subjectName.slice(0, 120) : undefined,
        lectureId: typeof r.lectureId === 'string' ? r.lectureId.slice(0, 120) : undefined,
        lectureCode: typeof r.lectureCode === 'string' ? r.lectureCode.slice(0, 40) : undefined,
        lectureTitle: typeof r.lectureTitle === 'string' ? r.lectureTitle.slice(0, 200) : undefined,
        questionId: typeof r.questionId === 'string' ? r.questionId.slice(0, 160) : undefined,
        questionNum: typeof r.questionNum === 'string' ? r.questionNum.slice(0, 40) : undefined,
        stemPreview: typeof r.stemPreview === 'string' ? r.stemPreview.slice(0, 240) : undefined,
      });
      return jsonResponse({ ok: true }, 201);
    }

    // ----------------------------------------------------------
    // Admin Session Authentication Endpoints
    // ----------------------------------------------------------
    if (method === 'POST' && path === '/api/admin/auth/login') {
      const body = await parseJsonBody(request);
      if (!body.ok || !body.data || typeof body.data !== 'object') {
        return jsonResponse({ ok: false, error: 'Please provide passcode in JSON body.' }, 400);
      }
      const passcode =
        typeof (body.data as { passcode?: unknown }).passcode === 'string'
          ? (body.data as { passcode: string }).passcode
          : '';
      const result = await verifyAdminLogin(request, passcode, env, db);
      if (!result.ok) {
        return authErrorResponse(result);
      }
      return jsonResponse(
        { ok: true, authenticated: true },
        200,
        { 'Set-Cookie': buildSessionCookieHeader(result.sessionToken, request) }
      );
    }

    if (method === 'GET' && path === '/api/admin/auth/session') {
      const auth = await authenticateAdminRequest(request, env, db);
      return jsonResponse({
        ok: true,
        authenticated: auth.ok,
        configured: Boolean((env.ADMIN_PASSCODE_HASH || '').trim()),
      });
    }

    if (method === 'POST' && path === '/api/admin/auth/logout') {
      return jsonResponse(
        { ok: true, authenticated: false },
        200,
        { 'Set-Cookie': buildClearSessionCookieHeader(request) }
      );
    }

    // ----------------------------------------------------------
    // Protected Admin Endpoints (Bearer Token OR Session Cookie)
    // ----------------------------------------------------------
    if (path.startsWith('/api/admin/')) {
      const auth = await authenticateAdminRequest(request, env, db);
      if (!auth.ok) {
        return authErrorResponse(auth);
      }

      if (method === 'GET' && path === '/api/admin/telemetry') {
        const [events, reports] = await Promise.all([
          listAnalyticsEvents(db, 5000),
          listStudentReports(db, 500),
        ]);
        return jsonResponse({ ok: true, source: 'server', events, reports });
      }

      if (method === 'PATCH' && path.startsWith('/api/admin/reports/')) {
        const reportId = decodeURIComponent(path.slice('/api/admin/reports/'.length));
        if (!reportId || reportId.includes('/')) {
          return jsonResponse({ ok: false, error: 'Invalid report ID.' }, 400);
        }
        const updated = await toggleStudentReportStatus(db, reportId);
        if (!updated) {
          return jsonResponse({ ok: false, error: 'Report not found.' }, 404);
        }
        return jsonResponse({ ok: true, report: updated });
      }

      if (method === 'GET' && path === '/api/admin/lecture-questions') {
        const rawSubject = url.searchParams.get('subject') || '';
        const rawLectureCode = url.searchParams.get('lecture_code') || '';
        const rawDivision = url.searchParams.get('division') || '';
        const rawLectureId = url.searchParams.get('lecture_id') || '';

        if (!rawSubject.trim() || (!rawLectureCode.trim() && !rawLectureId.trim())) {
          return jsonResponse(
            {
              ok: false,
              error: 'Query parameters "subject" and "lecture_code" (or "lecture_id") are required.',
            },
            400
          );
        }

        const baseIndex = await loadBaseSubjectsIndex(loadStaticAsset);
        const subjectEntry = resolveSubjectFromCatalog(rawSubject, baseIndex.subjects);
        if (!subjectEntry) {
          return jsonResponse({ ok: false, error: `Unknown subject "${rawSubject}".` }, 404);
        }

        const [baseData, overrides] = await Promise.all([
          loadBaseSubjectData(subjectEntry.file, loadStaticAsset),
          getSubjectOverrides(db, subjectEntry.id),
        ]);
        const mergedData = applyLectureOverridesToSubject(baseData, overrides);

        const lecture = resolveLectureFromSubject(mergedData, {
          lectureId: rawLectureId || null,
          division: rawDivision || null,
          lectureCode: rawLectureCode || null,
        });
        if (!lecture) {
          return jsonResponse(
            {
              ok: false,
              error: `Lecture "${rawLectureId || rawLectureCode}" not found in ${subjectEntry.name}.`,
            },
            404
          );
        }

        const exported = exportLectureToSchema(mergedData, lecture);
        return jsonResponse(exported, 200);
      }

      if (method === 'POST' && path === '/api/admin/lecture-questions') {
        const dryRun =
          url.searchParams.get('dry_run') === '1' ||
          url.searchParams.get('dry_run') === 'true';

        const parsed = await parseJsonBody(request);
        if (!parsed.ok) {
          return jsonResponse(
            {
              ok: false,
              valid: false,
              errors: [{ questionIndex: null, field: 'json', message: parsed.error }],
            },
            400
          );
        }

        const baseIndex = await loadBaseSubjectsIndex(loadStaticAsset);
        const rawRoot =
          parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
            ? (parsed.data as Record<string, unknown>)
            : null;
        const rawSubject = rawRoot && typeof rawRoot.subject === 'string' ? rawRoot.subject : '';
        const subjectEntry = rawSubject
          ? resolveSubjectFromCatalog(rawSubject, baseIndex.subjects)
          : null;

        let mergedSubjectData: SubjectData | null = null;
        if (subjectEntry) {
          const [baseData, overrides] = await Promise.all([
            loadBaseSubjectData(subjectEntry.file, loadStaticAsset),
            getSubjectOverrides(db, subjectEntry.id),
          ]);
          mergedSubjectData = applyLectureOverridesToSubject(baseData, overrides);
        }

        const preview = validateAndNormalizeLectureImport(
          parsed.data,
          baseIndex.subjects,
          mergedSubjectData
        );

        if (!preview.valid || !preview.subjectId || !preview.subjectCode || !preview.subjectName || !preview.lecture || !preview.diff) {
          return jsonResponse(
            {
              ok: false,
              valid: false,
              dryRun,
              errors: preview.errors,
              warnings: preview.warnings,
            },
            400
          );
        }

        const summary = {
          subjectId: preview.subjectId,
          subjectCode: preview.subjectCode,
          subjectName: preview.subjectName,
          lectureId: preview.lecture.id,
          lectureCode: preview.lecture.code,
          lectureTitle: preview.lecture.title,
          division: preview.lecture.group,
          isNewLecture: preview.isNewLecture,
          mode: preview.mode,
          diff: preview.diff,
          warnings: preview.warnings,
        };

        if (dryRun) {
          return jsonResponse({
            ok: true,
            valid: true,
            dryRun: true,
            ...summary,
          });
        }

        const previousLecture =
          mergedSubjectData?.lectures.find((l) => l.id === preview.lecture!.id) ?? null;
        const previousQuestions = mergedSubjectData
          ? mergedSubjectData.questions.filter((q) => q.lectureId === preview.lecture!.id)
          : [];

        const published = await publishLectureUpdate(db, {
          subjectId: preview.subjectId,
          subjectCode: preview.subjectCode,
          subjectName: preview.subjectName,
          lecture: preview.lecture,
          isNewLecture: preview.isNewLecture,
          mode: preview.mode,
          previousLecture,
          previousQuestions,
          finalQuestions: preview.finalQuestions,
          diff: preview.diff,
          actor: auth.actor,
        });

        return jsonResponse({
          ok: true,
          valid: true,
          dryRun: false,
          published: true,
          revisionId: published.revisionId,
          contentVersion: published.contentVersion,
          updatedAt: published.updatedAt,
          ...summary,
        });
      }

      if (method === 'GET' && path === '/api/admin/lecture-history') {
        const subjectId = url.searchParams.get('subjectId') || undefined;
        const lectureId = url.searchParams.get('lectureId') || undefined;
        const limitRaw = Number.parseInt(url.searchParams.get('limit') || '100', 10);
        const revisions = await listLectureRevisions(db, {
          subjectId,
          lectureId,
          limit: Number.isFinite(limitRaw) ? limitRaw : 100,
        });
        return jsonResponse({ ok: true, revisions });
      }

      if (method === 'POST' && path === '/api/admin/lecture-rollback') {
        const body = await parseJsonBody(request);
        if (!body.ok || !body.data || typeof body.data !== 'object') {
          return jsonResponse({ ok: false, error: 'Expected JSON body with "revisionId".' }, 400);
        }
        const revisionId =
          typeof (body.data as { revisionId?: unknown }).revisionId === 'string'
            ? (body.data as { revisionId: string }).revisionId.trim()
            : '';
        if (!revisionId) {
          return jsonResponse({ ok: false, error: 'Missing required field "revisionId".' }, 400);
        }

        const result = await rollbackLectureRevision(db, revisionId, auth.actor);
        if (!result) {
          return jsonResponse({ ok: false, error: `Revision "${revisionId}" not found.` }, 404);
        }

        return jsonResponse({ ok: true, ...result });
      }
    }

    return jsonResponse({ ok: false, error: `API route not found: ${method} ${path}` }, 404);
  } catch (err) {
    console.error('[Clinical Box API Error]', err);
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'Internal server error.' },
      500
    );
  }
}
