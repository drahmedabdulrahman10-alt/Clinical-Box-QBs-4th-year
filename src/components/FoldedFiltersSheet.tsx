import { useEffect } from 'react';
import { FilterX, Shuffle, SlidersHorizontal, X } from 'lucide-react';
import type { FilterState, Question, StatusFilter, WrongSortOption } from '../types/qbank.ts';
import { getUniqueUnifiedSources } from '../utils/sourceNormalization.ts';

const STATUS_OPTIONS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All Types' },
  { id: 'cases', label: 'Cases' },
  { id: 'unanswered', label: 'Unanswered' },
  { id: 'wrong', label: 'Wrong ✗' },
  { id: 'saved', label: 'Saved ★' },
  { id: 'repeated', label: 'Repeated' },
  { id: 'mcq', label: 'MCQ / T&F' },
  { id: 'written', label: 'Written' },
  { id: 'notes', label: 'With Notes' },
];

export function countActiveFilters(filter: FilterState): number {
  let count = 0;
  if (filter.section !== 'all') count += 1;
  if (filter.status !== 'all') count += 1;
  if (filter.search.trim()) count += 1;
  if (filter.shuffledIds && filter.shuffledIds.length > 0) count += 1;
  return count;
}

interface FoldedFiltersSheetProps {
  isOpen: boolean;
  filter: FilterState;
  questionsForSources: Pick<Question, 'section'>[];
  matchingCount: number;
  showWrongSort?: boolean;
  onClose: () => void;
  onChangeFilter: (updater: (prev: FilterState) => FilterState) => void;
  onShuffle: () => void;
  onResetAll: () => void;
}

export function FoldedFiltersSheet({
  isOpen,
  filter,
  questionsForSources,
  matchingCount,
  showWrongSort = false,
  onClose,
  onChangeFilter,
  onShuffle,
  onResetAll,
}: FoldedFiltersSheetProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sources = getUniqueUnifiedSources(questionsForSources);
  const isShuffled = Boolean(filter.shuffledIds && filter.shuffledIds.length > 0);
  const activeCount = countActiveFilters(filter);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="folded-filters-title"
      className="no-print fixed inset-0 z-[90] flex items-end justify-center bg-[#092A4E]/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[88vh] overflow-y-auto rounded-t-[24px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-lg)] sm:rounded-[22px]"
      >
        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[var(--blue)]" />
            <h2 id="folded-filters-title" className="text-[16px] font-bold text-[var(--ink-strong)]">
              Filters {activeCount > 0 ? `(${activeCount})` : ''}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Unified Sources */}
        {sources.length > 0 && (
          <div className="mb-5">
            <div className="mb-2 text-xs font-bold text-[var(--ink-muted)]">Source</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onChangeFilter((p) => ({ ...p, section: 'all' }))}
                className={`inline-flex h-9 items-center rounded-full border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                  filter.section === 'all'
                    ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                    : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)]'
                }`}
              >
                All Sources
              </button>
              {sources.map((src) => {
                const active = filter.section === src.name;
                return (
                  <button
                    key={src.name}
                    type="button"
                    onClick={() => onChangeFilter((p) => ({ ...p, section: src.name }))}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                        : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)]'
                    }`}
                  >
                    <span>{src.name}</span>
                    <span
                      className={`text-[10.5px] tabular-nums ${
                        active ? 'text-white/85' : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {src.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Status & Type */}
        <div className="mb-5">
          <div className="mb-2 text-xs font-bold text-[var(--ink-muted)]">Type &amp; Status</div>
          <div className="flex flex-wrap gap-2">
            {STATUS_OPTIONS.map((opt) => {
              const active = filter.status === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeFilter((p) => ({ ...p, status: opt.id }))}
                  className={`inline-flex h-9 items-center rounded-full border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                      : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Order */}
        <div className="mb-5">
          <div className="mb-2 text-xs font-bold text-[var(--ink-muted)]">Order</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onChangeFilter((p) => ({ ...p, shuffledIds: null, wrongSort: 'lecture_order' }))}
              className={`inline-flex h-9 items-center rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
                !isShuffled && (!filter.wrongSort || filter.wrongSort === 'lecture_order')
                  ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                  : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)]'
              }`}
            >
              Lecture Order
            </button>
            <button
              type="button"
              onClick={onShuffle}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
                isShuffled
                  ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                  : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)]'
              }`}
            >
              <Shuffle className="h-3.5 w-3.5" />
              Shuffle Order
            </button>
            {showWrongSort &&
              (
                [
                  { id: 'most_missed', label: 'Most Missed' },
                  { id: 'recently_missed', label: 'Recently Missed' },
                ] as { id: WrongSortOption; label: string }[]
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    onChangeFilter((p) => ({ ...p, wrongSort: s.id, shuffledIds: null }))
                  }
                  className={`inline-flex h-9 items-center rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
                    !isShuffled && filter.wrongSort === s.id
                      ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                      : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2.5 border-t border-[var(--border)] pt-4">
          <button
            type="button"
            onClick={onResetAll}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 text-xs font-bold text-[var(--ink-heading)] hover:border-[var(--blue)] cursor-pointer"
          >
            <FilterX className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-xl bg-[var(--blue)] px-4 text-sm font-bold text-white hover:bg-[var(--blue-hover)] cursor-pointer"
          >
            Show {matchingCount.toLocaleString()} Questions
          </button>
        </div>
      </div>
    </div>
  );
}
