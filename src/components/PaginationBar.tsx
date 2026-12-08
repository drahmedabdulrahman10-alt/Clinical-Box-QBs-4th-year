import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import type { PageSizeOption } from '../types/qbank.ts';

interface PaginationBarProps {
  page: number;
  totalPages: number;
  pageSize: PageSizeOption;
  startIndex: number;
  endIndex: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: PageSizeOption) => void;
}

const PAGE_SIZES: { value: PageSizeOption; label: string }[] = [
  { value: 25, label: '25' },
  { value: 50, label: '50' },
  { value: 'all', label: 'All' },
];

export function PaginationBar({
  page,
  totalPages,
  pageSize,
  startIndex,
  endIndex,
  total,
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  if (total === 0) return null;

  return (
    <div
      className="no-print flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-2.5 shadow-[var(--shadow-sm)]"
      aria-label="Pagination Controls"
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-muted)]">
        <span className="tabular-nums">
          Showing <strong className="text-[var(--ink-strong)]">{startIndex}–{endIndex}</strong> of{' '}
          <strong className="text-[var(--ink-strong)]">{total.toLocaleString()}</strong>
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {/* Per page selector */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-[var(--ink-muted)]">Per page:</span>
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5">
            {PAGE_SIZES.map((opt) => (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => onPageSizeChange(opt.value)}
                className={`h-6 rounded-md px-2 text-xs font-semibold transition-colors cursor-pointer ${
                  pageSize === opt.value
                    ? 'bg-[var(--navy)] text-white'
                    : 'text-[var(--ink-body)] hover:text-[var(--ink-strong)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Page navigation */}
        {pageSize !== 'all' && totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onPageChange(1)}
              disabled={page <= 1}
              aria-label="First page"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-body)] hover:border-[var(--blue)] hover:text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <ChevronsLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
              aria-label="Previous page"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-body)] hover:border-[var(--blue)] hover:text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 text-xs font-semibold text-[var(--ink-heading)] tabular-nums">
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => onPageChange(page + 1)}
              disabled={page >= totalPages}
              aria-label="Next page"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-body)] hover:border-[var(--blue)] hover:text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onPageChange(totalPages)}
              disabled={page >= totalPages}
              aria-label="Last page"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-body)] hover:border-[var(--blue)] hover:text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <ChevronsRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
