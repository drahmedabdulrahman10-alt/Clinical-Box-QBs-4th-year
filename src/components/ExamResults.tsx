import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  Clock,
  Eye,
  MinusCircle,
  PlusCircle,
  RotateCcw,
  X,
  XCircle,
  CheckCircle2,
} from 'lucide-react';
import type { ExamResultSummary, GroupAccuracyBreakdown } from '../types/qbank.ts';
import { formatTimer, GLOBAL_WRONG_EXAM_ID } from '../utils/qbankLogic.ts';
import { WEAKNESS_EXAM_ID } from '../utils/smartReview.ts';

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

function BreakdownBarList({ title, rows }: { title: string; rows: GroupAccuracyBreakdown[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="space-y-3 border-t border-[var(--border)] pt-4 first:border-t-0 first:pt-0">
      <h2 className="text-[14px] font-bold text-[var(--ink-strong)]">{title}</h2>
      <div className="space-y-3">
        {rows.map((row) => {
          const barColor =
            row.accuracy >= 75
              ? 'var(--emerald)'
              : row.accuracy >= 50
                ? 'var(--amber)'
                : 'var(--crimson)';
          return (
            <div key={row.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[13px] font-semibold">
                <span className="truncate text-[var(--ink-heading)]">{row.label}</span>
                <span className="shrink-0 font-bold tabular-nums" style={{ color: barColor }}>
                  {row.accuracy}% ({row.correct}/{row.total})
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${row.accuracy}%`, backgroundColor: barColor }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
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
  const isWeaknessExam = result.subjectId === WEAKNESS_EXAM_ID;

  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - result.accuracy / 100);
  const ringColor =
    result.accuracy >= 75
      ? 'var(--emerald)'
      : result.accuracy >= 50
        ? 'var(--amber)'
        : 'var(--crimson)';

  const lectureRows: GroupAccuracyBreakdown[] = result.breakdown.map((b) => ({
    key: b.lectureId,
    label: `${b.lectureCode} · ${b.lectureTitle}`,
    correct: b.correct,
    total: b.total,
    accuracy: b.accuracy,
  }));

  return (
    <main className="mx-auto w-full max-w-[760px] px-4 pb-16 pt-3 sm:px-6 lg:pt-6">
      {/* Header matching 08_Exam_Result.jpg */}
      <header className="mb-5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToStudy}
          aria-label="Back"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-strong)] hover:bg-[var(--bg-subtle)] cursor-pointer"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div className="min-w-0 text-center">
          <div className="truncate text-[12px] font-bold text-[var(--blue)]">
            {isGlobalWrongQuiz
              ? 'Mistakes Quiz'
              : isWeaknessExam
                ? 'Weakness Exam'
                : result.subjectName}
          </div>
          <h1 className="text-[19px] font-bold leading-tight text-[var(--ink-strong)]">
            Exam Result
          </h1>
        </div>

        <button
          type="button"
          onClick={onBackToStudy}
          aria-label="Close result"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-strong)] hover:bg-[var(--bg-subtle)] cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="space-y-4">
        {/* Hero Score Ring Card */}
        <section className="flex flex-col items-center rounded-[24px] border border-[var(--border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-sm)]">
          <div className="relative h-[148px] w-[148px]">
            <svg className="h-full w-full -rotate-90" viewBox="0 0 140 140" aria-hidden="true">
              <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--bg-subtle)" strokeWidth="11" />
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth="11"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[32px] font-bold leading-none text-[var(--ink-strong)] tabular-nums">
                {result.accuracy}%
              </span>
              <span className="mt-1 text-[12px] font-semibold text-[var(--ink-muted)] tabular-nums">
                {result.correct} / {result.total} Correct
              </span>
            </div>
          </div>

          <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--emerald-soft)] px-3.5 py-1.5 text-[13px] font-bold text-[var(--emerald)] tabular-nums">
            <Clock className="h-4 w-4" />
            <span>{formatTimer(result.timeTakenSeconds)}</span>
          </div>
        </section>

        {/* 3 Stat Cards: Correct / Wrong / Skipped */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
          <div className="flex flex-col items-center rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-4 shadow-[var(--shadow-sm)]">
            <span className="mb-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)]">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <span className="text-[22px] font-bold leading-none text-[var(--ink-strong)] tabular-nums">
              {result.correct}
            </span>
            <span className="mt-1 text-[11.5px] font-semibold text-[var(--ink-muted)]">Correct</span>
          </div>

          <div className="flex flex-col items-center rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-4 shadow-[var(--shadow-sm)]">
            <span className="mb-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--crimson-soft)] text-[var(--crimson)]">
              <XCircle className="h-5 w-5" />
            </span>
            <span className="text-[22px] font-bold leading-none text-[var(--ink-strong)] tabular-nums">
              {result.wrong}
            </span>
            <span className="mt-1 text-[11.5px] font-semibold text-[var(--ink-muted)]">Wrong</span>
          </div>

          <div className="flex flex-col items-center rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-4 shadow-[var(--shadow-sm)]">
            <span className="mb-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--ink-muted)]">
              <MinusCircle className="h-5 w-5" />
            </span>
            <span className="text-[22px] font-bold leading-none text-[var(--ink-strong)] tabular-nums">
              {result.skipped}
            </span>
            <span className="mt-1 text-[11.5px] font-semibold text-[var(--ink-muted)]">Skipped</span>
          </div>
        </div>

        {/* Breakdown Card: By Lecture, By Section/Division, By Unified Source */}
        <section className="space-y-4 rounded-[22px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)]">
          <BreakdownBarList title="By Lecture" rows={lectureRows} />
          {result.divisionBreakdown && result.divisionBreakdown.length > 1 && (
            <BreakdownBarList title="By Section / Division" rows={result.divisionBreakdown} />
          )}
          {result.sourceBreakdown && result.sourceBreakdown.length > 0 && (
            <BreakdownBarList title="By Source" rows={result.sourceBreakdown} />
          )}
        </section>

        {/* Actions */}
        <div className="space-y-2.5 pt-1">
          {result.wrongQuestionIds.length > 0 && (
            <button
              type="button"
              onClick={onReviewWrong}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#092A4E] px-4 text-[14.5px] font-bold text-white shadow-[var(--shadow-sm)] transition-colors hover:bg-[#1B3552] dark:bg-[var(--blue)] cursor-pointer"
            >
              <Eye className="h-4 w-4" />
              <span>Review Mistakes ({result.wrongQuestionIds.length})</span>
              <span className="hidden text-xs font-medium opacity-80 sm:inline">
                · راجع أخطاء الامتحان ده بس
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onRetake}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-[14.5px] font-bold text-[var(--ink-strong)] hover:border-[var(--blue)] cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>
              {isGlobalWrongQuiz
                ? 'New Mistakes Quiz'
                : isWeaknessExam
                  ? 'New Weakness Exam'
                  : 'New Exam'}
            </span>
          </button>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {result.wrongQuestionIds.length > 0 && result.skippedQuestionIds.length > 0 && (
              <button
                type="button"
                onClick={onReviewWrongAndSkipped}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--crimson)]/35 bg-[var(--crimson-soft)] px-3.5 text-xs font-bold text-[var(--crimson)] cursor-pointer"
              >
                Review Wrong &amp; Skipped ({result.wrongQuestionIds.length + result.skippedQuestionIds.length})
              </button>
            )}
            {result.wrongQuestionIds.length === 0 && result.skippedQuestionIds.length > 0 && (
              <button
                type="button"
                onClick={onReviewSkipped}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--amber)]/45 bg-[var(--amber-soft)] px-3.5 text-xs font-bold text-[#B45309] dark:text-[var(--amber)] cursor-pointer"
              >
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
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-bold text-[var(--ink-heading)] disabled:opacity-60 cursor-pointer"
              >
                {skippedAdded ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--emerald)]" />
                    <span>Skipped Added ✓</span>
                  </>
                ) : (
                  <>
                    <PlusCircle className="h-3.5 w-3.5" />
                    <span>Add Skipped to Wrong Bank</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onReviewAll}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-heading)] cursor-pointer"
            >
              Review All ({result.total})
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
