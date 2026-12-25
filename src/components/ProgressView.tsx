import { useEffect, useMemo } from 'react';
import { Download, Flame, Sparkles } from 'lucide-react';
import type {
  AnalyticsStore,
  PersistedState,
  SubjectData,
  SubjectIndexEntry,
} from '../types/qbank.ts';
import { computeDailyPace, FINAL_START_MS } from '../utils/examCountdown.ts';
import {
  computeSubjectStats,
  computeSubjectStatsByPrefix,
  getSubjectQuestionCounts,
} from '../utils/qbankLogic.ts';
import { computeStudentProgressSummary } from '../utils/smartReview.ts';
import { getSubjectTheme } from '../utils/subjectTheme.ts';
import { SubjectIcon } from './SubjectIcon.tsx';

interface ProgressViewProps {
  subjects: SubjectIndexEntry[];
  loadedSubjects: Record<string, SubjectData>;
  persisted: PersistedState;
  analytics: AnalyticsStore;
  onEnsureAllLoaded: () => void;
  onOpenBackup: () => void;
  onOpenSubject: (subjectId: string) => void;
  onStartWeaknessExam: () => void;
}

export function ProgressView({
  subjects,
  loadedSubjects,
  persisted,
  analytics,
  onEnsureAllLoaded,
  onOpenBackup,
  onOpenSubject,
  onStartWeaknessExam,
}: ProgressViewProps) {
  useEffect(() => {
    onEnsureAllLoaded();
  }, [onEnsureAllLoaded]);

  const summary = useMemo(
    () => computeStudentProgressSummary(subjects, loadedSubjects, persisted, analytics),
    [subjects, loadedSubjects, persisted, analytics]
  );

  const pace = useMemo(
    () => computeDailyPace(summary.totalQuestions, summary.totalSolved, Date.now(), FINAL_START_MS),
    [summary.totalQuestions, summary.totalSolved]
  );

  const dailyGoal = Math.max(1, pace.isPastTarget ? 20 : pace.qsPerDay || 1);
  const maxBar = Math.max(dailyGoal, ...summary.last7Days.map((d) => d.solved), 1);
  const goalPctFromBottom = Math.min(92, Math.max(12, Math.round((dailyGoal / maxBar) * 100)));

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - summary.completionPct / 100);

  return (
    <main className="mx-auto w-full max-w-[920px] px-4 pb-24 pt-5 sm:px-6 lg:pb-12 lg:pt-7">
      {/* Header matching 10_Progress_Analytics.jpg */}
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.8px] text-[var(--ink-muted)]">
            Clinical Box QBank
          </div>
          <h1 className="mt-0.5 text-[28px] font-bold leading-tight tracking-[-0.6px] text-[var(--ink-strong)]">
            Progress
          </h1>
          <p className="mt-0.5 text-[13px] font-medium text-[var(--ink-muted)]">
            4th Year · 2026/2027 · Local Analytics
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenBackup}
          aria-label="Export or Import JSON Backup"
          title="Export / Import JSON Backup"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)] shadow-[var(--shadow-sm)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
        >
          <Download className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-4">
        {/* Card 1: Completion Ring + Accuracy + Real Streak */}
        <section className="flex flex-wrap items-center gap-5 rounded-[22px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)] sm:gap-7">
          <div className="relative mx-auto h-[132px] w-[132px] shrink-0 sm:mx-0">
            <svg className="h-full w-full -rotate-90" viewBox="0 0 124 124" aria-hidden="true">
              <circle cx="62" cy="62" r={radius} fill="none" stroke="var(--bg-subtle)" strokeWidth="10" />
              <circle
                cx="62"
                cy="62"
                r={radius}
                fill="none"
                stroke="var(--blue)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[28px] font-bold leading-none text-[var(--ink-strong)] tabular-nums">
                {summary.completionPct}%
              </span>
              <span className="mt-1 text-[10.5px] font-semibold text-[var(--ink-muted)]">
                Total Completed
              </span>
            </div>
          </div>

          <div className="min-w-[200px] flex-1 space-y-3">
            <div>
              <div className="text-[20px] font-bold leading-tight text-[var(--ink-strong)] tabular-nums">
                {summary.totalSolved.toLocaleString()} / {summary.totalQuestions.toLocaleString()} Qs
              </div>
              <div className="text-[12.5px] font-medium text-[var(--ink-muted)]">
                Questions Answered
              </div>
            </div>

            <div>
              <div className="flex items-center gap-2 text-[17px] font-bold leading-tight text-[var(--ink-strong)] tabular-nums">
                <span>
                  {summary.last7DaysAccuracy !== null
                    ? `${summary.last7DaysAccuracy}% Accuracy`
                    : '— Accuracy'}
                </span>
                {summary.last7DaysAccuracy !== null && (
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      summary.last7DaysAccuracy >= 75
                        ? 'bg-[var(--emerald)]'
                        : summary.last7DaysAccuracy >= 50
                          ? 'bg-[var(--amber)]'
                          : 'bg-[var(--crimson)]'
                    }`}
                  />
                )}
              </div>
              <div className="text-[12px] font-medium text-[var(--ink-muted)]">
                Last 7 Days
                {summary.overallAccuracy !== null
                  ? ` · Overall: ${summary.overallAccuracy}%`
                  : ''}
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--amber-soft)] px-3 py-1 text-[12.5px] font-bold text-[#B45309] dark:text-[var(--amber)] tabular-nums">
              <Flame className="h-4 w-4" />
              <span>{summary.streakDays}d Streak</span>
            </div>
          </div>
        </section>

        {/* Card 2: Real Last 7 Days Activity Bar Chart */}
        <section className="rounded-[22px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold text-[var(--ink-strong)]">Last 7 Days</h2>
            <span className="text-[12px] font-semibold text-[var(--ink-muted)] tabular-nums">
              Avg {summary.avg7d} Qs/day · Goal {dailyGoal}
            </span>
          </div>

          <div className="relative h-[142px] pt-4">
            {/* Dashed goal line */}
            <div
              className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-[var(--border-strong)]"
              style={{ bottom: `calc(${goalPctFromBottom * 0.72}% + 24px)` }}
            >
              <span className="absolute -top-4 left-0 text-[10.5px] font-semibold text-[var(--ink-muted)] tabular-nums">
                Goal {dailyGoal}
              </span>
            </div>

            <div className="relative z-10 grid h-full grid-cols-7 items-end gap-2">
              {summary.last7Days.map((day) => {
                const hPct = summary.hasTimestampedHistory
                  ? Math.round((day.solved / maxBar) * 100)
                  : 0;
                const barH = day.solved > 0 ? Math.max(8, Math.round(hPct * 0.92)) : 3;
                return (
                  <div key={day.dateKey} className="flex h-full flex-col items-center justify-end gap-1.5">
                    {day.solved > 0 && (
                      <span className="text-[10px] font-bold text-[var(--ink-muted)] tabular-nums">
                        {day.solved}
                      </span>
                    )}
                    <div
                      className="w-full max-w-[34px] rounded-t-lg transition-all duration-300"
                      style={{
                        height: `${barH}px`,
                        backgroundColor: day.solved > 0 ? 'var(--blue)' : 'var(--bg-subtle)',
                      }}
                    />
                    <span className="text-[11px] font-semibold text-[var(--ink-muted)]">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {!summary.hasTimestampedHistory && (
            <p dir="rtl" className="mt-2 text-center text-[11.5px] font-medium text-[var(--ink-muted)]">
              يبدأ حساب نشاط آخر 7 أيام والـ Streak تلقائيًا من الأسئلة اللي هتحلّها من دلوقتي — بدون بيانات مُفبركة.
            </p>
          )}
        </section>

        {/* Card 3: Weakest Topics + Weakness Exam CTA */}
        <section className="rounded-[22px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)]">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[var(--ink-strong)]">Weakest Topics</h2>
            <span dir="rtl" className="text-[12px] font-semibold text-[var(--ink-muted)]">
              أضعف الموضوعات
            </span>
          </div>

          {summary.weakTopics.length === 0 ? (
            <p dir="rtl" className="rounded-xl bg-[var(--bg-canvas)] px-4 py-3 text-[12.5px] font-medium text-[var(--ink-muted)]">
              لسه مفيش موضوعات ضعيفة مسجلة — حل محاضرة أو امتحان قصير وهتظهر لك نقاط الضعف هنا تلقائيًا.
            </p>
          ) : (
            <div className="space-y-3">
              {summary.weakTopics.map((topic) => {
                const token = getSubjectTheme(topic.subjectId, persisted.theme);
                return (
                  <button
                    key={`${topic.subjectId}-${topic.lectureId}`}
                    type="button"
                    onClick={() => onOpenSubject(topic.subjectId)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-left hover:border-[var(--blue)] cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="rounded-full px-2 py-0.5 text-[10.5px] font-bold shrink-0"
                        style={{ backgroundColor: token.soft, color: token.color }}
                      >
                        {topic.subjectCode}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-bold text-[var(--ink-strong)]">
                          {topic.lectureCode} · {topic.lectureTitle}
                        </div>
                        <div className="text-[11px] font-medium text-[var(--ink-muted)] tabular-nums">
                          {topic.wrong} wrong / {topic.attempted} attempted
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-lg bg-[var(--crimson-soft)] px-2.5 py-1 text-[12px] font-bold text-[var(--crimson)] tabular-nums">
                      {topic.accuracy}%
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={onStartWeaknessExam}
                className="mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#092A4E] px-4 text-[14px] font-bold text-white shadow-[var(--shadow-sm)] hover:bg-[#1B3552] dark:bg-[var(--blue)] cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                <span dir="rtl">امتحان من نقاط الضعف</span>
              </button>
            </div>
          )}
        </section>

        {/* Card 4: By Subject (canonical icons & colors) */}
        <section className="rounded-[22px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)]">
          <div className="mb-4">
            <h2 className="text-[16px] font-bold text-[var(--ink-strong)]">By Subject</h2>
            <p className="text-[12px] font-medium text-[var(--ink-muted)]">
              {subjects.length} Subjects
            </p>
          </div>

          <div className="space-y-3.5">
            {subjects.map((subj) => {
              const token = getSubjectTheme(subj.id, persisted.theme);
              const data = loadedSubjects[subj.id];
              const st = data
                ? computeSubjectStats(data.questions, persisted)
                : computeSubjectStatsByPrefix(
                    subj.id,
                    getSubjectQuestionCounts(subj, data).totalQuestions,
                    persisted
                  );
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => onOpenSubject(subj.id)}
                  className="flex w-full items-center gap-3 text-left transition-opacity hover:opacity-85 cursor-pointer"
                >
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                    style={{ backgroundColor: token.color, color: '#FFFFFF' }}
                  >
                    <SubjectIcon subjectIdOrCode={subj.id} className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center justify-between gap-2 text-[13.5px]">
                      <span className="truncate font-bold text-[var(--ink-strong)]">
                        {subj.name === 'Obstetrics & Gynecology' ? 'OB & GYN' : subj.name}
                      </span>
                      <span className="shrink-0 font-bold text-[var(--ink-strong)] tabular-nums">
                        {st.pct}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{ width: `${st.pct}%`, backgroundColor: token.color }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
