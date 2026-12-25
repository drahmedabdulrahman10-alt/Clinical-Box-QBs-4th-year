import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Search, SlidersHorizontal, X } from 'lucide-react';
import type {
  EnrichedQuestion,
  FilterState,
  PersistedState,
  SubjectData,
  SubjectIndexEntry,
} from '../types/qbank.ts';
import { expandQuestionsToLeaves, filterQuestions, formatQuestionNum } from '../utils/qbankLogic.ts';
import { enrichQuestion } from '../utils/smartReview.ts';
import { formatValidPage, normalizeSourceName } from '../utils/sourceNormalization.ts';
import { getSubjectTheme } from '../utils/subjectTheme.ts';
import { countActiveFilters, FoldedFiltersSheet } from './FoldedFiltersSheet.tsx';
import { SubjectIcon } from './SubjectIcon.tsx';

export function HighlightText({ text, query }: { text: string; query: string }) {
  const clean = query.trim();
  if (!clean) return <>{text}</>;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let regex: RegExp;
  try {
    regex = new RegExp(`(${escaped})`, 'gi');
  } catch {
    return <>{text}</>;
  }
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === clean.toLowerCase() ? (
          <mark
            key={idx}
            className="rounded bg-[#FEF08A] px-0.5 font-semibold text-[#713F12] dark:bg-[var(--amber-soft)] dark:text-[#FEF3C7]"
          >
            {part}
          </mark>
        ) : (
          <Fragment key={idx}>{part}</Fragment>
        )
      )}
    </>
  );
}

interface GlobalSearchViewProps {
  subjects: SubjectIndexEntry[];
  loadedSubjects: Record<string, SubjectData>;
  persisted: PersistedState;
  initialQuery: string;
  initialSubjectId: string;
  isLoadingAll: boolean;
  onEnsureAllLoaded: () => void;
  onQueryChange: (query: string, subjectId: string) => void;
  onOpenResult: (q: EnrichedQuestion) => void;
  onBack: () => void;
}

export function GlobalSearchView({
  subjects,
  loadedSubjects,
  persisted,
  initialQuery,
  initialSubjectId,
  isLoadingAll,
  onEnsureAllLoaded,
  onQueryChange,
  onOpenResult,
  onBack,
}: GlobalSearchViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [subjectId, setSubjectId] = useState(initialSubjectId || 'all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [extraFilter, setExtraFilter] = useState<FilterState>({
    division: 'all',
    lectureId: 'all',
    section: 'all',
    status: 'all',
    search: '',
    shuffledIds: null,
  });

  const inputRef = useRef<HTMLInputElement | null>(null);
  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    onEnsureAllLoaded();
    inputRef.current?.focus();
  }, [onEnsureAllLoaded]);

  useEffect(() => {
    onQueryChange(query, subjectId);
  }, [query, subjectId, onQueryChange]);

  const allEnriched = useMemo(() => {
    const out: EnrichedQuestion[] = [];
    for (const entry of subjects) {
      const data = loadedSubjects[entry.id];
      if (!data) continue;
      if (subjectId !== 'all' && entry.id !== subjectId) continue;
      const lecMap = new Map(data.lectures.map((l) => [l.id, l]));
      for (const q of expandQuestionsToLeaves(data.questions)) {
        out.push(enrichQuestion(q, entry, lecMap.get(q.lectureId)));
      }
    }
    return out;
  }, [subjects, loadedSubjects, subjectId]);

  const results = useMemo(() => {
    const trimmed = deferredQuery.trim();
    if (!trimmed && extraFilter.section === 'all' && extraFilter.status === 'all') {
      return [];
    }
    return filterQuestions(
      allEnriched,
      { ...extraFilter, search: trimmed },
      persisted
    );
  }, [allEnriched, extraFilter, deferredQuery, persisted]);

  const visibleResults = results.slice(0, 60);
  const activeCount = countActiveFilters({ ...extraFilter, search: '' });

  return (
    <main className="mx-auto w-full max-w-[920px] px-4 pb-24 pt-4 sm:px-6 lg:pb-12 lg:pt-6">
      {/* Header */}
      <div className="mb-4 flex items-center gap-2.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)] hover:border-[var(--blue)] cursor-pointer"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--blue)]" />
          <input
            ref={inputRef}
            type="search"
            dir="auto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search all 6 subjects, options, notes, p.14..."
            aria-label="Global question search"
            className="h-11 w-full rounded-2xl border border-[var(--blue)] bg-[var(--bg-surface)] pl-10 pr-9 text-[14px] font-medium text-[var(--ink-strong)] shadow-[var(--shadow-sm)] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setFilterOpen(true)}
          aria-label="Open filters"
          className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)] hover:border-[var(--blue)] cursor-pointer"
        >
          <SlidersHorizontal className="h-4 w-4" />
          {activeCount > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--blue)] px-1 text-[10px] font-bold text-white">
              {activeCount}
            </span>
          )}
        </button>
      </div>

      {/* Subject Filter Pills */}
      <div className="no-scrollbar mb-4 flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSubjectId('all')}
          className={`inline-flex h-9 shrink-0 items-center rounded-full border px-3.5 text-xs font-bold transition-colors cursor-pointer ${
            subjectId === 'all'
              ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
              : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-heading)]'
          }`}
        >
          All Subjects
        </button>
        {subjects.map((subj) => {
          const token = getSubjectTheme(subj.id, persisted.theme);
          const active = subjectId === subj.id;
          return (
            <button
              key={subj.id}
              type="button"
              onClick={() => setSubjectId(subj.id)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors cursor-pointer"
              style={
                active
                  ? { borderColor: token.color, backgroundColor: token.color, color: '#fff' }
                  : { borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface)', color: 'var(--ink-heading)' }
              }
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: active ? '#fff' : token.color }}
              />
              <span>{subj.code}</span>
            </button>
          );
        })}
      </div>

      {isLoadingAll && allEnriched.length === 0 ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]" />
          ))}
        </div>
      ) : !deferredQuery.trim() && extraFilter.section === 'all' && extraFilter.status === 'all' ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-12 text-center shadow-[var(--shadow-sm)]">
          <Search className="mx-auto mb-3 h-9 w-9 text-[var(--blue)] opacity-75" />
          <div className="text-[16px] font-bold text-[var(--ink-strong)]">
            Search across all {subjects.length} subjects
          </div>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-[var(--ink-muted)]">
            Type any medical term, drug name, question stem keyword, personal note, or page number like <strong className="text-[var(--blue)]">p.14</strong>.
          </p>
        </div>
      ) : results.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-12 text-center shadow-[var(--shadow-sm)]">
          <div className="text-[16px] font-bold text-[var(--ink-strong)]">
            No matching questions for &ldquo;{deferredQuery.trim()}&rdquo;
          </div>
          <p dir="rtl" className="mt-1.5 text-[13px] text-[var(--ink-muted)]">
            جرّب كلمة طبية أقصر، أو ابحث برقم الصفحة مثل p.14، أو امسح الفلاتر.
          </p>
          {(activeCount > 0 || subjectId !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSubjectId('all');
                setExtraFilter({ division: 'all', lectureId: 'all', section: 'all', status: 'all', search: '', shuffledIds: null });
              }}
              className="mt-4 inline-flex h-10 items-center rounded-xl bg-[var(--blue)] px-4 text-xs font-bold text-white cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1 text-xs font-semibold text-[var(--ink-muted)]">
            <span>
              <strong className="text-[var(--ink-strong)] tabular-nums">{results.length.toLocaleString()}</strong> matches
              {results.length > 60 ? ' (showing top 60)' : ''}
            </span>
          </div>

          {visibleResults.map((q) => {
            const token = getSubjectTheme(q.subjectId, persisted.theme);
            const validPage = formatValidPage(q.page);
            const unified = normalizeSourceName(q.section);
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => onOpenResult(q)}
                className="flex w-full flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-4 text-left shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--blue)] cursor-pointer"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                      style={{ backgroundColor: token.soft, color: token.color }}
                    >
                      <SubjectIcon subjectIdOrCode={q.subjectId} className="h-3 w-3" />
                      {q.subjectCode} · {q.lectureCode || ''}
                    </span>
                    {q.parentCaseId && (
                      <span className="rounded-md bg-[var(--navy)]/10 px-2 py-0.5 text-[11px] font-bold text-[var(--ink-strong)] dark:bg-[var(--blue-soft)] dark:text-[var(--blue)]">
                        Case {formatQuestionNum(q.parentCaseNum)}
                        {q.subQuestionLabel ? ` · ${q.subQuestionLabel}` : ''}
                      </span>
                    )}
                    <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-heading)]">
                      {unified}
                    </span>
                    {validPage && (
                      <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-muted)] tabular-nums">
                        {validPage}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-bold text-[var(--blue)] tabular-nums">
                    {formatQuestionNum(q.num)} →
                  </span>
                </div>

                {q.parentCaseId && q.context && (
                  <div dir="auto" className="truncate text-[11.5px] font-medium text-[var(--ink-muted)]">
                    <HighlightText text={q.context} query={deferredQuery} />
                  </div>
                )}

                <div dir="auto" className="line-clamp-3 text-[13.5px] font-medium leading-relaxed text-[var(--ink-strong)]">
                  <HighlightText text={q.stem} query={deferredQuery} />
                </div>

                {q.lectureTitle && (
                  <div className="text-[11.5px] font-medium text-[var(--ink-muted)]">
                    <HighlightText text={q.lectureTitle} query={deferredQuery} />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      <FoldedFiltersSheet
        isOpen={filterOpen}
        filter={extraFilter}
        questionsForSources={allEnriched}
        matchingCount={results.length}
        onClose={() => setFilterOpen(false)}
        onChangeFilter={(updater) => setExtraFilter(updater)}
        onShuffle={() => {}}
        onResetAll={() =>
          setExtraFilter({ division: 'all', lectureId: 'all', section: 'all', status: 'all', search: '', shuffledIds: null })
        }
      />
    </main>
  );
}
