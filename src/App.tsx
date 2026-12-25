import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import type {
  AdminReport,
  AnalyticsStore,
  AnswerConfidence,
  EnrichedQuestion,
  ExamConfig,
  ExamResultSummary,
  ExamSession,
  FilterState,
  FontSizeOption,
  MistakesQuizConfig,
  PersistedState,
  PinnedMasteredEntry,
  Question,
  QuestionReportContext,
  ReportCategory,
  SubjectData,
  SubjectIndexEntry,
  SubjectsIndex,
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
  countLectureProgress,
  evaluateMcqAnswer,
  expandQuestionsToLeaves,
  filterQuestions,
  findStudyItemForQuestionId,
  formatQuestionForCopy,
  formatQuestionNum,
  formatTopicForCopy,
  getNormalizedSubQuestions,
  getSubjectQuestionCounts,
  GLOBAL_WRONG_EXAM_ID,
  gradeExamSession,
  isGroupedCase,
  isQuestionSolved,
  isWrittenLikeQuestion,
  markQuestionMastered,
  mergePersistedStates,
  migrateLegacyCaseProgress,
  normalizeKey,
  orderExamQuestionsKeepingCasesGrouped,
  resetLectureProgress,
  shuffleArray,
  subQuestionToLeaf,
  summarizeBackupCounts,
  validateImportedBackup,
} from './utils/qbankLogic.ts';
import {
  buildDirectUrl,
  buildHashRoute,
  formatQuestionReportSnippet,
  parseHashRoute,
  type ParsedRoute,
  type ReviewTab,
} from './utils/routing.ts';
import {
  buildWeaknessExamQuestions,
  countDueTodayLightweight,
  enrichQuestion,
  recordDailyActivityStat,
  scheduleQuestionReview,
  scheduleSavedQuestion,
  WEAKNESS_EXAM_ID,
} from './utils/smartReview.ts';
import {
  downloadStateAsJson,
  fetchAllSubjectsData,
  fetchSubjectData,
  fetchSubjectsIndex,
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
import { ActiveExamView } from './components/ActiveExamView.tsx';
import { DesktopNavRail, MobileBottomNav, type MainNavTab } from './components/AppNavigation.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { ContactReportModal } from './components/ContactReportModal.tsx';
import { ExamResults } from './components/ExamResults.tsx';
import { ExamSetupModal } from './components/ExamSetupModal.tsx';
import { FlashcardDeckView } from './components/FlashcardDeckView.tsx';
import { FocusSessionView } from './components/FocusSessionView.tsx';
import { GlobalSearchView } from './components/GlobalSearchView.tsx';
import { HomeView } from './components/HomeView.tsx';
import { LectureDetailView } from './components/LectureDetailView.tsx';
import { LocalBackupSheet } from './components/LocalBackupSheet.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { OnboardingModal } from './components/OnboardingModal.tsx';
import { ProgressView } from './components/ProgressView.tsx';
import { PWAUpdateBanner } from './components/PWAUpdateBanner.tsx';
import { ReviewHubView } from './components/ReviewHubView.tsx';
import { SubjectDetailView } from './components/SubjectDetailView.tsx';
import { SubjectsView } from './components/SubjectsView.tsx';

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

interface FocusQueueState {
  questions: (Question | EnrichedQuestion)[];
  initialIndex: number;
  title: string;
  isReviewQueue: boolean;
  returnRoute: ParsedRoute;
}

interface DeckQueueState {
  questions: (Question | EnrichedQuestion)[];
  title: string;
  returnRoute: ParsedRoute;
}

interface ToastState {
  msg: string;
  actionLabel?: string;
  onAction?: () => void;
}

export default function App() {
  const [persisted, setPersisted] = useState<PersistedState>(() => loadPersistedState());
  const [examSession, setExamSession] = useState<ExamSession | null>(() => loadActiveExamSession());
  const [route, setRoute] = useState<ParsedRoute>(() =>
    typeof window !== 'undefined' ? parseHashRoute(window.location.hash) : { view: 'home' }
  );
  const [activeExamOpen, setActiveExamOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#/admin') return false;
    return Boolean(loadActiveExamSession());
  });
  const [examResult, setExamResult] = useState<ExamResultSummary | null>(null);

  // Special overlay modes: Cross-subject Focus Queue (Review/Exam Mistakes) & 3D Deck View
  const [focusQueue, setFocusQueue] = useState<FocusQueueState | null>(null);
  const [deckQueue, setDeckQueue] = useState<DeckQueueState | null>(null);
  const [flippedDeckMap, setFlippedDeckMap] = useState<Record<string, boolean>>({});

  // Data loading & memory cache
  const [subjectsIndex, setSubjectsIndex] = useState<SubjectsIndex | null>(null);
  const [loadedSubjects, setLoadedSubjects] = useState<Record<string, SubjectData>>({});
  const [isLoadingIndex, setIsLoadingIndex] = useState(true);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);

  // Filters & study preferences
  const [filter, setFilter] = useState<FilterState>(() => {
    const init = typeof window !== 'undefined' ? parseHashRoute(window.location.hash) : { view: 'home' as const };
    if (init.view === 'subject' || init.view === 'lecture' || init.view === 'question') {
      return {
        ...DEFAULT_FILTER,
        division: init.view === 'subject' ? init.division || 'all' : 'all',
        lectureId: init.view === 'lecture' || init.view === 'question' ? init.lectureId : 'all',
        section: init.section || 'all',
        status: init.status || 'all',
        search: init.search || '',
      };
    }
    return DEFAULT_FILTER;
  });
  const [copyWithAnswer, setCopyWithAnswer] = useState(true);
  const [blindRetryMode, setBlindRetryMode] = useState(true);
  const [pinnedMasteredMap, setPinnedMasteredMap] = useState<Record<string, PinnedMasteredEntry>>({});
  const [sessionAttempts, setSessionAttempts] = useState<Record<string, { previousPick: string | null }>>({});
  const [writtenGradedInSession, setWrittenGradedInSession] = useState<Record<string, boolean>>({});

  // Modals / Sheets
  const [backupSheetOpen, setBackupSheetOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(() => !isOnboardingDone());
  const [showNoticeBanner, setShowNoticeBanner] = useState(() => !isNoticeDismissed());
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [examInitialLectureIds, setExamInitialLectureIds] = useState<string[] | undefined>(undefined);
  const [mistakesQuizDraft, setMistakesQuizDraft] = useState<{
    questions: (Question | EnrichedQuestion)[];
    scopeLabel: string;
  } | null>(null);

  const [resetDialog, setResetDialog] = useState<
    | null
    | { kind: 'subject'; subjectId: string; subjectName: string }
    | { kind: 'lecture'; subjectId: string; lectureId: string; label: string; count: number }
    | { kind: 'global_wrong' }
    | { kind: 'global_saved' }
  >(null);

  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    state: PersistedState;
  } | null>(null);

  const [contactOpen, setContactOpen] = useState(false);
  const [contactInitialCategory, setContactInitialCategory] = useState<ReportCategory>('General Message');
  const [contactQuestionCtx, setContactQuestionCtx] = useState<QuestionReportContext | null>(null);

  // Analytics & Admin state
  const [analyticsStore, setAnalyticsStore] = useState<AnalyticsStore>(() => loadAnalyticsStore());
  const [adminReports, setAdminReports] = useState<AdminReport[]>(() =>
    typeof window !== 'undefined' && window.location.hash === '#/admin' ? loadAdminReports() : []
  );

  const logoClicksRef = useRef<number[]>([]);
  const quotaWarnedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const fontSize: FontSizeOption = persisted.fontSize || 'md';

  const showToast = useCallback((msg: string, opts?: { actionLabel?: string; onAction?: () => void }) => {
    setToast({ msg, actionLabel: opts?.actionLabel, onAction: opts?.onAction });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), opts?.actionLabel ? 4500 : 3200);
  }, []);

  const resetWrongSession = useCallback(() => {
    setPinnedMasteredMap({});
    setSessionAttempts({});
    setWrittenGradedInSession({});
  }, []);

  const navigateTo = useCallback((next: ParsedRoute, replace = false) => {
    const hash = buildHashRoute(next);
    if (typeof window !== 'undefined') {
      if (replace) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
      } else if (window.location.hash !== hash) {
        window.location.hash = hash;
      }
    }
    setRoute(next);
    if (next.view !== 'home' && next.view !== 'admin') {
      setExamResult(null);
    }
    setActiveExamOpen(false);
    setFocusQueue(null);
    setDeckQueue(null);
    if (next.view === 'admin') {
      setAdminReports(loadAdminReports());
      setAnalyticsStore(loadAnalyticsStore());
    }
    window.scrollTo({ top: 0 });
  }, []);

  // Listen to browser hash navigation (direct links, back/forward)
  useEffect(() => {
    const syncFromHash = () => {
      const parsed = parseHashRoute(window.location.hash);
      setRoute(parsed);
      setFocusQueue(null);
      setDeckQueue(null);
      setExamResult(null);
      setActiveExamOpen(false);
      if (parsed.view === 'subject' || parsed.view === 'lecture' || parsed.view === 'question') {
        setFilter((prev) => ({
          ...DEFAULT_FILTER,
          division: parsed.view === 'subject' ? parsed.division || prev.division : prev.division,
          lectureId: parsed.view === 'lecture' || parsed.view === 'question' ? parsed.lectureId : 'all',
          section: parsed.section || 'all',
          status: parsed.status || 'all',
          search: parsed.search || '',
        }));
      }
      if (parsed.view === 'admin') {
        setAdminReports(loadAdminReports());
        setAnalyticsStore(loadAnalyticsStore());
      }
    };
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  // Persist state + sync theme & font-size attributes
  useEffect(() => {
    const ok = savePersistedState(persisted);
    if (!ok && !quotaWarnedRef.current) {
      quotaWarnedRef.current = true;
      showToast('Browser storage is full — export a JSON backup to protect your progress');
    }
    const root = document.documentElement;
    root.setAttribute('data-theme', persisted.theme);
    root.classList.toggle('dark', persisted.theme === 'dark');
    root.setAttribute('data-font-size', persisted.fontSize || 'md');
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', persisted.theme === 'dark' ? '#061325' : '#092A4E');
    }
  }, [persisted, showToast]);

  // Persist active exam session & warn on tab close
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

  // Global `/` shortcut to open Global Search from Home / Subjects / Subject / Review / Progress
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const inInput =
        t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (e.key === '/' && !inInput && !activeExamOpen && route.view !== 'search' && route.view !== 'admin') {
        e.preventDefault();
        navigateTo({ view: 'search', query: '', subjectId: 'all' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeExamOpen, route.view, navigateTo]);

  // Fetch subjects.json on mount & start idle offline cache warmup for all 6 subjects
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

  const ensureAllSubjectsLoaded = useCallback(async () => {
    if (!subjectsIndex) return;
    const allReady = subjectsIndex.subjects.every((s) => Boolean(loadedSubjects[s.id]));
    if (allReady) return;
    setIsLoadingWorkspace(true);
    try {
      const { loaded, failedIds } = await fetchAllSubjectsData(subjectsIndex);
      setLoadedSubjects((prev) => ({ ...prev, ...loaded }));
      if (failedIds.length > 0) {
        showToast(`Offline mode — showing ${Object.keys(loaded).length}/${subjectsIndex.subjects.length} cached subjects`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load subjects');
    } finally {
      setIsLoadingWorkspace(false);
    }
  }, [subjectsIndex, loadedSubjects, showToast]);

  // Auto-load required subject JSON(s) for active route or active exam
  useEffect(() => {
    if (!subjectsIndex) return;
    if (route.view === 'subject' || route.view === 'lecture' || route.view === 'question') {
      void ensureSubjectLoaded(route.subjectId);
    } else if (route.view === 'admin' || route.view === 'review' || route.view === 'progress' || route.view === 'search') {
      void ensureAllSubjectsLoaded();
    } else if (route.view === 'home' && persisted.lastSession?.subjectId) {
      void ensureSubjectLoaded(persisted.lastSession.subjectId);
    }
  }, [route, subjectsIndex, persisted.lastSession?.subjectId, ensureSubjectLoaded, ensureAllSubjectsLoaded]);

  useEffect(() => {
    if (!examSession || !subjectsIndex) return;
    if (examSession.subjectId === GLOBAL_WRONG_EXAM_ID || examSession.subjectId === WEAKNESS_EXAM_ID) {
      void ensureAllSubjectsLoaded();
    } else if (!loadedSubjects[examSession.subjectId]) {
      void ensureSubjectLoaded(examSession.subjectId);
    }
  }, [examSession, subjectsIndex, loadedSubjects, ensureSubjectLoaded, ensureAllSubjectsLoaded]);

  // One-time, idempotent migration of legacy parent case progress to sub-questions
  useEffect(() => {
    const allLoadedQs = Object.values(loadedSubjects).flatMap((d) => d.questions);
    if (allLoadedQs.length === 0) return;
    setPersisted((prev) => migrateLegacyCaseProgress(prev, allLoadedQs));
  }, [loadedSubjects]);

  // Hidden Admin trigger: 5 clicks on logo within 3 seconds
  const handleLogoClick = useCallback(() => {
    const now = Date.now();
    const recent = logoClicksRef.current.filter((t) => now - t <= 3000);
    recent.push(now);
    logoClicksRef.current = recent;
    if (recent.length >= 5) {
      logoClicksRef.current = [];
      navigateTo({ view: 'admin' });
    }
  }, [navigateTo]);

  const findQuestionContext = useCallback(
    (questionId: string): { question: Question; subjectId: string } | null => {
      for (const [subjId, data] of Object.entries(loadedSubjects)) {
        for (const item of data.questions) {
          if (item.id === questionId) return { question: item, subjectId: subjId };
          if (isGroupedCase(item)) {
            const subs = getNormalizedSubQuestions(item);
            const subIdx = subs.findIndex((s) => s.id === questionId);
            if (subIdx >= 0) {
              return {
                question: subQuestionToLeaf(item, subs[subIdx], subIdx, subs.length),
                subjectId: subjId,
              };
            }
          }
        }
      }
      return null;
    },
    [loadedSubjects]
  );

  const buildSessionPatch = useCallback(
    (
      prev: PersistedState,
      subjectId: string,
      lectureId: string | null,
      questionId?: string | null,
      viewMode?: 'focus' | 'list' | 'deck' | 'lecture',
      sessionFilters?: FilterState
    ): Pick<PersistedState, 'lastSubjectId' | 'lastLectureId' | 'lastSession'> => {
      const cleanedFilters = sessionFilters
        ? {
            ...(sessionFilters.division !== 'all' ? { division: sessionFilters.division } : {}),
            ...(sessionFilters.section !== 'all' ? { section: sessionFilters.section } : {}),
            ...(sessionFilters.status !== 'all' ? { status: sessionFilters.status } : {}),
            ...(sessionFilters.search.trim() ? { search: sessionFilters.search.trim() } : {}),
          }
        : prev.lastSession?.filters;

      return {
        lastSubjectId: subjectId,
        lastLectureId: lectureId,
        lastSession: {
          subjectId,
          lectureId,
          mode: 'study',
          timestamp: Date.now(),
          ...(questionId !== undefined ? { questionId } : prev.lastSession?.questionId ? { questionId: prev.lastSession.questionId } : {}),
          ...(viewMode ? { viewMode } : prev.lastSession?.viewMode ? { viewMode: prev.lastSession.viewMode } : {}),
          ...(cleanedFilters && Object.keys(cleanedFilters).length > 0 ? { filters: cleanedFilters } : {}),
        },
      };
    },
    []
  );

  // Study Handlers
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

      if (focusQueue?.isReviewQueue || route.view === 'review') {
        const previousPick =
          normalizeKey(priorAnswer) || normalizeKey(persisted.wrongMeta?.[questionId]?.lastWrongKey) || null;
        setSessionAttempts((prev) =>
          prev[questionId] ? prev : { ...prev, [questionId]: { previousPick } }
        );
        if (found) {
          const ev = evaluateMcqAnswer(found, normOpt, persisted.customKeys);
          if (ev === true && wasInWrong) {
            setPinnedMasteredMap((prev) => ({
              ...prev,
              [questionId]: { questionId, priorAnswer, priorWrittenGrade, hadPriorSessionAttempt },
            }));
          } else if (ev === false) {
            setPinnedMasteredMap((prev) => {
              if (!prev[questionId]) return prev;
              const n = { ...prev };
              delete n[questionId];
              return n;
            });
          }
        }
      }

      let evaluated: boolean | null = null;
      setPersisted((prev) => {
        const { state: answeredState, isCorrect } = found
          ? applyMcqAnswer(prev, found, normOpt, { isFreshRetryAttempt })
          : { state: { ...prev, answers: { ...prev.answers, [questionId]: normOpt } }, isCorrect: null };
        evaluated = isCorrect;

        const nextDaily = recordDailyActivityStat(prev.dailyActivity, isCorrect);
        const schEntry = scheduleQuestionReview({
          prev: prev.reviewSchedule?.[questionId],
          isCorrect,
          inWrongOrSaved: Boolean(prev.wrongBank[questionId] || prev.saved[questionId]),
        });
        const nextSchedule = schEntry
          ? { ...(prev.reviewSchedule || {}), [questionId]: schEntry }
          : prev.reviewSchedule;

        const sessionPatch = ctx
          ? buildSessionPatch(prev, ctx.subjectId, found?.lectureId || null, questionId, 'focus', filter)
          : {};

        return {
          ...answeredState,
          ...sessionPatch,
          dailyActivity: nextDaily,
          ...(nextSchedule ? { reviewSchedule: nextSchedule } : {}),
        };
      });

      if (ctx && found) {
        const isCorrect =
          evaluated !== null ? evaluated : evaluateMcqAnswer(found, normOpt, persisted.customKeys);
        recordQuestionAnswered({
          questionId,
          subjectId: ctx.subjectId,
          lectureId: found.lectureId,
          questionType: found.type,
          isCorrect,
          mode: 'study',
        });
        setAnalyticsStore(loadAnalyticsStore());
      }
    },
    [
      findQuestionContext,
      persisted.answers,
      persisted.writtenGrades,
      persisted.wrongBank,
      persisted.wrongMeta,
      persisted.customKeys,
      sessionAttempts,
      focusQueue?.isReviewQueue,
      route.view,
      buildSessionPatch,
      filter,
    ]
  );

  const handleClearStudyOption = useCallback((questionId: string) => {
    setPersisted((prev) => {
      const nextAnswers = { ...prev.answers };
      delete nextAnswers[questionId];
      return { ...prev, answers: nextAnswers };
    });
    setSessionAttempts((prev) => {
      if (!prev[questionId]) return prev;
      const n = { ...prev };
      delete n[questionId];
      return n;
    });
  }, []);

  const handleSelectConfidence = useCallback(
    (questionId: string, confidence: AnswerConfidence, isCorrect: boolean | null) => {
      let intervalDays: number = 1;
      setPersisted((prev) => {
        const schEntry = scheduleQuestionReview({
          prev: prev.reviewSchedule?.[questionId],
          isCorrect,
          confidence,
          inWrongOrSaved: true,
        });
        if (schEntry) intervalDays = schEntry.intervalDays;
        return {
          ...prev,
          confidence: { ...(prev.confidence || {}), [questionId]: confidence },
          ...(schEntry
            ? { reviewSchedule: { ...(prev.reviewSchedule || {}), [questionId]: schEntry } }
            : {}),
        };
      });

      if (isCorrect === false) {
        showToast('تمت الجدولة للمراجعة بكرة (إجابة غير صحيحة)');
      } else if (confidence === 'guessed') {
        showToast('خمّنت — يرجعلك للمراجعة بكرة');
      } else if (confidence === 'hesitant') {
        showToast('متردد — يرجعلك بعد 3 أيام');
      } else {
        showToast(intervalDays === 30 ? 'متأكد ✓ — يرجعلك بعد شهر' : 'متأكد ✓ — يرجعلك بعد أسبوع');
      }
    },
    [showToast]
  );

  const handleGradeWritten = useCallback(
    (questionId: string, grade: WrittenGrade) => {
      const ctx = findQuestionContext(questionId);
      const priorAnswer = persisted.answers[questionId];
      const priorWrittenGrade = persisted.writtenGrades[questionId];
      const wasInWrong = Boolean(persisted.wrongBank[questionId]);
      const allowRepeatIncrement = Boolean(
        (focusQueue?.isReviewQueue || route.view === 'review') && !writtenGradedInSession[questionId]
      );

      if (focusQueue?.isReviewQueue || route.view === 'review') {
        setWrittenGradedInSession((prev) => (prev[questionId] ? prev : { ...prev, [questionId]: true }));
        if (grade === 'got_it' && wasInWrong) {
          setPinnedMasteredMap((prev) => ({
            ...prev,
            [questionId]: { questionId, priorAnswer, priorWrittenGrade, hadPriorSessionAttempt: false },
          }));
        } else if (grade === 'need_review') {
          setPinnedMasteredMap((prev) => {
            if (!prev[questionId]) return prev;
            const n = { ...prev };
            delete n[questionId];
            return n;
          });
        }
      }

      const isCorrect = grade === 'got_it';
      setPersisted((prev) => {
        const gradedState = applyWrittenGrade(prev, questionId, grade, { allowRepeatIncrement });
        const schEntry = scheduleQuestionReview({
          prev: prev.reviewSchedule?.[questionId],
          isCorrect,
          confidence: isCorrect ? 'sure' : 'guessed',
          inWrongOrSaved: true,
        });
        return {
          ...gradedState,
          ...(ctx ? buildSessionPatch(prev, ctx.subjectId, ctx.question.lectureId, questionId) : {}),
          dailyActivity: recordDailyActivityStat(prev.dailyActivity, isCorrect),
          ...(schEntry
            ? { reviewSchedule: { ...(prev.reviewSchedule || {}), [questionId]: schEntry } }
            : {}),
        };
      });

      if (ctx) {
        recordQuestionAnswered({
          questionId,
          subjectId: ctx.subjectId,
          lectureId: ctx.question.lectureId,
          questionType: ctx.question.type,
          isCorrect,
          mode: 'study',
        });
        setAnalyticsStore(loadAnalyticsStore());
      }
      showToast(isCorrect ? 'أتقنته ✓ — مجدول للمراجعة' : 'محتاج مراجعة — يرجعلك بكرة');
    },
    [
      findQuestionContext,
      persisted.answers,
      persisted.writtenGrades,
      persisted.wrongBank,
      focusQueue?.isReviewQueue,
      route.view,
      writtenGradedInSession,
      buildSessionPatch,
      showToast,
    ]
  );

  const handleChangeWrittenAnswer = useCallback((questionId: string, value: string) => {
    setPersisted((prev) => {
      const next = { ...prev.writtenAnswers };
      if (value) next[questionId] = value;
      else delete next[questionId];
      return { ...prev, writtenAnswers: next };
    });
  }, []);

  const handleToggleSave = useCallback(
    (questionId: string) => {
      let nowSaved = false;
      setPersisted((prev) => {
        const nextSaved = { ...prev.saved };
        if (nextSaved[questionId]) {
          delete nextSaved[questionId];
          nowSaved = false;
        } else {
          nextSaved[questionId] = true;
          nowSaved = true;
        }
        return {
          ...prev,
          saved: nextSaved,
          reviewSchedule: scheduleSavedQuestion(prev.reviewSchedule, questionId, nowSaved),
        };
      });
      showToast(nowSaved ? 'Saved ★ — added to Smart Review' : 'Removed from Saved');
    },
    [showToast]
  );

  const handleMarkMastered = useCallback(
    (questionId: string) => {
      const ctx = findQuestionContext(questionId);
      const priorAnswer = persisted.answers[questionId];
      const priorWrittenGrade = persisted.writtenGrades[questionId];
      const wasInWrong = Boolean(persisted.wrongBank[questionId]);
      const hadPriorSessionAttempt = Boolean(sessionAttempts[questionId]);

      if (wasInWrong || route.view === 'review' || focusQueue?.isReviewQueue) {
        setPinnedMasteredMap((prev) => ({
          ...prev,
          [questionId]: { questionId, priorAnswer, priorWrittenGrade, hadPriorSessionAttempt },
        }));
      }

      setPersisted((prev) => markQuestionMastered(prev, questionId, ctx?.question.type));
      showToast('أتقنته ✓ — خرج من دورة المراجعة');
    },
    [
      findQuestionContext,
      persisted.answers,
      persisted.writtenGrades,
      persisted.wrongBank,
      sessionAttempts,
      route.view,
      focusQueue?.isReviewQueue,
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
        if (entry.priorAnswer !== undefined) nextAnswers[questionId] = entry.priorAnswer;
        else delete nextAnswers[questionId];
        const nextGrades = { ...prev.writtenGrades };
        if (entry.priorWrittenGrade !== undefined) nextGrades[questionId] = entry.priorWrittenGrade;
        else delete nextGrades[questionId];
        const nextSch = { ...(prev.reviewSchedule || {}) };
        if (nextSch[questionId]) {
          nextSch[questionId] = { ...nextSch[questionId], mastered: false, updatedAt: Date.now() };
        }
        return {
          ...prev,
          wrongBank: nextWrong,
          answers: nextAnswers,
          writtenGrades: nextGrades,
          reviewSchedule: nextSch,
        };
      });
      setPinnedMasteredMap((prev) => {
        const n = { ...prev };
        delete n[questionId];
        return n;
      });
      showToast('Restored to review — تم التراجع');
    },
    [pinnedMasteredMap, showToast]
  );

  const handleChangeNote = useCallback((questionId: string, value: string) => {
    setPersisted((prev) => {
      const next = { ...prev.notes };
      if (value) next[questionId] = value;
      else delete next[questionId];
      return { ...prev, notes: next };
    });
  }, []);

  const handleSetCustomKey = useCallback(
    (questionId: string, key: string | null) => {
      const ctx = findQuestionContext(questionId);
      setPersisted((prev) => {
        const nextCustom = { ...prev.customKeys };
        const norm = normalizeKey(key);
        if (norm) nextCustom[questionId] = norm;
        else delete nextCustom[questionId];

        const nextWrong = { ...prev.wrongBank };
        if (ctx && prev.answers[questionId]) {
          const ev = evaluateMcqAnswer(ctx.question, prev.answers[questionId], nextCustom);
          if (ev === false) nextWrong[questionId] = true;
          else if (ev === true) delete nextWrong[questionId];
        }
        return { ...prev, customKeys: nextCustom, wrongBank: nextWrong };
      });
      showToast(key ? `Custom Answer Key saved: ${key.toUpperCase()}` : 'Restored default key');
    },
    [findQuestionContext, showToast]
  );

  // Clipboard helpers
  const copyText = useCallback(
    async (text: string, msg: string, opts?: { actionLabel?: string; onAction?: () => void }) => {
      try {
        if (navigator.clipboard?.writeText) {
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
        showToast(msg, opts);
      } catch {
        showToast('Could not copy to clipboard', opts);
      }
    },
    [showToast]
  );

  const handleCopySingle = useCallback(
    (q: Question) => {
      const txt = formatQuestionForCopy(q, copyWithAnswer, persisted.customKeys, persisted.writtenAnswers);
      void copyText(txt, copyWithAnswer ? 'Copied question with answer ✓' : 'Copied question ✓');
    },
    [copyWithAnswer, persisted.customKeys, persisted.writtenAnswers, copyText]
  );

  const handleCopyTopic = useCallback(
    (label: string, qs: Question[]) => {
      if (qs.length === 0) return;
      const txt = formatTopicForCopy(label, qs, copyWithAnswer, persisted.customKeys, persisted.writtenAnswers);
      void copyText(txt, `Copied ${qs.length} questions ${copyWithAnswer ? 'with answers' : ''} ✓`);
    },
    [copyWithAnswer, persisted.customKeys, persisted.writtenAnswers, copyText]
  );

  const resolveReportMeta = useCallback(
    (q: Question | EnrichedQuestion) => {
      const enriched = q as EnrichedQuestion;
      const ctx = findQuestionContext(q.id);
      const subjectId = enriched.subjectId || ctx?.subjectId || (route.view === 'subject' || route.view === 'lecture' || route.view === 'question' ? route.subjectId : '');
      const subjectData = subjectId ? loadedSubjects[subjectId] : undefined;
      const entry = subjectsIndex?.subjects.find((s) => s.id === subjectId);
      const lecture = subjectData?.lectures.find((l) => l.id === q.lectureId);
      return {
        subjectId,
        subjectCode: enriched.subjectCode || subjectData?.subject.code || entry?.code || 'CB',
        subjectName: enriched.subjectName || subjectData?.subject.name || entry?.name || 'Clinical Box',
        lectureId: q.lectureId,
        lectureCode: enriched.lectureCode || lecture?.code || '',
        lectureTitle: enriched.lectureTitle || lecture?.shortTitle || lecture?.title || q.lectureId,
      };
    },
    [findQuestionContext, route, loadedSubjects, subjectsIndex]
  );

  const handleOpenReportModal = useCallback(
    (q: Question | EnrichedQuestion) => {
      const m = resolveReportMeta(q);
      setContactQuestionCtx({
        ...m,
        questionId: q.id,
        questionNum: formatQuestionNum(q.num),
        stemPreview: q.stem.replace(/\s+/g, ' ').trim().slice(0, 100),
      });
      setContactInitialCategory('Report Error in Question');
      setContactOpen(true);
    },
    [resolveReportMeta]
  );

  const handleCopyReportSnippet = useCallback(
    (q: Question | EnrichedQuestion) => {
      const m = resolveReportMeta(q);
      const snippet = formatQuestionReportSnippet({
        ...m,
        questionId: q.id,
        questionNum: q.num,
        rawSection: q.section,
        examTag: q.examTag,
        page: q.page,
      });
      void copyText(snippet, 'تم نسخ بيانات السؤال والرابط المباشر ✓', {
        actionLabel: 'نموذج الإبلاغ',
        onAction: () => handleOpenReportModal(q),
      });
    },
    [resolveReportMeta, copyText, handleOpenReportModal]
  );

  const handleCopyDirectLink = useCallback(
    (q: Question | EnrichedQuestion) => {
      const m = resolveReportMeta(q);
      const hash = buildHashRoute({
        view: 'question',
        subjectId: m.subjectId,
        lectureId: m.lectureId,
        questionId: q.parentCaseId || q.id,
        ...(q.parentCaseId ? { subQuestionId: q.id } : {}),
      });
      void copyText(buildDirectUrl(hash), 'تم نسخ الرابط المباشر ✓');
    },
    [resolveReportMeta, copyText]
  );

  // Exam Handlers
  const activeExamSubjectId =
    route.view === 'subject' || route.view === 'lecture' || route.view === 'question'
      ? route.subjectId
      : null;
  const activeSubjectData = activeExamSubjectId ? loadedSubjects[activeExamSubjectId] || null : null;

  const handleStartExam = useCallback(
    (config: ExamConfig) => {
      if (!activeSubjectData) return;
      const pool = buildExamPool(activeSubjectData.questions, config, persisted);
      if (pool.length === 0) {
        showToast('No questions match your exam criteria');
        return;
      }
      const durationSec = config.durationMinutes * 60;
      setExamSession({
        subjectId: activeSubjectData.subject.id,
        subjectName: activeSubjectData.subject.name,
        questionIds: pool.map((q) => q.id),
        examAnswers: {},
        examWrittenGrades: {},
        flaggedIds: {},
        currentIndex: 0,
        timed: config.timed,
        durationSeconds: durationSec,
        remainingSeconds: durationSec,
        startedAt: Date.now(),
      });
      recordSessionStarted(activeSubjectData.subject.id, 'exam');
      setExamModalOpen(false);
      setExamResult(null);
      setFocusQueue(null);
      setDeckQueue(null);
      setActiveExamOpen(true);
      showToast(`Exam started — ${pool.length} questions`);
    },
    [activeSubjectData, persisted, showToast]
  );

  const handleStartMistakesQuiz = useCallback(
    (config: MistakesQuizConfig) => {
      if (!mistakesQuizDraft || mistakesQuizDraft.questions.length === 0) return;
      const ordered = orderExamQuestionsKeepingCasesGrouped(mistakesQuizDraft.questions, config.shuffle);
      const count = config.questionCount === 'all' ? ordered.length : Math.min(config.questionCount, ordered.length);
      const selected = ordered.slice(0, count);
      const durationSec = config.durationMinutes * 60;
      setExamSession({
        subjectId: GLOBAL_WRONG_EXAM_ID,
        subjectName: mistakesQuizDraft.scopeLabel || 'Mistakes Quiz',
        questionIds: selected.map((q) => q.id),
        examAnswers: {},
        examWrittenGrades: {},
        flaggedIds: {},
        currentIndex: 0,
        timed: config.timed,
        durationSeconds: durationSec,
        remainingSeconds: durationSec,
        startedAt: Date.now(),
      });
      recordSessionStarted(GLOBAL_WRONG_EXAM_ID, 'exam');
      setMistakesQuizDraft(null);
      setExamResult(null);
      setActiveExamOpen(true);
    },
    [mistakesQuizDraft]
  );

  const handleStartWeaknessExam = useCallback(() => {
    if (!subjectsIndex) return;
    const pool = buildWeaknessExamQuestions(subjectsIndex.subjects, loadedSubjects, persisted, 20);
    if (pool.length === 0) {
      showToast('لسه مفيش نقاط ضعف كافية — حل محاضرة الأول');
      return;
    }
    const durationSec = Math.max(5, pool.length) * 60;
    setExamSession({
      subjectId: WEAKNESS_EXAM_ID,
      subjectName: 'Weakness Exam · نقاط الضعف',
      questionIds: pool.map((q) => q.id),
      examAnswers: {},
      examWrittenGrades: {},
      flaggedIds: {},
      currentIndex: 0,
      timed: true,
      durationSeconds: durationSec,
      remainingSeconds: durationSec,
      startedAt: Date.now(),
    });
    recordSessionStarted(WEAKNESS_EXAM_ID, 'exam');
    setExamResult(null);
    setActiveExamOpen(true);
    showToast(`امتحان نقاط الضعف — ${pool.length} سؤال`);
  }, [subjectsIndex, loadedSubjects, persisted, showToast]);

  const examQuestionsResolved = useMemo(() => {
    if (!examSession) return [];
    const lookup = new Map<string, Question>();
    const isMulti =
      examSession.subjectId === GLOBAL_WRONG_EXAM_ID || examSession.subjectId === WEAKNESS_EXAM_ID;
    if (isMulti) {
      for (const d of Object.values(loadedSubjects)) {
        for (const q of expandQuestionsToLeaves(d.questions)) lookup.set(q.id, q);
      }
    } else {
      const d = loadedSubjects[examSession.subjectId];
      if (d) for (const q of expandQuestionsToLeaves(d.questions)) lookup.set(q.id, q);
    }
    return examSession.questionIds.map((id) => lookup.get(id)).filter((q): q is Question => Boolean(q));
  }, [examSession, loadedSubjects]);

  const handleSubmitExam = useCallback(() => {
    if (!examSession) return;
    const isMulti =
      examSession.subjectId === GLOBAL_WRONG_EXAM_ID || examSession.subjectId === WEAKNESS_EXAM_ID;
    const examLectures = isMulti
      ? Object.values(loadedSubjects).flatMap((d) => d.lectures)
      : loadedSubjects[examSession.subjectId]?.lectures || [];
    if (examQuestionsResolved.length === 0 && examSession.questionIds.length > 0) return;

    const elapsedSeconds = Math.max(1, Math.round((Date.now() - examSession.startedAt) / 1000));
    const summary = gradeExamSession(
      examSession.subjectId,
      examSession.subjectName,
      examQuestionsResolved,
      examLectures,
      examSession.examAnswers,
      examSession.examWrittenGrades,
      persisted.customKeys,
      elapsedSeconds
    );

    const subjectByQ = new Map<string, string>();
    for (const [sid, d] of Object.entries(loadedSubjects)) {
      for (const q of expandQuestionsToLeaves(d.questions)) subjectByQ.set(q.id, sid);
    }

    let dailyUpdates = persisted.dailyActivity;
    const schUpdates = { ...(persisted.reviewSchedule || {}) };
    const now = Date.now();

    for (const q of examQuestionsResolved) {
      const sid = isMulti ? subjectByQ.get(q.id) || examSession.subjectId : examSession.subjectId;
      let ev: boolean | null = null;
      let answered = false;
      if (isWrittenLikeQuestion(q)) {
        const g = examSession.examWrittenGrades[q.id];
        if (g) {
          answered = true;
          ev = g === 'got_it';
        }
      } else {
        const p = examSession.examAnswers[q.id];
        if (p) {
          answered = true;
          ev = evaluateMcqAnswer(q, p, persisted.customKeys);
        }
      }
      if (!answered) continue;
      dailyUpdates = recordDailyActivityStat(dailyUpdates, ev, now);
      const sch = scheduleQuestionReview({
        prev: schUpdates[q.id],
        isCorrect: ev,
        inWrongOrSaved: ev === false || Boolean(persisted.wrongBank[q.id] || persisted.saved[q.id]),
        now,
      });
      if (sch) schUpdates[q.id] = sch;

      recordQuestionAnswered({
        questionId: q.id,
        subjectId: sid,
        lectureId: q.lectureId,
        questionType: q.type,
        isCorrect: ev,
        mode: 'exam',
      });
    }

    setPersisted((prev) => ({
      ...applyExamResultsToState(
        prev,
        examQuestionsResolved,
        examSession.examAnswers,
        examSession.examWrittenGrades,
        summary.wrongQuestionIds,
        now
      ),
      dailyActivity: dailyUpdates,
      reviewSchedule: schUpdates,
    }));
    setAnalyticsStore(loadAnalyticsStore());
    setExamResult(summary);
    setExamSession(null);
    setActiveExamOpen(false);
    resetWrongSession();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`Exam submitted — Score: ${summary.accuracy}%`);
  }, [examSession, examQuestionsResolved, loadedSubjects, persisted, resetWrongSession, showToast]);

  // Countdown tick for timed exams
  useEffect(() => {
    if (!examSession?.timed) return;
    const id = window.setInterval(() => {
      setExamSession((prev) => {
        if (!prev?.timed) return prev;
        const elapsed = Math.max(0, Math.floor((Date.now() - prev.startedAt) / 1000));
        const rem = Math.max(0, prev.durationSeconds - elapsed);
        if (rem === prev.remainingSeconds) return prev;
        return { ...prev, remainingSeconds: rem };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [examSession?.startedAt, examSession?.timed]);

  useEffect(() => {
    if (
      examSession?.timed &&
      examSession.remainingSeconds === 0 &&
      examQuestionsResolved.length === examSession.questionIds.length
    ) {
      showToast('Time is up — submitting exam automatically');
      handleSubmitExam();
    }
  }, [examSession, examQuestionsResolved.length, handleSubmitExam, showToast]);

  // Export / Import JSON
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
      const allLoadedQs = Object.values(loadedSubjects).flatMap((d) => d.questions);
      if (mode === 'merge') {
        setPersisted((prev) => {
          const merged = mergePersistedStates(prev, pendingImport.state);
          return allLoadedQs.length > 0 ? migrateLegacyCaseProgress(merged, allLoadedQs) : merged;
        });
        showToast('Merged backup with your current progress!');
      } else {
        setPersisted(
          allLoadedQs.length > 0
            ? migrateLegacyCaseProgress(pendingImport.state, allLoadedQs)
            : pendingImport.state
        );
        showToast('Restored backup (replaced local progress)');
      }
      setPendingImport(null);
    },
    [pendingImport, loadedSubjects, showToast]
  );

  const handleConfirmReset = useCallback(() => {
    if (!resetDialog) return;
    if (resetDialog.kind === 'subject') {
      const d = loadedSubjects[resetDialog.subjectId];
      if (d) {
        const ids = new Set<string>();
        for (const q of d.questions) ids.add(q.id);
        for (const leaf of expandQuestionsToLeaves(d.questions)) ids.add(leaf.id);
        setPersisted((prev) => {
          const prune = <T,>(rec: Record<string, T> | undefined): Record<string, T> => {
            const out: Record<string, T> = {};
            for (const [k, v] of Object.entries(rec || {})) {
              if (!ids.has(k)) out[k] = v;
            }
            return out;
          };
          const clearSess = prev.lastSession?.subjectId === resetDialog.subjectId;
          return {
            ...prev,
            lastSubjectId: clearSess ? null : prev.lastSubjectId,
            lastLectureId: clearSess ? null : prev.lastLectureId,
            lastSession: clearSess ? null : prev.lastSession,
            answers: prune(prev.answers),
            writtenGrades: prune(prev.writtenGrades),
            writtenAnswers: prune(prev.writtenAnswers),
            saved: prune(prev.saved),
            wrongBank: prune(prev.wrongBank),
            wrongMeta: prune(prev.wrongMeta),
            notes: prune(prev.notes),
            customKeys: prune(prev.customKeys),
            confidence: prune(prev.confidence),
            reviewSchedule: prune(prev.reviewSchedule),
          };
        });
        showToast(`Reset progress for ${resetDialog.subjectName}`);
      }
    } else if (resetDialog.kind === 'lecture') {
      const d = loadedSubjects[resetDialog.subjectId];
      if (d) {
        setPersisted((prev) => resetLectureProgress(prev, d.questions, resetDialog.lectureId));
        showToast(`Reset ${resetDialog.count} answered in ${resetDialog.label} (Wrong/Saved/Notes kept)`);
      }
    } else if (resetDialog.kind === 'global_wrong') {
      setPersisted((prev) => clearWrongBank(prev, 'all').state);
      resetWrongSession();
      showToast('Cleared Global Wrong Bank (answers, saved & notes kept)');
    } else if (resetDialog.kind === 'global_saved') {
      setPersisted((prev) => clearSavedQuestions(prev, 'all').state);
      showToast('Cleared Saved questions (answers, wrong & notes kept)');
    }
    setResetDialog(null);
  }, [resetDialog, loadedSubjects, resetWrongSession, showToast]);

  // Helper to open enriched Focus Queue for Exam Results mistakes/skipped/all
  const openExamResultSubset = useCallback(
    (ids: string[], title: string) => {
      if (!examResult) return;
      const idSet = new Set(ids);
      const list: EnrichedQuestion[] = [];
      const subjectsList = subjectsIndex?.subjects || [];
      for (const sEntry of subjectsList) {
        const d = loadedSubjects[sEntry.id];
        if (!d) continue;
        const lecMap = new Map(d.lectures.map((l) => [l.id, l]));
        for (const q of expandQuestionsToLeaves(d.questions)) {
          if (idSet.has(q.id)) list.push(enrichQuestion(q, sEntry, lecMap.get(q.lectureId)));
        }
      }
      const orderMap = new Map(ids.map((id, i) => [id, i]));
      list.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
      setExamResult(null);
      setFocusQueue({
        questions: list,
        initialIndex: 0,
        title,
        isReviewQueue: false,
        returnRoute: { view: 'home' },
      });
    },
    [examResult, subjectsIndex, loadedSubjects]
  );

  // Resume exact last saved subject, lecture, question, filters & viewMode
  const handleResumeExact = useCallback(async () => {
    const ls = persisted.lastSession;
    if (!ls?.subjectId) {
      navigateTo({ view: 'subjects' });
      return;
    }
    setFilter({
      ...DEFAULT_FILTER,
      division: ls.filters?.division || 'all',
      lectureId: ls.lectureId || 'all',
      section: ls.filters?.section || 'all',
      status: ls.filters?.status || 'all',
      search: ls.filters?.search || '',
    });
    if (ls.lectureId && ls.questionId && ls.viewMode !== 'list') {
      navigateTo({
        view: 'question',
        subjectId: ls.subjectId,
        lectureId: ls.lectureId,
        questionId: ls.questionId,
        section: ls.filters?.section,
        status: ls.filters?.status,
        search: ls.filters?.search,
      });
    } else if (ls.lectureId) {
      navigateTo({
        view: 'lecture',
        subjectId: ls.subjectId,
        lectureId: ls.lectureId,
        mode: ls.viewMode === 'list' ? 'list' : 'overview',
        section: ls.filters?.section,
        status: ls.filters?.status,
        search: ls.filters?.search,
      });
    } else {
      navigateTo({
        view: 'subject',
        subjectId: ls.subjectId,
        division: ls.filters?.division,
        section: ls.filters?.section,
        status: ls.filters?.status,
        search: ls.filters?.search,
      });
    }
    await ensureSubjectLoaded(ls.subjectId);
  }, [persisted.lastSession, navigateTo, ensureSubjectLoaded]);

  const subjectsList = subjectsIndex?.subjects || [];
  const totalQuestionsAll = useMemo(
    () =>
      subjectsList.reduce(
        (sum, s) => sum + getSubjectQuestionCounts(s, loadedSubjects[s.id]).totalQuestions,
        0
      ),
    [subjectsList, loadedSubjects]
  );
  const dueTodayCount = useMemo(() => countDueTodayLightweight(persisted), [persisted]);
  const backupCounts = summarizeBackupCounts(persisted);
  const pendingImportStats = pendingImport ? summarizeBackupCounts(pendingImport.state) : null;

  const activeNavTab: MainNavTab =
    route.view === 'review'
      ? 'review'
      : route.view === 'progress'
        ? 'progress'
        : route.view === 'subjects' || route.view === 'subject' || route.view === 'lecture'
          ? 'subjects'
          : 'home';

  const showMobileBottomNav =
    !activeExamOpen &&
    !examResult &&
    !focusQueue &&
    !deckQueue &&
    route.view !== 'question' &&
    route.view !== 'admin';

  const handleSelectNavTab = (tab: MainNavTab) => {
    resetWrongSession();
    if (tab === 'home') navigateTo({ view: 'home' });
    else if (tab === 'subjects') navigateTo({ view: 'subjects' });
    else if (tab === 'review') navigateTo({ view: 'review', tab: 'today', subjectId: 'all' });
    else navigateTo({ view: 'progress' });
  };

  const handleCycleFontSize = () => {
    const next: FontSizeOption = fontSize === 'sm' ? 'md' : fontSize === 'md' ? 'lg' : 'sm';
    setPersisted((p) => ({ ...p, fontSize: next }));
    showToast(`Question font size: ${next === 'sm' ? 'Small' : next === 'lg' ? 'Large' : 'Default'}`);
  };

  const activeLectureData =
    (route.view === 'lecture' || route.view === 'question') && activeSubjectData
      ? activeSubjectData.lectures.find((l) => l.id === route.lectureId) || null
      : null;

  const activeLectureQuestions = useMemo(() => {
    if (!activeSubjectData || !activeLectureData) return [];
    return activeSubjectData.questions.filter((q) => q.lectureId === activeLectureData.id);
  }, [activeSubjectData, activeLectureData]);

  const activeLectureFilteredQuestions = useMemo(
    () => filterQuestions(activeLectureQuestions, { ...filter, division: 'all', lectureId: 'all' }, persisted),
    [activeLectureQuestions, filter, persisted]
  );

  // Determine main screen body
  const renderMainContent = () => {
    if (route.view === 'admin') {
      return (
        <Suspense
          fallback={
            <div className="mx-auto max-w-[1140px] px-4 py-12 text-center text-xs font-semibold text-[var(--ink-muted)]">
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
            onToggleReportStatus={(reportId) => setAdminReports(toggleAdminReportStatus(reportId))}
            onJumpToQuestion={(subjectId, lectureId, questionId) => {
              navigateTo({
                view: 'question',
                subjectId,
                lectureId: lectureId || 'all',
                questionId,
              });
            }}
            onExitAdmin={() => navigateTo({ view: 'home' })}
            onNotify={(m) => showToast(m)}
          />
        </Suspense>
      );
    }

    if (activeExamOpen && examSession) {
      return (
        <ActiveExamView
          session={examSession}
          questions={examQuestionsResolved}
          onSelectOption={(qId, key) => {
            const norm = normalizeKey(key);
            if (!norm) return;
            setExamSession((prev) =>
              prev ? { ...prev, examAnswers: { ...prev.examAnswers, [qId]: norm } } : prev
            );
          }}
          onGradeWritten={(qId, grade) => {
            setExamSession((prev) =>
              prev ? { ...prev, examWrittenGrades: { ...prev.examWrittenGrades, [qId]: grade } } : prev
            );
          }}
          onToggleFlag={(qId) => {
            setExamSession((prev) => {
              if (!prev) return prev;
              const nextFlags = { ...(prev.flaggedIds || {}) };
              if (nextFlags[qId]) delete nextFlags[qId];
              else nextFlags[qId] = true;
              return { ...prev, flaggedIds: nextFlags };
            });
          }}
          onChangeIndex={(idx) => {
            setExamSession((prev) => (prev ? { ...prev, currentIndex: idx } : prev));
          }}
          onSubmitExam={handleSubmitExam}
          onExitExam={() => {
            setExamSession(null);
            setActiveExamOpen(false);
            showToast('Exam exited');
          }}
        />
      );
    }

    if (examResult) {
      return (
        <ExamResults
          result={examResult}
          onReviewWrong={() =>
            openExamResultSubset(examResult.wrongQuestionIds, 'Reviewing Mistakes from This Exam')
          }
          onReviewWrongAndSkipped={() =>
            openExamResultSubset(
              [...examResult.wrongQuestionIds, ...examResult.skippedQuestionIds],
              'Reviewing Wrong & Skipped Questions'
            )
          }
          onReviewSkipped={() =>
            openExamResultSubset(examResult.skippedQuestionIds, 'Reviewing Skipped Questions')
          }
          onAddSkippedToWrongBank={() => {
            const { addedCount } = addQuestionsToWrongBank(persisted, examResult.skippedQuestionIds);
            setPersisted((p) => addQuestionsToWrongBank(p, examResult.skippedQuestionIds).state);
            showToast(
              addedCount > 0
                ? `Added ${addedCount} skipped questions to Wrong Bank`
                : 'Skipped questions are already in Wrong Bank'
            );
          }}
          onReviewAll={() => openExamResultSubset(examResult.questionIds, 'Reviewing All Exam Questions')}
          onRetake={() => {
            if (examResult.subjectId === WEAKNESS_EXAM_ID) {
              setExamResult(null);
              handleStartWeaknessExam();
            } else if (examResult.subjectId === GLOBAL_WRONG_EXAM_ID) {
              setExamResult(null);
              navigateTo({ view: 'review', tab: 'wrong', subjectId: 'all' });
            } else {
              const sid = examResult.subjectId;
              setExamResult(null);
              navigateTo({ view: 'subject', subjectId: sid });
              setExamInitialLectureIds(undefined);
              setExamModalOpen(true);
            }
          }}
          onBackToStudy={() => {
            const sid = examResult.subjectId;
            setExamResult(null);
            if (sid === GLOBAL_WRONG_EXAM_ID) navigateTo({ view: 'review', tab: 'wrong', subjectId: 'all' });
            else if (sid === WEAKNESS_EXAM_ID) navigateTo({ view: 'progress' });
            else navigateTo({ view: 'subject', subjectId: sid });
          }}
        />
      );
    }

    if (deckQueue) {
      return (
        <main className="mx-auto w-full max-w-[820px] px-4 pb-16 pt-5 sm:px-6">
          <div className="mb-3 text-xs font-bold uppercase tracking-[0.5px] text-[var(--ink-muted)]">
            {deckQueue.title}
          </div>
          <FlashcardDeckView
            questions={deckQueue.questions}
            showSubjectBadge={true}
            persisted={persisted}
            flippedMap={flippedDeckMap}
            pinnedMasteredIds={new Set(Object.keys(pinnedMasteredMap))}
            onToggleFlip={(qId) => setFlippedDeckMap((p) => ({ ...p, [qId]: !p[qId] }))}
            onGrade={handleGradeWritten}
            onChangeModelAnswer={handleChangeWrittenAnswer}
            onToggleSave={handleToggleSave}
            onMarkMastered={handleMarkMastered}
            onUndoMastered={handleUndoMastered}
            onChangeNote={handleChangeNote}
            onCopySingle={handleCopySingle}
            onReportIssue={handleCopyReportSnippet}
            onShuffle={() =>
              setDeckQueue((d) => (d ? { ...d, questions: shuffleArray(d.questions) } : null))
            }
            onExitDeckView={() => setDeckQueue(null)}
          />
        </main>
      );
    }

    if (focusQueue) {
      return (
        <FocusSessionView
          questions={focusQueue.questions}
          initialIndex={focusQueue.initialIndex}
          sessionTitle={focusQueue.title}
          persisted={persisted}
          fontSize={fontSize}
          blindRetryMode={blindRetryMode}
          isReviewQueue={focusQueue.isReviewQueue}
          pinnedMasteredMap={pinnedMasteredMap}
          sessionAttempts={sessionAttempts}
          onChangeIndex={() => {}}
          onChangeFontSize={(sz) => setPersisted((p) => ({ ...p, fontSize: sz }))}
          onBack={() => {
            setFocusQueue(null);
            resetWrongSession();
          }}
          onSelectOption={handleSelectStudyOption}
          onClearOption={handleClearStudyOption}
          onSelectConfidence={handleSelectConfidence}
          onGradeWritten={handleGradeWritten}
          onChangeWrittenAnswer={handleChangeWrittenAnswer}
          onToggleSave={handleToggleSave}
          onMarkMastered={handleMarkMastered}
          onUndoMastered={handleUndoMastered}
          onChangeNote={handleChangeNote}
          onSetCustomKey={handleSetCustomKey}
          onCopySingle={handleCopySingle}
          onCopyDirectLink={handleCopyDirectLink}
          onCopyReportSnippet={handleCopyReportSnippet}
          onOpenReportModal={handleOpenReportModal}
          onPrint={() => window.print()}
        />
      );
    }

    if (route.view === 'question' && activeSubjectData && activeLectureData) {
      const targetLookupId = route.subQuestionId || route.questionId;
      let list = activeLectureFilteredQuestions.length > 0 ? activeLectureFilteredQuestions : activeLectureQuestions;
      let found = findStudyItemForQuestionId(list, targetLookupId);
      if (found.itemIndex < 0 && route.subQuestionId) {
        found = findStudyItemForQuestionId(list, route.questionId);
      }
      if (found.itemIndex < 0 && list !== activeLectureQuestions) {
        list = activeLectureQuestions;
        found = findStudyItemForQuestionId(list, targetLookupId);
        if (found.itemIndex < 0 && route.subQuestionId) {
          found = findStudyItemForQuestionId(list, route.questionId);
        }
      }
      const startIdx = Math.max(0, found.itemIndex);
      const initialSubQuestionId = found.subQuestionId || route.subQuestionId || null;
      const currentStudyItem = list[startIdx];
      return (
        <FocusSessionView
          questions={list}
          initialIndex={startIdx}
          initialSubQuestionId={initialSubQuestionId}
          sessionTitle={`${activeSubjectData.subject.code} · ${activeLectureData.code} ${activeLectureData.shortTitle}`}
          lectureCode={activeLectureData.code}
          persisted={persisted}
          fontSize={fontSize}
          filter={filter}
          showFilterButton={true}
          onChangeIndex={(_idx, q) => {
            const nextRoute: ParsedRoute = {
              view: 'question',
              subjectId: activeSubjectData.subject.id,
              lectureId: activeLectureData.id,
              questionId: q.id,
              section: filter.section !== 'all' ? filter.section : undefined,
              status: filter.status !== 'all' ? filter.status : undefined,
              search: filter.search.trim() || undefined,
            };
            const hash = buildHashRoute(nextRoute);
            if (typeof window !== 'undefined' && window.location.hash !== hash) {
              window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
            }
            setRoute(nextRoute);
            setPersisted((p) => ({
              ...p,
              ...buildSessionPatch(p, activeSubjectData.subject.id, activeLectureData.id, q.id, 'focus', filter),
            }));
          }}
          onChangeActiveSubQuestion={(subId) => {
            if (!currentStudyItem) return;
            const nextRoute: ParsedRoute = {
              view: 'question',
              subjectId: activeSubjectData.subject.id,
              lectureId: activeLectureData.id,
              questionId: currentStudyItem.id,
              ...(subId ? { subQuestionId: subId } : {}),
              section: filter.section !== 'all' ? filter.section : undefined,
              status: filter.status !== 'all' ? filter.status : undefined,
              search: filter.search.trim() || undefined,
            };
            const hash = buildHashRoute(nextRoute);
            if (typeof window !== 'undefined' && window.location.hash !== hash) {
              window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
            }
          }}
          onChangeFontSize={(sz) => setPersisted((p) => ({ ...p, fontSize: sz }))}
          onBack={() =>
            navigateTo({
              view: 'lecture',
              subjectId: activeSubjectData.subject.id,
              lectureId: activeLectureData.id,
              mode: 'overview',
              section: filter.section !== 'all' ? filter.section : undefined,
              status: filter.status !== 'all' ? filter.status : undefined,
              search: filter.search.trim() || undefined,
            })
          }
          onSwitchToListMode={() =>
            navigateTo({
              view: 'lecture',
              subjectId: activeSubjectData.subject.id,
              lectureId: activeLectureData.id,
              mode: 'list',
              section: filter.section !== 'all' ? filter.section : undefined,
              status: filter.status !== 'all' ? filter.status : undefined,
              search: filter.search.trim() || undefined,
            })
          }
          onChangeFilter={(updater) => setFilter(updater)}
          onResetFilters={() => setFilter({ ...DEFAULT_FILTER, lectureId: activeLectureData.id })}
          onShuffle={() => setFilter((p) => ({ ...p, shuffledIds: shuffleArray(list.map((q) => q.id)) }))}
          onSelectOption={handleSelectStudyOption}
          onClearOption={handleClearStudyOption}
          onSelectConfidence={handleSelectConfidence}
          onGradeWritten={handleGradeWritten}
          onChangeWrittenAnswer={handleChangeWrittenAnswer}
          onToggleSave={handleToggleSave}
          onMarkMastered={handleMarkMastered}
          onUndoMastered={handleUndoMastered}
          onChangeNote={handleChangeNote}
          onSetCustomKey={handleSetCustomKey}
          onCopySingle={handleCopySingle}
          onCopyDirectLink={handleCopyDirectLink}
          onCopyReportSnippet={handleCopyReportSnippet}
          onOpenReportModal={handleOpenReportModal}
          onPrint={() => window.print()}
        />
      );
    }

    if (route.view === 'lecture' && activeSubjectData && activeLectureData) {
      if (route.mode === 'deck') {
        const writtenQs = expandQuestionsToLeaves(activeLectureFilteredQuestions).filter(
          (q) => q.type === 'written'
        );
        return (
          <main className="mx-auto w-full max-w-[820px] px-4 pb-24 pt-5 sm:px-6">
            <FlashcardDeckView
              questions={writtenQs}
              showSubjectBadge={false}
              persisted={persisted}
              flippedMap={flippedDeckMap}
              onToggleFlip={(qId) => setFlippedDeckMap((p) => ({ ...p, [qId]: !p[qId] }))}
              onGrade={handleGradeWritten}
              onChangeModelAnswer={handleChangeWrittenAnswer}
              onToggleSave={handleToggleSave}
              onMarkMastered={handleMarkMastered}
              onUndoMastered={handleUndoMastered}
              onChangeNote={handleChangeNote}
              onCopySingle={handleCopySingle}
              onReportIssue={handleCopyReportSnippet}
              onShuffle={() =>
                setFilter((p) => ({
                  ...p,
                  shuffledIds: shuffleArray(
                    Array.from(new Set(writtenQs.map((q) => q.parentCaseId || q.id)))
                  ),
                }))
              }
              onExitDeckView={() =>
                navigateTo({ view: 'lecture', subjectId: activeSubjectData.subject.id, lectureId: activeLectureData.id, mode: 'overview' })
              }
            />
          </main>
        );
      }

      return (
        <LectureDetailView
          subjectMeta={activeSubjectData.subject}
          lecture={activeLectureData}
          lectureQuestions={activeLectureQuestions}
          persisted={persisted}
          filter={filter}
          viewMode={route.mode === 'list' ? 'list' : 'overview'}
          copyWithAnswer={copyWithAnswer}
          onChangeViewMode={(mode) => {
            setPersisted((p) => ({
              ...p,
              ...buildSessionPatch(p, activeSubjectData.subject.id, activeLectureData.id, null, mode === 'list' ? 'list' : 'lecture', filter),
            }));
            navigateTo({
              view: 'lecture',
              subjectId: activeSubjectData.subject.id,
              lectureId: activeLectureData.id,
              mode,
              section: filter.section !== 'all' ? filter.section : undefined,
              status: filter.status !== 'all' ? filter.status : undefined,
              search: filter.search.trim() || undefined,
            }, true);
          }}
          onChangeFilter={(updater) =>
            setFilter((prev) => {
              const next = updater(prev);
              setPersisted((p) => ({
                ...p,
                ...buildSessionPatch(p, activeSubjectData.subject.id, activeLectureData.id, undefined, undefined, next),
              }));
              return next;
            })
          }
          onResetFilters={() => setFilter({ ...DEFAULT_FILTER, lectureId: activeLectureData.id })}
          onBack={() =>
            navigateTo({
              view: 'subject',
              subjectId: activeSubjectData.subject.id,
              division: filter.division !== 'all' ? filter.division : undefined,
            })
          }
          onStartStudyFocus={(qId) => {
            const target =
              qId ||
              (persisted.lastSession?.lectureId === activeLectureData.id && persisted.lastSession.questionId) ||
              activeLectureFilteredQuestions.find((q) => !isQuestionSolved(q, persisted))?.id ||
              activeLectureFilteredQuestions[0]?.id;
            if (!target) return;
            setPersisted((p) => ({
              ...p,
              ...buildSessionPatch(p, activeSubjectData.subject.id, activeLectureData.id, target, 'focus', filter),
            }));
            recordSessionStarted(activeSubjectData.subject.id, 'study');
            navigateTo({
              view: 'question',
              subjectId: activeSubjectData.subject.id,
              lectureId: activeLectureData.id,
              questionId: target,
              section: filter.section !== 'all' ? filter.section : undefined,
              status: filter.status !== 'all' ? filter.status : undefined,
              search: filter.search.trim() || undefined,
            });
          }}
          onOpenFlashcards={() =>
            navigateTo({ view: 'lecture', subjectId: activeSubjectData.subject.id, lectureId: activeLectureData.id, mode: 'deck' })
          }
          onOpenLectureQuiz={() => {
            setExamInitialLectureIds([activeLectureData.id]);
            setExamModalOpen(true);
          }}
          onCopyLectureLink={() => {
            const hash = buildHashRoute({
              view: 'lecture',
              subjectId: activeSubjectData.subject.id,
              lectureId: activeLectureData.id,
            });
            void copyText(buildDirectUrl(hash), 'تم نسخ رابط المحاضرة المباشر ✓');
          }}
          onCopyTopic={handleCopyTopic}
          onToggleCopyWithAnswer={setCopyWithAnswer}
          onRequestResetLecture={() => {
            const count = countLectureProgress(activeLectureQuestions, activeLectureData.id, persisted);
            setResetDialog({
              kind: 'lecture',
              subjectId: activeSubjectData.subject.id,
              lectureId: activeLectureData.id,
              label: `${activeLectureData.code} ${activeLectureData.shortTitle}`,
              count,
            });
          }}
          onPrint={() => window.print()}
          onSelectStudyOption={handleSelectStudyOption}
          onClearStudyOption={handleClearStudyOption}
          onSelectConfidence={handleSelectConfidence}
          onGradeWritten={handleGradeWritten}
          onChangeWrittenAnswer={handleChangeWrittenAnswer}
          onToggleSave={handleToggleSave}
          onMarkMastered={handleMarkMastered}
          onChangeNote={handleChangeNote}
          onSetCustomKey={handleSetCustomKey}
          onCopySingle={handleCopySingle}
          onReportIssue={handleCopyReportSnippet}
        />
      );
    }

    if (route.view === 'subject') {
      const entry = subjectsList.find((s) => s.id === route.subjectId) || null;
      return (
        <SubjectDetailView
          subjectEntry={entry}
          subjectMeta={activeSubjectData?.subject || null}
          lectures={activeSubjectData?.lectures || []}
          questions={activeSubjectData?.questions || []}
          persisted={persisted}
          filter={filter}
          isLoading={isLoadingWorkspace && !activeSubjectData}
          onChangeFilter={(updater) =>
            setFilter((prev) => {
              const next = updater(prev);
              setPersisted((p) => ({
                ...p,
                ...buildSessionPatch(p, route.subjectId, null, null, 'lecture', next),
              }));
              return next;
            })
          }
          onResetFilters={() => setFilter(DEFAULT_FILTER)}
          onBack={() => navigateTo({ view: 'subjects' })}
          onOpenLecture={(lectureId) => {
            setFilter((p) => ({ ...p, lectureId }));
            setPersisted((p) => ({
              ...p,
              ...buildSessionPatch(p, route.subjectId, lectureId, null, 'lecture', filter),
            }));
            navigateTo({
              view: 'lecture',
              subjectId: route.subjectId,
              lectureId,
              mode: 'overview',
              section: filter.section !== 'all' ? filter.section : undefined,
              status: filter.status !== 'all' ? filter.status : undefined,
              search: filter.search.trim() || undefined,
            });
          }}
          onOpenExamBuilder={() => {
            setExamInitialLectureIds(undefined);
            setExamModalOpen(true);
          }}
          onRequestResetSubject={() =>
            setResetDialog({
              kind: 'subject',
              subjectId: route.subjectId,
              subjectName: activeSubjectData?.subject.name || entry?.name || 'Subject',
            })
          }
          onPrint={() => window.print()}
        />
      );
    }

    if (route.view === 'subjects') {
      return (
        <SubjectsView
          subjects={subjectsList}
          loadedSubjects={loadedSubjects}
          persisted={persisted}
          onOpenSubject={(subjectId) => {
            setFilter(DEFAULT_FILTER);
            navigateTo({ view: 'subject', subjectId });
          }}
          onOpenSearch={() => navigateTo({ view: 'search', query: '', subjectId: 'all' })}
        />
      );
    }

    if (route.view === 'review') {
      return (
        <ReviewHubView
          subjects={subjectsList}
          loadedSubjects={loadedSubjects}
          persisted={persisted}
          activeTab={route.tab}
          selectedSubjectId={route.subjectId}
          blindRetryMode={blindRetryMode}
          pinnedMasteredMap={pinnedMasteredMap}
          isLoadingAll={isLoadingWorkspace}
          onEnsureAllLoaded={() => void ensureAllSubjectsLoaded()}
          onChangeTab={(tab: ReviewTab) => navigateTo({ view: 'review', tab, subjectId: route.subjectId }, true)}
          onSelectSubject={(sid) => navigateTo({ view: 'review', tab: route.tab, subjectId: sid }, true)}
          onToggleBlindRetry={setBlindRetryMode}
          onStartPracticeQueue={(qs, title, startId) => {
            const idx = startId ? Math.max(0, qs.findIndex((q) => q.id === startId)) : 0;
            setFocusQueue({
              questions: qs,
              initialIndex: idx,
              title,
              isReviewQueue: route.tab === 'today' || route.tab === 'wrong',
              returnRoute: route,
            });
          }}
          onOpenFlashcardDeck={(qs) =>
            setDeckQueue({ questions: qs, title: 'Review Hub · Written Flashcards', returnRoute: route })
          }
          onOpenMistakesQuiz={(qs, label) => setMistakesQuizDraft({ questions: qs, scopeLabel: label })}
          onMarkMastered={handleMarkMastered}
          onUndoMastered={handleUndoMastered}
          onRequestClearScope={(kind) => setResetDialog({ kind })}
          onGoSubjects={() => navigateTo({ view: 'subjects' })}
        />
      );
    }

    if (route.view === 'progress') {
      return (
        <ProgressView
          subjects={subjectsList}
          loadedSubjects={loadedSubjects}
          persisted={persisted}
          analytics={analyticsStore}
          onEnsureAllLoaded={() => void ensureAllSubjectsLoaded()}
          onOpenBackup={() => setBackupSheetOpen(true)}
          onOpenSubject={(sid) => {
            setFilter(DEFAULT_FILTER);
            navigateTo({ view: 'subject', subjectId: sid });
          }}
          onStartWeaknessExam={handleStartWeaknessExam}
        />
      );
    }

    if (route.view === 'search') {
      return (
        <GlobalSearchView
          subjects={subjectsList}
          loadedSubjects={loadedSubjects}
          persisted={persisted}
          initialQuery={route.query}
          initialSubjectId={route.subjectId}
          isLoadingAll={isLoadingWorkspace}
          onEnsureAllLoaded={() => void ensureAllSubjectsLoaded()}
          onQueryChange={(q, sid) => {
            const hash = buildHashRoute({ view: 'search', query: q, subjectId: sid });
            if (typeof window !== 'undefined' && window.location.hash !== hash) {
              window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
            }
          }}
          onOpenResult={(q) => {
            setFilter({ ...DEFAULT_FILTER, lectureId: q.lectureId });
            navigateTo({
              view: 'question',
              subjectId: q.subjectId,
              lectureId: q.lectureId,
              questionId: q.id,
            });
          }}
          onBack={() => navigateTo({ view: 'home' })}
        />
      );
    }

    // Loading state for deep-linked lecture/question before JSON finishes fetching
    if ((route.view === 'lecture' || route.view === 'question') && !activeSubjectData) {
      return (
        <main className="mx-auto max-w-[760px] px-4 py-12 space-y-4">
          <div className="h-24 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]" />
          <div className="h-64 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]" />
        </main>
      );
    }

    return (
      <HomeView
        subjects={subjectsList}
        loadedSubjects={loadedSubjects}
        persisted={persisted}
        dueTodayCount={dueTodayCount}
        activeExamSession={examSession}
        showNoticeBanner={showNoticeBanner}
        isLoadingIndex={isLoadingIndex}
        loadError={indexError}
        onRetryLoad={() => void loadIndex()}
        onDismissNotice={() => {
          setShowNoticeBanner(false);
          setNoticeDismissed(true);
        }}
        onExport={handleExport}
        onOpenBackup={() => setBackupSheetOpen(true)}
        onToggleTheme={() => setPersisted((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))}
        onOpenHelp={() => setOnboardingOpen(true)}
        onLogoClick={handleLogoClick}
        onOpenSearch={() => navigateTo({ view: 'search', query: '', subjectId: 'all' })}
        onResumeExact={() => void handleResumeExact()}
        onResumeExam={() => setActiveExamOpen(true)}
        onOpenSubjects={() => navigateTo({ view: 'subjects' })}
        onOpenSubject={(sid) => {
          setFilter(DEFAULT_FILTER);
          navigateTo({ view: 'subject', subjectId: sid });
        }}
        onOpenReviewTab={(tab) => navigateTo({ view: 'review', tab, subjectId: 'all' })}
        onOpenContact={(cat) => {
          setContactQuestionCtx(null);
          setContactInitialCategory(cat || 'General Message');
          setContactOpen(true);
        }}
      />
    );
  };

  const useDesktopRail =
    route.view !== 'admin' &&
    route.view !== 'question' &&
    !activeExamOpen &&
    !examResult &&
    !focusQueue &&
    !deckQueue;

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

      <div className={useDesktopRail ? 'flex min-h-screen' : 'min-h-screen'}>
        {useDesktopRail && (
          <DesktopNavRail
            activeTab={route.view === 'search' ? 'search' : activeNavTab}
            dueTodayCount={dueTodayCount}
            theme={persisted.theme}
            fontSize={fontSize}
            onSelectTab={handleSelectNavTab}
            onOpenSearch={() => navigateTo({ view: 'search', query: '', subjectId: 'all' })}
            onOpenBackup={() => setBackupSheetOpen(true)}
            onToggleTheme={() => setPersisted((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))}
            onOpenHelp={() => setOnboardingOpen(true)}
            onCycleFontSize={handleCycleFontSize}
            onLogoClick={handleLogoClick}
          />
        )}

        <div className="min-w-0 flex-1">{renderMainContent()}</div>
      </div>

      {/* Fixed Mobile Bottom Nav (4 consistent icons, hidden during Focus/Exam/Result/Admin) */}
      {showMobileBottomNav && (
        <MobileBottomNav
          activeTab={activeNavTab}
          dueTodayCount={dueTodayCount}
          onSelectTab={handleSelectNavTab}
        />
      )}

      {/* Local Storage / Backup / Font Size / PWA Sheet */}
      <LocalBackupSheet
        isOpen={backupSheetOpen}
        fontSize={fontSize}
        subjectsIndex={subjectsIndex}
        totalQuestions={totalQuestionsAll}
        solvedCount={backupCounts.solvedCount}
        savedCount={backupCounts.savedCount}
        wrongCount={backupCounts.wrongCount}
        onClose={() => setBackupSheetOpen(false)}
        onChangeFontSize={(sz) => setPersisted((p) => ({ ...p, fontSize: sz }))}
        onExport={handleExport}
        onTriggerImport={() => fileInputRef.current?.click()}
        onOpenOnboarding={() => setOnboardingOpen(true)}
        onOpenContact={(cat) => {
          setContactQuestionCtx(null);
          setContactInitialCategory(cat || 'General Message');
          setContactOpen(true);
        }}
      />

      {/* Exam Setup Builder Modal */}
      {activeSubjectData && (
        <ExamSetupModal
          isOpen={examModalOpen}
          subjectName={activeSubjectData.subject.name}
          subjectDivisions={activeSubjectData.subject.divisions}
          initialDivision={filter.division}
          initialLectureIds={examInitialLectureIds}
          lectures={activeSubjectData.lectures}
          questions={activeSubjectData.questions}
          persisted={persisted}
          onClose={() => setExamModalOpen(false)}
          onStartExam={handleStartExam}
        />
      )}

      {/* Mistakes Quiz Setup Modal */}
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

      {/* Quick Guide & Local Storage Onboarding */}
      <OnboardingModal
        isOpen={onboardingOpen}
        onComplete={() => {
          setOnboardingOpen(false);
          markOnboardingDone();
        }}
        onExport={handleExport}
      />

      {/* Contact / Question Issue Modal */}
      <ContactReportModal
        isOpen={contactOpen}
        initialCategory={contactInitialCategory}
        questionContext={contactQuestionCtx}
        onClose={() => setContactOpen(false)}
        onSubmitted={(_rep, deliveredOnline) => {
          if (route.view === 'admin') {
            setAdminReports(loadAdminReports());
            setAnalyticsStore(loadAnalyticsStore());
          }
          if (deliveredOnline) showToast('تم إرسال رسالتك بنجاح — شكراً لمساهمتك!');
        }}
      />

      {/* Safe JSON Import Dialog (Merge vs Replace) */}
      {pendingImport && pendingImportStats && (
        <div
          className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-[#092A4E]/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setPendingImport(null)}
        >
          <div
            className="w-full max-w-[460px] rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-lg)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue)]">
                  <Upload className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[var(--ink-strong)]">Import Progress Backup</h2>
                  <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">{pendingImport.fileName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                aria-label="Close import dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5 text-xs font-semibold tabular-nums text-[var(--ink-strong)]">
              {pendingImportStats.solvedCount.toLocaleString()} Solved · {pendingImportStats.savedCount.toLocaleString()} Saved · {pendingImportStats.wrongCount.toLocaleString()} Wrong · {pendingImportStats.notesCount.toLocaleString()} Notes
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="inline-flex h-10 items-center rounded-xl border border-[var(--border-strong)] px-4 text-xs font-semibold text-[var(--ink-heading)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleApplyImport('replace')}
                className="inline-flex h-10 items-center rounded-xl border border-[var(--crimson)]/40 bg-[var(--crimson-soft)] px-4 text-xs font-bold text-[var(--crimson)] cursor-pointer"
              >
                Replace All
              </button>
              <button
                type="button"
                onClick={() => handleApplyImport('merge')}
                className="inline-flex h-10 items-center rounded-xl bg-[var(--blue)] px-4 text-xs font-bold text-white cursor-pointer"
              >
                Merge Progress (دمج)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scoped Reset / Clear Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(resetDialog)}
        title={
          resetDialog?.kind === 'subject'
            ? `Reset ${resetDialog.subjectName} Progress?`
            : resetDialog?.kind === 'lecture'
              ? `Reset ${resetDialog.label}?`
              : resetDialog?.kind === 'global_wrong'
                ? 'Clear Global Wrong Bank?'
                : 'Clear All Saved Questions?'
        }
        description={
          resetDialog?.kind === 'subject'
            ? `This clears solved answers, wrong bank, saved stars, notes, and schedules for ${resetDialog.subjectName}. Export JSON first to back up.`
            : resetDialog?.kind === 'lecture'
              ? `This resets ${resetDialog.count} answered/studied questions in this lecture. Wrong Bank, Saved, and Notes are preserved.`
              : resetDialog?.kind === 'global_wrong'
                ? 'Only clears Wrong Bank entries across all subjects. Answers, saved stars, and notes stay safe.'
                : 'Only clears Saved bookmarks across all subjects. Answers, wrong bank, and notes stay safe.'
        }
        confirmLabel="Confirm"
        onConfirm={handleConfirmReset}
        onCancel={() => setResetDialog(null)}
      />

      <OfflineIndicator />
      <PWAUpdateBanner />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          dir="auto"
          className="no-print fixed bottom-[76px] left-1/2 z-[100] flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-2xl bg-[var(--navy)] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[var(--shadow-lg)] lg:bottom-6"
        >
          <span>{toast.msg}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onAction;
                setToast(null);
                fn?.();
              }}
              className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold text-white hover:bg-white/25 cursor-pointer"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
