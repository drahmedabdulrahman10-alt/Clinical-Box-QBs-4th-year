import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Eye, PlusCircle, RotateCcw, XCircle } from 'lucide-react';
import type { ExamResultSummary } from '../types/qbank.ts';
import { formatTimer, GLOBAL_WRONG_EXAM_ID } from '../utils/qbankLogic.ts';

interface ExamResultsProps {
  result: ExamResultSummary;
  onReviewWrong: () => void;
  onReviewWrongAndSkipped: () => void;
  onReviewSkipped: () => void;
  onAddSkippedToWrongBank: () => void;
  onReviewAll: () => void;
  onRetake: () => void;
  onBackToStudy: () => void;
}

export function ExamResults({
  result,
  onReviewWrong,
  onReviewWrongAndSkipped,
  onReviewSkipped,
  onAddSkippedToWrongBank,
  onReviewAll,
  onRetake,
  onBackToStudy,
}: ExamResultsProps) {
  const [skippedAdded, setSkippedAdded] = useState(false);

  useEffect(() => {
    setSkippedAdded(false);
  }, [result]);

  const isGlobalWrongQuiz = result.subjectId === GLOBAL_WRONG_EXAM_ID;
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - result.accuracy / 100);

  const ringColor =
    result.accuracy >= 75
      ? 'var(--emerald)'
      : result.accuracy >= 50
        ? 'var(--blue)'
        : 'var(--crimson)';

  return (
    <main className="mx-auto w-full max-w-[880px] px-4 pb-16 pt-8 sm:px-6">
      <div className="rounded-[18px] border border-[var(--border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-md)] sm:p-7">
        <div className="mb-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.5px] text-[var(--blue)]">
            {result.subjectName} · {isGlobalWrongQuiz ? 'Completed Mistakes Quiz' : 'Completed Exam'}
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-[-0.5px] text-[var(--ink-strong)]">
            {isGlobalWrongQuiz ? 'Mistakes Quiz Summary' : 'Exam Performance Summary'}
          </h1>
        </div>

        {/* Hero: Score Ring + 4 Stat Tiles */}
        <div className="flex flex-wrap items-center gap-7 border-b border-[var(--border)] pb-6">
          <div className="relative h-[116px] w-[116px] shrink-0">
            <svg className="h-full w-full -rotate-90" viewBox="0 0 116 116" aria-hidden="true">
              <circle
                cx="58"
                cy="58"
                r={radius}
                fill="none"
                stroke="var(--bg-subtle)"
                strokeWidth="9"
              />
              <circle
                cx="58"
                cy="58"
                r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[22px] font-bold leading-none text-[var(--ink-strong)] tabular-nums">
                {result.accuracy}%
              </span>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.5px] text-[var(--ink-muted)]">
                Score
              </span>
            </div>
          </div>

          <div className="grid flex-1 min-w-[240px] grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
              <div className="text-xl font-bold text-[var(--emerald)] tabular-nums">
                {result.correct}
              </div>
              <div className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                Correct
              </div>
            </div>
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
              <div className="text-xl font-bold text-[var(--crimson)] tabular-nums">
                {result.wrong}
              </div>
              <div className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                Wrong
              </div>
            </div>
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
              <div className="text-xl font-bold text-[var(--ink-strong)] tabular-nums">
                {result.skipped}
              </div>
              <div className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                Skipped
              </div>
            </div>
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
              <div className="text-xl font-bold text-[var(--ink-strong)] tabular-nums">
                {formatTimer(result.timeTakenSeconds)}
              </div>
              <div className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                Time Taken
              </div>
            </div>
          </div>
        </div>

        {/* Per-Lecture Accuracy Breakdown */}
        {result.breakdown.length > 0 && (
          <div className="mt-6">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.6px] text-[var(--ink-muted)]">
              Per-Lecture Accuracy Breakdown
            </h2>
            <div className="space-y-3">
              {result.breakdown.map((row) => (
                <div
                  key={row.lectureId}
                  className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1.4fr_1fr_72px] sm:gap-4"
                >
                  <div className="truncate text-[13px] font-semibold text-[var(--ink-heading)]">
                    <span className="mr-1.5 font-bold text-[var(--blue)]">{row.lectureCode}</span>
                    {row.lectureTitle}
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${row.accuracy}%`,
                        backgroundColor:
                          row.accuracy >= 75
                            ? 'var(--emerald)'
                            : row.accuracy >= 50
                              ? 'var(--blue)'
                              : 'var(--crimson)',
                      }}
                    />
                  </div>
                  <div className="text-right text-xs font-bold text-[var(--ink-strong)] tabular-nums">
                    {row.correct}/{row.total} ({row.accuracy}%)
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="mt-7 flex flex-wrap items-center gap-2.5 border-t border-[var(--border)] pt-5">
          {result.wrongQuestionIds.length > 0 && (
            <button
              type="button"
              onClick={onReviewWrong}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--crimson)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
            >
              <XCircle className="h-4 w-4" />
              Review Wrong ({result.wrongQuestionIds.length})
            </button>
          )}

          {result.wrongQuestionIds.length > 0 && result.skippedQuestionIds.length > 0 && (
            <button
              type="button"
              onClick={onReviewWrongAndSkipped}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--crimson)]/40 bg-[var(--crimson-soft)] px-4 text-xs font-semibold text-[var(--crimson)] transition-colors hover:bg-[var(--crimson)] hover:text-white cursor-pointer"
            >
              <XCircle className="h-4 w-4" />
              Review Wrong &amp; Skipped ({result.wrongQuestionIds.length + result.skippedQuestionIds.length})
            </button>
          )}

          {result.wrongQuestionIds.length === 0 && result.skippedQuestionIds.length > 0 && (
            <button
              type="button"
              onClick={onReviewSkipped}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--amber)]/50 bg-[var(--amber-soft)] px-4 text-xs font-semibold text-[#92400E] transition-colors hover:bg-[var(--amber)] hover:text-white dark:text-[var(--amber)] dark:hover:text-white cursor-pointer"
            >
              <Eye className="h-4 w-4" />
              Review Skipped ({result.skippedQuestionIds.length})
            </button>
          )}

          {result.skipped > 0 && (
            <button
              type="button"
              disabled={skippedAdded}
              onClick={() => {
                if (skippedAdded) return;
                onAddSkippedToWrongBank();
                setSkippedAdded(true);
              }}
              className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-4 text-xs font-semibold transition-colors ${
                skippedAdded
                  ? 'border-[var(--emerald)]/40 bg-[var(--emerald-soft)] text-[var(--emerald)] cursor-default'
                  : 'border-[var(--amber)]/50 bg-[var(--amber-soft)] text-[#92400E] hover:bg-[var(--amber)] hover:text-white dark:text-[var(--amber)] dark:hover:text-white cursor-pointer'
              }`}
            >
              {skippedAdded ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Added to Wrong Bank ✓</span>
                </>
              ) : (
                <>
                  <PlusCircle className="h-4 w-4" />
                  <span>Add Skipped ({result.skipped}) to Wrong Bank</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onReviewAll}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--navy)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--navy-hover)] cursor-pointer"
          >
            <Eye className="h-4 w-4" />
            Review All ({result.total})
          </button>

          <button
            type="button"
            onClick={onRetake}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {isGlobalWrongQuiz ? 'New Mistakes Quiz' : 'New Exam'}
          </button>

          <button
            type="button"
            onClick={onBackToStudy}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {isGlobalWrongQuiz ? 'Back to Wrong Bank' : 'Back to Study Mode'}
          </button>
        </div>
      </div>
    </main>
  );
}
