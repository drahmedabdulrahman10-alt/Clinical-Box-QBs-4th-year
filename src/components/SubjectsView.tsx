import { Search } from 'lucide-react';
import type { PersistedState, SubjectData, SubjectIndexEntry } from '../types/qbank.ts';
import {
  computeSubjectStats,
  computeSubjectStatsByPrefix,
  getSubjectQuestionCounts,
} from '../utils/qbankLogic.ts';
import { getSubjectTheme } from '../utils/subjectTheme.ts';
import { SubjectIcon } from './SubjectIcon.tsx';

interface SubjectsViewProps {
  subjects: SubjectIndexEntry[];
  loadedSubjects: Record<string, SubjectData>;
  persisted: PersistedState;
  onOpenSubject: (subjectId: string) => void;
  onOpenSearch: () => void;
}

export function SubjectsView({
  subjects,
  loadedSubjects,
  persisted,
  onOpenSubject,
  onOpenSearch,
}: SubjectsViewProps) {
  const totalQuestionsAll = subjects.reduce(
    (sum, s) => sum + getSubjectQuestionCounts(s, loadedSubjects[s.id]).totalQuestions,
    0
  );

  return (
    <main className="mx-auto w-full max-w-[960px] px-4 pb-24 pt-5 sm:px-6 lg:pb-12 lg:pt-7">
      {/* Header matching 03_Subjects.jpg */}
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.8px] text-[var(--ink-muted)]">
            Clinical Box QBank
          </div>
          <h1 className="mt-0.5 text-[28px] font-bold leading-tight tracking-[-0.6px] text-[var(--ink-strong)]">
            Subjects
          </h1>
          <p className="mt-0.5 text-[13px] font-medium text-[var(--ink-muted)] tabular-nums">
            {subjects.length} Rotations · {totalQuestionsAll.toLocaleString()} Qs
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search all subjects"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
        >
          <Search className="h-5 w-5" />
        </button>
      </div>

      {/* 2-Column Mobile / 3-Column Desktop Grid matching 03_Subjects.jpg */}
      <section aria-label="Medical Subjects" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {subjects.map((subj) => {
          const token = getSubjectTheme(subj.id, persisted.theme);
          const data = loadedSubjects[subj.id];
          const counts = getSubjectQuestionCounts(subj, data);
          const stats = data
            ? computeSubjectStats(data.questions, persisted)
            : computeSubjectStatsByPrefix(subj.id, counts.totalQuestions, persisted);

          return (
            <button
              key={subj.id}
              type="button"
              onClick={() => onOpenSubject(subj.id)}
              className="flex flex-col justify-between gap-4 rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] p-4 text-left shadow-[var(--shadow-sm)] transition-all hover:-translate-y-0.5 hover:border-[var(--blue)] hover:shadow-[var(--shadow-md)] cursor-pointer sm:p-5"
            >
              <div>
                <span
                  className="mb-3 flex h-12 w-12 items-center justify-center rounded-full"
                  style={{ backgroundColor: token.soft, color: token.color }}
                >
                  <SubjectIcon subjectIdOrCode={subj.id} className="h-6 w-6" />
                </span>
                <div className="text-[15.5px] font-bold leading-snug tracking-[-0.2px] text-[var(--ink-strong)]">
                  {subj.name === 'Obstetrics & Gynecology' ? 'OB & GYN' : subj.name}
                </div>
                <div className="mt-1 text-[12px] font-medium text-[var(--ink-muted)] tabular-nums">
                  {subj.totalLectures} Lectures · {counts.totalQuestions.toLocaleString()} Qs
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${stats.pct}%`, backgroundColor: token.color }}
                  />
                </div>
                <span
                  className="shrink-0 text-[12.5px] font-bold tabular-nums"
                  style={{ color: token.color }}
                >
                  {stats.pct}%
                </span>
              </div>
            </button>
          );
        })}
      </section>
    </main>
  );
}
