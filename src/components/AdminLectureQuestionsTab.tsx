import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { SubjectData, SubjectIndexEntry } from '../types/qbank.ts';
import type {
  LectureImportDiff,
  LectureImportMode,
  LectureRevisionSummary,
  LectureValidationError,
} from '../../shared/lectureImport.ts';
import { formatDivisionLabel } from '../utils/qbankLogic.ts';
import { triggerFileDownload } from '../utils/analytics.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface AdminLectureQuestionsTabProps {
  subjectsIndex: SubjectIndexEntry[];
  loadedSubjects: Record<string, SubjectData>;
  onCatalogUpdated: () => Promise<void>;
  onNotify: (msg: string) => void;
}

interface PreviewResponse {
  ok: boolean;
  valid: boolean;
  dryRun: boolean;
  published?: boolean;
  revisionId?: string;
  contentVersion?: string;
  subjectId?: string;
  subjectCode?: string;
  subjectName?: string;
  lectureId?: string;
  lectureCode?: string;
  lectureTitle?: string;
  division?: string;
  isNewLecture?: boolean;
  mode?: LectureImportMode;
  diff?: LectureImportDiff;
  errors?: LectureValidationError[];
  warnings?: string[];
  error?: string;
}

export function AdminLectureQuestionsTab({
  subjectsIndex,
  loadedSubjects,
  onCatalogUpdated,
  onNotify,
}: AdminLectureQuestionsTabProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    () => subjectsIndex[0]?.id || ''
  );
  const [selectedDivision, setSelectedDivision] = useState<string>('all');
  const [selectedLectureId, setSelectedLectureId] = useState<string>('');
  const [isNewLectureMode, setIsNewLectureMode] = useState<boolean>(false);
  const [newLectureCode, setNewLectureCode] = useState<string>('');
  const [newLectureTitle, setNewLectureTitle] = useState<string>('');
  const [newLectureDivision, setNewLectureDivision] = useState<string>('');
  const [importMode, setImportMode] = useState<LectureImportMode>('replace');

  const [jsonText, setJsonText] = useState<string>('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState<boolean>(false);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [previewResult, setPreviewResult] = useState<PreviewResponse | null>(null);
  const [publishSuccess, setPublishSuccess] = useState<PreviewResponse | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  // History & rollback state
  const [revisions, setRevisions] = useState<LectureRevisionSummary[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);
  const [pendingRollback, setPendingRollback] = useState<LectureRevisionSummary | null>(null);
  const [isRollingBack, setIsRollingBack] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedSubject = useMemo(
    () => subjectsIndex.find((s) => s.id === selectedSubjectId) || subjectsIndex[0] || null,
    [subjectsIndex, selectedSubjectId]
  );

  const subjectData = selectedSubject ? loadedSubjects[selectedSubject.id] || null : null;

  const divisions = useMemo(() => {
    if (!subjectData) return selectedSubject?.divisions || [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const d of subjectData.subject.divisions || []) {
      const trimmed = d.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        list.push(trimmed);
      }
    }
    for (const l of subjectData.lectures) {
      const g = (l.group || 'lectures').trim() || 'lectures';
      if (!seen.has(g)) {
        seen.add(g);
        list.push(g);
      }
    }
    return list;
  }, [subjectData, selectedSubject]);

  const lecturesInDivision = useMemo(() => {
    if (!subjectData) return [];
    if (selectedDivision === 'all') return subjectData.lectures;
    return subjectData.lectures.filter(
      (l) => ((l.group || 'lectures').trim() || 'lectures') === selectedDivision
    );
  }, [subjectData, selectedDivision]);

  const questionCountByLecture = useMemo(() => {
    const map = new Map<string, number>();
    if (!subjectData) return map;
    for (const q of subjectData.questions) {
      map.set(q.lectureId, (map.get(q.lectureId) || 0) + 1);
    }
    return map;
  }, [subjectData]);

  // Keep selectedSubjectId valid
  useEffect(() => {
    if (!selectedSubjectId && subjectsIndex.length > 0) {
      setSelectedSubjectId(subjectsIndex[0].id);
    }
  }, [selectedSubjectId, subjectsIndex]);

  // Reset division & lecture when subject changes
  useEffect(() => {
    setSelectedDivision('all');
    setSelectedLectureId(subjectData?.lectures[0]?.id || '');
    setNewLectureDivision(divisions[0] || 'lectures');
    setPreviewResult(null);
    setPublishSuccess(null);
    setParseError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSubjectId]);

  useEffect(() => {
    if (isNewLectureMode) return;
    if (lecturesInDivision.length > 0) {
      const stillValid = lecturesInDivision.some((l) => l.id === selectedLectureId);
      if (!stillValid) setSelectedLectureId(lecturesInDivision[0].id);
    } else {
      setSelectedLectureId('');
    }
  }, [lecturesInDivision, selectedLectureId, isNewLectureMode]);

  const selectedLecture = useMemo(
    () => lecturesInDivision.find((l) => l.id === selectedLectureId) || null,
    [lecturesInDivision, selectedLectureId]
  );

  const loadHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const res = await fetch('/api/admin/lecture-history?limit=50', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; revisions?: LectureRevisionSummary[] };
      if (data.ok && Array.isArray(data.revisions)) {
        setRevisions(data.revisions);
      }
    } catch {
      // Ignore network failure while offline
    } finally {
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const clearPreviewState = () => {
    setPreviewResult(null);
    setPublishSuccess(null);
    setParseError(null);
  };

  const fetchCurrentLectureExport = async (): Promise<Record<string, unknown> | null> => {
    if (!selectedSubject || !selectedLecture) return null;
    const params = new URLSearchParams({
      subject: selectedSubject.name,
      lecture_code: selectedLecture.code,
      lecture_id: selectedLecture.id,
    });
    if (selectedLecture.group) params.set('division', selectedLecture.group);
    const res = await fetch(`/api/admin/lecture-questions?${params.toString()}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `Failed to export lecture (${res.status})`);
    }
    return (await res.json()) as Record<string, unknown>;
  };

  const handleExportLecture = async () => {
    if (!selectedSubject || !selectedLecture) return;
    setIsExporting(true);
    try {
      const exported = await fetchCurrentLectureExport();
      if (!exported) return;
      const safeCode = selectedLecture.code.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      triggerFileDownload(
        JSON.stringify(exported, null, 2),
        `${selectedSubject.id}-${safeCode}-questions.json`,
        'application/json'
      );
      onNotify(`Exported ${selectedSubject.code} ${selectedLecture.code} as JSON`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const handleLoadIntoEditor = async () => {
    if (!selectedSubject || !selectedLecture) return;
    setIsExporting(true);
    clearPreviewState();
    try {
      const exported = await fetchCurrentLectureExport();
      if (!exported) return;
      exported.mode = importMode;
      setJsonText(JSON.stringify(exported, null, 2));
      setUploadedFileName(null);
      onNotify(`Loaded ${selectedSubject.code} ${selectedLecture.code} into editor`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load lecture');
    } finally {
      setIsExporting(false);
    }
  };

  const handleInsertTemplate = () => {
    if (!selectedSubject) return;
    const division = isNewLectureMode
      ? newLectureDivision.trim() || divisions[0] || 'lectures'
      : selectedLecture?.group || divisions[0] || 'lectures';
    const template = {
      subject: selectedSubject.name,
      division,
      lecture_code: isNewLectureMode
        ? newLectureCode.trim() || 'L_NEW'
        : selectedLecture?.code || 'L1',
      lecture_title: isNewLectureMode
        ? newLectureTitle.trim() || 'New Lecture Title'
        : selectedLecture?.title || 'Lecture Title',
      ...(isNewLectureMode || !selectedLecture ? {} : { lecture_id: selectedLecture.id }),
      mode: importMode,
      questions: [
        {
          type: 'mcq',
          stem: 'Sample question stem?',
          options: [
            { label: 'A', text: 'First option' },
            { label: 'B', text: 'Second option' },
            { label: 'C', text: 'Third option' },
            { label: 'D', text: 'Fourth option' },
          ],
          correct_answer: 'A',
          source_tags: ['Mid 62'],
          explanation: 'Optional explanation.',
        },
      ],
    };
    setJsonText(JSON.stringify(template, null, 2));
    setUploadedFileName(null);
    clearPreviewState();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setJsonText(content);
      setUploadedFileName(file.name);
      clearPreviewState();
    };
    reader.onerror = () => {
      setParseError('Could not read the selected file.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const buildPayloadFromEditor = (): { ok: true; payload: Record<string, unknown> } | { ok: false; error: string } => {
    const trimmed = jsonText.trim();
    if (!trimmed) {
      return { ok: false, error: 'Please paste JSON or upload a .json lecture file first.' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      return {
        ok: false,
        error: `Invalid JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse'}`,
      };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Top-level JSON value must be an object.' };
    }

    const payload = { ...(parsed as Record<string, unknown>) };

    // Only fill missing header fields from dropdown selection; never override explicit JSON values
    if (selectedSubject && payload.subject === undefined) {
      payload.subject = selectedSubject.name;
    }
    if (isNewLectureMode) {
      if (payload.lecture_code === undefined && newLectureCode.trim()) {
        payload.lecture_code = newLectureCode.trim();
      }
      if (payload.lecture_title === undefined && newLectureTitle.trim()) {
        payload.lecture_title = newLectureTitle.trim();
      }
      if (payload.division === undefined && newLectureDivision.trim()) {
        payload.division = newLectureDivision.trim();
      }
    } else if (selectedLecture) {
      if (payload.lecture_code === undefined) {
        payload.lecture_code = selectedLecture.code;
      }
      if (payload.lecture_title === undefined) {
        payload.lecture_title = selectedLecture.title;
      }
      if (payload.division === undefined && selectedLecture.group) {
        payload.division = selectedLecture.group;
      }
      if (payload.lecture_id === undefined) {
        payload.lecture_id = selectedLecture.id;
      }
    }
    if (payload.mode === undefined) {
      payload.mode = importMode;
    }

    return { ok: true, payload };
  };

  const handleValidatePreview = async () => {
    clearPreviewState();
    const built = buildPayloadFromEditor();
    if (!built.ok) {
      setParseError(built.error);
      return;
    }

    setIsValidating(true);
    try {
      const res = await fetch('/api/admin/lecture-questions?dry_run=1', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(built.payload),
      });
      const data = (await res.json()) as PreviewResponse;
      setPreviewResult(data);
      if (!res.ok && !data.errors) {
        setParseError(data.error || `Validation failed (${res.status})`);
      }
    } catch {
      setParseError('Could not reach server to validate payload.');
    } finally {
      setIsValidating(false);
    }
  };

  const handlePublish = async () => {
    const built = buildPayloadFromEditor();
    if (!built.ok) {
      setParseError(built.error);
      return;
    }

    setIsPublishing(true);
    setParseError(null);
    try {
      const res = await fetch('/api/admin/lecture-questions', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(built.payload),
      });
      const data = (await res.json()) as PreviewResponse;
      if (!res.ok || !data.ok || !data.published) {
        setPreviewResult(data);
        setParseError(data.error || 'Publish rejected due to validation errors.');
        return;
      }

      setPublishSuccess(data);
      setPreviewResult(null);
      onNotify(
        `Published ${data.subjectCode} ${data.lectureCode} (${data.diff?.newCount ?? 0} Qs)`
      );
      await onCatalogUpdated();
      await loadHistory();
    } catch {
      setParseError('Network error while publishing lecture update.');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleConfirmRollback = async () => {
    if (!pendingRollback) return;
    setIsRollingBack(true);
    try {
      const res = await fetch('/api/admin/lecture-rollback', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revisionId: pendingRollback.revisionId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        lectureCode?: string;
        restoredCount?: number;
        removedNewLecture?: boolean;
      };
      if (!res.ok || !data.ok) {
        onNotify(data.error || 'Rollback failed');
        return;
      }
      onNotify(
        data.removedNewLecture
          ? `Rolled back & removed new lecture ${data.lectureCode}`
          : `Rolled back ${data.lectureCode} to ${data.restoredCount} questions`
      );
      setPendingRollback(null);
      await onCatalogUpdated();
      await loadHistory();
    } catch {
      onNotify('Network error during rollback');
    } finally {
      setIsRollingBack(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Target Lecture Selector + Export */}
      <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--ink-strong)]">
              Per-Lecture Question Manager
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Replace or append one lecture&apos;s question set server-side without redeploying or breaking student progress.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsNewLectureMode((v) => !v);
                clearPreviewState();
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                isNewLectureMode
                  ? 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)]'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isNewLectureMode ? 'Creating New Lecture' : 'New Lecture'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label htmlFor="lq-subject" className="mb-1 block text-[11px] font-bold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
              Subject
            </label>
            <select
              id="lq-subject"
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-strong)]"
            >
              {subjectsIndex.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code}) — {s.totalLectures} Lecs · {s.totalQuestions} Qs
                </option>
              ))}
            </select>
          </div>

          {isNewLectureMode ? (
            <>
              <div>
                <label htmlFor="lq-new-div" className="mb-1 block text-[11px] font-bold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                  Division
                </label>
                <input
                  id="lq-new-div"
                  list="lq-division-suggestions"
                  value={newLectureDivision}
                  onChange={(e) => {
                    setNewLectureDivision(e.target.value);
                    clearPreviewState();
                  }}
                  placeholder={divisions[0] || 'lectures'}
                  className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-strong)]"
                />
                <datalist id="lq-division-suggestions">
                  {divisions.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-[100px_1fr] gap-2">
                <div>
                  <label htmlFor="lq-new-code" className="mb-1 block text-[11px] font-bold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                    Code
                  </label>
                  <input
                    id="lq-new-code"
                    value={newLectureCode}
                    onChange={(e) => {
                      setNewLectureCode(e.target.value);
                      clearPreviewState();
                    }}
                    placeholder="L99"
                    className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-strong)]"
                  />
                </div>
                <div>
                  <label htmlFor="lq-new-title" className="mb-1 block text-[11px] font-bold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                    New Lecture Title
                  </label>
                  <input
                    id="lq-new-title"
                    value={newLectureTitle}
                    onChange={(e) => {
                      setNewLectureTitle(e.target.value);
                      clearPreviewState();
                    }}
                    placeholder="e.g. Thyroid storm"
                    className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-strong)]"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="lq-division" className="mb-1 block text-[11px] font-bold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                  Division
                </label>
                <select
                  id="lq-division"
                  value={selectedDivision}
                  onChange={(e) => setSelectedDivision(e.target.value)}
                  className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-strong)]"
                >
                  <option value="all">All Divisions ({subjectData?.lectures.length || 0})</option>
                  {divisions.map((d) => (
                    <option key={d} value={d}>
                      {formatDivisionLabel(d)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="lq-lecture" className="mb-1 block text-[11px] font-bold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                  Lecture
                </label>
                <select
                  id="lq-lecture"
                  value={selectedLectureId}
                  onChange={(e) => {
                    setSelectedLectureId(e.target.value);
                    clearPreviewState();
                  }}
                  className="h-9 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-strong)]"
                >
                  {lecturesInDivision.map((lec) => (
                    <option key={lec.id} value={lec.id}>
                      {lec.code} — {lec.shortTitle} ({questionCountByLecture.get(lec.id) || 0} Qs)
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>

        {/* Action Row: Mode + Export + Load */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3.5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
              Default Mode:
            </span>
            <div className="inline-flex rounded-[8px] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5">
              {(['replace', 'append'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setImportMode(m);
                    clearPreviewState();
                  }}
                  className={`h-7 rounded-[6px] px-3 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    importMode === m
                      ? 'bg-[var(--navy)] text-white'
                      : 'text-[var(--ink-body)] hover:text-[var(--ink-strong)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleInsertTemplate}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
            >
              <FileJson className="h-3.5 w-3.5" />
              <span>Template</span>
            </button>
            {!isNewLectureMode && selectedLecture && (
              <>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => void handleLoadIntoEditor()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isExporting ? 'animate-spin' : ''}`} />
                  <span>Load Current</span>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => void handleExportLecture()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--blue)]/40 bg-[var(--blue-soft)] px-3 text-xs font-semibold text-[var(--blue)] hover:bg-[var(--blue)] hover:text-white disabled:opacity-60 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Lecture JSON</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* JSON Upload / Paste Editor */}
      <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--ink-strong)]">
              Import Lecture JSON
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Upload a `.json` file or paste JSON below. Extra fields are safely ignored; `case` questions map to Clinical Case flashcards.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{uploadedFileName ? `File: ${uploadedFileName}` : 'Upload JSON File'}</span>
            </button>
          </div>
        </div>

        <textarea
          aria-label="Lecture questions JSON editor"
          spellCheck={false}
          dir="ltr"
          value={jsonText}
          onChange={(e) => {
            setJsonText(e.target.value);
            clearPreviewState();
          }}
          placeholder='{ "subject": "Internal Medicine", "division": "Endocrine & Rheumatology", "lecture_code": "L1", "lecture_title": "...", "mode": "replace", "questions": [...] }'
          className="cb-scroll min-h-[240px] w-full resize-y rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3.5 font-mono text-[12px] leading-relaxed text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
        />

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-[var(--ink-muted)]">
            {jsonText.trim()
              ? `${jsonText.length.toLocaleString()} characters ready`
              : 'Paste or upload one lecture JSON payload'}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isValidating || !jsonText.trim()}
              onClick={() => void handleValidatePreview()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-[var(--navy)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--navy)] hover:bg-[var(--navy)] hover:text-white disabled:opacity-50 dark:border-[var(--blue)] dark:text-[var(--blue)] dark:hover:bg-[var(--blue)] dark:hover:text-white cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{isValidating ? 'Validating...' : 'Validate & Preview'}</span>
            </button>

            <button
              type="button"
              disabled={isPublishing || !previewResult?.valid}
              onClick={() => void handlePublish()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[var(--emerald)] px-4 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              <span>{isPublishing ? 'Publishing...' : 'Confirm & Publish'}</span>
            </button>
          </div>
        </div>

        {/* Client-side JSON Parse Error */}
        {parseError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-[10px] border border-[var(--crimson)]/40 bg-[var(--crimson-soft)] px-4 py-3 text-xs font-semibold text-[var(--crimson)]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{parseError}</span>
          </div>
        )}

        {/* Validation Errors List */}
        {previewResult && !previewResult.valid && previewResult.errors && previewResult.errors.length > 0 && (
          <div
            role="alert"
            className="mt-4 rounded-[10px] border border-[var(--crimson)]/40 bg-[var(--crimson-soft)] p-4"
          >
            <div className="mb-2 flex items-center gap-2 text-xs font-bold text-[var(--crimson)]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Validation failed — {previewResult.errors.length} {previewResult.errors.length === 1 ? 'error' : 'errors'} found (nothing published)
              </span>
            </div>
            <ul className="space-y-1.5 text-xs text-[var(--ink-strong)]">
              {previewResult.errors.map((err, idx) => (
                <li key={idx} className="rounded-md bg-[var(--bg-surface)]/80 px-3 py-1.5 font-mono text-[11.5px]">
                  <strong className="text-[var(--crimson)]">
                    {err.questionIndex !== null ? `Q#${err.questionIndex} · ` : 'Root · '}
                    {err.field}:
                  </strong>{' '}
                  {err.message}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Valid Diff Preview */}
        {previewResult && previewResult.valid && previewResult.diff && (
          <div className="mt-4 rounded-[10px] border border-[var(--blue)]/35 bg-[var(--blue-soft)]/45 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[var(--ink-strong)]">
                Preview Ready · {previewResult.subjectCode} · {previewResult.division} · {previewResult.lectureCode} ({previewResult.lectureTitle})
                {previewResult.isNewLecture && (
                  <span className="ml-2 rounded-[5px] bg-[var(--emerald)] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    NEW LECTURE
                  </span>
                )}
              </div>
              <span className="rounded-[5px] bg-[var(--navy)] px-2 py-0.5 text-[10.5px] font-bold uppercase text-white">
                Mode: {previewResult.mode}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-surface)] p-2.5 text-center">
                <div className="text-[10.5px] font-semibold uppercase text-[var(--ink-muted)]">Current</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--ink-strong)]">
                  {previewResult.diff.currentCount}
                </div>
              </div>
              <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-surface)] p-2.5 text-center">
                <div className="text-[10.5px] font-semibold uppercase text-[var(--ink-muted)]">New Total</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--blue)]">
                  {previewResult.diff.newCount}
                </div>
              </div>
              <div className="rounded-[8px] border border-[var(--emerald)]/35 bg-[var(--emerald-soft)] p-2.5 text-center">
                <div className="text-[10.5px] font-semibold uppercase text-[var(--emerald)]">Added</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--emerald)]">
                  +{previewResult.diff.addedCount}
                </div>
              </div>
              <div className="rounded-[8px] border border-[var(--crimson)]/35 bg-[var(--crimson-soft)] p-2.5 text-center">
                <div className="text-[10.5px] font-semibold uppercase text-[var(--crimson)]">Removed</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--crimson)]">
                  -{previewResult.diff.removedCount}
                </div>
              </div>
              <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-surface)] p-2.5 text-center">
                <div className="text-[10.5px] font-semibold uppercase text-[var(--ink-muted)]">Unchanged</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--ink-heading)]">
                  {previewResult.diff.unchangedCount}
                </div>
              </div>
            </div>

            {previewResult.diff.orderChanged && (
              <div className="text-xs font-semibold text-[var(--blue)]">
                Display order changed — matching question IDs preserve all student progress.
              </div>
            )}

            {(previewResult.diff.addedPreviews.length > 0 || previewResult.diff.removedPreviews.length > 0) && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {previewResult.diff.addedPreviews.length > 0 && (
                  <div className="rounded-[8px] border border-[var(--emerald)]/30 bg-[var(--bg-surface)] p-3">
                    <div className="mb-1.5 text-[11px] font-bold uppercase text-[var(--emerald)]">
                      Added Questions ({previewResult.diff.addedCount})
                    </div>
                    <ul className="space-y-1 text-[11.5px] text-[var(--ink-heading)]">
                      {previewResult.diff.addedPreviews.slice(0, 8).map((q) => (
                        <li key={q.id} className="truncate">
                          <span className="font-mono text-[10.5px] uppercase text-[var(--emerald)]">[{q.type}]</span>{' '}
                          {q.stemPreview}
                          {q.imageMissing ? ' (image missing)' : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {previewResult.diff.removedPreviews.length > 0 && (
                  <div className="rounded-[8px] border border-[var(--crimson)]/30 bg-[var(--bg-surface)] p-3">
                    <div className="mb-1.5 text-[11px] font-bold uppercase text-[var(--crimson)]">
                      Removed Questions ({previewResult.diff.removedCount} — archived safely)
                    </div>
                    <ul className="space-y-1 text-[11.5px] text-[var(--ink-heading)]">
                      {previewResult.diff.removedPreviews.slice(0, 8).map((q) => (
                        <li key={q.id} className="truncate">
                          <span className="font-mono text-[10.5px] uppercase text-[var(--crimson)]">[{q.type}]</span>{' '}
                          {q.stemPreview}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Published Success Summary */}
        {publishSuccess && (
          <div
            role="status"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--emerald)]/45 bg-[var(--emerald-soft)] px-4 py-3 text-xs text-[var(--ink-strong)]"
          >
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--emerald)]" />
              <span>
                Published <strong>{publishSuccess.subjectCode} {publishSuccess.lectureCode}</strong> ({publishSuccess.lectureTitle}) — now{' '}
                <strong>{publishSuccess.diff?.newCount ?? 0} questions</strong> (
                +{publishSuccess.diff?.addedCount ?? 0} / -{publishSuccess.diff?.removedCount ?? 0} / {publishSuccess.diff?.unchangedCount ?? 0} unchanged). Live version:{' '}
                <code className="font-mono">{publishSuccess.contentVersion}</code>.
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Update History & One-Click Rollback */}
      <section className="overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--blue)]" />
            <div>
              <h3 className="text-sm font-bold text-[var(--ink-strong)]">
                Update History &amp; Rollback
              </h3>
              <p className="text-xs text-[var(--ink-muted)]">
                Restore any lecture to its exact previous version in one click
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isLoadingHistory}
            onClick={() => void loadHistory()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingHistory ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {revisions.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[var(--ink-muted)]">
            No lecture updates have been published yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-canvas)] text-[11px] font-bold uppercase tracking-[0.45px] text-[var(--ink-muted)]">
                  <th className="px-5 py-3">Date</th>
                  <th className="px-3 py-3">Lecture</th>
                  <th className="px-3 py-3">Mode</th>
                  <th className="px-3 py-3 text-right">Counts (Prev → New)</th>
                  <th className="px-3 py-3 text-right">Diff</th>
                  <th className="px-3 py-3">Source</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {revisions.map((rev) => (
                  <tr key={rev.revisionId} className="hover:bg-[var(--bg-hover)]">
                    <td className="px-5 py-3 font-mono text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                      {new Date(rev.createdAt).toLocaleString()}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-bold text-[var(--ink-strong)]">
                        {rev.subjectCode} · {rev.lectureCode}
                        {rev.isNewLecture && (
                          <span className="ml-1.5 rounded bg-[var(--emerald-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--emerald)]">
                            NEW
                          </span>
                        )}
                        {rev.isRollback && (
                          <span className="ml-1.5 rounded bg-[var(--amber-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[#B45309] dark:text-[var(--amber)]">
                            ROLLBACK
                          </span>
                        )}
                      </div>
                      <div className="max-w-[260px] truncate text-[11px] text-[var(--ink-muted)]">
                        {rev.division} · {rev.lectureTitle}
                      </div>
                    </td>
                    <td className="px-3 py-3 uppercase text-[11px] font-semibold text-[var(--ink-heading)]">
                      {rev.mode}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-[var(--ink-strong)]">
                      {rev.previousCount} → {rev.newCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[11px] tabular-nums whitespace-nowrap">
                      <span className="text-[var(--emerald)]">+{rev.addedCount}</span>{' '}
                      <span className="text-[var(--crimson)]">-{rev.removedCount}</span>{' '}
                      <span className="text-[var(--ink-muted)]">={rev.unchangedCount}</span>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-[var(--ink-muted)]">
                      {rev.actor === 'api_token' ? 'API' : 'Admin UI'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {rev.isRollback ? (
                        <span className="text-[11px] text-[var(--ink-muted)]">—</span>
                      ) : rev.rolledBackAt ? (
                        <span className="text-[11px] font-semibold text-[var(--amber)]">
                          Rolled back
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPendingRollback(rev)}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-[11px] font-semibold text-[var(--ink-heading)] hover:border-[var(--crimson)] hover:text-[var(--crimson)] cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Rollback</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        isOpen={Boolean(pendingRollback)}
        title={
          pendingRollback
            ? `Roll back ${pendingRollback.subjectCode} ${pendingRollback.lectureCode}?`
            : 'Confirm Rollback'
        }
        description={
          pendingRollback
            ? pendingRollback.isNewLecture
              ? `This will remove the newly created lecture "${pendingRollback.lectureTitle}" and archive its questions so any student progress remains resolvable.`
              : `This will restore "${pendingRollback.lectureTitle}" from ${pendingRollback.newCount} back to ${pendingRollback.previousCount} questions.`
            : ''
        }
        confirmLabel={isRollingBack ? 'Rolling back...' : 'Yes, Roll Back'}
        onConfirm={() => void handleConfirmRollback()}
        onCancel={() => {
          if (!isRollingBack) setPendingRollback(null);
        }}
      />
    </div>
  );
}
