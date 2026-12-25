import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  HardDriveDownload,
  HelpCircle,
  Layers,
  Moon,
  Play,
  Search,
  Sparkles,
  Star,
  Sun,
  XCircle,
} from 'lucide-react';
import type {
  ExamSession,
  PersistedState,
  ReportCategory,
  SubjectData,
  SubjectIndexEntry,
} from '../types/qbank.ts';
import {
  computeDailyPace,
  FINAL_START_MS,
  getCountdownParts,
  getExamCalendarPhase,
  isExamCountdownHidden,
  MIDTERM_START_MS,
  setExamCountdownHidden,
} from '../utils/examCountdown.ts';
import {
  computeSubjectStats,
  computeSubjectStatsByPrefix,
  countAtomicQuestions,
  countLectureProgress,
  expandQuestionsToLeaves,
  getSubjectQuestionCounts,
  GLOBAL_WRONG_EXAM_ID,
  resolveValidLastSession,
} from '../utils/qbankLogic.ts';
import { getSubjectTheme } from '../utils/subjectTheme.ts';
import { AppFooter } from './AppFooter.tsx';
import { ClinicalBoxLogo } from './ClinicalBoxLogo.tsx';
import { LocalStorageBanner } from './LocalStorageBanner.tsx';
import { SubjectIcon } from './SubjectIcon.tsx';

interface HomeViewProps {
  subjects: SubjectIndexEntry[];
  loadedSubjects: Record<string, SubjectData>;
  persisted: PersistedState;
  dueTodayCount: number;
  activeExamSession: ExamSession | null;
  showNoticeBanner: boolean;
  isLoadingIndex: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  onDismissNotice: () => void;
  onExport: () => void;
  onOpenBackup: () => void;
  onToggleTheme: () => void;
  onOpenHelp: () => void;
  onLogoClick: () => void;
  onOpenSearch: () => void;
  onResumeExact: () => void;
  onResumeExam: () => void;
  onOpenSubjects: () => void;
  onOpenSubject: (subjectId: string) => void;
  onOpenReviewTab: (tab: 'today' | 'wrong' | 'saved' | 'cards') => void;
  onOpenContact: (category?: ReportCategory) => void;
}

export function HomeView({
  subjects,
  loadedSubjects,
  persisted,
  dueTodayCount,
  activeExamSession,
  showNoticeBanner,
  isLoadingIndex,
  loadError,
  onRetryLoad,
  onDismissNotice,
  onExport,
  onOpenBackup,
  onToggleTheme,
  onOpenHelp,
  onLogoClick,
  onOpenSearch,
  onResumeExact,
  onResumeExam,
  onOpenSubjects,
  onOpenSubject,
  onOpenReviewTab,
  onOpenContact,
}: HomeViewProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [countdownHidden, setCountdownHidden] = useState<boolean>(() => isExamCountdownHidden());

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const totalQuestionsAll = subjects.reduce(
    (sum, s) => sum + getSubjectQuestionCounts(s, loadedSubjects[s.id]).totalQuestions,
    0
  );
  const totalWrittenAll = subjects.reduce(
    (sum, s) => sum + getSubjectQuestionCounts(s, loadedSubjects[s.id]).writtenCount,
    0
  );
  const totalSolvedAll = subjects.reduce((sum, s) => {
    const data = loadedSubjects[s.id];
    const counts = getSubjectQuestionCounts(s, data);
    const st = data
      ? computeSubjectStats(data.questions, persisted)
      : computeSubjectStatsByPrefix(s.id, counts.totalQuestions, persisted);
    return sum + st.solved;
  }, 0);
  const totalWrongGlobal = Object.values(persisted.wrongBank).filter(Boolean).length;
  const totalSavedGlobal = Object.values(persisted.saved).filter(Boolean).length;

  const validLast = resolveValidLastSession(persisted.lastSession, subjects);
  const resumeSubject = validLast?.subject ?? null;
  const resumeSession = validLast?.session ?? null;
  const resumeData = resumeSubject ? loadedSubjects[resumeSubject.id] : undefined;
  const resumeLecture =
    resumeData && resumeSession?.lectureId
      ? resumeData.lectures.find((l) => l.id === resumeSession.lectureId) || null
      : null;

  const resumeCounts = (() => {
    if (!resumeSubject) return { solved: 0, total: 0, pct: 0 };
    if (resumeData && resumeLecture) {
      const total = countAtomicQuestions(
        resumeData.questions.filter((q) => q.lectureId === resumeLecture.id)
      );
      const solved = countLectureProgress(resumeData.questions, resumeLecture.id, persisted);
      return { solved, total, pct: total > 0 ? Math.round((solved / total) * 100) : 0 };
    }
    const counts = getSubjectQuestionCounts(resumeSubject, resumeData);
    const st = resumeData
      ? computeSubjectStats(resumeData.questions, persisted)
      : computeSubjectStatsByPrefix(resumeSubject.id, counts.totalQuestions, persisted);
    return { solved: st.solved, total: st.total, pct: st.pct };
  })();

  const resumeHintParts: string[] = [];
  if (resumeSession?.questionId && resumeData) {
    const lecQs = resumeLecture
      ? expandQuestionsToLeaves(resumeData.questions.filter((q) => q.lectureId === resumeLecture.id))
      : [];
    const matchedLeaf = lecQs.find((q) => q.id === resumeSession.questionId);
    if (matchedLeaf?.parentCaseId && matchedLeaf.subQuestionLabel) {
      resumeHintParts.push(`Case · ${matchedLeaf.subQuestionLabel}`);
    } else if (lecQs.length > 0) {
      const qIdx = lecQs.findIndex((q) => q.id === resumeSession.questionId);
      if (qIdx >= 0) resumeHintParts.push(`Q${qIdx + 1}`);
    }
  }
  if (resumeSession?.filters?.section && resumeSession.filters.section !== 'all') {
    resumeHintParts.push(resumeSession.filters.section);
  }
  if (resumeSession?.filters?.status && resumeSession.filters.status !== 'all') {
    resumeHintParts.push(resumeSession.filters.status);
  }

  const phase = getExamCalendarPhase(nowMs);
  const midtermParts = getCountdownParts(MIDTERM_START_MS, nowMs);
  const finalParts = getCountdownParts(FINAL_START_MS, nowMs);
  const pace = computeDailyPace(totalQuestionsAll, totalSolvedAll, nowMs, FINAL_START_MS);

  const toggleCountdown = () => {
    setCountdownHidden((prev) => {
      const next = !prev;
      setExamCountdownHidden(next);
      return next;
    });
  };

  return (
    <main className="mx-auto w-full max-w-[960px] px-4 pb-24 pt-3 sm:px-6 lg:pb-12 lg:pt-6">
      {/* Mobile Header (mirrors 01_Home_Light / 02_Home_Dark without cloud or fake phone status bar) */}
      <header className="mb-5 flex items-center justify-between gap-2 lg:hidden">
        <button
          type="button"
          onClick={onLogoClick}
          className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
          aria-label="Clinical Box QBank Home"
        >
          <ClinicalBoxLogo size={32} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[17px] font-bold leading-tight tracking-[-0.3px] text-[var(--ink-strong)]">
                Clinical Box
              </span>
              <span className="rounded bg-[var(--blue)] px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.35px] text-white">
                QBANK
              </span>
            </div>
            <div className="text-[11px] font-medium text-[var(--ink-muted)]">4th Year Medical</div>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenBackup}
            aria-label="Local Storage & JSON Backup"
            title="Local Backup & Font Size"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-heading)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
          >
            <HardDriveDownload className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={persisted.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-heading)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
          >
            {persisted.theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
          </button>
          <button
            type="button"
            onClick={onOpenHelp}
            aria-label="Help & Feedback"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-heading)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
          >
            <HelpCircle className="h-[18px] w-[18px]" />
          </button>
        </div>
      </header>

      {/* Desktop Compact Greeting */}
      <div className="mb-5 hidden items-end justify-between lg:flex">
        <div>
          <h1 className="text-[24px] font-bold leading-tight tracking-[-0.5px] text-[var(--ink-strong)]">
            Clinical Box QBank
          </h1>
          <p className="mt-0.5 text-[13px] text-[var(--ink-muted)]">
            {subjects.length} clinical rotations · {totalQuestionsAll.toLocaleString()} questions · Offline local progress
          </p>
        </div>
      </div>

      {/* Global Search Bar */}
      <button
        type="button"
        onClick={onOpenSearch}
        className="mb-5 flex h-12 w-full items-center gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 text-left shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--blue)] cursor-pointer"
      >
        <Search className="h-[18px] w-[18px] shrink-0 text-[var(--blue)]" />
        <span className="flex-1 truncate text-[13.5px] text-[var(--ink-muted)]">
          Search across all {totalQuestionsAll.toLocaleString()} questions (e.g. DKA, p.14)...
        </span>
      </button>

      {/* Dismissible Local Storage Arabic Notice */}
      {showNoticeBanner && (
        <LocalStorageBanner compact onDismiss={onDismissNotice} onExport={onExport} />
      )}

      {/* Active In-Progress Exam Banner */}
      {activeExamSession && (
        <button
          type="button"
          onClick={onResumeExam}
          className="mb-5 mt-3 flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--amber)]/50 bg-[var(--amber-soft)] px-4 py-3 text-left transition-opacity hover:opacity-95 cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[0.4px] text-[#B45309] dark:text-[var(--amber)]">
              Exam In Progress
            </div>
            <div className="truncate text-[14px] font-bold text-[var(--ink-strong)]">
              {activeExamSession.subjectId === GLOBAL_WRONG_EXAM_ID
                ? 'Mistakes Quiz'
                : activeExamSession.subjectName}{' '}
              · {activeExamSession.questionIds.length} Qs
            </div>
          </div>
          <span className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[#B45309] px-3.5 text-xs font-bold text-white">
            Resume
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      )}

      {isLoadingIndex ? (
        <div className="space-y-4">
          <div className="h-32 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]" />
          <div className="h-28 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]" />
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-8 text-center">
          <div className="text-base font-bold text-[var(--ink-strong)]">Could not load subjects</div>
          <p className="mt-1 text-[13px] text-[var(--ink-muted)]">{loadError}</p>
          <button
            type="button"
            onClick={onRetryLoad}
            className="mt-4 inline-flex h-10 items-center rounded-xl bg-[var(--blue)] px-5 text-xs font-bold text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-6">
          {/* Continue Studying */}
          <section aria-label="Continue Studying">
            <h2 className="mb-2.5 text-[15px] font-bold tracking-[-0.2px] text-[var(--ink-strong)]">
              Continue Studying
            </h2>
            {resumeSubject && resumeSession ? (
              (() => {
                const token = getSubjectTheme(resumeSubject.id, persisted.theme);
                return (
                  <button
                    type="button"
                    onClick={onResumeExact}
                    className="w-full rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] p-4 text-left shadow-[var(--shadow-sm)] transition-all hover:border-[var(--blue)] hover:shadow-[var(--shadow-md)] cursor-pointer sm:p-5"
                  >
                    <div className="flex items-center gap-3.5">
                      <span
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
                        style={{ backgroundColor: token.soft, color: token.color }}
                      >
                        <SubjectIcon subjectIdOrCode={resumeSubject.id} className="h-6 w-6" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[16px] font-bold leading-snug text-[var(--ink-strong)]">
                          {resumeSubject.name}
                        </div>
                        <div className="truncate text-[13px] font-medium text-[var(--ink-muted)]">
                          {resumeLecture
                            ? `${resumeLecture.code} · ${resumeLecture.shortTitle}`
                            : resumeSession.lectureId
                              ? 'Last active lecture'
                              : `${resumeSubject.totalLectures} Lectures`}
                        </div>
                        {resumeHintParts.length > 0 && (
                          <div className="mt-0.5 truncate text-[11.5px] font-semibold text-[var(--blue)]">
                            {resumeHintParts.join(' · ')}
                          </div>
                        )}
                      </div>
                      <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--blue)] text-white shadow-[var(--shadow-sm)]"
                        aria-hidden="true"
                      >
                        <Play className="ml-0.5 h-5 w-5 fill-current" />
                      </span>
                    </div>

                    <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{ width: `${resumeCounts.pct}%`, backgroundColor: token.color }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[12px] font-semibold text-[var(--ink-muted)] tabular-nums">
                      <span>
                        {resumeCounts.solved.toLocaleString()} / {resumeCounts.total.toLocaleString()} Qs
                      </span>
                      <span>{resumeCounts.pct}%</span>
                    </div>
                  </button>
                );
              })()
            ) : (
              <button
                type="button"
                onClick={onOpenSubjects}
                className="flex w-full items-center justify-between gap-4 rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 text-left shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--blue)] cursor-pointer"
              >
                <div>
                  <div className="text-[15.5px] font-bold text-[var(--ink-strong)]">
                    Start Your First Lecture
                  </div>
                  <div dir="rtl" className="mt-0.5 text-[12.5px] text-[var(--ink-muted)]">
                    ابدأ أول محاضرة ليك من الـ {subjects.length} مواد
                  </div>
                </div>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--blue)] text-white">
                  <Play className="ml-0.5 h-5 w-5 fill-current" />
                </span>
              </button>
            )}
          </section>

          {/* Exam Countdown (real dates from examCountdown.ts + hide toggle) */}
          <section aria-label="Exam Countdown">
            {countdownHidden ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={toggleCountdown}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-muted)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
                >
                  <CalendarClock className="h-3.5 w-3.5 text-[var(--blue)]" />
                  <span dir="rtl">إظهار العداد</span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)] sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[15px] font-bold text-[var(--ink-strong)]">Exam Countdown</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    {!pace.isPastTarget && (
                      <span className="inline-flex items-center rounded-full bg-[var(--blue-soft)] px-2.5 py-1 text-[11.5px] font-bold text-[var(--blue)] tabular-nums">
                        {pace.remainingQuestions === 0
                          ? 'Done!'
                          : `~${pace.qsPerDay.toLocaleString()} Qs/day`}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={toggleCountdown}
                      aria-label="Hide Exam Countdown"
                      className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <span dir="rtl">إخفاء العداد</span>
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {phase === 'pre_midterm' ? (
                  <div className="grid grid-cols-2 divide-x divide-[var(--border)] text-center">
                    <div className="px-2 py-1">
                      <div className="text-[12px] font-medium text-[var(--ink-muted)]">Midterm</div>
                      <div className="mt-1 text-[28px] font-bold leading-none tracking-[-0.5px] text-[var(--ink-strong)] tabular-nums">
                        {midtermParts.days}d
                      </div>
                    </div>
                    <div className="px-2 py-1">
                      <div className="text-[12px] font-medium text-[var(--ink-muted)]">Final</div>
                      <div className="mt-1 text-[28px] font-bold leading-none tracking-[-0.5px] text-[var(--ink-strong)] tabular-nums">
                        {finalParts.days}d
                      </div>
                    </div>
                  </div>
                ) : phase === 'post_midterm' ? (
                  <div className="text-center py-1">
                    <div className="text-[12px] font-medium text-[var(--ink-muted)]">Final Exams</div>
                    <div className="mt-1 text-[28px] font-bold leading-none text-[var(--ink-strong)] tabular-nums">
                      {finalParts.days}d
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[var(--amber-soft)] px-3 py-2 text-center text-xs font-bold text-[#B45309] dark:text-[var(--amber)]">
                    {phase === 'midterm_in_progress'
                      ? `Midterm Exams in progress · Final in ${finalParts.days}d`
                      : phase === 'finals_in_progress'
                        ? 'Final Exams in progress — good luck!'
                        : 'Academic Exams Completed'}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Quick Review */}
          <section aria-label="Quick Review">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-[15px] font-bold tracking-[-0.2px] text-[var(--ink-strong)]">
                Quick Review
              </h2>
              <button
                type="button"
                onClick={() => onOpenReviewTab('today')}
                className="text-[12.5px] font-semibold text-[var(--blue)] hover:underline cursor-pointer"
              >
                View all
              </button>
            </div>

            {dueTodayCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenReviewTab('today')}
                className="mb-3 flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--blue)]/30 bg-[var(--blue-soft)] px-4 py-3 text-left transition-colors hover:border-[var(--blue)] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-[13px] font-bold text-[var(--blue)]">
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>
                    Smart Review Due Today ({dueTodayCount.toLocaleString()})
                  </span>
                </span>
                <span dir="rtl" className="text-xs font-bold text-[var(--blue)] shrink-0">
                  ابدأ ←
                </span>
              </button>
            )}

            <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
              <button
                type="button"
                onClick={() => onOpenReviewTab('wrong')}
                className="flex flex-col items-center justify-center gap-1.5 rounded-[18px] border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-4 shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--crimson)] cursor-pointer"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--crimson-soft)] text-[var(--crimson)]">
                  <XCircle className="h-5 w-5" />
                </span>
                <span className="text-[12.5px] font-semibold text-[var(--ink-heading)]">Wrong</span>
                <span className="text-[21px] font-bold leading-none text-[var(--crimson)] tabular-nums">
                  {totalWrongGlobal.toLocaleString()}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenReviewTab('saved')}
                className="flex flex-col items-center justify-center gap-1.5 rounded-[18px] border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-4 shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--amber)] cursor-pointer"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--amber-soft)] text-[var(--amber)]">
                  <Star className="h-5 w-5" />
                </span>
                <span className="text-[12.5px] font-semibold text-[var(--ink-heading)]">Saved</span>
                <span className="text-[21px] font-bold leading-none text-[var(--amber)] tabular-nums">
                  {totalSavedGlobal.toLocaleString()}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenReviewTab('cards')}
                className="flex flex-col items-center justify-center gap-1.5 rounded-[18px] border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-4 shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--emerald)] cursor-pointer"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)]">
                  <Layers className="h-5 w-5" />
                </span>
                <span className="text-[12.5px] font-semibold text-[var(--ink-heading)]">Flashcards</span>
                <span className="text-[21px] font-bold leading-none text-[var(--emerald)] tabular-nums">
                  {totalWrittenAll.toLocaleString()}
                </span>
              </button>
            </div>
          </section>

          {/* Subjects (clean non-clipped responsive grid showing all 6 rotations!) */}
          <section aria-label="Subjects">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-[15px] font-bold tracking-[-0.2px] text-[var(--ink-strong)]">
                Subjects ({subjects.length})
              </h2>
              <button
                type="button"
                onClick={onOpenSubjects}
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[var(--blue)] hover:underline cursor-pointer"
              >
                <span>View all</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {subjects.map((subj) => {
                const token = getSubjectTheme(subj.id, persisted.theme);
                const data = loadedSubjects[subj.id];
                const stats = data
                  ? computeSubjectStats(data.questions, persisted)
                  : computeSubjectStatsByPrefix(subj.id, subj.totalQuestions, persisted);
                return (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() => onOpenSubject(subj.id)}
                    className="flex flex-col gap-2 rounded-[16px] border border-[var(--border)] bg-[var(--bg-surface)] p-3 text-left shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--blue)] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                        style={{ backgroundColor: token.soft, color: token.color }}
                      >
                        <SubjectIcon subjectIdOrCode={subj.id} className="h-[18px] w-[18px]" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-bold leading-tight text-[var(--ink-strong)]">
                          {subj.code}
                        </div>
                        <div className="truncate text-[11px] font-medium text-[var(--ink-muted)]">
                          {subj.name}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{ width: `${stats.pct}%`, backgroundColor: token.color }}
                        />
                      </div>
                      <span
                        className="text-[11px] font-bold tabular-nums"
                        style={{ color: token.color }}
                      >
                        {stats.pct}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      <AppFooter onOpenContact={onOpenContact} />
    </main>
  );
}
