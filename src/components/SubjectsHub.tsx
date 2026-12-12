import {
  ArrowRight,
  Baby,
  BookOpen,
  Brain,
  HeartHandshake,
  HeartPulse,
  Stethoscope,
  Syringe,
  Upload,
} from 'lucide-react';
import type {
  ExamSession,
  PersistedState,
  ReportCategory,
  SubjectData,
  SubjectIndexEntry,
} from '../types/qbank.ts';
import {
  computeSubjectStats,
  computeSubjectStatsByPrefix,
  GLOBAL_WRONG_EXAM_ID,
  resolveValidLastSession,
} from '../utils/qbankLogic.ts';
import { AppFooter } from './AppFooter.tsx';
import { ExamCountdownBanner } from './ExamCountdownBanner.tsx';
import { LocalStorageBanner } from './LocalStorageBanner.tsx';

interface SubjectsHubProps {
  subjects: SubjectIndexEntry[];
  loadedSubjects: Record<string, SubjectData>;
  persisted: PersistedState;
  activeExamSubjectId?: string | null;
  activeExamSession?: Pick<ExamSession, 'subjectId' | 'subjectName' | 'questionIds'> | null;
  onResumeExam?: () => void;
  showNoticeBanner: boolean;
  onDismissNotice: () => void;
  onExport: () => void;
  onTriggerImport: () => void;
  onOpenSubject: (subjectId: string, lectureId?: string) => void;
  onOpenGlobalWrong: () => void;
  onOpenGlobalSaved: () => void;
  isLoadingIndex: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  onOpenContact: (category?: ReportCategory) => void;
}

function SubjectIcon({ code }: { code: string }) {
  const c = code.toUpperCase();
  if (c === 'FM') return <Stethoscope className="h-5 w-5" />;
  if (c === 'PSY') return <Brain className="h-5 w-5" />;
  if (c === 'IM') return <HeartPulse className="h-5 w-5" />;
  if (c === 'PEDS') return <Baby className="h-5 w-5" />;
  if (c === 'OBG') return <HeartHandshake className="h-5 w-5" />;
  if (c === 'ANES') return <Syringe className="h-5 w-5" />;
  return <BookOpen className="h-5 w-5" />;
}

export function SubjectsHub({
  subjects,
  loadedSubjects,
  persisted,
  activeExamSubjectId = null,
  activeExamSession = null,
  onResumeExam,
  showNoticeBanner,
  onDismissNotice,
  onExport,
  onTriggerImport,
  onOpenSubject,
  onOpenGlobalWrong,
  onOpenGlobalSaved,
  isLoadingIndex,
  loadError,
  onRetryLoad,
  onOpenContact,
}: SubjectsHubProps) {
  const totalQuestionsAll = subjects.reduce((sum, s) => sum + s.totalQuestions, 0);
  const totalSolvedAll = subjects.reduce((sum, subj) => {
    const loaded = loadedSubjects[subj.id];
    const st = loaded
      ? computeSubjectStats(loaded.questions, persisted)
      : computeSubjectStatsByPrefix(subj.id, subj.totalQuestions, persisted);
    return sum + st.solved;
  }, 0);
  const totalWrongGlobal = Object.values(persisted.wrongBank).filter(Boolean).length;
  const totalSavedGlobal = Object.values(persisted.saved).filter(Boolean).length;

  // Only show "Continue Where You Left Off" if an active exam/quiz exists or valid activity matches a subject
  const effectiveActiveExamSubjectId = activeExamSession?.subjectId ?? activeExamSubjectId;
  const validLastSession = resolveValidLastSession(persisted.lastSession, subjects);
  const lastSubject = validLastSession?.subject ?? null;
  const lastSession = validLastSession?.session ?? null;
  const isGlobalWrongExamActive = Boolean(
    activeExamSession &&
      activeExamSession.subjectId === GLOBAL_WRONG_EXAM_ID &&
      onResumeExam
  );
  const canResumeSubjectExam = Boolean(
    effectiveActiveExamSubjectId &&
      effectiveActiveExamSubjectId !== GLOBAL_WRONG_EXAM_ID &&
      onResumeExam &&
      (lastSubject?.id === effectiveActiveExamSubjectId || Boolean(activeExamSession))
  );
  const activeExamSubject =
    effectiveActiveExamSubjectId && effectiveActiveExamSubjectId !== GLOBAL_WRONG_EXAM_ID
      ? subjects.find((s) => s.id === effectiveActiveExamSubjectId) ?? null
      : null;
  const displaySubject = isGlobalWrongExamActive ? null : activeExamSubject ?? lastSubject;
  const lastSubjectData = displaySubject ? loadedSubjects[displaySubject.id] : undefined;
  const lastLecture =
    displaySubject &&
    lastSession &&
    lastSession.subjectId === displaySubject.id &&
    lastSubjectData &&
    lastSession.lectureId
      ? lastSubjectData.lectures.find((l) => l.id === lastSession.lectureId)
      : null;

  const showContinueCard = Boolean(
    isGlobalWrongExamActive || canResumeSubjectExam || (displaySubject && lastSession)
  );
  const continueTitle = isGlobalWrongExamActive
    ? activeExamSession?.subjectName || 'Global Wrong Bank'
    : displaySubject
      ? lastLecture
        ? `${displaySubject.name} · ${lastLecture.code} ${lastLecture.shortTitle}`
        : `${displaySubject.name} · ${displaySubject.subtitle}`
      : '';
  const activeExamLen = activeExamSession?.questionIds.length;
  const continueSubtitle = isGlobalWrongExamActive
    ? activeExamLen != null
      ? `Resume Mistakes Quiz (${activeExamLen} Qs)`
      : 'Resume Mistakes Quiz'
    : canResumeSubjectExam
      ? activeExamLen != null
        ? `Resume Exam Mode (${activeExamLen} Qs)`
        : 'Resume Exam Mode'
      : 'Resume Study Mode';

  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pb-16 pt-7 sm:px-6">
      {/* Header Row */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold leading-tight tracking-[-0.6px] text-[var(--ink-strong)]">
            Subjects Hub
          </h1>
          <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
            {subjects.length} clinical rotations · {totalQuestionsAll.toLocaleString()} questions · Offline-ready local progress
          </p>
        </div>

        <div className="flex items-center gap-2 sm:hidden">
          <button
            type="button"
            onClick={onTriggerImport}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--ink-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Import JSON
          </button>
        </div>
      </div>

      {/* Dismissible Local Storage Privacy Banner */}
      {showNoticeBanner && (
        <LocalStorageBanner onDismiss={onDismissNotice} onExport={onExport} />
      )}

      {/* Compact Exam Countdown & Daily Pace Banner */}
      <ExamCountdownBanner
        totalQuestions={totalQuestionsAll}
        solvedQuestions={totalSolvedAll}
      />

      {/* Quick Access Strip */}
      <section
        aria-label="Quick Access"
        className={`mb-8 grid grid-cols-1 gap-4 md:grid-cols-2 ${
          showContinueCard ? 'lg:grid-cols-[1.6fr_1fr_1fr]' : ''
        }`}
      >
        {showContinueCard && (
          <button
            type="button"
            onClick={() => {
              if ((isGlobalWrongExamActive || canResumeSubjectExam) && onResumeExam) {
                onResumeExam();
              } else if (displaySubject) {
                onOpenSubject(displaySubject.id, lastSession?.lectureId || undefined);
              }
            }}
            className="continue-card-bg flex items-center justify-between gap-4 rounded-[14px] border p-[18px_20px] text-left text-white shadow-[var(--shadow-sm)] transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-md)] md:col-span-2 lg:col-span-1 cursor-pointer"
          >
            <div className="min-w-0">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.5px] text-white/75">
                Continue Where You Left Off
              </div>
              <div className="truncate text-[15px] font-bold text-white">{continueTitle}</div>
              <div className="mt-0.5 text-xs text-white/80">{continueSubtitle}</div>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 text-white" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenGlobalWrong}
          className="flex items-center justify-between gap-4 rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-[18px_20px] text-left shadow-[var(--shadow-sm)] transition-all hover:-translate-y-0.5 hover:border-[var(--blue)] hover:shadow-[var(--shadow-md)] cursor-pointer"
        >
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--ink-muted)]">
              Global Wrong Bank
            </div>
            <div className="text-[15px] font-bold text-[var(--ink-strong)]">Review Mistakes</div>
            <div className="mt-0.5 text-xs text-[var(--ink-muted)]">
              All subjects · Mark أتقنته when ready
            </div>
          </div>
          <div className="text-2xl font-bold tracking-[-0.5px] text-[var(--crimson)] tabular-nums">
            {totalWrongGlobal}
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenGlobalSaved}
          className="flex items-center justify-between gap-4 rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-[18px_20px] text-left shadow-[var(--shadow-sm)] transition-all hover:-translate-y-0.5 hover:border-[var(--blue)] hover:shadow-[var(--shadow-md)] cursor-pointer"
        >
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--ink-muted)]">
              Global Saved Questions
            </div>
            <div className="text-[15px] font-bold text-[var(--ink-strong)]">Starred High-Yield</div>
            <div className="mt-0.5 text-xs text-[var(--ink-muted)]">
              All subjects · Quick revision queue
            </div>
          </div>
          <div className="text-2xl font-bold tracking-[-0.5px] text-[var(--amber)] tabular-nums">
            {totalSavedGlobal}
          </div>
        </button>
      </section>

      {/* Subjects Section */}
      <div className="mb-3.5 text-[13px] font-bold uppercase tracking-[0.6px] text-[var(--ink-muted)]">
        Medical Subjects
      </div>

      {isLoadingIndex ? (
        <div className="grid grid-cols-1 gap-[18px] md:grid-cols-2 lg:grid-cols-3">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-[210px] animate-pulse rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-5"
            />
          ))}
        </div>
      ) : loadError ? (
        <div className="rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-10 text-center">
          <div className="text-base font-bold text-[var(--ink-strong)]">Could not load subjects</div>
          <p className="mt-1 text-[13px] text-[var(--ink-muted)]">{loadError}</p>
          <button
            type="button"
            onClick={onRetryLoad}
            className="mt-4 inline-flex h-9 items-center rounded-[10px] bg-[var(--navy)] px-4 text-xs font-semibold text-white hover:bg-[var(--navy-hover)] cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : subjects.length === 0 ? (
        <div className="rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-10 text-center">
          <div className="text-base font-bold text-[var(--ink-strong)]">No subjects available</div>
          <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
            No clinical question banks were found in the index.
          </p>
        </div>
      ) : (
        <section
          aria-label="Medical Subjects"
          className="grid grid-cols-1 gap-[18px] md:grid-cols-2 lg:grid-cols-3"
        >
          {subjects.map((subj) => {
            const loaded = loadedSubjects[subj.id];
            const stats = loaded
              ? computeSubjectStats(loaded.questions, persisted)
              : computeSubjectStatsByPrefix(subj.id, subj.totalQuestions, persisted);

            return (
              <button
                key={subj.id}
                type="button"
                onClick={() => onOpenSubject(subj.id)}
                className="flex flex-col gap-3.5 rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 text-left shadow-[var(--shadow-sm)] transition-all hover:-translate-y-0.5 hover:border-[var(--blue)] hover:shadow-[var(--shadow-md)] cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--blue-soft)] text-[var(--blue)]">
                    <SubjectIcon code={subj.code} />
                  </div>
                  <span className="rounded-[6px] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-bold text-[var(--ink-heading)]">
                    {subj.code}
                  </span>
                </div>

                <div>
                  <div className="text-base font-bold tracking-[-0.2px] text-[var(--ink-strong)]">
                    {subj.name}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    {subj.totalLectures} Lectures · {subj.totalQuestions.toLocaleString()} Questions
                  </div>
                  <div className="mt-1 text-[11.5px] font-medium text-[var(--ink-muted)]">
                    {subj.mcqCount.toLocaleString()} MCQ/T&amp;F · {subj.writtenCount.toLocaleString()} Written Flashcards
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-heading)]">
                    <span>Progress</span>
                    <span className="tabular-nums">
                      {stats.solved.toLocaleString()} / {stats.total.toLocaleString()} ({stats.pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full bg-[var(--blue)] transition-[width] duration-300"
                      style={{ width: `${stats.pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border)] pt-2.5 text-xs font-semibold text-[var(--ink-heading)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-[7px] w-[7px] rounded-full bg-[var(--emerald)]" />
                    {stats.solved} Solved
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-[7px] w-[7px] rounded-full bg-[var(--crimson)]" />
                    {stats.wrong} Wrong
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-[7px] w-[7px] rounded-full bg-[var(--amber)]" />
                    {stats.saved} Saved
                  </span>
                </div>
              </button>
            );
          })}
        </section>
      )}

      <AppFooter onOpenContact={onOpenContact} />
    </main>
  );
}
