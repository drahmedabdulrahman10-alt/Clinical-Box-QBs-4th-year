import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Dice5,
  Eye,
  EyeOff,
  FileText,
  Flag,
  HelpCircle,
  KeyRound,
  LayoutGrid,
  LayoutList,
  Link as LinkIcon,
  MoreHorizontal,
  Printer,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  SquarePen,
  Star,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AnswerConfidence,
  EnrichedQuestion,
  FilterState,
  FontSizeOption,
  PersistedState,
  PinnedMasteredEntry,
  Question,
  WrittenGrade,
} from '../types/qbank.ts';
import {
  countAtomicQuestions,
  evaluateMcqAnswer,
  formatQuestionNum,
  getCaseProgress,
  getEffectiveAnswerKey,
  getNormalizedSubQuestions,
  isGroupedCase,
  isWrittenLikeQuestion,
  normalizeKey,
  subQuestionToLeaf,
} from '../utils/qbankLogic.ts';
import {
  formatValidPage,
  normalizeExamTag,
  normalizeSourceName,
} from '../utils/sourceNormalization.ts';
import { getSubjectTheme } from '../utils/subjectTheme.ts';
import { CaseContextBox } from './CaseContextBox.tsx';
import { countActiveFilters, FoldedFiltersSheet } from './FoldedFiltersSheet.tsx';
import { GroupedCaseCard } from './GroupedCaseCard.tsx';
import { QuestionMedia } from './QuestionMedia.tsx';
import { SubjectIcon } from './SubjectIcon.tsx';
import { WrittenFlashcard } from './WrittenFlashcard.tsx';

interface FocusSessionViewProps {
  questions: (Question | EnrichedQuestion)[];
  initialIndex: number;
  initialSubQuestionId?: string | null;
  sessionTitle?: string;
  subjectCode?: string;
  lectureCode?: string;
  persisted: PersistedState;
  fontSize: FontSizeOption;
  filter?: FilterState;
  showFilterButton?: boolean;
  blindRetryMode?: boolean;
  isReviewQueue?: boolean;
  pinnedMasteredMap?: Record<string, PinnedMasteredEntry>;
  sessionAttempts?: Record<string, { previousPick: string | null }>;
  onChangeIndex: (index: number, q: Question | EnrichedQuestion) => void;
  onChangeActiveSubQuestion?: (subId: string | null) => void;
  onChangeFontSize: (size: FontSizeOption) => void;
  onBack: () => void;
  onSwitchToListMode?: () => void;
  onChangeFilter?: (updater: (prev: FilterState) => FilterState) => void;
  onResetFilters?: () => void;
  onShuffle?: () => void;
  onSelectOption: (questionId: string, optionKey: string, isFreshRetry?: boolean) => void;
  onClearOption: (questionId: string) => void;
  onSelectConfidence: (questionId: string, confidence: AnswerConfidence, isCorrect: boolean | null) => void;
  onGradeWritten: (questionId: string, grade: WrittenGrade) => void;
  onChangeWrittenAnswer: (questionId: string, val: string) => void;
  onToggleSave: (questionId: string) => void;
  onMarkMastered: (questionId: string) => void;
  onUndoMastered?: (questionId: string) => void;
  onChangeNote: (questionId: string, val: string) => void;
  onSetCustomKey: (questionId: string, key: string | null) => void;
  onCopySingle: (q: Question) => void;
  onCopyDirectLink: (q: Question | EnrichedQuestion) => void;
  onCopyReportSnippet: (q: Question | EnrichedQuestion) => void;
  onOpenReportModal: (q: Question | EnrichedQuestion) => void;
  onPrint: () => void;
}

export function FocusSessionView({
  questions,
  initialIndex,
  initialSubQuestionId = null,
  sessionTitle,
  lectureCode,
  persisted,
  fontSize,
  filter,
  showFilterButton = false,
  blindRetryMode = false,
  isReviewQueue = false,
  pinnedMasteredMap = {},
  sessionAttempts = {},
  onChangeIndex,
  onChangeActiveSubQuestion,
  onChangeFontSize,
  onBack,
  onSwitchToListMode,
  onChangeFilter,
  onResetFilters,
  onShuffle,
  onSelectOption,
  onClearOption,
  onSelectConfidence,
  onGradeWritten,
  onChangeWrittenAnswer,
  onToggleSave,
  onMarkMastered,
  onUndoMastered,
  onChangeNote,
  onSetCustomKey,
  onCopySingle,
  onCopyDirectLink,
  onCopyReportSnippet,
  onOpenReportModal,
  onPrint,
}: FocusSessionViewProps) {
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(initialIndex, Math.max(0, questions.length - 1)))
  );
  const [activeSubId, setActiveSubId] = useState<string | null>(initialSubQuestionId);
  const [revealedMap, setRevealedMap] = useState<Record<string, boolean>>({});
  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});
  const [noteOpen, setNoteOpen] = useState(false);
  const [keyEditorOpen, setKeyEditorOpen] = useState(false);
  const [navGridOpen, setNavGridOpen] = useState(false);
  const [fontOpen, setFontOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const safeIndex = Math.max(0, Math.min(index, Math.max(0, questions.length - 1)));
  const current = questions[safeIndex];
  const currentIsGrouped = Boolean(current && isGroupedCase(current));
  const currentSubs = current && currentIsGrouped ? getNormalizedSubQuestions(current) : [];

  useEffect(() => {
    setIndex(Math.max(0, Math.min(initialIndex, Math.max(0, questions.length - 1))));
  }, [initialIndex, questions.length]);

  useEffect(() => {
    if (!current) return;
    if (isGroupedCase(current)) {
      const subs = getNormalizedSubQuestions(current);
      const preferred =
        initialSubQuestionId && subs.some((s) => s.id === initialSubQuestionId)
          ? initialSubQuestionId
          : subs[0]?.id ?? null;
      setActiveSubId(preferred);
      if (preferred && initialSubQuestionId === preferred) {
        const timer = window.setTimeout(() => {
          const el = document.getElementById(`subq-${preferred}`);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
        return () => window.clearTimeout(timer);
      }
    } else {
      setActiveSubId(null);
    }
    setNoteOpen(Boolean((persisted.notes[current.id] || '').trim()));
    setKeyEditorOpen(false);
    setMoreOpen(false);
  }, [current?.id, initialSubQuestionId]);

  const activeSubLeaf: (Question | EnrichedQuestion) | null = (() => {
    if (!current || !currentIsGrouped || currentSubs.length === 0) return null;
    const subIdx = Math.max(
      0,
      currentSubs.findIndex((s) => s.id === activeSubId)
    );
    const sub = currentSubs[subIdx];
    const leaf = subQuestionToLeaf(current, sub, subIdx, currentSubs.length);
    const enrichedParent = current as EnrichedQuestion;
    return {
      ...leaf,
      subjectId: enrichedParent.subjectId || '',
      subjectCode: enrichedParent.subjectCode || '',
      subjectName: enrichedParent.subjectName || '',
      lectureCode: enrichedParent.lectureCode || lectureCode,
      lectureTitle: enrichedParent.lectureTitle,
      lectureFullTitle: enrichedParent.lectureFullTitle,
      divisionTitle: enrichedParent.divisionTitle,
    };
  })();

  const actionTarget = activeSubLeaf || current;

  const goToIndex = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(questions.length - 1, nextIdx));
    setIndex(clamped);
    const target = questions[clamped];
    if (target) onChangeIndex(clamped, target);
    setNavGridOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Keyboard shortcuts: A–I / 1–9 pick option, Space reveal/flip, ArrowLeft/Right prev/next group, S star
  useEffect(() => {
    if (!current || !actionTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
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

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToIndex(safeIndex + 1);
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToIndex(safeIndex - 1);
        return;
      }
      if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        onToggleSave(actionTarget.id);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (isWrittenLikeQuestion(actionTarget)) {
          setFlippedMap((p) => ({ ...p, [actionTarget.id]: !p[actionTarget.id] }));
        } else {
          setRevealedMap((p) => ({ ...p, [actionTarget.id]: !p[actionTarget.id] }));
        }
        return;
      }
      if (
        !isWrittenLikeQuestion(actionTarget) &&
        actionTarget.options.length > 0 &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        const keyLower = e.key.toLowerCase();
        const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
        let optIdx = letters.indexOf(keyLower);
        if (optIdx === -1 && /^[1-9]$/.test(keyLower)) optIdx = Number(keyLower) - 1;
        if (optIdx >= 0 && optIdx < actionTarget.options.length) {
          e.preventDefault();
          const isFresh =
            blindRetryMode &&
            isReviewQueue &&
            !sessionAttempts[actionTarget.id] &&
            !pinnedMasteredMap[actionTarget.id];
          onSelectOption(actionTarget.id, actionTarget.options[optIdx].key, isFresh);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!current || !actionTarget) {
    return (
      <main className="mx-auto max-w-[760px] px-4 py-16 text-center">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-8">
          <div className="text-base font-bold text-[var(--ink-strong)]">No questions available</div>
          <p dir="rtl" className="mt-1 text-sm text-[var(--ink-muted)]">
            ارجع للشاشة اللي فاتت أو امسح الفلاتر عشان تظهر الأسئلة.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 inline-flex h-10 items-center rounded-xl bg-[var(--blue)] px-5 text-xs font-bold text-white cursor-pointer"
          >
            Back
          </button>
        </div>
      </main>
    );
  }

  const enriched = current as EnrichedQuestion;
  const isPinned = Boolean(pinnedMasteredMap[actionTarget.id]);
  const attempt = sessionAttempts[actionTarget.id];
  const isBlindFresh = isReviewQueue && blindRetryMode && !attempt && !isPinned;

  const selectedKey = isBlindFresh ? null : normalizeKey(persisted.answers[actionTarget.id]);
  const customKeyOverride = persisted.customKeys[actionTarget.id] || null;
  const effectiveKey = getEffectiveAnswerKey(actionTarget, persisted.customKeys);
  const isRevealed = Boolean(revealedMap[actionTarget.id]);
  const showFeedback = Boolean(selectedKey) || isRevealed || isPinned;
  const isWrittenTarget = isWrittenLikeQuestion(actionTarget);
  const isCorrect = isWrittenTarget
    ? persisted.writtenGrades[actionTarget.id] === 'got_it'
      ? true
      : persisted.writtenGrades[actionTarget.id] === 'need_review'
        ? false
        : null
    : selectedKey && effectiveKey
      ? selectedKey === effectiveKey
      : null;
  const isWrong = isCorrect === false;
  const isSaved = Boolean(persisted.saved[actionTarget.id]);
  const isInWrong = Boolean(persisted.wrongBank[actionTarget.id]);
  const noteText = persisted.notes[actionTarget.id] || '';
  const currentConfidence = persisted.confidence?.[actionTarget.id];

  const unifiedSource = normalizeSourceName(current.section);
  const normExamTag = normalizeExamTag(current.examTag, unifiedSource);
  const validPage = formatValidPage(current.page);
  const effLecCode = enriched.lectureCode || lectureCode || '';
  const handoutRef = [effLecCode, validPage].filter(Boolean).join(' · ');
  const caseProg = currentIsGrouped ? getCaseProgress(current, persisted) : null;

  const progressPct = questions.length > 0 ? Math.round(((safeIndex + 1) / questions.length) * 100) : 0;
  const activeFilterCount = filter ? countActiveFilters(filter) : 0;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      {/* Compact Session Top Bar matching 06_Solve_Question */}
      <header className="no-print sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-[58px] max-w-[820px] items-center justify-between gap-2 px-3 sm:px-5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--ink-strong)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          {/* Progress Counter (tappable to open navigator grid) */}
          <button
            type="button"
            onClick={() => setNavGridOpen(true)}
            className="flex min-w-[110px] max-w-[180px] flex-col items-center gap-1 rounded-xl px-2 py-1 hover:bg-[var(--bg-subtle)] cursor-pointer"
            title="Open question navigator grid"
          >
            <span className="inline-flex items-center gap-1 text-[13.5px] font-bold leading-none text-[var(--ink-strong)] tabular-nums">
              {safeIndex + 1} / {questions.length}
              <LayoutGrid className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
            </span>
            <span className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <span
                className="block h-full rounded-full bg-[var(--blue)] transition-[width] duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </span>
          </button>

          {/* Right Icon Actions (touch-friendly) */}
          <div className="relative flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setFontOpen((v) => !v)}
              aria-label="Question font size"
              title="Font size"
              className="hidden h-9 min-w-[36px] items-center justify-center rounded-lg px-2 text-xs font-bold text-[var(--ink-heading)] hover:bg-[var(--bg-subtle)] sm:inline-flex cursor-pointer"
            >
              Aa
            </button>

            <button
              type="button"
              onClick={() => onToggleSave(actionTarget.id)}
              aria-label={isSaved ? 'Remove bookmark' : 'Save question'}
              title={currentIsGrouped ? `Save ${formatQuestionNum(actionTarget.num)}` : undefined}
              className={`flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer ${
                isSaved ? 'text-[var(--amber)]' : 'text-[var(--ink-heading)]'
              }`}
            >
              <Star className={`h-[19px] w-[19px] ${isSaved ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                if (currentIsGrouped) {
                  const el = document.getElementById(`subq-${actionTarget.id}`);
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                } else {
                  setNoteOpen((o) => !o);
                }
              }}
              aria-label="Personal note"
              className={`flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer ${
                noteOpen || noteText.trim() ? 'text-[var(--blue)]' : 'text-[var(--ink-heading)]'
              }`}
            >
              <SquarePen className="h-[18px] w-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => onCopyReportSnippet(actionTarget)}
              aria-label="Report error (copies question info and direct link)"
              title="بلّغ عن خطأ (ينسخ بيانات السؤال والرابط المباشر)"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink-heading)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer"
            >
              <Flag className="h-[18px] w-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => {
                setFontOpen(false);
                setMoreOpen((o) => !o);
              }}
              aria-label="More question actions"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink-heading)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <MoreHorizontal className="h-[19px] w-[19px]" />
            </button>

            {fontOpen && (
              <div className="absolute right-10 top-11 z-40 w-44 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-2 shadow-[var(--shadow-lg)]">
                <div className="mb-1.5 px-1 text-[11px] font-bold text-[var(--ink-muted)]">
                  Question Font Size
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['sm', 'md', 'lg'] as FontSizeOption[]).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => {
                        onChangeFontSize(sz);
                        setFontOpen(false);
                      }}
                      className={`h-9 rounded-lg border text-xs font-bold cursor-pointer ${
                        fontSize === sz
                          ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                          : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)]'
                      }`}
                    >
                      {sz.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {moreOpen && (
              <div className="absolute right-0 top-11 z-40 w-56 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-lg)]">
                <div className="mb-1 flex items-center justify-between px-2.5 py-1.5 sm:hidden">
                  <span className="text-[11px] font-bold text-[var(--ink-muted)]">Font Size</span>
                  <div className="flex gap-1">
                    {(['sm', 'md', 'lg'] as FontSizeOption[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onChangeFontSize(sz)}
                        className={`h-7 rounded-md border px-2 text-[11px] font-bold cursor-pointer ${
                          fontSize === sz
                            ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                            : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)]'
                        }`}
                      >
                        {sz.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
                {onSwitchToListMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onSwitchToListMode();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <LayoutList className="h-4 w-4 text-[var(--blue)]" />
                    <span>List Mode</span>
                  </button>
                )}
                {showFilterButton && filter && onChangeFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setFiltersOpen(true);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <SlidersHorizontal className="h-4 w-4 text-[var(--blue)]" />
                      <span>Filters</span>
                    </span>
                    {activeFilterCount > 0 && (
                      <span className="rounded-full bg-[var(--blue)] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onCopyDirectLink(actionTarget);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <LinkIcon className="h-4 w-4 text-[var(--blue)]" />
                  <span>Copy Direct Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onCopySingle(current);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <Copy className="h-4 w-4 text-[var(--blue)]" />
                  <span>{currentIsGrouped ? 'Copy Whole Case' : 'Copy Question'}</span>
                </button>
                {!currentIsGrouped && !isWrittenTarget && current.options.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setKeyEditorOpen((o) => !o);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <KeyRound className="h-4 w-4 text-[var(--blue)]" />
                    <span>{effectiveKey ? 'Override Answer Key' : 'Set Answer Key'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenReportModal(actionTarget);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer"
                >
                  <Flag className="h-4 w-4" />
                  <span>Send Report Form</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onPrint();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <Printer className="h-4 w-4 text-[var(--blue)]" />
                  <span>Print A4 / PDF</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Focused Question Content */}
      <main className="mx-auto w-full max-w-[780px] flex-1 px-4 pb-28 pt-4 sm:px-6 sm:pt-6">
        {sessionTitle && (
          <div className="mb-3 text-[11.5px] font-bold uppercase tracking-[0.5px] text-[var(--ink-muted)]">
            {sessionTitle}
          </div>
        )}

        {currentIsGrouped ? (
          <GroupedCaseCard
            question={current}
            stickyCaseStem={true}
            lectureCode={lectureCode}
            activeSubQuestionId={activeSubId}
            onActivateSubQuestion={(subId) => {
              setActiveSubId(subId);
              onChangeActiveSubQuestion?.(subId);
            }}
            persisted={persisted}
            revealedMap={revealedMap}
            flippedMap={flippedMap}
            onToggleReveal={(id) => setRevealedMap((p) => ({ ...p, [id]: !p[id] }))}
            onToggleFlip={(id) => setFlippedMap((p) => ({ ...p, [id]: !p[id] }))}
            blindRetryMode={blindRetryMode}
            isReviewQueue={isReviewQueue}
            pinnedMasteredMap={pinnedMasteredMap}
            sessionAttempts={sessionAttempts}
            onSelectOption={onSelectOption}
            onClearOption={onClearOption}
            onSelectConfidence={onSelectConfidence}
            onGradeWritten={onGradeWritten}
            onChangeWrittenAnswer={onChangeWrittenAnswer}
            onToggleSave={onToggleSave}
            onMarkMastered={onMarkMastered}
            onUndoMastered={onUndoMastered}
            onChangeNote={onChangeNote}
            onSetCustomKey={onSetCustomKey}
            onCopySingle={onCopySingle}
            onCopyDirectLink={onCopyDirectLink}
            onReportIssue={onCopyReportSnippet}
            onOpenReportModal={onOpenReportModal}
          />
        ) : (
          <>
            {/* Pinned Mastered Banner with Undo */}
            {isPinned && (
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] px-4 py-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--emerald)]">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Mastered — removed from review · تم إتقانه</span>
                </span>
                {onUndoMastered && (
                  <button
                    type="button"
                    onClick={() => onUndoMastered(current.id)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--emerald)]/40 bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--emerald)] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Undo</span>
                  </button>
                )}
              </div>
            )}

            {/* Source, Repeat, Page (never p.0) Pills */}
            <div className="mb-3.5 flex flex-wrap items-center gap-2">
              {enriched.subjectCode && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold"
                  style={{
                    backgroundColor: getSubjectTheme(enriched.subjectId, persisted.theme).soft,
                    color: getSubjectTheme(enriched.subjectId, persisted.theme).color,
                  }}
                >
                  <SubjectIcon subjectIdOrCode={enriched.subjectId} className="h-3.5 w-3.5" />
                  {enriched.subjectCode}
                  {enriched.lectureCode ? ` · ${enriched.lectureCode}` : ''}
                </span>
              )}
              {current.parentCaseId && (
                <span className="inline-flex items-center rounded-full bg-[var(--navy)] px-2.5 py-1 text-[11.5px] font-bold text-white">
                  Case {formatQuestionNum(current.parentCaseNum)}
                  {current.subQuestionLabel ? ` · ${current.subQuestionLabel}` : ''}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--blue-soft)] px-3 py-1 text-[12px] font-bold text-[var(--blue)]">
                <FileText className="h-3.5 w-3.5" />
                {unifiedSource}
              </span>
              {normExamTag && (
                <span className="inline-flex items-center rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[11.5px] font-bold text-[var(--ink-heading)]">
                  {normExamTag}
                </span>
              )}
              {current.repeated && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--amber-soft)] px-3 py-1 text-[12px] font-bold text-[#B45309] dark:text-[var(--amber)]">
                  <Repeat className="h-3.5 w-3.5" />
                  {current.repeatCount > 1 ? `Repeated ×${current.repeatCount}` : 'Repeated'}
                </span>
              )}
              {validPage && (
                <span className="inline-flex items-center rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--ink-muted)] tabular-nums">
                  {validPage}
                </span>
              )}
              {customKeyOverride && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--emerald-soft)] px-2.5 py-1 text-[11.5px] font-bold text-[var(--emerald)]">
                  <KeyRound className="h-3 w-3" />
                  Custom Key: {customKeyOverride.toUpperCase()}
                </span>
              )}
            </div>

            {/* Custom Answer Key Override Bar */}
            {keyEditorOpen && !isWrittenTarget && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--blue)]/35 bg-[var(--blue-soft)] px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-[var(--ink-strong)]">Override Answer Key:</span>
                  {current.options.map((opt, optIdx) => {
                    const norm = normalizeKey(opt.key);
                    const selected = effectiveKey === norm;
                    return (
                      <button
                        key={`${opt.key}-${optIdx}`}
                        type="button"
                        onClick={() => {
                          if (norm) onSetCustomKey(current.id, norm);
                          setKeyEditorOpen(false);
                        }}
                        className={`h-8 min-w-[32px] rounded-lg border px-2 text-xs font-bold uppercase cursor-pointer ${
                          selected
                            ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                            : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-heading)]'
                        }`}
                      >
                        {opt.key}
                      </button>
                    );
                  })}
                </div>
                {customKeyOverride && (
                  <button
                    type="button"
                    onClick={() => {
                      onSetCustomKey(current.id, null);
                      setKeyEditorOpen(false);
                    }}
                    className="text-xs font-bold text-[var(--crimson)] underline cursor-pointer"
                  >
                    Restore Default
                  </button>
                )}
              </div>
            )}

            {/* Written / Legacy Case Question -> 3D Flip Flashcard */}
            {isWrittenTarget ? (
              <div className="space-y-4">
                <WrittenFlashcard
                  question={current}
                  isFocused={true}
                  onFocus={() => {}}
                  isFlipped={Boolean(flippedMap[current.id])}
                  onToggleFlip={(id) => setFlippedMap((p) => ({ ...p, [id]: !p[id] }))}
                  grade={persisted.writtenGrades[current.id] || null}
                  userModelAnswer={persisted.writtenAnswers[current.id] || ''}
                  isSaved={isSaved}
                  isInWrongBank={isInWrong}
                  isPinnedMastered={isPinned}
                  missedCount={persisted.wrongMeta?.[current.id]?.count ?? 0}
                  note={noteText}
                  onGrade={onGradeWritten}
                  onChangeModelAnswer={onChangeWrittenAnswer}
                  onToggleSave={onToggleSave}
                  onMarkMastered={onMarkMastered}
                  onUndoMastered={onUndoMastered}
                  onChangeNote={onChangeNote}
                  onCopySingle={onCopySingle}
                  onReportIssue={onCopyReportSnippet}
                  deckMode={true}
                />
              </div>
            ) : (
              <div className="space-y-4">
                {/* Collapsible Case Context Box (with parent image/table) */}
                {current.context && (
                  <CaseContextBox
                    title={current.subsection || 'Case Scenario / Shared Context'}
                    partBadge={
                      current.subQuestionLabel
                        ? current.subQuestionTotal
                          ? `Part ${current.subQuestionLabel} · ${(current.subQuestionIndex ?? 0) + 1} of ${current.subQuestionTotal}`
                          : `Part ${current.subQuestionLabel}`
                        : null
                    }
                    context={current.context}
                    contextImage={current.contextImage}
                    contextTable={current.contextTable}
                    prominent={true}
                  />
                )}

                {/* Question Stem */}
                <h1 dir="auto" className="q-stem-text whitespace-pre-line font-bold text-[var(--ink-strong)]">
                  <span className="mr-2 text-[var(--ink-muted)] font-semibold tabular-nums">
                    {formatQuestionNum(current.num)}.
                  </span>
                  {current.stem}
                </h1>

                {/* Clinical Media (Image + Table) */}
                <QuestionMedia
                  questionLabel={formatQuestionNum(current.num)}
                  image={current.image}
                  table={current.table}
                />

                {/* Options */}
                {current.incomplete && current.options.length === 0 ? (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--amber)]/40 bg-[var(--amber-soft)] p-4 text-xs font-medium text-[#92400E] dark:text-[var(--amber)]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Incomplete in source file — options were not included in the original exam booklet.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2.5" role="group" aria-label="Answer options">
                    {current.options.map((opt, idx) => {
                      const normOpt = normalizeKey(opt.key);
                      const isPicked = Boolean(selectedKey && normOpt === selectedKey);
                      const isKeyOpt = Boolean(effectiveKey && normOpt === effectiveKey);

                      let wrapperStyle =
                        'border-[var(--border)] bg-[var(--bg-surface)] hover:border-[var(--blue)]';
                      let letterStyle =
                        'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-heading)]';

                      if (showFeedback) {
                        if (isKeyOpt) {
                          wrapperStyle = 'border-[var(--emerald)] bg-[var(--emerald-soft)]';
                          letterStyle = 'border-[var(--emerald)] bg-[var(--bg-surface)] text-[var(--emerald)]';
                        } else if (isPicked && effectiveKey && !isKeyOpt) {
                          wrapperStyle = 'border-[var(--crimson)] bg-[var(--crimson-soft)]';
                          letterStyle = 'border-[var(--crimson)] bg-[var(--bg-surface)] text-[var(--crimson)]';
                        } else if (isPicked && !effectiveKey) {
                          wrapperStyle = 'border-[var(--blue)] bg-[var(--blue-soft)]';
                          letterStyle = 'border-[var(--blue)] bg-[var(--blue)] text-white';
                        }
                      }

                      return (
                        <button
                          key={`${opt.key}-${idx}`}
                          type="button"
                          onClick={() => onSelectOption(current.id, opt.key, isBlindFresh)}
                          className={`flex min-h-[54px] w-full items-center gap-3.5 rounded-2xl border-[1.5px] px-4 py-3 text-left transition-all cursor-pointer ${wrapperStyle}`}
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[13px] font-bold uppercase ${letterStyle}`}
                          >
                            {opt.key}
                          </span>
                          <span dir="auto" className="q-option-text flex-1 font-medium text-[var(--ink-strong)]">
                            {opt.text}
                          </span>
                          {showFeedback && isKeyOpt && (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--emerald)]" aria-label="Correct option" />
                          )}
                          {showFeedback && isPicked && effectiveKey && !isKeyOpt && (
                            <XCircle className="h-5 w-5 shrink-0 text-[var(--crimson)]" aria-label="Incorrect option" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Post-Answer Strip + Short Explanation (NO invented text!) + Confidence Selector */}
                {showFeedback && (
                  <div className="space-y-3 pt-1">
                    {/* Status Bar matching 06_Solve_Question */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--shadow-sm)]">
                      <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                        {isWrong ? (
                          <>
                            <span className="h-2.5 w-2.5 rounded-full bg-[var(--crimson)]" />
                            <span className="text-[var(--ink-strong)]">
                              {isInWrong ? 'Added to Wrong Bank' : 'Incorrect'}
                            </span>
                          </>
                        ) : isCorrect ? (
                          <>
                            <span className="h-2.5 w-2.5 rounded-full bg-[var(--emerald)]" />
                            <span className="text-[var(--emerald)]">Correct Answer</span>
                          </>
                        ) : (
                          <span className="text-[var(--blue)]">
                            {effectiveKey
                              ? `Correct Answer: ${effectiveKey.toUpperCase()}`
                              : 'No stored answer key — tap Set Key'}
                          </span>
                        )}

                        {isInWrong && (
                          <button
                            type="button"
                            onClick={() => onMarkMastered(current.id)}
                            className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--emerald)] bg-[var(--emerald-soft)] px-2.5 text-[11.5px] font-bold text-[var(--emerald)] cursor-pointer"
                          >
                            <Check className="h-3 w-3" />
                            <span>أتقنته</span>
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setNoteOpen((o) => !o)}
                        className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-bold text-[var(--ink-heading)] hover:border-[var(--blue)] cursor-pointer"
                      >
                        + Note
                      </button>
                    </div>

                    {/* Short Explanation ONLY if present in JSON data */}
                    {current.explanation && current.explanation.trim() ? (
                      <div className="rounded-2xl border border-[var(--blue)]/30 border-r-4 border-r-[var(--blue)] bg-[var(--blue-soft)] p-4 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span dir="rtl" className="text-[13px] font-bold text-[var(--blue)]">
                            ليه دي الإجابة؟
                          </span>
                          {handoutRef && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-heading)]">
                              <BookOpen className="h-3 w-3 text-[var(--blue)]" />
                              {handoutRef}
                            </span>
                          )}
                        </div>
                        <p dir="auto" className="whitespace-pre-line text-[13.5px] leading-relaxed text-[var(--ink-strong)]">
                          {current.explanation}
                        </p>
                      </div>
                    ) : (
                      effectiveKey && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-heading)]">
                          <span>
                            Correct Answer:{' '}
                            <strong className="text-[var(--emerald)]">{effectiveKey.toUpperCase()}</strong>
                          </span>
                          {handoutRef && (
                            <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                              <BookOpen className="h-3.5 w-3.5" />
                              {handoutRef}
                            </span>
                          )}
                        </div>
                      )
                    )}

                    {/* Confidence Selector (feeds Daily Smart Review!) */}
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-sm)]">
                      <div dir="rtl" className="mb-2 flex items-center justify-between text-[12px] font-bold text-[var(--ink-heading)]">
                        <span>درجة ثقتك في الإجابة؟</span>
                        {currentConfidence && (
                          <span className="text-[var(--emerald)]">
                            {isWrong
                              ? 'مجدول للمراجعة بكرة ✓'
                              : currentConfidence === 'sure'
                                ? 'بعد أسبوع ثم شهر ✓'
                                : currentConfidence === 'hesitant'
                                  ? 'بعد 3 أيام ✓'
                                  : 'مجدول بكرة ✓'}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          {
                            id: 'sure' as AnswerConfidence,
                            label: 'متأكد',
                            sub: isWrong ? 'بكرة (غلط)' : 'أسبوع ← شهر',
                            Icon: CheckCircle2,
                            activeClass: 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald)]',
                          },
                          {
                            id: 'hesitant' as AnswerConfidence,
                            label: 'متردد',
                            sub: isWrong ? 'بكرة (غلط)' : 'بعد 3 أيام',
                            Icon: HelpCircle,
                            activeClass: 'border-[var(--amber)] bg-[var(--amber-soft)] text-[#B45309] dark:text-[var(--amber)]',
                          },
                          {
                            id: 'guessed' as AnswerConfidence,
                            label: 'خمّنت',
                            sub: 'بكرة',
                            Icon: Dice5,
                            activeClass: 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson)]',
                          },
                        ].map(({ id, label, sub, Icon, activeClass }) => {
                          const active = currentConfidence === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => onSelectConfidence(current.id, id, isCorrect)}
                              className={`flex min-h-[52px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 transition-colors cursor-pointer ${
                                active
                                  ? activeClass
                                  : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)]'
                              }`}
                            >
                              <span className="inline-flex items-center gap-1 text-[12.5px] font-bold">
                                <Icon className="h-3.5 w-3.5" />
                                <span dir="rtl">{label}</span>
                              </span>
                              <span dir="rtl" className="text-[10.5px] font-medium opacity-80">
                                {sub}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Personal Note Editor */}
            {noteOpen && !isWrittenTarget && (
              <div className="no-print mt-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5">
                <label
                  htmlFor={`focus-note-${current.id}`}
                  className="mb-1.5 block text-[11.5px] font-bold text-[var(--ink-heading)]"
                >
                  Personal Note / ملاحظتي الشخصية (saved locally)
                </label>
                <textarea
                  id={`focus-note-${current.id}`}
                  dir="auto"
                  value={noteText}
                  onChange={(e) => onChangeNote(current.id, e.target.value)}
                  placeholder="Write a pearl, mnemonic, or textbook note..."
                  className="min-h-[78px] w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] p-3 text-[13px] text-[var(--ink-strong)] focus:border-[var(--blue)] focus:outline-none"
                />
              </div>
            )}
          </>
        )}
      </main>

      {/* Fixed Bottom Controls matching 06_Solve_Question */}
      <footer
        className="no-print fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="mx-auto flex h-[68px] max-w-[780px] items-center justify-between gap-3 px-4">
          <button
            type="button"
            disabled={safeIndex <= 0}
            onClick={() => goToIndex(safeIndex - 1)}
            className="inline-flex h-11 min-w-[92px] items-center justify-center gap-1 rounded-2xl px-3 text-[14px] font-bold text-[var(--ink-strong)] hover:bg-[var(--bg-subtle)] disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Prev</span>
          </button>

          {currentIsGrouped && caseProg ? (
            <button
              type="button"
              onClick={() => {
                const nextUnanswered = currentSubs.find((s) =>
                  s.type === 'written'
                    ? !persisted.writtenGrades[s.id]
                    : !normalizeKey(persisted.answers[s.id])
                );
                if (nextUnanswered) {
                  setActiveSubId(nextUnanswered.id);
                  onChangeActiveSubQuestion?.(nextUnanswered.id);
                  const el = document.getElementById(`subq-${nextUnanswered.id}`);
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                } else {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              dir="rtl"
              className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-[13px] font-bold text-[var(--ink-strong)] shadow-[var(--shadow-sm)] tabular-nums hover:border-[var(--blue)] cursor-pointer"
            >
              <span>
                {caseProg.solved} من {caseProg.total} اتحلوا
              </span>
            </button>
          ) : isWrittenTarget ? (
            <button
              type="button"
              onClick={() => setFlippedMap((p) => ({ ...p, [current.id]: !p[current.id] }))}
              className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 text-[13.5px] font-bold text-[var(--ink-strong)] shadow-[var(--shadow-sm)] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Flip</span>
            </button>
          ) : selectedKey ? (
            <button
              type="button"
              onClick={() => onClearOption(current.id)}
              className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 text-[13.5px] font-bold text-[var(--ink-strong)] shadow-[var(--shadow-sm)] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Retry</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setRevealedMap((p) => ({ ...p, [current.id]: !p[current.id] }))}
              className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 text-[13.5px] font-bold text-[var(--ink-strong)] shadow-[var(--shadow-sm)] cursor-pointer"
            >
              {isRevealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              <span>{isRevealed ? 'Hide' : 'Key'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={safeIndex >= questions.length - 1}
            onClick={() => goToIndex(safeIndex + 1)}
            className="inline-flex h-11 min-w-[104px] items-center justify-center gap-1 rounded-2xl bg-[var(--blue)] px-4 text-[14px] font-bold text-white shadow-[var(--shadow-sm)] hover:bg-[var(--blue-hover)] disabled:opacity-40 cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </footer>

      {/* Question Navigator Grid Modal */}
      {navGridOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Question navigator"
          className="no-print fixed inset-0 z-[95] flex items-end justify-center bg-[#092A4E]/55 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setNavGridOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[520px] max-h-[82vh] overflow-y-auto rounded-t-[24px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-lg)] sm:rounded-[22px]"
          >
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[var(--ink-strong)]">
                Jump to Question ({questions.length})
              </h2>
              <button
                type="button"
                onClick={() => setNavGridOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] cursor-pointer"
                aria-label="Close navigator"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
              {questions.map((q, i) => {
                const isCurr = i === safeIndex;
                const grouped = isGroupedCase(q);
                if (grouped) {
                  const cp = getCaseProgress(q, persisted);
                  let cls = 'border-[var(--blue)]/35 bg-[var(--bg-canvas)] text-[var(--ink-strong)]';
                  if (isCurr) cls = 'border-[var(--blue)] bg-[var(--blue)] text-white';
                  else if (cp.wrong > 0) cls = 'border-transparent bg-[var(--crimson-soft)] text-[var(--crimson)]';
                  else if (cp.total > 0 && cp.solved === cp.total) cls = 'border-transparent bg-[var(--emerald-soft)] text-[var(--emerald)]';
                  else if (cp.solved > 0) cls = 'border-transparent bg-[var(--blue-soft)] text-[var(--blue)]';
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => goToIndex(i)}
                      title={`Case ${formatQuestionNum(q.num)} (${cp.solved}/${cp.total})`}
                      className={`flex h-10 flex-col items-center justify-center rounded-xl border text-[11px] font-bold leading-tight tabular-nums cursor-pointer ${cls}`}
                    >
                      <span>{i + 1}</span>
                      <span className="text-[9px] opacity-85">
                        {cp.solved}/{cp.total}
                      </span>
                    </button>
                  );
                }

                const wrong = Boolean(persisted.wrongBank[q.id]);
                const solved = Boolean(persisted.answers[q.id] || persisted.writtenGrades[q.id]);
                let cls = 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-body)]';
                if (isCurr) cls = 'border-[var(--blue)] bg-[var(--blue)] text-white';
                else if (wrong) cls = 'border-transparent bg-[var(--crimson-soft)] text-[var(--crimson)]';
                else if (solved) cls = 'border-transparent bg-[var(--emerald-soft)] text-[var(--emerald)]';
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => goToIndex(i)}
                    className={`flex h-10 items-center justify-center rounded-xl border text-xs font-bold tabular-nums cursor-pointer ${cls}`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Folded Filters Sheet */}
      {filter && onChangeFilter && onResetFilters && (
        <FoldedFiltersSheet
          isOpen={filtersOpen}
          filter={filter}
          questionsForSources={questions}
          matchingCount={countAtomicQuestions(questions)}
          onClose={() => setFiltersOpen(false)}
          onChangeFilter={onChangeFilter}
          onShuffle={onShuffle || (() => {})}
          onResetAll={onResetFilters}
        />
      )}
    </div>
  );
}
