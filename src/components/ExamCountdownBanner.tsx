import { useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  GraduationCap,
} from 'lucide-react';
import {
  computeDailyPace,
  FINAL_START_MS,
  getCountdownParts,
  getExamCalendarPhase,
  isExamCountdownHidden,
  MIDTERM_START_MS,
  setExamCountdownHidden,
} from '../utils/examCountdown.ts';

interface ExamCountdownBannerProps {
  totalQuestions: number;
  solvedQuestions: number;
}

function CountdownUnit({
  value,
  label,
  highlight = false,
}: {
  value: number;
  label: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`flex min-w-[54px] flex-col items-center justify-center rounded-[8px] border px-2 py-1.5 ${
        highlight
          ? 'border-[var(--blue)]/30 bg-[var(--bg-surface)] text-[var(--ink-strong)]'
          : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)]'
      }`}
    >
      <span
        className={`text-[17px] font-bold leading-none tracking-[-0.4px] tabular-nums ${
          highlight ? 'text-[var(--blue)]' : 'text-[var(--ink-strong)]'
        }`}
      >
        {String(value).padStart(2, '0')}
      </span>
      <span className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.45px] text-[var(--ink-muted)]">
        {label}
      </span>
    </div>
  );
}

export function ExamCountdownBanner({
  totalQuestions,
  solvedQuestions,
}: ExamCountdownBannerProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [hidden, setHidden] = useState<boolean>(() => isExamCountdownHidden());

  // Refresh every minute so Days · Hours · Minutes stay accurate
  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const msUntilNextMinute = 60_000 - (Date.now() % 60_000);
    let intervalId: number | null = null;
    const timeoutId = window.setTimeout(() => {
      tick();
      intervalId = window.setInterval(tick, 60_000);
    }, msUntilNextMinute);

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, []);

  const toggleHidden = () => {
    setHidden((prev) => {
      const next = !prev;
      setExamCountdownHidden(next);
      return next;
    });
  };

  const phase = getExamCalendarPhase(nowMs);
  const midtermParts = getCountdownParts(MIDTERM_START_MS, nowMs);
  const finalParts = getCountdownParts(FINAL_START_MS, nowMs);
  const pace = computeDailyPace(totalQuestions, solvedQuestions, nowMs, FINAL_START_MS);

  // Minimized single tiny pill state for anxious students
  if (hidden) {
    return (
      <div className="no-print mb-5 flex items-center justify-end">
        <button
          type="button"
          onClick={toggleHidden}
          aria-expanded={false}
          aria-label="Show Exam Countdown"
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[11.5px] font-semibold text-[var(--ink-muted)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
        >
          <CalendarClock className="h-3.5 w-3.5 text-[var(--blue)]" />
          <span>Exam Countdown</span>
          <span className="text-[var(--border-strong)]">·</span>
          <span dir="rtl">إظهار العداد</span>
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Exam Countdown"
      className="no-print mb-6 rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)]"
    >
      {/* Top Row: Academic Year Label + Hide Toggle */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-heading)]">
          <GraduationCap className="h-4 w-4 shrink-0 text-[var(--blue)]" />
          <span>Assiut National University · 4th Year 2026/2027</span>
        </div>

        <button
          type="button"
          onClick={toggleHidden}
          aria-expanded={true}
          aria-label="Hide Exam Countdown"
          className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 text-[11px] font-semibold text-[var(--ink-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)] cursor-pointer"
        >
          <span dir="rtl">إخفاء العداد</span>
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Countdown Cards by Phase */}
      {phase === 'pre_midterm' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {/* Primary Highlighted Card: Midterm Exams */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[11px] border border-[var(--blue)]/35 bg-[var(--blue-soft)] px-4 py-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.5px] text-[var(--blue)]">
                <CalendarClock className="h-3.5 w-3.5" />
                <span>Next Milestone · Midterm Exams</span>
              </div>
              <div className="mt-0.5 text-[15px] font-bold text-[var(--ink-strong)]">
                Midterm Exams
              </div>
              <div className="text-[11.5px] font-medium text-[var(--ink-muted)]">
                Mar 14 – Apr 1, 2027 · 09:00 Cairo
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0" aria-label="Midterm countdown">
              <CountdownUnit value={midtermParts.days} label="Days" highlight />
              <span className="text-xs font-bold text-[var(--blue)]/60">:</span>
              <CountdownUnit value={midtermParts.hours} label="Hours" highlight />
              <span className="text-xs font-bold text-[var(--blue)]/60">:</span>
              <CountdownUnit value={midtermParts.minutes} label="Mins" highlight />
            </div>
          </div>

          {/* Secondary Card: Final Exams */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[11px] border border-[var(--border)] bg-[var(--bg-canvas)] px-4 py-3">
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.5px] text-[var(--ink-muted)]">
                End of Year · Final Exams
              </div>
              <div className="mt-0.5 text-[15px] font-bold text-[var(--ink-strong)]">
                Final Exams
              </div>
              <div className="text-[11.5px] font-medium text-[var(--ink-muted)]">
                Aug 15 – Oct 7, 2027 · 09:00 Cairo
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0" aria-label="Final exams countdown">
              <CountdownUnit value={finalParts.days} label="Days" />
              <span className="text-xs font-bold text-[var(--ink-muted)]/60">:</span>
              <CountdownUnit value={finalParts.hours} label="Hours" />
              <span className="text-xs font-bold text-[var(--ink-muted)]/60">:</span>
              <CountdownUnit value={finalParts.minutes} label="Mins" />
            </div>
          </div>
        </div>
      )}

      {phase === 'midterm_in_progress' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {/* Active Midterm Status Card */}
          <div className="flex items-center justify-between gap-3 rounded-[11px] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-4 py-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--amber)] px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.4px] text-white">
                <Flame className="h-3 w-3" />
                <span>Midterm Exams In Progress</span>
              </span>
              <div className="mt-1.5 text-[14px] font-bold text-[var(--ink-strong)]">
                Mar 14 – Apr 1, 2027
              </div>
              <div className="text-[11.5px] text-[var(--ink-muted)]">
                Stay focused — review high-yield &amp; wrong bank cards
              </div>
            </div>
          </div>

          {/* Final Exams Countdown */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[11px] border border-[var(--blue)]/35 bg-[var(--blue-soft)] px-4 py-3">
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.5px] text-[var(--blue)]">
                Next Milestone · Final Exams
              </div>
              <div className="mt-0.5 text-[15px] font-bold text-[var(--ink-strong)]">
                Final Exams
              </div>
              <div className="text-[11.5px] font-medium text-[var(--ink-muted)]">
                Aug 15 – Oct 7, 2027 · 09:00 Cairo
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0" aria-label="Final exams countdown">
              <CountdownUnit value={finalParts.days} label="Days" highlight />
              <span className="text-xs font-bold text-[var(--blue)]/60">:</span>
              <CountdownUnit value={finalParts.hours} label="Hours" highlight />
              <span className="text-xs font-bold text-[var(--blue)]/60">:</span>
              <CountdownUnit value={finalParts.minutes} label="Mins" highlight />
            </div>
          </div>
        </div>
      )}

      {phase === 'post_midterm' && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[11px] border border-[var(--blue)]/35 bg-[var(--blue-soft)] px-4 py-3.5">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.5px] text-[var(--blue)]">
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Primary Countdown · Final Exams</span>
            </div>
            <div className="mt-0.5 text-[17px] font-bold text-[var(--ink-strong)]">
              4th-Year Final Exams
            </div>
            <div className="text-xs font-medium text-[var(--ink-muted)]">
              Starts Aug 15, 2027 at 09:00 Cairo · Runs Aug 15 – Oct 7, 2027
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0" aria-label="Final exams countdown">
            <CountdownUnit value={finalParts.days} label="Days" highlight />
            <span className="text-sm font-bold text-[var(--blue)]/60">:</span>
            <CountdownUnit value={finalParts.hours} label="Hours" highlight />
            <span className="text-sm font-bold text-[var(--blue)]/60">:</span>
            <CountdownUnit value={finalParts.minutes} label="Mins" highlight />
          </div>
        </div>
      )}

      {phase === 'finals_in_progress' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[11px] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-4 py-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--amber)] px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.4px] text-white">
              <Flame className="h-3 w-3" />
              <span>Final Exams In Progress</span>
            </span>
            <div className="mt-1 text-sm font-bold text-[var(--ink-strong)]">
              Aug 15 – Oct 7, 2027 · Best of luck on your rotations!
            </div>
          </div>
        </div>
      )}

      {phase === 'post_finals' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[11px] border border-[var(--emerald)]/35 bg-[var(--emerald-soft)] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-[var(--emerald)]" />
            <div>
              <div className="text-sm font-bold text-[var(--ink-strong)]">
                2026/2027 Academic Exams Completed
              </div>
              <div className="text-xs text-[var(--ink-muted)]">
                Continue using Clinical Box QBank anytime for clinical review.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Smart Daily Pace Indicator */}
      {totalQuestions > 0 && !pace.isPastTarget && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-semibold text-[var(--ink-heading)] tabular-nums">
            {pace.remainingQuestions === 0 ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--emerald)]" />
                <span className="text-[var(--emerald)]">
                  All {totalQuestions.toLocaleString()} questions solved — ready for Finals!
                </span>
              </>
            ) : (
              <>
                <Flame className="h-3.5 w-3.5 text-[var(--blue)]" />
                <span>
                  ~<strong className="text-[var(--ink-strong)]">{pace.qsPerDay.toLocaleString()} Qs/day</strong> to finish before Finals
                </span>
              </>
            )}
          </div>

          <div className="text-[11.5px] font-medium text-[var(--ink-muted)] tabular-nums">
            {pace.remainingQuestions.toLocaleString()} unsolved remaining · {pace.daysRemaining.toLocaleString()} days left
          </div>
        </div>
      )}
    </section>
  );
}
