import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import type {
  AdminReport,
  AnalyticsStore,
  AppScreen,
  ArchivedQuestionSnapshot,
  EnrichedQuestion,
  ExamConfig,
  ExamResultSummary,
  ExamSession,
  FilterState,
  MistakesQuizConfig,
  PersistedState,
  PinnedMasteredEntry,
  Question,
  QuestionReportContext,
  ReportCategory,
  SubjectData,
  SubjectIndexEntry,
  SubjectsIndex,
  WorkspaceScope,
  WrittenGrade,
} from './types/qbank.ts';
import {
  loadAdminReports,
  loadAnalyticsStore,
  recordQuestionAnswered,
  recordSessionStarted,
  toggleAdminReportStatus,
} from './utils/analytics.ts';
import {
  addQuestionsToWrongBank,
  applyExamResultsToState,
  applyMcqAnswer,
  applyWrittenGrade,
  buildExamPool,
  clearSavedQuestions,
  clearWrongBank,
  computeSubjectStats,
  countLectureProgress,
  evaluateMcqAnswer,
  formatDivisionLabel,
  formatQuestionForCopy,
  formatQuestionNum,
  formatTopicForCopy,
  GLOBAL_WRONG_EXAM_ID,
  gradeExamSession,
  markQuestionMastered,
  mergePersistedStates,
  normalizeKey,
  recordWrongAttemptMeta,
  resetLectureProgress,
  shuffleArray,
  summarizeBackupCounts,
  validateImportedBackup,
} from './utils/qbankLogic.ts';
import {
  downloadStateAsJson,
  fetchAllSubjectsData,
  fetchArchivedQuestions,
  fetchSubjectData,
  fetchSubjectsIndex,
  invalidateCatalogCache,
  isNoticeDismissed,
  isOnboardingDone,
  loadActiveExamSession,
  loadPersistedState,
  markOnboardingDone,
  prefetchAllSubjectsInBackground,
  saveActiveExamSession,
  savePersistedState,
  setNoticeDismissed,
} from './utils/storage.ts';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { ContactReportModal } from './components/ContactReportModal.tsx';
import { ExamResults } from './components/ExamResults.tsx';
import { ExamSetupModal } from './components/ExamSetupModal.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { OnboardingModal } from './components/OnboardingModal.tsx';
import { SubjectsHub } from './components/SubjectsHub.tsx';
import { TopBar } from './components/TopBar.tsx';
import { WorkspaceView } from './components/WorkspaceView.tsx';

const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard.tsx').then((m) => ({ default: m.AdminDashboard }))
);

const DEFAULT_FILTER: FilterState = {
  division: 'all',
  lectureId: 'all',
  section: 'all',
  status: 'all',
  search: '',
  shuffledIds: null,
  wrongSort: 'lecture_order',
};

export default function App() {
  const [persisted, setPersisted] = useState<PersistedState>(() => loadPersistedState());
  const [examSession, setExamSession] = useState<ExamSession | null>(() => loadActiveExamSession());
  const [screen, setScreen] = useState<AppScreen>(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#/admin') return 'admin';
    return loadActiveExamSession() ? 'workspace' : 'hub';
  });
  const [scope, setScope] = useState<WorkspaceScope | null>(() => {
    const restored = loadActiveExamSession();
    if (!restored) return null;
    if (restored.subjectId === GLOBAL_WRONG_EXAM_ID) return { kind: 'global_wrong' };
    return { kind: 'subject', subjectId: restored.subjectId };
  });

  // Data loading & memory cache
  const [subjectsIndex, setSubjectsIndex] = useState<SubjectsIndex | null>(null);
  const [loadedSubjects, setLoadedSubjects] = useState<Record<string, SubjectData>>({});
  const [serverArchivedMap, setServerArchivedMap] = useState<Record<string, ArchivedQuestionSnapshot>>({});
  const [isLoadingIndex, setIsLoadingIndex] = useState(true);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);

  // Workspace UI state
  const [filter, setFilter] = useState<FilterState>(DEFAULT_FILTER);
  const [selectedGlobalSubjectId, setSelectedGlobalSubjectId] = useState<string>('all');
  const [copyWithAnswer, setCopyWithAnswer] = useState(true);
  const [pinnedMasteredMap, setPinnedMasteredMap] = useState<Record<string, PinnedMasteredEntry>>({});
  const [sessionAttempts, setSessionAttempts] = useState<Record<string, { previousPick: string | null }>>({});
  const [writtenGradedInSession, setWrittenGradedInSession] = useState<Record<string, boolean>>({});

  const resetWrongSession = useCallback(() => {
    setPinnedMasteredMap({});
    setSessionAttempts({});
    setWrittenGradedInSession({});
  }, []);

  // Onboarding & Privacy notice
  const [onboardingOpen, setOnboardingOpen] = useState(() => !isOnboardingDone());
  const [showNoticeBanner, setShowNoticeBanner] = useState(() => !isNoticeDismissed());

  // Exam Mode & Mistakes Quiz
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [mistakesQuizDraft, setMistakesQuizDraft] = useState<{
    questions: (Question | EnrichedQuestion)[];
    scopeLabel: string;
  } | null>(null);
  const [examResult, setExamResult] = useState<ExamResultSummary | null>(null);
  const [reviewQuestionIds, setReviewQuestionIds] = useState<string[] | null>(null);
  const [reviewBannerLabel, setReviewBannerLabel] = useState<string | null>(null);

  // Confirm Dialog for Reset Progress & Pending JSON Import
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    state: PersistedState;
  } | null>(null);

  // Contact / Question Issue Report Modal
  const [contactOpen, setContactOpen] = useState(false);
  const [contactInitialCategory, setContactInitialCategory] =
    useState<ReportCategory>('General Message');
  const [contactQuestionCtx, setContactQuestionCtx] =
    useState<QuestionReportContext | null>(null);

  // Admin Reports & Telemetry state (only refreshed when Admin Dashboard is active)
  const [adminReports, setAdminReports] = useState<AdminReport[]>(() =>
    typeof window !== 'undefined' && window.location.hash === '#/admin' ? loadAdminReports() : []
  );
  const [analyticsStore, setAnalyticsStore] = useState<AnalyticsStore>(() =>
    typeof window !== 'undefined' && window.location.hash === '#/admin'
      ? loadAnalyticsStore()
      : { version: 1, events: [] }
  );
  const logoClicksRef = useRef<number[]>([]);
  const quotaWarnedRef = useRef(false);

  // Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const clearAdminHashIfPresent = useCallback(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#/admin') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  }, []);

  const openAdminDashboard = useCallback(() => {
    setScreen('admin');
    if (typeof window !== 'undefined' && window.location.hash !== '#/admin') {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}#/admin`
      );
    }
    setAdminReports(loadAdminReports());
    setAnalyticsStore(loadAnalyticsStore());
    window.scrollTo({ top: 0 });
  }, []);

  // Hidden Admin trigger #1: Hash route #/admin
  useEffect(() => {
    const syncFromHash = () => {
      if (window.location.hash === '#/admin') {
        setScreen('admin');
        setAdminReports(loadAdminReports());
        setAnalyticsStore(loadAnalyticsStore());
      }
    };
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  // Hidden Admin trigger #2: Clicking Clinical Box logo 5 times within 3 seconds
  const handleLogoClick = useCallback(() => {
    const now = Date.now();
    const recent = logoClicksRef.current.filter((t) => now - t <= 3000);
    recent.push(now);
    logoClicksRef.current = recent;
    if (recent.length >= 5) {
      logoClicksRef.current = [];
      openAdminDashboard();
    }
  }, [openAdminDashboard]);

  // Persist to localStorage + sync theme attributes & mobile status-bar theme-color
  useEffect(() => {
    const savedOk = savePersistedState(persisted);
    if (!savedOk && !quotaWarnedRef.current) {
      quotaWarnedRef.current = true;
      showToast('Browser storage is full — export a JSON backup to safeguard your progress');
    }
    const root = document.documentElement;
    root.setAttribute('data-theme', persisted.theme);
    root.classList.toggle('dark', persisted.theme === 'dark');
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', persisted.theme === 'dark' ? '#061325' : '#092A4E');
    }
  }, [persisted, showToast]);

  // Persist active Exam session to sessionStorage + guard against accidental mid-exam close
  useEffect(() => {
    saveActiveExamSession(examSession);
    if (!examSession) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [examSession]);

  // Fetch subjects.json on startup & trigger idle offline cache warmup for all 6 subjects
  const loadIndex = useCallback(async () => {
    setIsLoadingIndex(true);
    setIndexError(null);
    try {
      const idx = await fetchSubjectsIndex();
      setSubjectsIndex(idx);
      prefetchAllSubjectsInBackground(idx);
    } catch (err) {
      setIndexError(err instanceof Error ? err.message : 'Unable to load subjects.json');
    } finally {
      setIsLoadingIndex(false);
    }
  }, []);

  useEffect(() => {
    void loadIndex();
  }, [loadIndex]);

  // Lazy-load a single subject into state cache
  const ensureSubjectLoaded = useCallback(
    async (subjectId: string): Promise<SubjectData | null> => {
      if (loadedSubjects[subjectId]) return loadedSubjects[subjectId];
      setIsLoadingWorkspace(true);
      try {
        const entry = subjectsIndex?.subjects.find((s) => s.id === subjectId);
        const data = await fetchSubjectData(subjectId, entry?.file);
        setLoadedSubjects((prev) => ({ ...prev, [subjectId]: data }));
        return data;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load subject');
        return null;
      } finally {
        setIsLoadingWorkspace(false);
      }
    },
    [loadedSubjects, subjectsIndex, showToast]
  );

  // Lazy-load ALL subjects resiliently for Global Wrong / Global Saved / Admin / Mistakes Quiz views
  const ensureAllSubjectsLoaded = useCallback(async () => {
    if (!subjectsIndex) return;
    const allLoaded = subjectsIndex.subjects.every((s) => Boolean(loadedSubjects[s.id]));
    if (allLoaded) return;
    setIsLoadingWorkspace(true);
    try {
      const { loaded, failedIds } = await fetchAllSubjectsData(subjectsIndex);
      setLoadedSubjects((prev) => ({ ...prev, ...loaded }));
      if (failedIds.length > 0) {
        showToast(
          `Offline mode — showing ${Object.keys(loaded).length} of ${subjectsIndex.subjects.length} cached subjects`
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load subjects');
    } finally {
      setIsLoadingWorkspace(false);
    }
  }, [subjectsIndex, loadedSubjects, showToast]);

  // Refresh live catalog from server after an Admin lecture publish or rollback
  const handleCatalogUpdated = useCallback(async () => {
    invalidateCatalogCache();
    setServerArchivedMap({});
    try {
      const idx = await fetchSubjectsIndex(true);
      setSubjectsIndex(idx);
      const { loaded } = await fetchAllSubjectsData(idx, true);
      setLoadedSubjects(loaded);
      prefetchAllSubjectsInBackground(idx);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to refresh updated catalog');
    }
  }, [showToast]);

  // Ensure restored active Exam / Mistakes Quiz subject JSON is loaded on reload
  useEffect(() => {
    if (!examSession || !subjectsIndex) return;
    if (examSession.subjectId === GLOBAL_WRONG_EXAM_ID) {
      void ensureAllSubjectsLoaded();
    } else if (!loadedSubjects[examSession.subjectId]) {
      void ensureSubjectLoaded(examSession.subjectId);
    }
  }, [examSession, subjectsIndex, loadedSubjects, ensureSubjectLoaded, ensureAllSubjectsLoaded]);

  // Lazy-load ALL subjects when entering Admin Dashboard so KPIs & division metrics are 100% exact
  useEffect(() => {
    if (screen === 'admin' && subjectsIndex) {
      void ensureAllSubjectsLoaded();
    }
  }, [screen, subjectsIndex, ensureAllSubjectsLoaded]);

  // Open a single subject in Study Mode
  const handleOpenSubject = useCallback(
    async (subjectId: string, lectureId?: string) => {
      clearAdminHashIfPresent();
      setExamSession(null);
      setReviewQuestionIds(null);
      setReviewBannerLabel(null);
      resetWrongSession();
      setScope({ kind: 'subject', subjectId });
      setScreen('workspace');
      setFilter({
        ...DEFAULT_FILTER,
        lectureId: lectureId || 'all',
      });
      const resolvedLectureId = lectureId || null;
      setPersisted((prev) => ({
        ...prev,
        lastSubjectId: subjectId,
        lastLectureId: resolvedLectureId,
        lastSession: {
          subjectId,
          lectureId: resolvedLectureId,
          mode: 'study',
          timestamp: Date.now(),
        },
      }));
      recordSessionStarted(subjectId, 'study');
      await ensureSubjectLoaded(subjectId);
    },
    [clearAdminHashIfPresent, ensureSubjectLoaded, resetWrongSession]
  );

  // Resume an active in-progress Exam Session or Mistakes Quiz from Subjects Hub
  const handleResumeActiveExam = useCallback(async () => {
    if (!examSession) return;
    clearAdminHashIfPresent();
    setReviewQuestionIds(null);
    setReviewBannerLabel(null);
    resetWrongSession();
    if (examSession.subjectId === GLOBAL_WRONG_EXAM_ID) {
      setSelectedGlobalSubjectId('all');
      setScope({ kind: 'global_wrong' });
      setScreen('workspace');
      await ensureAllSubjectsLoaded();
    } else {
      setScope({ kind: 'subject', subjectId: examSession.subjectId });
      setScreen('workspace');
      await ensureSubjectLoaded(examSession.subjectId);
    }
  }, [
    examSession,
    clearAdminHashIfPresent,
    ensureSubjectLoaded,
    ensureAllSubjectsLoaded,
    resetWrongSession,
  ]);

  // One-click jump from Admin Inbox / Hardest Questions straight to a specific question
  const handleJumpToReportedQuestion = useCallback(
    async (subjectId: string, lectureId: string | undefined, questionId: string) => {
      clearAdminHashIfPresent();
      setExamSession(null);
      resetWrongSession();
      setScope({ kind: 'subject', subjectId });
      setFilter({
        ...DEFAULT_FILTER,
        lectureId: lectureId || 'all',
      });
      setReviewQuestionIds([questionId]);
      setReviewBannerLabel('Inspecting Reported Question');
      setScreen('workspace');
      window.scrollTo({ top: 0 });
      await ensureSubjectLoaded(subjectId);
    },
    [clearAdminHashIfPresent, ensureSubjectLoaded, resetWrongSession]
  );

  // Open Global Wrong Bank or Global Saved Questions
  const handleOpenGlobal = useCallback(
    async (kind: 'global_wrong' | 'global_saved') => {
      setExamSession(null);
      setReviewQuestionIds(null);
      setReviewBannerLabel(null);
      resetWrongSession();
      setSelectedGlobalSubjectId('all');
      setScope({ kind });
      setScreen('workspace');
      setFilter(DEFAULT_FILTER);
      await ensureAllSubjectsLoaded();
    },
    [ensureAllSubjectsLoaded, resetWrongSession]
  );

  // Current subject data (if in subject scope)
  const currentSubjectData =
    scope?.kind === 'subject' ? loadedSubjects[scope.subjectId] || null : null;

  const isWrongViewActive =
    screen === 'workspace' &&
    !examSession &&
    !reviewQuestionIds &&
    (scope?.kind === 'global_wrong' ||
      (scope?.kind === 'subject' && filter.status === 'wrong'));

  const activeGlobalQuizOrReviewIds = useMemo(() => {
    if (!scope || scope.kind !== 'global_wrong') return null;
    const ids = new Set<string>();
    if (examSession?.subjectId === GLOBAL_WRONG_EXAM_ID) {
      for (const id of examSession.questionIds) ids.add(id);
    }
    if (reviewQuestionIds) {
      for (const id of reviewQuestionIds) ids.add(id);
    }
    return ids.size > 0 ? ids : null;
  }, [scope, examSession, reviewQuestionIds]);

  // Resolve missing question IDs referenced by Wrong Bank, Saved, or Notes from server archive
  const referencedMissingIds = useMemo(() => {
    if (!subjectsIndex || Object.keys(loadedSubjects).length === 0) return [];
    const activeIds = new Set<string>();
    for (const data of Object.values(loadedSubjects)) {
      for (const q of data.questions) activeIds.add(q.id);
    }
    const candidateIds = new Set<string>();
    for (const [id, v] of Object.entries(persisted.wrongBank)) if (v) candidateIds.add(id);
    for (const [id, v] of Object.entries(persisted.saved)) if (v) candidateIds.add(id);
    for (const [id, v] of Object.entries(persisted.notes)) if (v && v.trim()) candidateIds.add(id);

    const missing: string[] = [];
    for (const id of candidateIds) {
      if (!activeIds.has(id) && !serverArchivedMap[id]) {
        missing.push(id);
      }
    }
    return missing;
  }, [subjectsIndex, loadedSubjects, persisted.wrongBank, persisted.saved, persisted.notes, serverArchivedMap]);

  useEffect(() => {
    if (referencedMissingIds.length === 0) return;
    let active = true;
    void fetchArchivedQuestions(referencedMissingIds).then((fetched) => {
      if (!active || Object.keys(fetched).length === 0) return;
      setServerArchivedMap((prev) => ({ ...prev, ...fetched }));
    });
    return () => {
      active = false;
    };
  }, [referencedMissingIds]);

  const resolvedArchivedById = useMemo<Record<string, ArchivedQuestionSnapshot>>(() => {
    const localSnaps = persisted.archivedSnapshots || {};
    return { ...localSnaps, ...serverArchivedMap };
  }, [persisted.archivedSnapshots, serverArchivedMap]);

  // Build enriched global questions list for Global Wrong / Global Saved (including archived items)
  const globalCollection = useMemo(() => {
    if (!scope || scope.kind === 'subject') {
      return { questions: [] as EnrichedQuestion[], countsBySubject: {} as Record<string, number> };
    }
    const list: EnrichedQuestion[] = [];
    const countsBySubject: Record<string, number> = {};
    const subjectsList = subjectsIndex?.subjects || [];
    const seenIds = new Set<string>();

    for (const entry of subjectsList) {
      const data = loadedSubjects[entry.id];
      if (!data) continue;
      const lecMap = new Map(data.lectures.map((l) => [l.id, l]));
      let count = 0;

      for (const q of data.questions) {
        seenIds.add(q.id);
        const include =
          scope.kind === 'global_wrong'
            ? Boolean(persisted.wrongBank[q.id])
            : Boolean(persisted.saved[q.id]);
        if (include) count++;
        const isPinned = scope.kind === 'global_wrong' && Boolean(pinnedMasteredMap[q.id]);
        const isQuizOrReview =
          scope.kind === 'global_wrong' && Boolean(activeGlobalQuizOrReviewIds?.has(q.id));
        if (!include && !isPinned && !isQuizOrReview) continue;

        const lec = lecMap.get(q.lectureId);
        list.push({
          ...q,
          subjectId: entry.id,
          subjectCode: entry.code,
          subjectShortName: entry.code,
          subjectName: entry.name,
          lectureCode: lec?.code,
          lectureTitle: lec?.shortTitle,
          lectureFullTitle: lec?.title || lec?.shortTitle,
          divisionTitle: lec?.group ? formatDivisionLabel(lec.group) : undefined,
        });
      }
      countsBySubject[entry.id] = count;
    }

    // Include removed/archived questions referenced by the student's Wrong Bank or Saved list
    const targetMap = scope.kind === 'global_wrong' ? persisted.wrongBank : persisted.saved;
    for (const [qId, active] of Object.entries(targetMap)) {
      if (!active || seenIds.has(qId)) continue;
      const snap = resolvedArchivedById[qId];
      if (!snap) continue;
      seenIds.add(qId);
      countsBySubject[snap.subjectId] = (countsBySubject[snap.subjectId] || 0) + 1;
      list.push({
        ...snap.question,
        archived: true,
        subjectId: snap.subjectId,
        subjectCode: snap.subjectCode,
        subjectShortName: snap.subjectCode,
        subjectName: snap.subjectName,
        lectureCode: snap.lectureCode,
        lectureTitle: snap.lectureTitle,
        lectureFullTitle: snap.lectureTitle,
        divisionTitle: snap.divisionTitle,
      });
    }

    return { questions: list, countsBySubject };
  }, [
    scope,
    subjectsIndex,
    loadedSubjects,
    persisted.wrongBank,
    persisted.saved,
    pinnedMasteredMap,
    activeGlobalQuizOrReviewIds,
    resolvedArchivedById,
  ]);

  // All questions currently in the workspace scope
  const workspaceQuestions = useMemo<(Question | EnrichedQuestion)[]>(() => {
    if (!scope) return [];
    if (scope.kind === 'subject') {
      const base = currentSubjectData?.questions || [];
      if (
        !examSession &&
        (filter.status === 'wrong' || filter.status === 'saved' || filter.status === 'notes')
      ) {
        const activeIds = new Set(base.map((q) => q.id));
        const extraArchived: Question[] = [];
        const checkMap =
          filter.status === 'wrong'
            ? persisted.wrongBank
            : filter.status === 'saved'
              ? persisted.saved
              : persisted.notes;
        for (const [qId, val] of Object.entries(checkMap)) {
          if (!val || (typeof val === 'string' && !val.trim()) || activeIds.has(qId)) continue;
          const snap = resolvedArchivedById[qId];
          if (snap && snap.subjectId === scope.subjectId) {
            extraArchived.push({ ...snap.question, archived: true });
          }
        }
        if (extraArchived.length > 0) return [...base, ...extraArchived];
      }
      return base;
    }
    return globalCollection.questions;
  }, [
    scope,
    currentSubjectData,
    globalCollection.questions,
    examSession,
    filter.status,
    persisted.wrongBank,
    persisted.saved,
    persisted.notes,
    resolvedArchivedById,
  ]);

  // Stats for Sidebar
  const workspaceStats = useMemo(() => {
    if (!scope) return { solved: 0, wrong: 0, saved: 0 };
    if (scope.kind === 'subject') {
      const s = computeSubjectStats(currentSubjectData?.questions || [], persisted);
      return { solved: s.solved, wrong: s.wrong, saved: s.saved };
    }
    const allLoadedQs = Object.values(loadedSubjects).flatMap((d) => d.questions);
    const s = computeSubjectStats(allLoadedQs, persisted);
    return { solved: s.solved, wrong: s.wrong, saved: s.saved };
  }, [scope, currentSubjectData, loadedSubjects, persisted]);

  // Helper: locate question & owning subject to keep lastSession accurate on any question interaction
  const findQuestionContext = useCallback(
    (questionId: string): { question: Question; subjectId: string } | null => {
      for (const [subjId, data] of Object.entries(loadedSubjects)) {
        const q = data.questions.find((item) => item.id === questionId);
        if (q) return { question: q, subjectId: subjId };
      }
      return null;
    },
    [loadedSubjects]
  );

  const buildSessionPatch = useCallback(
    (
      prev: PersistedState,
      questionId: string,
      mode: 'study' | 'exam' = 'study'
    ): Pick<PersistedState, 'lastSubjectId' | 'lastLectureId' | 'lastSession'> => {
      const ctx = findQuestionContext(questionId);
      const subjectId = ctx?.subjectId || (scope?.kind === 'subject' ? scope.subjectId : null);
      if (!subjectId) {
        return {
          lastSubjectId: prev.lastSubjectId,
          lastLectureId: prev.lastLectureId,
          lastSession: prev.lastSession,
        };
      }
      const lectureId =
        ctx?.question.lectureId ||
        (scope?.kind === 'subject' && filter.lectureId !== 'all' ? filter.lectureId : null);
      return {
        lastSubjectId: subjectId,
        lastLectureId: lectureId,
        lastSession: {
          subjectId,
          lectureId,
          mode,
          timestamp: Date.now(),
        },
      };
    },
    [findQuestionContext, scope, filter.lectureId]
  );

  const buildArchivedSnapshotPatch = useCallback(
    (
      prev: PersistedState,
      questionId: string,
      shouldKeep: boolean
    ): Pick<PersistedState, 'archivedSnapshots'> => {
      if (!shouldKeep) return { archivedSnapshots: prev.archivedSnapshots };
      const ctx = findQuestionContext(questionId);
      if (!ctx) return { archivedSnapshots: prev.archivedSnapshots };
      const subjData = loadedSubjects[ctx.subjectId];
      const lec = subjData?.lectures.find((l) => l.id === ctx.question.lectureId);
      const { image: rawImage, ...restQ } = ctx.question;
      const compactImage =
        rawImage && !rawImage.startsWith('data:') ? rawImage : null;
      const snapshot: ArchivedQuestionSnapshot = {
        question: {
          ...restQ,
          image: compactImage,
          ...(rawImage && rawImage.startsWith('data:') ? { imageMissing: true } : {}),
        },
        subjectId: ctx.subjectId,
        subjectCode: subjData?.subject.code || ctx.subjectId.toUpperCase(),
        subjectName: subjData?.subject.name || ctx.subjectId,
        lectureId: ctx.question.lectureId,
        lectureCode: lec?.code,
        lectureTitle: lec?.shortTitle || lec?.title,
        divisionTitle: lec?.group ? formatDivisionLabel(lec.group) : undefined,
        savedAt: Date.now(),
      };
      return {
        archivedSnapshots: {
          ...(prev.archivedSnapshots || {}),
          [questionId]: snapshot,
        },
      };
    },
    [findQuestionContext, loadedSubjects]
  );

  // Study Mode: select MCQ/TF option
  const handleSelectStudyOption = useCallback(
    (questionId: string, optionKey: string, isFreshRetryAttempt = false) => {
      const normOpt = normalizeKey(optionKey);
      if (!normOpt) return;

      const ctx = findQuestionContext(questionId);
      const found = ctx?.question;
      const priorAnswer = persisted.answers[questionId];
      const priorWrittenGrade = persisted.writtenGrades[questionId];
      const wasInWrong = Boolean(persisted.wrongBank[questionId]);
      const hadPriorSessionAttempt = Boolean(sessionAttempts[questionId]);

      if (isWrongViewActive) {
        const previousPick =
          normalizeKey(priorAnswer) ||
          normalizeKey(persisted.wrongMeta?.[questionId]?.lastWrongKey) ||
          null;
        setSessionAttempts((prev) => {
          if (prev[questionId]) return prev;
          return {
            ...prev,
            [questionId]: { previousPick },
          };
        });
        if (found) {
          const evalRes = evaluateMcqAnswer(found, normOpt, persisted.customKeys);
          if (evalRes === true && wasInWrong) {
            setPinnedMasteredMap((prev) => ({
              ...prev,
              [questionId]: {
                questionId,
                priorAnswer,
                priorWrittenGrade,
                hadPriorSessionAttempt,
              },
            }));
          } else if (evalRes === false) {
            setPinnedMasteredMap((prev) => {
              if (!prev[questionId]) return prev;
              const next = { ...prev };
              delete next[questionId];
              return next;
            });
          }
        }
      }

      let evaluated: boolean | null = null;
      setPersisted((prev) => {
        if (found) {
          const { state: answeredState, isCorrect } = applyMcqAnswer(prev, found, normOpt, {
            isFreshRetryAttempt,
          });
          evaluated = isCorrect;
          return {
            ...answeredState,
            ...buildSessionPatch(prev, questionId, 'study'),
            ...buildArchivedSnapshotPatch(prev, questionId, Boolean(answeredState.wrongBank[questionId])),
          };
        }

        return {
          ...prev,
          ...buildSessionPatch(prev, questionId, 'study'),
          answers: { ...prev.answers, [questionId]: normOpt },
        };
      });

      if (ctx && found) {
        const isCorrect =
          evaluated !== null
            ? evaluated
            : evaluateMcqAnswer(found, normOpt, persisted.customKeys);
        recordQuestionAnswered({
          questionId,
          subjectId: ctx.subjectId,
          lectureId: found.lectureId,
          questionType: found.type,
          isCorrect,
          mode: 'study',
        });
      }
    },
    [
      findQuestionContext,
      buildSessionPatch,
      buildArchivedSnapshotPatch,
      persisted.answers,
      persisted.writtenGrades,
      persisted.wrongBank,
      persisted.wrongMeta,
      persisted.customKeys,
      sessionAttempts,
      isWrongViewActive,
    ]
  );

  // Clear single MCQ/TF pick so student can retry
  const handleClearStudyOption = useCallback((questionId: string) => {
    setPersisted((prev) => {
      const nextAnswers = { ...prev.answers };
      delete nextAnswers[questionId];
      return { ...prev, answers: nextAnswers };
    });
    setSessionAttempts((prev) => {
      if (!prev[questionId]) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  }, []);

  // Written Flashcard self-grade
  const handleGradeWritten = useCallback(
    (questionId: string, grade: WrittenGrade) => {
      const ctx = findQuestionContext(questionId);
      const priorAnswer = persisted.answers[questionId];
      const priorWrittenGrade = persisted.writtenGrades[questionId];
      const wasInWrong = Boolean(persisted.wrongBank[questionId]);
      const allowRepeatIncrement = Boolean(
        isWrongViewActive && !writtenGradedInSession[questionId]
      );

      if (isWrongViewActive) {
        setWrittenGradedInSession((prev) =>
          prev[questionId] ? prev : { ...prev, [questionId]: true }
        );
        if (grade === 'got_it' && wasInWrong) {
          setPinnedMasteredMap((prev) => ({
            ...prev,
            [questionId]: {
              questionId,
              priorAnswer,
              priorWrittenGrade,
              hadPriorSessionAttempt: false,
            },
          }));
        } else if (grade === 'need_review') {
          setPinnedMasteredMap((prev) => {
            if (!prev[questionId]) return prev;
            const next = { ...prev };
            delete next[questionId];
            return next;
          });
        }
      }

      setPersisted((prev) => {
        const graded = applyWrittenGrade(prev, questionId, grade, { allowRepeatIncrement });
        return {
          ...graded,
          ...buildSessionPatch(prev, questionId, 'study'),
          ...buildArchivedSnapshotPatch(prev, questionId, Boolean(graded.wrongBank[questionId])),
        };
      });
      if (ctx) {
        recordQuestionAnswered({
          questionId,
          subjectId: ctx.subjectId,
          lectureId: ctx.question.lectureId,
          questionType: ctx.question.type,
          isCorrect: grade === 'got_it',
          mode: 'study',
        });
      }
      showToast(grade === 'got_it' ? 'Marked mastered — أتقنته' : 'Added to Wrong Bank — محتاج مراجعة');
    },
    [
      findQuestionContext,
      buildSessionPatch,
      buildArchivedSnapshotPatch,
      persisted.answers,
      persisted.writtenGrades,
      persisted.wrongBank,
      isWrongViewActive,
      writtenGradedInSession,
      showToast,
    ]
  );

  const handleChangeWrittenAnswer = useCallback(
    (questionId: string, value: string) => {
      setPersisted((prev) => {
        const next = { ...prev.writtenAnswers };
        if (value) next[questionId] = value;
        else delete next[questionId];
        return {
          ...prev,
          ...buildSessionPatch(prev, questionId, 'study'),
          writtenAnswers: next,
        };
      });
    },
    [buildSessionPatch]
  );

  const handleToggleSave = useCallback(
    (questionId: string) => {
      setPersisted((prev) => {
        const nextSaved = { ...prev.saved };
        const saving = !nextSaved[questionId];
        if (!saving) delete nextSaved[questionId];
        else nextSaved[questionId] = true;
        return {
          ...prev,
          ...buildSessionPatch(prev, questionId, 'study'),
          ...buildArchivedSnapshotPatch(prev, questionId, saving),
          saved: nextSaved,
        };
      });
    },
    [buildSessionPatch, buildArchivedSnapshotPatch]
  );

  const handleMarkMastered = useCallback(
    (questionId: string) => {
      const ctx = findQuestionContext(questionId);
      const priorAnswer = persisted.answers[questionId];
      const priorWrittenGrade = persisted.writtenGrades[questionId];
      const wasInWrong = Boolean(persisted.wrongBank[questionId]);
      const hadPriorSessionAttempt = Boolean(sessionAttempts[questionId]);

      if (isWrongViewActive && wasInWrong) {
        setPinnedMasteredMap((prev) => ({
          ...prev,
          [questionId]: {
            questionId,
            priorAnswer,
            priorWrittenGrade,
            hadPriorSessionAttempt,
          },
        }));
      }

      setPersisted((prev) => ({
        ...markQuestionMastered(prev, questionId, ctx?.question.type),
        ...buildSessionPatch(prev, questionId, 'study'),
      }));
      showToast('Removed from Wrong Bank — أتقنته!');
    },
    [
      findQuestionContext,
      persisted.answers,
      persisted.writtenGrades,
      persisted.wrongBank,
      sessionAttempts,
      isWrongViewActive,
      buildSessionPatch,
      showToast,
    ]
  );

  const handleUndoMastered = useCallback(
    (questionId: string) => {
      const entry = pinnedMasteredMap[questionId];
      if (!entry) return;

      setPersisted((prev) => {
        const nextWrong = { ...prev.wrongBank, [questionId]: true };
        const nextAnswers = { ...prev.answers };
        if (entry.priorAnswer !== undefined) {
          nextAnswers[questionId] = entry.priorAnswer;
        } else {
          delete nextAnswers[questionId];
        }
        const nextGrades = { ...prev.writtenGrades };
        if (entry.priorWrittenGrade !== undefined) {
          nextGrades[questionId] = entry.priorWrittenGrade;
        } else {
          delete nextGrades[questionId];
        }
        return {
          ...prev,
          wrongBank: nextWrong,
          answers: nextAnswers,
          writtenGrades: nextGrades,
        };
      });

      setPinnedMasteredMap((prev) => {
        const next = { ...prev };
        delete next[questionId];
        return next;
      });

      setWrittenGradedInSession((prev) => {
        if (!prev[questionId]) return prev;
        const next = { ...prev };
        delete next[questionId];
        return next;
      });

      if (!entry.hadPriorSessionAttempt) {
        setSessionAttempts((prev) => {
          if (!prev[questionId]) return prev;
          const next = { ...prev };
          delete next[questionId];
          return next;
        });
      }

      showToast('Restored to Wrong Bank — تم التراجع');
    },
    [pinnedMasteredMap, showToast]
  );

  const handleChangeNote = useCallback(
    (questionId: string, value: string) => {
      setPersisted((prev) => {
        const nextNotes = { ...prev.notes };
        if (value) nextNotes[questionId] = value;
        else delete nextNotes[questionId];
        return {
          ...prev,
          ...buildSessionPatch(prev, questionId, 'study'),
          ...buildArchivedSnapshotPatch(prev, questionId, Boolean(value && value.trim())),
          notes: nextNotes,
        };
      });
    },
    [buildSessionPatch, buildArchivedSnapshotPatch]
  );

  const handleSetCustomKey = useCallback(
    (questionId: string, key: string | null) => {
      const ctx = findQuestionContext(questionId);
      const found = ctx?.question;

      setPersisted((prev) => {
        const nextCustom = { ...prev.customKeys };
        const norm = normalizeKey(key);
        if (norm) nextCustom[questionId] = norm;
        else delete nextCustom[questionId];

        const nextWrong = { ...prev.wrongBank };
        let nextWrongMeta = prev.wrongMeta;
        if (found && prev.answers[questionId]) {
          const evalRes = evaluateMcqAnswer(found, prev.answers[questionId], nextCustom);
          if (evalRes === false) {
            const wasWrongBefore = Boolean(prev.wrongBank[questionId]);
            nextWrong[questionId] = true;
            if (!wasWrongBefore) {
              nextWrongMeta = recordWrongAttemptMeta(
                prev.wrongMeta,
                questionId,
                Date.now(),
                prev.answers[questionId]
              );
            }
          } else if (evalRes === true) {
            delete nextWrong[questionId];
          }
        }

        return {
          ...prev,
          ...buildSessionPatch(prev, questionId, 'study'),
          customKeys: nextCustom,
          wrongBank: nextWrong,
          wrongMeta: nextWrongMeta,
        };
      });
      showToast(key ? `Saved custom answer key: ${key.toUpperCase()}` : 'Restored default answer key');
    },
    [findQuestionContext, buildSessionPatch, showToast]
  );

  // Copy helpers
  const copyTextToClipboard = useCallback(
    async (text: string, successMessage: string) => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        showToast(successMessage);
      } catch {
        showToast('Could not copy to clipboard');
      }
    },
    [showToast]
  );

  const handleCopySingle = useCallback(
    (q: Question) => {
      const text = formatQuestionForCopy(
        q,
        copyWithAnswer,
        persisted.customKeys,
        persisted.writtenAnswers
      );
      const label = formatQuestionNum(q.num);
      void copyTextToClipboard(
        text,
        copyWithAnswer ? `Copied ${label} with answer` : `Copied ${label} (no answer)`
      );
    },
    [copyWithAnswer, persisted.customKeys, persisted.writtenAnswers, copyTextToClipboard]
  );

  const handleCopyTopic = useCallback(
    (label: string, qs: Question[]) => {
      if (qs.length === 0) return;
      const text = formatTopicForCopy(
        label,
        qs,
        copyWithAnswer,
        persisted.customKeys,
        persisted.writtenAnswers
      );
      void copyTextToClipboard(
        text,
        `Copied ${qs.length} questions ${copyWithAnswer ? 'with answers' : '(without answers)'}`
      );
    },
    [copyWithAnswer, persisted.customKeys, persisted.writtenAnswers, copyTextToClipboard]
  );

  // Exam Mode & Mistakes Quiz handlers
  const handleStartExam = useCallback(
    (config: ExamConfig) => {
      if (!currentSubjectData) return;
      const pool = buildExamPool(currentSubjectData.questions, config, persisted);
      if (pool.length === 0) {
        showToast('No questions match your exam criteria');
        return;
      }
      const durationSec = config.durationMinutes * 60;
      setExamSession({
        subjectId: currentSubjectData.subject.id,
        subjectName: currentSubjectData.subject.name,
        questionIds: pool.map((q) => q.id),
        examAnswers: {},
        examWrittenGrades: {},
        timed: config.timed,
        durationSeconds: durationSec,
        remainingSeconds: durationSec,
        startedAt: Date.now(),
      });
      setPersisted((prev) => {
        const lectureId = config.lectureIds.length === 1 ? config.lectureIds[0] : null;
        return {
          ...prev,
          lastSubjectId: currentSubjectData.subject.id,
          lastLectureId: lectureId,
          lastSession: {
            subjectId: currentSubjectData.subject.id,
            lectureId,
            mode: 'exam',
            timestamp: Date.now(),
          },
        };
      });
      recordSessionStarted(currentSubjectData.subject.id, 'exam');
      setExamModalOpen(false);
      setReviewQuestionIds(null);
      setReviewBannerLabel(null);
      resetWrongSession();
      setScreen('workspace');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(`Exam started — ${pool.length} questions`);
    },
    [currentSubjectData, persisted, resetWrongSession, showToast]
  );

  const handleStartMistakesQuiz = useCallback(
    (config: MistakesQuizConfig) => {
      if (!mistakesQuizDraft || mistakesQuizDraft.questions.length === 0) return;
      const ordered = config.shuffle
        ? shuffleArray(mistakesQuizDraft.questions)
        : [...mistakesQuizDraft.questions];
      const count =
        config.questionCount === 'all'
          ? ordered.length
          : Math.min(config.questionCount, ordered.length);
      const selected = ordered.slice(0, count);
      if (selected.length === 0) {
        showToast('No mistakes available for this quiz');
        return;
      }
      const durationSec = config.durationMinutes * 60;
      setExamSession({
        subjectId: GLOBAL_WRONG_EXAM_ID,
        subjectName: mistakesQuizDraft.scopeLabel || 'Global Wrong Bank',
        questionIds: selected.map((q) => q.id),
        examAnswers: {},
        examWrittenGrades: {},
        timed: config.timed,
        durationSeconds: durationSec,
        remainingSeconds: durationSec,
        startedAt: Date.now(),
      });
      recordSessionStarted(GLOBAL_WRONG_EXAM_ID, 'exam');
      setMistakesQuizDraft(null);
      setReviewQuestionIds(null);
      setReviewBannerLabel(null);
      resetWrongSession();
      setSelectedGlobalSubjectId('all');
      setScope({ kind: 'global_wrong' });
      setFilter((prev) => ({
        ...DEFAULT_FILTER,
        wrongSort: prev.wrongSort,
      }));
      setScreen('workspace');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(`Mistakes Quiz started — ${selected.length} questions`);
    },
    [mistakesQuizDraft, resetWrongSession, showToast]
  );

  const handleSubmitExam = useCallback(() => {
    if (!examSession) return;
    const isGlobalWrongQuiz = examSession.subjectId === GLOBAL_WRONG_EXAM_ID;

    let examQs: Question[] = [];
    let examLectures = loadedSubjects[examSession.subjectId]?.lectures || [];
    const subjectByQuestionId = new Map<string, string>();

    if (isGlobalWrongQuiz) {
      const qById = new Map<string, Question>();
      examLectures = Object.values(loadedSubjects).flatMap((d) => d.lectures);
      for (const [subjId, subjData] of Object.entries(loadedSubjects)) {
        for (const q of subjData.questions) {
          qById.set(q.id, q);
          subjectByQuestionId.set(q.id, subjId);
        }
      }
      examQs = examSession.questionIds
        .map((id) => qById.get(id))
        .filter((q): q is Question => Boolean(q));
      if (examQs.length === 0 && examSession.questionIds.length > 0) return;
    } else {
      const data = loadedSubjects[examSession.subjectId];
      if (!data) return;
      const qMap = new Map(data.questions.map((q) => [q.id, q]));
      examQs = examSession.questionIds
        .map((id) => qMap.get(id))
        .filter((q): q is Question => Boolean(q));
    }

    const elapsedSeconds = Math.max(1, Math.round((Date.now() - examSession.startedAt) / 1000));
    const summary = gradeExamSession(
      examSession.subjectId,
      examSession.subjectName,
      examQs,
      examLectures,
      examSession.examAnswers,
      examSession.examWrittenGrades,
      persisted.customKeys,
      elapsedSeconds
    );

    // Log anonymized telemetry for each answered question in the exam / quiz
    for (const q of examQs) {
      const targetSubjectId = isGlobalWrongQuiz
        ? subjectByQuestionId.get(q.id) || examSession.subjectId
        : examSession.subjectId;
      if (q.type === 'written') {
        const grade = examSession.examWrittenGrades[q.id];
        if (grade) {
          recordQuestionAnswered({
            questionId: q.id,
            subjectId: targetSubjectId,
            lectureId: q.lectureId,
            questionType: q.type,
            isCorrect: grade === 'got_it',
            mode: 'exam',
          });
        }
      } else {
        const picked = examSession.examAnswers[q.id];
        if (picked) {
          const evalRes = evaluateMcqAnswer(q, picked, persisted.customKeys);
          recordQuestionAnswered({
            questionId: q.id,
            subjectId: targetSubjectId,
            lectureId: q.lectureId,
            questionType: q.type,
            isCorrect: evalRes,
            mode: 'exam',
          });
        }
      }
    }

    // Sync answers, mastered removals, and wrongMeta updates into persistent storage
    setPersisted((prev) => {
      const updated = applyExamResultsToState(
        prev,
        examQs,
        examSession.examAnswers,
        examSession.examWrittenGrades,
        summary.wrongQuestionIds
      );
      const nextSession = prev.lastSession
        ? { ...prev.lastSession, mode: 'study' as const, timestamp: Date.now() }
        : null;

      return {
        ...updated,
        lastSession: nextSession,
      };
    });

    setExamResult(summary);
    setExamSession(null);
    resetWrongSession();
    setScreen('results');
    showToast(
      isGlobalWrongQuiz
        ? `Mistakes Quiz submitted — Score: ${summary.accuracy}%`
        : `Exam submitted — Score: ${summary.accuracy}%`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [examSession, loadedSubjects, persisted.customKeys, resetWrongSession, showToast]);

  // Countdown tick for timed exam (derived from wall-clock startedAt to prevent background tab drift)
  useEffect(() => {
    if (!examSession || !examSession.timed) return;
    const timer = window.setInterval(() => {
      setExamSession((prev) => {
        if (!prev || !prev.timed) return prev;
        const elapsed = Math.max(0, Math.floor((Date.now() - prev.startedAt) / 1000));
        const nextRemaining = Math.max(0, prev.durationSeconds - elapsed);
        if (nextRemaining === prev.remainingSeconds) return prev;
        return { ...prev, remainingSeconds: nextRemaining };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [examSession?.startedAt, examSession?.timed]);

  const isExamDataReady = examSession
    ? examSession.subjectId === GLOBAL_WRONG_EXAM_ID
      ? Boolean(subjectsIndex) &&
        examSession.questionIds.every((id) => Boolean(findQuestionContext(id)))
      : Boolean(loadedSubjects[examSession.subjectId])
    : false;

  // Auto-submit when countdown hits 0 (once exam/quiz subject data is loaded)
  useEffect(() => {
    if (
      examSession &&
      examSession.timed &&
      examSession.remainingSeconds === 0 &&
      isExamDataReady
    ) {
      showToast('Time is up — submitting exam automatically');
      handleSubmitExam();
    }
  }, [examSession, isExamDataReady, handleSubmitExam, showToast]);

  // Export & Safe Validated Import JSON (with Merge vs Replace confirmation)
  const handleExport = useCallback(() => {
    downloadStateAsJson(persisted);
    showToast('Exported progress backup (.json)');
  }, [persisted, showToast]);

  const handleImportFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const validated = validateImportedBackup(parsed);
          if (!validated) {
            showToast('Invalid file — please select a Clinical Box QBank backup (.json)');
            return;
          }
          setPendingImport({ fileName: file.name, state: validated });
        } catch {
          showToast('Could not parse JSON file');
        }
      };
      reader.readAsText(file);
    },
    [showToast]
  );

  const handleApplyImport = useCallback(
    (mode: 'merge' | 'replace') => {
      if (!pendingImport) return;
      if (mode === 'merge') {
        setPersisted((prev) => mergePersistedStates(prev, pendingImport.state));
        showToast('Merged backup with your current progress!');
      } else {
        setPersisted(pendingImport.state);
        showToast('Restored progress backup (replaced local progress)');
      }
      setPendingImport(null);
    },
    [pendingImport, showToast]
  );

  // Scoped Reset / Clear Progress (confirmed via modal)
  const handleConfirmResetProgress = useCallback(() => {
    if (scope?.kind === 'subject' && currentSubjectData) {
      const subjectQIds = new Set(currentSubjectData.questions.map((q) => q.id));
      setPersisted((prev) => {
        const prune = <T,>(rec: Record<string, T>): Record<string, T> => {
          const out: Record<string, T> = {};
          for (const [k, v] of Object.entries(rec)) {
            if (!subjectQIds.has(k)) out[k] = v;
          }
          return out;
        };
        const clearSession = prev.lastSession?.subjectId === currentSubjectData.subject.id;
        return {
          ...prev,
          lastSubjectId: clearSession ? null : prev.lastSubjectId,
          lastLectureId: clearSession ? null : prev.lastLectureId,
          lastSession: clearSession ? null : prev.lastSession,
          answers: prune(prev.answers),
          writtenGrades: prune(prev.writtenGrades),
          writtenAnswers: prune(prev.writtenAnswers),
          saved: prune(prev.saved),
          wrongBank: prune(prev.wrongBank),
          wrongMeta: prune(prev.wrongMeta || {}),
          notes: prune(prev.notes),
          customKeys: prune(prev.customKeys),
        };
      });
      resetWrongSession();
      showToast(`Reset all progress for ${currentSubjectData.subject.name}`);
    } else if (scope?.kind === 'global_wrong') {
      const targetSubjectIds =
        selectedGlobalSubjectId !== 'all' && loadedSubjects[selectedGlobalSubjectId]
          ? loadedSubjects[selectedGlobalSubjectId].questions.map((q) => q.id)
          : undefined;
      const { clearedCount } = clearWrongBank(persisted, selectedGlobalSubjectId, targetSubjectIds);
      setPersisted((prev) => clearWrongBank(prev, selectedGlobalSubjectId, targetSubjectIds).state);
      resetWrongSession();
      const subjectLabel =
        selectedGlobalSubjectId !== 'all'
          ? subjectsIndex?.subjects.find((s) => s.id === selectedGlobalSubjectId)?.name ||
            selectedGlobalSubjectId
          : 'all subjects';
      showToast(
        `Cleared ${clearedCount} Wrong Bank ${
          clearedCount === 1 ? 'entry' : 'entries'
        } (${subjectLabel}) — answers, saved & notes kept`
      );
    } else if (scope?.kind === 'global_saved') {
      const targetSubjectIds =
        selectedGlobalSubjectId !== 'all' && loadedSubjects[selectedGlobalSubjectId]
          ? loadedSubjects[selectedGlobalSubjectId].questions.map((q) => q.id)
          : undefined;
      const { clearedCount } = clearSavedQuestions(
        persisted,
        selectedGlobalSubjectId,
        targetSubjectIds
      );
      setPersisted(
        (prev) => clearSavedQuestions(prev, selectedGlobalSubjectId, targetSubjectIds).state
      );
      const subjectLabel =
        selectedGlobalSubjectId !== 'all'
          ? subjectsIndex?.subjects.find((s) => s.id === selectedGlobalSubjectId)?.name ||
            selectedGlobalSubjectId
          : 'all subjects';
      showToast(
        `Cleared ${clearedCount} Saved ${
          clearedCount === 1 ? 'question' : 'questions'
        } (${subjectLabel}) — answers, wrong bank & notes kept`
      );
    }
    setResetDialogOpen(false);
  }, [
    scope,
    currentSubjectData,
    selectedGlobalSubjectId,
    loadedSubjects,
    persisted,
    subjectsIndex,
    resetWrongSession,
    showToast,
  ]);

  // Per-lecture reset (clears ONLY MCQ/TF answers & Written mastery for that lecture)
  const handleResetLecture = useCallback(
    (lectureId: string) => {
      if (scope?.kind !== 'subject' || !currentSubjectData) return;
      const lec = currentSubjectData.lectures.find((l) => l.id === lectureId);
      const resetCount = countLectureProgress(currentSubjectData.questions, lectureId, persisted);
      setPersisted((prev) => resetLectureProgress(prev, currentSubjectData.questions, lectureId));
      const label = lec ? `${lec.code} ${lec.shortTitle}` : 'lecture';
      showToast(
        `Reset ${resetCount} ${resetCount === 1 ? 'question' : 'questions'} in ${label} (Wrong Bank, Saved & Notes kept)`
      );
    },
    [scope, currentSubjectData, persisted, showToast]
  );

  const handleOpenContact = useCallback((category: ReportCategory = 'General Message') => {
    setContactQuestionCtx(null);
    setContactInitialCategory(category);
    setContactOpen(true);
  }, []);

  const handleReportIssue = useCallback(
    (question: Question) => {
      const enriched = question as EnrichedQuestion;
      const ctxMatch = findQuestionContext(question.id);
      const subjectId =
        enriched.subjectId ||
        ctxMatch?.subjectId ||
        (scope?.kind === 'subject' ? scope.subjectId : '');
      const subjectData = subjectId ? loadedSubjects[subjectId] : undefined;
      const indexEntry = subjectsIndex?.subjects.find((s) => s.id === subjectId);
      const lecture = subjectData?.lectures.find((l) => l.id === question.lectureId);

      const reportCtx: QuestionReportContext = {
        subjectId,
        subjectCode: enriched.subjectCode || subjectData?.subject.code || indexEntry?.code || '',
        subjectName:
          enriched.subjectName || subjectData?.subject.name || indexEntry?.name || 'Unknown Subject',
        lectureId: question.lectureId,
        lectureCode: enriched.lectureCode || lecture?.code || '',
        lectureTitle:
          enriched.lectureTitle || lecture?.shortTitle || lecture?.title || question.lectureId,
        questionId: question.id,
        questionNum: formatQuestionNum(question.num),
        stemPreview: question.stem.replace(/\s+/g, ' ').trim().slice(0, 100),
      };

      setContactQuestionCtx(reportCtx);
      setContactInitialCategory('Report Error in Question');
      setContactOpen(true);
    },
    [findQuestionContext, scope, loadedSubjects, subjectsIndex]
  );

  const handleExitToHub = useCallback(() => {
    clearAdminHashIfPresent();
    resetWrongSession();
    setScreen('hub');
    window.scrollTo({ top: 0 });
  }, [clearAdminHashIfPresent, resetWrongSession]);

  const subjectsList: SubjectIndexEntry[] = subjectsIndex?.subjects || [];
  const pendingImportStats = pendingImport ? summarizeBackupCounts(pendingImport.state) : null;

  const activeWorkspaceSubjectData =
    scope?.kind === 'subject'
      ? currentSubjectData
      : selectedGlobalSubjectId !== 'all'
        ? loadedSubjects[selectedGlobalSubjectId] || null
        : null;

  const selectedGlobalSubjectEntry =
    scope && scope.kind !== 'subject' && selectedGlobalSubjectId !== 'all'
      ? subjectsList.find((s) => s.id === selectedGlobalSubjectId) || null
      : null;

  const handleSelectGlobalSubject = useCallback(
    (subjectId: string) => {
      if (subjectId !== selectedGlobalSubjectId) {
        resetWrongSession();
        setFilter((prev) => ({
          ...prev,
          division: 'all',
          lectureId: 'all',
          section: 'all',
          shuffledIds: null,
        }));
      }
      setSelectedGlobalSubjectId(subjectId);
    },
    [selectedGlobalSubjectId, resetWrongSession]
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-body)]">
      {/* Hidden Import File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportFileChange}
      />

      {/* Top Navigation Bar */}
      <TopBar
        screen={screen}
        theme={persisted.theme}
        onToggleTheme={() =>
          setPersisted((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }))
        }
        onGoHub={handleExitToHub}
        onLogoClick={handleLogoClick}
        onOpenOnboarding={() => setOnboardingOpen(true)}
        onOpenContact={handleOpenContact}
        onExport={handleExport}
        onTriggerImport={() => fileInputRef.current?.click()}
        scope={scope}
        studyOrExam={examSession ? 'exam' : 'study'}
        onSwitchMode={(mode) => {
          if (mode === 'exam') {
            if (!examSession) setExamModalOpen(true);
          } else {
            resetWrongSession();
            setExamSession(null);
          }
        }}
        onPrint={() => window.print()}
      />

      {/* Screen 1: Subjects Hub */}
      {screen === 'hub' && (
        <SubjectsHub
          subjects={subjectsList}
          loadedSubjects={loadedSubjects}
          persisted={persisted}
          activeExamSubjectId={examSession?.subjectId || null}
          activeExamSession={examSession}
          onResumeExam={() => void handleResumeActiveExam()}
          showNoticeBanner={showNoticeBanner}
          onDismissNotice={() => {
            setShowNoticeBanner(false);
            setNoticeDismissed(true);
          }}
          onExport={handleExport}
          onTriggerImport={() => fileInputRef.current?.click()}
          onOpenSubject={(id, lecId) => void handleOpenSubject(id, lecId)}
          onOpenGlobalWrong={() => void handleOpenGlobal('global_wrong')}
          onOpenGlobalSaved={() => void handleOpenGlobal('global_saved')}
          isLoadingIndex={isLoadingIndex}
          loadError={indexError}
          onRetryLoad={() => void loadIndex()}
          onOpenContact={handleOpenContact}
        />
      )}

      {/* Screen 2: Subject or Global Workspace */}
      {screen === 'workspace' && scope && (
        <WorkspaceView
          scope={scope}
          subjectMeta={activeWorkspaceSubjectData?.subject || null}
          lectures={activeWorkspaceSubjectData?.lectures || []}
          allQuestions={workspaceQuestions}
          subjectsIndex={subjectsList}
          persisted={persisted}
          stats={workspaceStats}
          isLoadingData={isLoadingWorkspace}
          filter={filter}
          onChangeFilter={(updater) => {
            resetWrongSession();
            setFilter((prev) => {
              const next = updater(prev);
              if (scope.kind === 'subject' && next.lectureId !== prev.lectureId) {
                const resolvedLectureId = next.lectureId === 'all' ? null : next.lectureId;
                setPersisted((p) => ({
                  ...p,
                  lastSubjectId: scope.subjectId,
                  lastLectureId: resolvedLectureId,
                  lastSession: {
                    subjectId: scope.subjectId,
                    lectureId: resolvedLectureId,
                    mode: examSession ? 'exam' : 'study',
                    timestamp: Date.now(),
                  },
                }));
              }
              return next;
            });
          }}
          onResetFilters={() => {
            resetWrongSession();
            setFilter(DEFAULT_FILTER);
            setSelectedGlobalSubjectId('all');
            setReviewQuestionIds(null);
            setReviewBannerLabel(null);
            showToast('Filters reset (your progress is untouched)');
          }}
          selectedGlobalSubjectId={selectedGlobalSubjectId}
          onSelectGlobalSubject={handleSelectGlobalSubject}
          globalSubjectCounts={globalCollection.countsBySubject}
          pinnedMasteredMap={pinnedMasteredMap}
          sessionAttempts={sessionAttempts}
          onUndoMastered={handleUndoMastered}
          onClearPinnedMastered={() => setPinnedMasteredMap({})}
          onPageOrSizeNavigate={resetWrongSession}
          reviewQuestionIds={reviewQuestionIds}
          reviewBannerLabel={reviewBannerLabel}
          onExitReviewFilter={() => {
            setReviewQuestionIds(null);
            setReviewBannerLabel(null);
          }}
          examSession={examSession}
          onSelectExamOption={(qId, optKey) => {
            const norm = normalizeKey(optKey);
            if (!norm) return;
            setExamSession((prev) =>
              prev ? { ...prev, examAnswers: { ...prev.examAnswers, [qId]: norm } } : prev
            );
            setPersisted((prev) => ({
              ...prev,
              ...buildSessionPatch(prev, qId, 'exam'),
            }));
          }}
          onGradeExamWritten={(qId, grade) => {
            setExamSession((prev) =>
              prev
                ? { ...prev, examWrittenGrades: { ...prev.examWrittenGrades, [qId]: grade } }
                : prev
            );
            setPersisted((prev) => ({
              ...prev,
              ...buildSessionPatch(prev, qId, 'exam'),
            }));
          }}
          onSubmitExam={handleSubmitExam}
          onSelectStudyOption={handleSelectStudyOption}
          onClearStudyOption={handleClearStudyOption}
          onGradeWritten={handleGradeWritten}
          onChangeWrittenAnswer={handleChangeWrittenAnswer}
          onToggleSave={handleToggleSave}
          onMarkMastered={handleMarkMastered}
          onChangeNote={handleChangeNote}
          onSetCustomKey={handleSetCustomKey}
          copyWithAnswer={copyWithAnswer}
          onToggleCopyWithAnswer={setCopyWithAnswer}
          onCopySingle={handleCopySingle}
          onCopyTopic={handleCopyTopic}
          onExport={handleExport}
          onTriggerImport={() => fileInputRef.current?.click()}
          onRequestResetProgress={() => setResetDialogOpen(true)}
          onResetLecture={handleResetLecture}
          onOpenMistakesQuiz={(qs, scopeLabel) =>
            setMistakesQuizDraft({ questions: qs, scopeLabel })
          }
          onReportIssue={handleReportIssue}
          onLogoClick={handleLogoClick}
        />
      )}

      {/* Screen 3: Exam Results Summary */}
      {screen === 'results' && examResult && (
        <ExamResults
          result={examResult}
          onReviewWrong={() => {
            resetWrongSession();
            if (examResult.subjectId === GLOBAL_WRONG_EXAM_ID) {
              setSelectedGlobalSubjectId('all');
              setScope({ kind: 'global_wrong' });
            } else {
              setScope({ kind: 'subject', subjectId: examResult.subjectId });
            }
            setFilter(DEFAULT_FILTER);
            setReviewQuestionIds(examResult.wrongQuestionIds);
            setReviewBannerLabel(
              examResult.subjectId === GLOBAL_WRONG_EXAM_ID
                ? 'Reviewing Wrong Questions from Mistakes Quiz'
                : 'Reviewing Wrong Questions from Exam'
            );
            setScreen('workspace');
          }}
          onReviewWrongAndSkipped={() => {
            resetWrongSession();
            const targetSet = new Set([
              ...examResult.wrongQuestionIds,
              ...examResult.skippedQuestionIds,
            ]);
            if (examResult.subjectId === GLOBAL_WRONG_EXAM_ID) {
              setSelectedGlobalSubjectId('all');
              setScope({ kind: 'global_wrong' });
            } else {
              setScope({ kind: 'subject', subjectId: examResult.subjectId });
            }
            setFilter(DEFAULT_FILTER);
            setReviewQuestionIds(examResult.questionIds.filter((id) => targetSet.has(id)));
            setReviewBannerLabel(
              examResult.subjectId === GLOBAL_WRONG_EXAM_ID
                ? 'Reviewing Wrong & Skipped Questions from Mistakes Quiz'
                : 'Reviewing Wrong & Skipped Questions from Exam'
            );
            setScreen('workspace');
          }}
          onReviewSkipped={() => {
            resetWrongSession();
            if (examResult.subjectId === GLOBAL_WRONG_EXAM_ID) {
              setSelectedGlobalSubjectId('all');
              setScope({ kind: 'global_wrong' });
            } else {
              setScope({ kind: 'subject', subjectId: examResult.subjectId });
            }
            setFilter(DEFAULT_FILTER);
            setReviewQuestionIds(examResult.skippedQuestionIds);
            setReviewBannerLabel(
              examResult.subjectId === GLOBAL_WRONG_EXAM_ID
                ? 'Reviewing Skipped Questions from Mistakes Quiz'
                : 'Reviewing Skipped Questions from Exam'
            );
            setScreen('workspace');
          }}
          onAddSkippedToWrongBank={() => {
            const { addedCount } = addQuestionsToWrongBank(
              persisted,
              examResult.skippedQuestionIds
            );
            setPersisted(
              (prev) => addQuestionsToWrongBank(prev, examResult.skippedQuestionIds).state
            );
            if (addedCount > 0) {
              showToast(
                `Added ${addedCount} skipped ${
                  addedCount === 1 ? 'question' : 'questions'
                } to Wrong Bank`
              );
            } else {
              showToast('All skipped questions are already in Wrong Bank');
            }
          }}
          onReviewAll={() => {
            resetWrongSession();
            if (examResult.subjectId === GLOBAL_WRONG_EXAM_ID) {
              setSelectedGlobalSubjectId('all');
              setScope({ kind: 'global_wrong' });
            } else {
              setScope({ kind: 'subject', subjectId: examResult.subjectId });
            }
            setFilter(DEFAULT_FILTER);
            setReviewQuestionIds(examResult.questionIds);
            setReviewBannerLabel(
              examResult.subjectId === GLOBAL_WRONG_EXAM_ID
                ? 'Reviewing All Mistakes Quiz Questions'
                : 'Reviewing All Exam Questions'
            );
            setScreen('workspace');
          }}
          onRetake={() => {
            resetWrongSession();
            if (examResult.subjectId === GLOBAL_WRONG_EXAM_ID) {
              const remainingWrong: EnrichedQuestion[] = [];
              for (const entry of subjectsList) {
                const data = loadedSubjects[entry.id];
                if (!data) continue;
                const lecMap = new Map(data.lectures.map((l) => [l.id, l]));
                for (const q of data.questions) {
                  if (!persisted.wrongBank[q.id]) continue;
                  if (q.type !== 'written' && q.options.length === 0) continue;
                  const lec = lecMap.get(q.lectureId);
                  remainingWrong.push({
                    ...q,
                    subjectId: entry.id,
                    subjectCode: entry.code,
                    subjectShortName: entry.code,
                    subjectName: entry.name,
                    lectureCode: lec?.code,
                    lectureTitle: lec?.shortTitle,
                    lectureFullTitle: lec?.title || lec?.shortTitle,
                    divisionTitle: lec?.group ? formatDivisionLabel(lec.group) : undefined,
                  });
                }
              }
              setSelectedGlobalSubjectId('all');
              setScope({ kind: 'global_wrong' });
              setReviewQuestionIds(null);
              setReviewBannerLabel(null);
              setFilter(DEFAULT_FILTER);
              setScreen('workspace');
              if (remainingWrong.length === 0) {
                showToast('All mistakes cleared! Nothing left in Wrong Bank.');
                return;
              }
              setMistakesQuizDraft({
                questions: remainingWrong,
                scopeLabel: 'Global Wrong Bank',
              });
            } else {
              setScope({ kind: 'subject', subjectId: examResult.subjectId });
              setScreen('workspace');
              setExamModalOpen(true);
            }
          }}
          onBackToStudy={() => {
            resetWrongSession();
            if (examResult.subjectId === GLOBAL_WRONG_EXAM_ID) {
              setSelectedGlobalSubjectId('all');
              setScope({ kind: 'global_wrong' });
            } else {
              setScope({ kind: 'subject', subjectId: examResult.subjectId });
            }
            setReviewQuestionIds(null);
            setReviewBannerLabel(null);
            setScreen('workspace');
          }}
        />
      )}

      {/* Screen 4: Hidden Passcode-Protected Admin Analytics Dashboard (Lazy-Split Chunk) */}
      {screen === 'admin' && (
        <Suspense
          fallback={
            <div className="mx-auto max-w-[1240px] px-4 py-12 text-center text-xs font-semibold text-[var(--ink-muted)]">
              Loading Admin Analytics...
            </div>
          }
        >
          <AdminDashboard
            subjectsIndex={subjectsList}
            loadedSubjects={loadedSubjects}
            isLoadingAllSubjects={isLoadingWorkspace}
            persisted={persisted}
            analytics={analyticsStore}
            reports={adminReports}
            onToggleReportStatus={(reportId) => {
              const next = toggleAdminReportStatus(reportId);
              setAdminReports(next);
            }}
            onJumpToQuestion={(subjectId, lectureId, questionId) => {
              void handleJumpToReportedQuestion(subjectId, lectureId, questionId);
            }}
            onCatalogUpdated={handleCatalogUpdated}
            onExitAdmin={handleExitToHub}
            onNotify={showToast}
          />
        </Suspense>
      )}

      {/* Exam Setup Builder Modal */}
      {currentSubjectData && (
        <ExamSetupModal
          isOpen={examModalOpen}
          subjectName={currentSubjectData.subject.name}
          subjectDivisions={currentSubjectData.subject.divisions}
          initialDivision={filter.division}
          lectures={currentSubjectData.lectures}
          questions={currentSubjectData.questions}
          persisted={persisted}
          onClose={() => setExamModalOpen(false)}
          onStartExam={handleStartExam}
        />
      )}

      {/* Mistakes Quiz Setup Modal (Global Wrong Bank) */}
      {mistakesQuizDraft && (
        <ExamSetupModal
          isOpen={true}
          mode="mistakes_quiz"
          subjectName={mistakesQuizDraft.scopeLabel}
          lectures={[]}
          questions={[]}
          mistakesScopeLabel={mistakesQuizDraft.scopeLabel}
          mistakesPoolCount={mistakesQuizDraft.questions.length}
          onClose={() => setMistakesQuizDraft(null)}
          onStartExam={handleStartExam}
          onStartMistakesQuiz={handleStartMistakesQuiz}
        />
      )}

      {/* First-Visit Quick Onboarding Tour & Local Storage Notice */}
      <OnboardingModal
        isOpen={onboardingOpen}
        onComplete={() => {
          setOnboardingOpen(false);
          markOnboardingDone();
        }}
        onExport={handleExport}
      />

      {/* Student Contact & Question Issue Report Modal */}
      <ContactReportModal
        isOpen={contactOpen}
        initialCategory={contactInitialCategory}
        questionContext={contactQuestionCtx}
        onClose={() => setContactOpen(false)}
        onSubmitted={(_report, deliveredOnline) => {
          if (screen === 'admin') {
            setAdminReports(loadAdminReports());
            setAnalyticsStore(loadAnalyticsStore());
          }
          if (deliveredOnline) {
            showToast('تم إرسال رسالتك بنجاح — شكراً لمساهمتك!');
          }
        }}
      />

      {/* Safe Import Backup Confirmation Dialog (Merge vs Replace) */}
      {pendingImport && pendingImportStats && (
        <div
          className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-[#092A4E]/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-backup-title"
          onClick={() => setPendingImport(null)}
        >
          <div
            className="w-full max-w-[480px] rounded-[18px] border border-[var(--border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-lg)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue)]">
                  <Upload className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 id="import-backup-title" className="text-base font-bold text-[var(--ink-strong)]">
                    Import Progress Backup
                  </h2>
                  <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
                    {pendingImport.fileName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-strong)] cursor-pointer"
                aria-label="Close import dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-[12px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5 text-xs">
              <div className="font-semibold text-[var(--ink-heading)]">Backup summary:</div>
              <div className="mt-1.5 flex flex-wrap gap-3 font-semibold tabular-nums text-[var(--ink-strong)]">
                <span>{pendingImportStats.solvedCount.toLocaleString()} Solved</span>
                <span>·</span>
                <span>{pendingImportStats.savedCount.toLocaleString()} Saved ★</span>
                <span>·</span>
                <span>{pendingImportStats.wrongCount.toLocaleString()} Wrong</span>
                <span>·</span>
                <span>{pendingImportStats.notesCount.toLocaleString()} Notes</span>
              </div>
            </div>

            <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--ink-body)]">
              Choose <strong className="text-[var(--ink-strong)]">Merge Progress</strong> to combine this backup with your existing answers and notes on this browser, or <strong className="text-[var(--ink-strong)]">Replace All</strong> to overwrite local progress completely.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="inline-flex h-9 items-center justify-center rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleApplyImport('replace')}
                className="inline-flex h-9 items-center justify-center rounded-[10px] border border-[var(--crimson)]/35 bg-[var(--crimson-soft)] px-3.5 text-xs font-semibold text-[var(--crimson)] hover:bg-[var(--crimson)] hover:text-white cursor-pointer"
              >
                Replace All
              </button>
              <button
                type="button"
                onClick={() => handleApplyImport('merge')}
                className="inline-flex h-9 items-center justify-center rounded-[10px] bg-[var(--blue)] px-4 text-xs font-semibold text-white hover:bg-[var(--blue-hover)] cursor-pointer"
              >
                Merge Progress (دمج)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scoped Reset / Clear Confirmation Dialog */}
      <ConfirmDialog
        isOpen={resetDialogOpen}
        title={
          scope?.kind === 'subject' && currentSubjectData
            ? `Reset ${currentSubjectData.subject.name} Progress?`
            : scope?.kind === 'global_wrong'
              ? selectedGlobalSubjectEntry
                ? `Clear ${selectedGlobalSubjectEntry.name} Wrong Bank?`
                : 'Clear Global Wrong Bank?'
              : scope?.kind === 'global_saved'
                ? selectedGlobalSubjectEntry
                  ? `Clear ${selectedGlobalSubjectEntry.name} Saved Questions?`
                  : 'Clear All Saved Questions?'
                : 'Confirm Action'
        }
        description={
          scope?.kind === 'subject' && currentSubjectData
            ? `This will permanently clear your solved answers, written flashcard answers, wrong bank, saved stars, notes, and custom keys for ${currentSubjectData.subject.name}. Export JSON first if you want a backup.`
            : scope?.kind === 'global_wrong'
              ? selectedGlobalSubjectEntry
                ? `This will ONLY clear Wrong Bank entries for ${selectedGlobalSubjectEntry.name}. Your solved answers, written flashcard grades, saved stars ★, personal notes, and all other subjects will be preserved.`
                : 'This will ONLY clear Wrong Bank entries across all subjects. Your solved answers, written flashcard grades, saved stars ★, personal notes, and custom keys will be preserved.'
              : scope?.kind === 'global_saved'
                ? selectedGlobalSubjectEntry
                  ? `This will ONLY clear Saved ★ bookmarks for ${selectedGlobalSubjectEntry.name}. Your solved answers, written flashcard grades, Wrong Bank entries, and personal notes will be preserved.`
                  : 'This will ONLY clear Saved ★ bookmarks across all subjects. Your solved answers, written flashcard grades, Wrong Bank entries, and personal notes will be preserved.'
                : 'No destructive changes will be applied.'
        }
        confirmLabel={
          scope?.kind === 'subject'
            ? 'Yes, Reset Progress'
            : scope?.kind === 'global_wrong'
              ? selectedGlobalSubjectEntry
                ? `Clear ${selectedGlobalSubjectEntry.code} Wrong`
                : 'Clear Wrong Bank'
              : scope?.kind === 'global_saved'
                ? selectedGlobalSubjectEntry
                  ? `Clear ${selectedGlobalSubjectEntry.code} Saved`
                  : 'Clear Saved Questions'
                : 'Confirm'
        }
        onConfirm={handleConfirmResetProgress}
        onCancel={() => setResetDialogOpen(false)}
      />

      {/* Offline Status Indicator */}
      <OfflineIndicator />

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          dir="auto"
          className="no-print fixed bottom-[72px] right-5 z-[100] rounded-[10px] bg-[var(--navy)] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[var(--shadow-lg)]"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
