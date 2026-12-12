import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  LayoutList,
  RotateCw,
  Shuffle,
} from 'lucide-react';
import type { EnrichedQuestion, PersistedState, Question, WrittenGrade } from '../types/qbank.ts';
import { WrittenFlashcard } from './WrittenFlashcard.tsx';

interface FlashcardDeckViewProps {
  questions: (Question | EnrichedQuestion)[];
  showSubjectBadge?: boolean;
  persisted: PersistedState;
  flippedMap: Record<string, boolean>;
  pinnedMasteredIds?: ReadonlySet<string>;
  onToggleFlip: (questionId: string) => void;
  onGrade: (questionId: string, grade: WrittenGrade) => void;
  onChangeModelAnswer: (questionId: string, value: string) => void;
  onToggleSave: (questionId: string) => void;
  onMarkMastered: (questionId: string) => void;
  onUndoMastered?: (questionId: string) => void;
  onChangeNote: (questionId: string, value: string) => void;
  onCopySingle: (question: Question) => void;
  onReportIssue?: (question: Question) => void;
  onShuffle: () => void;
  onExitDeckView: () => void;
}

export function FlashcardDeckView({
  questions,
  showSubjectBadge = false,
  persisted,
  flippedMap,
  pinnedMasteredIds,
  onToggleFlip,
  onGrade,
  onChangeModelAnswer,
  onToggleSave,
  onMarkMastered,
  onUndoMastered,
  onChangeNote,
  onCopySingle,
  onReportIssue,
  onShuffle,
  onExitDeckView,
}: FlashcardDeckViewProps) {
  const [index, setIndex] = useState(0);

  const safeIndex = Math.max(0, Math.min(index, Math.max(0, questions.length - 1)));
  const current = questions[safeIndex];

  useEffect(() => {
    if (index >= questions.length && questions.length > 0) {
      setIndex(questions.length - 1);
    }
  }, [index, questions.length]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!current) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIndex((i) => Math.min(questions.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.code === 'Space') {
        e.preventDefault();
        onToggleFlip(current.id);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [current, questions.length, onToggleFlip]);

  if (!current) {
    return (
      <div className="rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-10 text-center">
        <div className="text-base font-bold text-[var(--ink-strong)]">No written flashcards match these filters</div>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Try clearing filters or switching back to list view.
        </p>
      </div>
    );
  }

  const masteredCount = questions.filter((q) => persisted.writtenGrades[q.id] === 'got_it').length;
  const reviewCount = questions.filter((q) => persisted.writtenGrades[q.id] === 'need_review').length;
  const pct = Math.round(((safeIndex + 1) / questions.length) * 100);

  return (
    <div className="space-y-4">
      {/* Deck Header */}
      <div className="no-print rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.5px] text-[var(--emerald)]">
              Interactive Flashcard Deck
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-3 text-sm font-bold text-[var(--ink-strong)] tabular-nums">
              <span>
                Card {safeIndex + 1} of {questions.length}
              </span>
              <span className="text-xs font-semibold text-[var(--emerald)]">
                {masteredCount} أتقنته
              </span>
              <span className="text-xs font-semibold text-[var(--crimson)]">
                {reviewCount} محتاج مراجعة
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onShuffle}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Shuffle
            </button>
            <button
              type="button"
              onClick={onExitDeckView}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
            >
              <LayoutList className="h-3.5 w-3.5" />
              List View
            </button>
          </div>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          <div
            className="h-full rounded-full bg-[var(--emerald)] transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Active 3D Flashcard */}
      <WrittenFlashcard
        question={current}
        displayIndex={safeIndex + 1}
        showSubjectBadge={showSubjectBadge}
        isFocused={true}
        onFocus={() => {}}
        isFlipped={Boolean(flippedMap[current.id])}
        onToggleFlip={onToggleFlip}
        grade={persisted.writtenGrades[current.id] || null}
        userModelAnswer={persisted.writtenAnswers[current.id] || ''}
        isSaved={Boolean(persisted.saved[current.id])}
        isInWrongBank={Boolean(persisted.wrongBank[current.id])}
        isPinnedMastered={Boolean(pinnedMasteredIds?.has(current.id))}
        missedCount={persisted.wrongMeta?.[current.id]?.count ?? 0}
        note={persisted.notes[current.id] || ''}
        onGrade={(qId, g) => {
          onGrade(qId, g);
        }}
        onChangeModelAnswer={onChangeModelAnswer}
        onToggleSave={onToggleSave}
        onMarkMastered={onMarkMastered}
        onUndoMastered={onUndoMastered}
        onChangeNote={onChangeNote}
        onCopySingle={onCopySingle}
        onReportIssue={onReportIssue}
        deckMode={true}
      />

      {/* Deck Controls */}
      <div className="no-print mx-auto flex max-w-[760px] items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          disabled={safeIndex <= 0}
          className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" />
          Prev Card
        </button>

        <button
          type="button"
          onClick={() => onToggleFlip(current.id)}
          className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[var(--blue)] px-5 text-xs font-semibold text-white transition-colors hover:bg-[var(--blue-hover)] cursor-pointer"
        >
          <RotateCw className="h-4 w-4" />
          <span>Flip (Space)</span>
        </button>

        <button
          type="button"
          onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
          disabled={safeIndex >= questions.length - 1}
          className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
        >
          Next Card
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
