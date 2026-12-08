import { Clock, Send } from 'lucide-react';
import type { ExamSession } from '../types/qbank.ts';
import { formatTimer } from '../utils/qbankLogic.ts';

interface ExamBannerProps {
  session: ExamSession;
  focusedQuestionId: string | null;
  onJumpToQuestion: (questionId: string) => void;
  onSubmitExam: () => void;
}

export function ExamBanner({
  session,
  focusedQuestionId,
  onJumpToQuestion,
  onSubmitExam,
}: ExamBannerProps) {
  const total = session.questionIds.length;
  const answeredCount = session.questionIds.filter(
    (id) => Boolean(session.examAnswers[id]) || Boolean(session.examWrittenGrades[id])
  ).length;
  const pct = total > 0 ? Math.round((answeredCount / total) * 100) : 0;
  const isUrgent = session.timed && session.remainingSeconds <= 120;

  return (
    <section
      aria-label="Active Exam Session"
      className="no-print mb-5 flex flex-col gap-3.5 rounded-[14px] border border-[var(--blue)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-md)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.5px] text-[var(--blue)]">
            Active Exam Session · {session.subjectName}
          </div>
          <div className="mt-0.5 text-sm font-bold text-[var(--ink-strong)] tabular-nums">
            {answeredCount} of {total} answered ({pct}%)
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {session.timed && (
            <div
              className={`inline-flex items-center gap-2 rounded-[10px] px-3.5 py-1.5 text-base font-bold tabular-nums ${
                isUrgent
                  ? 'bg-[var(--crimson-soft)] text-[var(--crimson)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--ink-strong)]'
              }`}
              aria-label="Remaining Exam Time"
            >
              <Clock className="h-4 w-4" />
              <span>{formatTimer(session.remainingSeconds)}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onSubmitExam}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--navy)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--navy-hover)] cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            Finish &amp; Submit Exam
          </button>
        </div>
      </div>

      {/* Progress Track */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
        <div
          className="h-full rounded-full bg-[var(--blue)] transition-[width] duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Question Navigator Grid */}
      <div className="cb-scroll flex max-h-[82px] flex-wrap gap-1.5 overflow-y-auto pt-0.5">
        {session.questionIds.map((qId, idx) => {
          const isAnswered = Boolean(session.examAnswers[qId]) || Boolean(session.examWrittenGrades[qId]);
          const isCurrent = focusedQuestionId === qId;
          return (
            <button
              key={qId}
              type="button"
              onClick={() => onJumpToQuestion(qId)}
              aria-label={`Jump to exam question ${idx + 1}`}
              className={`flex h-7 min-w-[28px] items-center justify-center rounded-[6px] border px-1 text-[11.5px] font-bold transition-colors cursor-pointer tabular-nums ${
                isAnswered
                  ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                  : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-body)] hover:border-[var(--blue)]'
              } ${isCurrent ? 'ring-2 ring-[var(--navy)] ring-offset-1' : ''}`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>
    </section>
  );
}
