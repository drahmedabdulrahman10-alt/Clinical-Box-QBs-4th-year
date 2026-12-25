import { useState } from 'react';
import { ChevronDown, ChevronUp, FileText } from 'lucide-react';
import { QuestionMedia } from './QuestionMedia.tsx';

interface CaseContextBoxProps {
  title?: string;
  partBadge?: string | null;
  context: string;
  contextImage?: string | null;
  contextTable?: string[][] | null;
  defaultCollapsed?: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  className?: string;
  prominent?: boolean;
}

/**
 * Reusable collapsible clinical case context box shown whenever a sub-question
 * or context-bearing question appears standalone (Review Hub, Wrong Bank, Saved,
 * Flashcards, QuestionCard, Focus Mode, or Exam Mode).
 * Always keeps parent case stem, image, and table accessible in one tap.
 */
export function CaseContextBox({
  title = 'Case Scenario / Shared Context',
  partBadge,
  context,
  contextImage,
  contextTable,
  defaultCollapsed = false,
  collapsed,
  onToggleCollapse,
  className = '',
  prominent = false,
}: CaseContextBoxProps) {
  const [internalCollapsed, setInternalCollapsed] = useState(defaultCollapsed);
  const isControlled = typeof collapsed === 'boolean';
  const isCollapsed = isControlled ? collapsed : internalCollapsed;

  const handleToggle = () => {
    if (onToggleCollapse) onToggleCollapse();
    if (!isControlled) setInternalCollapsed((c) => !c);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`rounded-[14px] border border-[var(--border)] border-l-[4px] border-l-[var(--blue)] bg-[var(--bg-canvas)] px-3.5 py-2.5 ${
        prominent ? 'shadow-[var(--shadow-sm)] bg-[var(--bg-surface)] px-4 py-3' : ''
      } ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[12px] font-bold text-[var(--blue)]">
          <FileText className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{title}</span>
          {partBadge && (
            <span className="rounded-md bg-[var(--blue-soft)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--blue)] tabular-nums">
              {partBadge}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={!isCollapsed}
          className="no-print inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
        >
          <span dir="rtl">{isCollapsed ? 'عرض الحالة' : 'طي الحالة'}</span>
          {isCollapsed ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {isCollapsed ? (
        <p
          dir="auto"
          className="mt-1.5 truncate text-[12.5px] text-[var(--ink-muted)]"
        >
          {context}
        </p>
      ) : (
        <div className="mt-2 space-y-2.5">
          <p
            dir="auto"
            className="q-option-text whitespace-pre-line text-[var(--ink-heading)]"
          >
            {context}
          </p>
          {(contextImage || contextTable) && (
            <QuestionMedia
              questionLabel={title}
              image={contextImage}
              table={contextTable}
            />
          )}
        </div>
      )}
    </div>
  );
}
