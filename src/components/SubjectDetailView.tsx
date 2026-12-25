import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ExternalLink,
  FileText,
  MoreVertical,
  Printer,
  Search,
  SlidersHorizontal,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FilterState,
  Lecture,
  PersistedState,
  Question,
  SubjectIndexEntry,
  SubjectMeta,
} from '../types/qbank.ts';
import {
  computeSubjectStats,
  countAtomicQuestions,
  expandQuestionsToLeaves,
  filterQuestions,
  getLectureDivisions,
  isQuestionSolved,
  shuffleArray,
} from '../utils/qbankLogic.ts';
import { getSubjectTheme } from '../utils/subjectTheme.ts';
import { countActiveFilters, FoldedFiltersSheet } from './FoldedFiltersSheet.tsx';
import { SubjectIcon } from './SubjectIcon.tsx';

interface SubjectDetailViewProps {
  subjectEntry: SubjectIndexEntry | null;
  subjectMeta: SubjectMeta | null;
  lectures: Lecture[];
  questions: Question[];
  persisted: PersistedState;
  filter: FilterState;
  isLoading: boolean;
  onChangeFilter: (updater: (prev: FilterState) => FilterState) => void;
  onResetFilters: () => void;
  onBack: () => void;
  onOpenLecture: (lectureId: string) => void;
  onOpenExamBuilder: () => void;
  onRequestResetSubject: () => void;
  onPrint: () => void;
}

export function SubjectDetailView({
  subjectEntry,
  subjectMeta,
  lectures,
  questions,
  persisted,
  filter,
  isLoading,
  onChangeFilter,
  onResetFilters,
  onBack,
  onOpenLecture,
  onOpenExamBuilder,
  onRequestResetSubject,
  onPrint,
}: SubjectDetailViewProps) {
  const [searchOpen, setSearchOpen] = useState(Boolean(filter.search.trim()));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const subjectId = subjectMeta?.id || subjectEntry?.id || '';
  const subjectName = subjectMeta?.name || subjectEntry?.name || 'Subject';
  const token = getSubjectTheme(subjectId, persisted.theme);

  const stats = useMemo(
    () =>
      questions.length > 0
        ? computeSubjectStats(questions, persisted)
        : { solved: 0, wrong: 0, saved: 0, total: subjectEntry?.totalQuestions || 0, pct: 0 },
    [questions, persisted, subjectEntry?.totalQuestions]
  );

  const divisions = useMemo(
    () => getLectureDivisions(lectures, questions, subjectMeta?.divisions || subjectEntry?.divisions),
    [lectures, questions, subjectMeta?.divisions, subjectEntry?.divisions]
  );

  const lectureStats = useMemo(() => {
    const map = new Map<string, { total: number; solved: number }>();
    for (const q of expandQuestionsToLeaves(questions)) {
      const cur = map.get(q.lectureId) || { total: 0, solved: 0 };
      cur.total += 1;
      if (isQuestionSolved(q, persisted)) cur.solved += 1;
      map.set(q.lectureId, cur);
    }
    return map;
  }, [questions, persisted]);

  const matchingQuestions = useMemo(
    () => filterQuestions(questions, { ...filter, lectureId: 'all' }, persisted, lectures),
    [questions, filter, persisted, lectures]
  );

  const matchingLeafCount = useMemo(
    () => countAtomicQuestions(matchingQuestions),
    [matchingQuestions]
  );

  const matchingCountsByLec = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of expandQuestionsToLeaves(matchingQuestions)) {
      map.set(q.lectureId, (map.get(q.lectureId) || 0) + 1);
    }
    return map;
  }, [matchingQuestions]);

  const hasContentFilter =
    filter.section !== 'all' || filter.status !== 'all' || Boolean(filter.search.trim());

  const visibleLectures = useMemo(() => {
    const byDiv =
      filter.division === 'all'
        ? lectures
        : lectures.filter((l) => ((l.group || 'lectures').trim() || 'lectures') === filter.division);
    if (!hasContentFilter) return byDiv;
    const q = filter.search.trim().toLowerCase();
    return byDiv.filter((lec) => {
      if ((matchingCountsByLec.get(lec.id) || 0) > 0) return true;
      if (
        q &&
        filter.section === 'all' &&
        filter.status === 'all' &&
        (lec.title.toLowerCase().includes(q) ||
          lec.shortTitle.toLowerCase().includes(q) ||
          lec.code.toLowerCase().includes(q))
      ) {
        return true;
      }
      return false;
    });
  }, [lectures, filter, hasContentFilter, matchingCountsByLec]);

  const activeFilterCount = countActiveFilters(filter);

  return (
    <main className="mx-auto w-full max-w-[920px] px-4 pb-24 pt-3 sm:px-6 lg:pb-12 lg:pt-6">
      {/* Header matching 04_Inside_Subject */}
      <header className="mb-5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Subjects"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)] hover:border-[var(--blue)] cursor-pointer"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div className="min-w-0 text-center">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.7px] text-[var(--ink-muted)]">
            Clinical Box QBank
          </div>
          <div className="flex items-center justify-center gap-1.5">
            <h1 className="truncate text-[18px] font-bold leading-tight tracking-[-0.3px] text-[var(--ink-strong)] sm:text-[20px]">
              {subjectName}
            </h1>
            <span style={{ color: token.color }} className="shrink-0">
              <SubjectIcon subjectIdOrCode={subjectId} className="h-5 w-5" />
            </span>
          </div>
        </div>

        <div className="relative flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Search inside subject"
            className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
              searchOpen || filter.search.trim()
                ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)]'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            aria-label="Open filters"
            className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)] hover:border-[var(--blue)] cursor-pointer"
          >
            <SlidersHorizontal className="h-4 w-4" />
            {activeFilterCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--blue)] px-1 text-[10px] font-bold text-white tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Subject options"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)] hover:border-[var(--blue)] cursor-pointer"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="no-print absolute right-0 top-12 z-40 w-48 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-lg)]">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onPrint();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <Printer className="h-4 w-4 text-[var(--blue)]" />
                <span>Print A4 / PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onRequestResetSubject();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                <span>Reset Subject Progress</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Expandable Inline Search */}
      {searchOpen && (
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--blue)]" />
          <input
            type="search"
            dir="auto"
            autoFocus
            value={filter.search}
            onChange={(e) => onChangeFilter((p) => ({ ...p, search: e.target.value }))}
            placeholder="Filter lectures or search question stems / p.14..."
            className="h-11 w-full rounded-2xl border border-[var(--blue)] bg-[var(--bg-surface)] pl-10 pr-9 text-[13.5px] font-medium text-[var(--ink-strong)] focus:outline-none"
          />
          {filter.search && (
            <button
              type="button"
              onClick={() => onChangeFilter((p) => ({ ...p, search: '' }))}
              className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Overall Progress Card + Exam Button */}
      <section className="mb-4 rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)] sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[15.5px] font-bold text-[var(--ink-strong)] tabular-nums">
              <FileText className="h-4 w-4 shrink-0" style={{ color: token.color }} />
              <span>
                {stats.solved.toLocaleString()} / {stats.total.toLocaleString()} Qs ({stats.pct}%)
              </span>
            </div>
            <div className="mt-0.5 text-[12px] font-medium text-[var(--ink-muted)]">
              Overall Progress · {lectures.length} Lectures
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenExamBuilder}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[var(--blue)] px-4 text-[13px] font-bold text-white shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--blue-hover)] cursor-pointer"
          >
            <Timer className="h-4 w-4" />
            <span>Exam</span>
          </button>
        </div>

        <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{ width: `${stats.pct}%`, backgroundColor: token.color }}
          />
        </div>
      </section>

      {/* Division Pills (multi-division subjects: IM, OBG) */}
      {divisions.length > 1 && (
        <div className="no-scrollbar mb-4 flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => onChangeFilter((p) => ({ ...p, division: 'all', lectureId: 'all' }))}
            className={`inline-flex h-9 shrink-0 items-center rounded-full border px-4 text-[12.5px] font-bold transition-colors cursor-pointer ${
              filter.division === 'all'
                ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-body)] hover:border-[var(--blue)]'
            }`}
          >
            All
          </button>
          {divisions.map((div) => {
            const active = filter.division === div.group;
            return (
              <button
                key={div.group}
                type="button"
                onClick={() => onChangeFilter((p) => ({ ...p, division: div.group, lectureId: 'all' }))}
                className={`inline-flex h-9 shrink-0 items-center rounded-full border px-4 text-[12.5px] font-bold transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                    : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-body)] hover:border-[var(--blue)]'
                }`}
              >
                {div.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Compact Lecture Status Legend */}
      <div className="mb-3 flex flex-wrap items-center gap-4 px-1 text-[11.5px] font-semibold text-[var(--ink-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--emerald)]" />
          <span dir="rtl">خلصت</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: token.color }} />
          <span dir="rtl">شغال فيها</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Circle className="h-3.5 w-3.5 opacity-60" />
          <span dir="rtl">لسه ما بدأتش</span>
        </span>
      </div>

      {/* Lecture List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-[78px] animate-pulse rounded-[18px] border border-[var(--border)] bg-[var(--bg-surface)]" />
          ))}
        </div>
      ) : visibleLectures.length === 0 ? (
        <div className="rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-10 text-center">
          <div className="text-[15.5px] font-bold text-[var(--ink-strong)]">
            No lectures match these filters
          </div>
          <p dir="rtl" className="mt-1 text-[13px] text-[var(--ink-muted)]">
            جرّب تمسح الفلاتر أو تغيّر كلمة البحث لعرض كل المحاضرات.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-4 inline-flex h-10 items-center rounded-xl bg-[var(--blue)] px-4 text-xs font-bold text-white cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleLectures.map((lec) => {
            const c = lectureStats.get(lec.id) || { total: 0, solved: 0 };
            const isNotesOnly = c.total === 0 && Boolean(lec.notes && lec.notes.length > 0);
            const isDone = c.total > 0 && c.solved >= c.total;
            const isStarted = c.solved > 0 && c.solved < c.total;
            const pct = c.total > 0 ? Math.round((c.solved / c.total) * 100) : 0;
            const matchedHere = hasContentFilter ? matchingCountsByLec.get(lec.id) || 0 : c.total;

            return (
              <div key={lec.id} className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenLecture(lec.id)}
                  className="flex min-w-0 flex-1 items-center gap-3.5 rounded-[18px] border border-[var(--border)] bg-[var(--bg-surface)] p-3.5 text-left shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--blue)] cursor-pointer sm:p-4"
                >
                  <span
                    className="flex h-11 min-w-[46px] shrink-0 items-center justify-center rounded-xl px-2 text-[13px] font-bold"
                    style={{ backgroundColor: token.soft, color: token.color }}
                  >
                    {lec.code}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14.5px] font-bold leading-snug text-[var(--ink-strong)]">
                      {lec.shortTitle || lec.title}
                    </div>

                    {isNotesOnly ? (
                      <div className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--blue)]">
                        <FileText className="h-3.5 w-3.5" />
                        <span>High-Yield Notes</span>
                      </div>
                    ) : (
                      <div className="mt-1.5 flex items-center gap-2.5">
                        <span
                          className={`shrink-0 text-[12px] font-semibold tabular-nums ${
                            isDone
                              ? 'text-[var(--emerald)]'
                              : isStarted
                                ? 'text-[var(--ink-heading)]'
                                : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {hasContentFilter
                            ? `${matchedHere} match · ${c.solved}/${c.total}`
                            : `${c.solved} / ${c.total} Qs`}
                        </span>

                        {!isDone && (
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <div
                              className="h-full rounded-full transition-[width] duration-300"
                              style={{ width: `${pct}%`, backgroundColor: token.color }}
                            />
                          </div>
                        )}
                        {isDone && (
                          <span className="text-[11.5px] font-bold text-[var(--emerald)]">✓</span>
                        )}
                      </div>
                    )}
                  </div>

                  {isDone ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--emerald)]" aria-label="Completed" />
                  ) : isStarted ? (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: token.color }}
                        aria-label="In progress"
                      />
                      <ChevronRight className="h-4 w-4 text-[var(--ink-muted)]" />
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <Circle className="h-4 w-4 text-[var(--border-strong)]" aria-label="Not started" />
                      <ChevronRight className="h-4 w-4 text-[var(--ink-muted)]" />
                    </span>
                  )}
                </button>

                {lec.videoUrl && (
                  <a
                    href={lec.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Watch video for ${lec.shortTitle}`}
                    aria-label={`Watch video for ${lec.shortTitle}`}
                    className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--blue)] hover:border-[var(--blue)]"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}

      <FoldedFiltersSheet
        isOpen={filtersOpen}
        filter={filter}
        questionsForSources={questions}
        matchingCount={matchingLeafCount}
        onClose={() => setFiltersOpen(false)}
        onChangeFilter={onChangeFilter}
        onShuffle={() =>
          onChangeFilter((p) => ({ ...p, shuffledIds: shuffleArray(matchingQuestions.map((q) => q.id)) }))
        }
        onResetAll={onResetFilters}
      />
    </main>
  );
}
