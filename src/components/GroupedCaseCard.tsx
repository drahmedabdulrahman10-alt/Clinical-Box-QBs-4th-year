import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Dice5,
  Eye,
  EyeOff,
  FileText,
  Flag,
  HelpCircle,
  KeyRound,
  Link as LinkIcon,
  Repeat,
  RotateCcw,
  Star,
  StickyNote,
  XCircle,
} from 'lucide-react';
import type {
  AnswerConfidence,
  EnrichedQuestion,
  PersistedState,
  PinnedMasteredEntry,
  Question,
  WrittenGrade,
} from '../types/qbank.ts';
import {
  getCaseProgress,
  getNormalizedSubQuestions,
  subQuestionToLeaf,
} from '../utils/caseUtils.ts';
import {
  formatQuestionNum,
  getEffectiveAnswerKey,
  normalizeKey,
} from '../utils/qbankLogic.ts';
import {
  formatValidPage,
  normalizeExamTag,
  normalizeSourceName,
} from '../utils/sourceNormalization.ts';
import { QuestionMedia } from './QuestionMedia.tsx';
import { WrittenFlashcard } from './WrittenFlashcard.tsx';

interface GroupedCaseCardProps {
  question: Question | EnrichedQuestion;
  displayIndex?: number;
  showSubjectBadge?: boolean;
  stickyCaseStem?: boolean;
  lectureCode?: string;
  activeSubQuestionId?: string | null;
  onActivateSubQuestion?: (subId: string) => void;
  persisted: PersistedState;
  revealedMap: Record<string, boolean>;
  flippedMap: Record<string, boolean>;
  onToggleReveal: (subId: string) => void;
  onToggleFlip: (subId: string) => void;
  blindRetryMode?: boolean;
  isReviewQueue?: boolean;
  pinnedMasteredMap?: Record<string, PinnedMasteredEntry>;
  sessionAttempts?: Record<string, { previousPick: string | null }>;
  onSelectOption: (questionId: string, optionKey: string, isFreshRetry?: boolean) => void;
  onClearOption?: (questionId: string) => void;
  onSelectConfidence?: (questionId: string, confidence: AnswerConfidence, isCorrect: boolean | null) => void;
  onGradeWritten: (questionId: string, grade: WrittenGrade) => void;
  onChangeWrittenAnswer: (questionId: string, value: string) => void;
  onToggleSave: (questionId: string) => void;
  onMarkMastered: (questionId: string) => void;
  onUndoMastered?: (questionId: string) => void;
  onChangeNote: (questionId: string, value: string) => void;
  onSetCustomKey: (questionId: string, key: string | null) => void;
  onCopySingle: (question: Question) => void;
  onCopyDirectLink?: (question: Question | EnrichedQuestion) => void;
  onReportIssue?: (question: Question | EnrichedQuestion) => void;
  onOpenReportModal?: (question: Question | EnrichedQuestion) => void;
}

export function GroupedCaseCard({
  question,
  displayIndex,
  showSubjectBadge = false,
  stickyCaseStem = false,
  lectureCode,
  activeSubQuestionId,
  onActivateSubQuestion,
  persisted,
  revealedMap,
  flippedMap,
  onToggleReveal,
  onToggleFlip,
  blindRetryMode = false,
  isReviewQueue = false,
  pinnedMasteredMap = {},
  sessionAttempts = {},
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
  onReportIssue,
  onOpenReportModal,
}: GroupedCaseCardProps) {
  const [stemCollapsed, setStemCollapsed] = useState(false);
  const [noteOpenMap, setNoteOpenMap] = useState<Record<string, boolean>>({});
  const [keyEditorOpenMap, setKeyEditorOpenMap] = useState<Record<string, boolean>>({});
  const stickyStemRef = useRef<HTMLDivElement | null>(null);
  const [stickyOffsetPx, setStickyOffsetPx] = useState(280);

  const subs = getNormalizedSubQuestions(question);
  const enriched = question as EnrichedQuestion;
  const displayNum = formatQuestionNum(question.num);
  const progress = getCaseProgress(question, persisted);
  const progressPct = progress.total > 0 ? Math.round((progress.solved / progress.total) * 100) : 0;

  const unifiedSource = normalizeSourceName(question.section);
  const rawParentTag = question.displaySource || question.examTag || null;
  const normParentTag = normalizeExamTag(rawParentTag, unifiedSource);
  const validPage = formatValidPage(question.page);
  const effLecCode = enriched.lectureCode || lectureCode || '';
  const handoutRef = [effLecCode, validPage].filter(Boolean).join(' · ');

  // Keep stem expanded when switching to a different case
  useEffect(() => {
    setStemCollapsed(false);
  }, [question.id]);

  // Measure actual sticky stem height (expanded, collapsed, desktop, mobile) so deep-links and jumps clear it cleanly
  useEffect(() => {
    if (!stickyCaseStem) return;
    const node = stickyStemRef.current;
    if (!node) return;
    const update = () => {
      const h = Math.ceil(node.getBoundingClientRect().height);
      if (h > 0) setStickyOffsetPx(58 + h + 16);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [stickyCaseStem, question.id, stemCollapsed]);

  const scrollToSubQuestion = (subId: string) => {
    onActivateSubQuestion?.(subId);
    const el = document.getElementById(`subq-${subId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <article
      id={`qcard-${question.id}`}
      className="print-card space-y-4"
      aria-label={`Clinical Case ${displayNum}`}
    >
      {/* Sticky & Collapsible Parent Case Stem Card */}
      <div
        ref={stickyStemRef}
        className={`rounded-[18px] border border-[var(--border)] border-t-[4px] border-t-[var(--blue)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)] ${
          stickyCaseStem ? 'sticky top-[58px] z-20 backdrop-blur-md bg-[var(--bg-surface)]/98' : ''
        }`}
      >
        <div className="p-4 sm:p-5">
          {/* Header Row: Case Title + Metadata + Progress + Collapse Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {displayIndex !== undefined && (
                <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--bg-subtle)] px-2 text-[11px] font-bold text-[var(--ink-heading)] tabular-nums">
                  #{displayIndex}
                </span>
              )}
              <span className="inline-flex h-[22px] items-center gap-1 rounded-[6px] bg-[var(--navy)] px-2 text-[11px] font-bold text-white">
                <FileText className="h-3 w-3" />
                Clinical Case · {displayNum}
              </span>
              {showSubjectBadge && enriched.subjectCode && (
                <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--blue)] px-2 text-[11px] font-bold text-white">
                  {enriched.subjectCode}
                  {enriched.lectureCode ? ` · ${enriched.lectureCode}` : ''}
                </span>
              )}
              <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--blue-soft)] px-2 text-[11px] font-bold text-[var(--blue)]">
                {unifiedSource}
              </span>
              {rawParentTag && (normParentTag || rawParentTag.toUpperCase() === 'GD') && (
                <span className="inline-flex h-[22px] items-center rounded-[6px] border border-[var(--navy)]/20 bg-[var(--navy)]/10 px-2 text-[11px] font-bold text-[var(--ink-strong)] dark:border-[var(--blue)]/35 dark:bg-[var(--blue-soft)] dark:text-[var(--blue)]">
                  {normParentTag || rawParentTag}
                </span>
              )}
              {question.repeated && (
                <span className="inline-flex h-[22px] items-center gap-1 rounded-[6px] bg-[var(--amber-soft)] px-2 text-[11px] font-bold text-[#B45309] dark:text-[var(--amber)]">
                  <Repeat className="h-3 w-3" />
                  {question.repeatCount > 1 ? `Repeated ×${question.repeatCount}` : 'Repeated'}
                </span>
              )}
              {validPage && (
                <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--bg-subtle)] px-2 text-[11px] font-semibold text-[var(--ink-muted)] tabular-nums">
                  {validPage}
                </span>
              )}
            </div>

            <div className="no-print flex flex-wrap items-center gap-1.5">
              {/* Arabic Case Progress Counter */}
              <span
                dir="rtl"
                className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-bold tabular-nums ${
                  progress.solved === progress.total && progress.total > 0 && progress.wrong === 0
                    ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                    : progress.wrong > 0
                      ? 'bg-[var(--crimson-soft)] text-[var(--crimson)]'
                      : 'bg-[var(--blue-soft)] text-[var(--blue)]'
                }`}
              >
                <span>
                  {progress.solved} من {progress.total} اتحلوا
                </span>
              </span>

              <button
                type="button"
                onClick={() => onCopySingle(question)}
                aria-label={`Copy full case ${displayNum}`}
                title="Copy full case"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setStemCollapsed((c) => !c)}
                aria-expanded={!stemCollapsed}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-[11.5px] font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
              >
                <span dir="rtl">{stemCollapsed ? 'عرض الحالة' : 'طي الحالة'}</span>
                {stemCollapsed ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Source Tags */}
          {!stemCollapsed && question.sourceTags && question.sourceTags.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {question.sourceTags.map((tag, i) => (
                <span
                  key={`${tag}-${i}`}
                  className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ink-muted)]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {/* Mini Progress Bar */}
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{
                width: `${progressPct}%`,
                backgroundColor:
                  progress.solved === progress.total && progress.total > 0 && progress.wrong === 0
                    ? 'var(--emerald)'
                    : 'var(--blue)',
              }}
            />
          </div>

          {/* Stem Body (scrollable inside sticky card so mobile always keeps sub-questions reachable) */}
          {stemCollapsed ? (
            <p
              dir="auto"
              onClick={() => setStemCollapsed(false)}
              className="mt-2 truncate text-[13px] font-medium text-[var(--ink-muted)] cursor-pointer"
              title="Click to expand case stem"
            >
              {question.stem}
            </p>
          ) : (
            <div
              className={`mt-3 space-y-3 ${
                stickyCaseStem ? 'max-h-[30vh] overflow-y-auto cb-scroll pr-1 sm:max-h-[38vh]' : ''
              }`}
            >
              <h2
                dir="auto"
                className="q-stem-text whitespace-pre-line font-semibold text-[var(--ink-strong)]"
              >
                {question.stem}
              </h2>
              <QuestionMedia
                questionLabel={`Case ${displayNum}`}
                image={question.image}
                table={question.table}
              />
            </div>
          )}

          {/* Sub-Question Quick Jump Strip (A, B, C...) */}
          <div
            className="no-print no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-[var(--border)] pt-2.5"
            aria-label="Case sub-questions navigation"
          >
            <span className="mr-1 shrink-0 text-[11px] font-bold text-[var(--ink-muted)]">
              Parts:
            </span>
            {subs.map((sub) => {
              const isAct = activeSubQuestionId === sub.id;
              let status: 'correct' | 'wrong' | 'saved' | 'answered' | 'idle' = 'idle';
              if (sub.type === 'written') {
                const g = persisted.writtenGrades[sub.id];
                if (g === 'got_it') status = 'correct';
                else if (g === 'need_review' || persisted.wrongBank[sub.id]) status = 'wrong';
              } else {
                const p = normalizeKey(persisted.answers[sub.id]);
                if (p) {
                  const eff = getEffectiveAnswerKey(
                    { id: sub.id, answerKey: sub.answerKey },
                    persisted.customKeys
                  );
                  if (eff) status = p === eff ? 'correct' : 'wrong';
                  else status = 'answered';
                } else if (persisted.wrongBank[sub.id]) {
                  status = 'wrong';
                }
              }

              const isSubSaved = Boolean(persisted.saved[sub.id]);
              let pillClass =
                'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)]';
              if (status === 'correct') {
                pillClass = 'border-[var(--emerald)]/40 bg-[var(--emerald-soft)] text-[var(--emerald)]';
              } else if (status === 'wrong') {
                pillClass = 'border-[var(--crimson)]/40 bg-[var(--crimson-soft)] text-[var(--crimson)]';
              } else if (status === 'answered') {
                pillClass = 'border-[var(--blue)]/40 bg-[var(--blue-soft)] text-[var(--blue)]';
              }

              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => scrollToSubQuestion(sub.id)}
                  className={`relative inline-flex h-7 min-w-[30px] shrink-0 items-center justify-center rounded-lg border px-2 text-[11.5px] font-bold transition-all cursor-pointer ${pillClass} ${
                    isAct ? 'ring-2 ring-[var(--blue)] ring-offset-1 ring-offset-[var(--bg-surface)]' : ''
                  }`}
                  title={`Jump to Part ${sub.label}`}
                >
                  {sub.label}
                  {isSubSaved && (
                    <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--amber)] ring-1 ring-[var(--bg-surface)]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sub-Questions List (A, B, C...) */}
      <div className="space-y-4">
        {subs.map((sub, idx) => {
          const leaf = subQuestionToLeaf(question, sub, idx, subs.length);
          const enrichedLeaf: EnrichedQuestion = {
            ...leaf,
            subjectId: enriched.subjectId || '',
            subjectCode: enriched.subjectCode || '',
            subjectName: enriched.subjectName || '',
            lectureCode: enriched.lectureCode || lectureCode,
            lectureTitle: enriched.lectureTitle,
            lectureFullTitle: enriched.lectureFullTitle,
            divisionTitle: enriched.divisionTitle,
          };
          const isActive = activeSubQuestionId === sub.id;
          const isPinned = Boolean(pinnedMasteredMap[sub.id]);
          const attempt = sessionAttempts[sub.id];
          const isBlindFresh = isReviewQueue && blindRetryMode && !attempt && !isPinned;

          const subDisplaySrc = sub.displaySource ?? null;
          const parentDisplaySrc = question.displaySource ?? question.examTag ?? null;
          const showSubDisplaySrc = Boolean(
            subDisplaySrc && (subDisplaySrc !== parentDisplaySrc || subDisplaySrc.toUpperCase() === 'GD')
          );
          const subRepeated = sub.repeated;
          const isSaved = Boolean(persisted.saved[sub.id]);
          const isInWrong = Boolean(persisted.wrongBank[sub.id]);
          const missedCount = persisted.wrongMeta?.[sub.id]?.count ?? 0;
          const noteText = persisted.notes[sub.id] || '';
          const noteOpen = Boolean(noteOpenMap[sub.id] ?? noteText.trim().length > 0);
          const keyEditorOpen = Boolean(keyEditorOpenMap[sub.id]);

          const selectedKey = isBlindFresh ? null : normalizeKey(persisted.answers[sub.id]);
          const customKeyOverride = persisted.customKeys[sub.id] || null;
          const effectiveKey = getEffectiveAnswerKey(leaf, persisted.customKeys);
          const isRevealed = Boolean(revealedMap[sub.id]);
          const showFeedback = Boolean(selectedKey) || isRevealed || isPinned;
          const isCorrectChoice = Boolean(selectedKey && effectiveKey && selectedKey === effectiveKey);
          const isWrongChoice = Boolean(selectedKey && effectiveKey && selectedKey !== effectiveKey);
          const isCorrect: boolean | null =
            selectedKey && effectiveKey ? selectedKey === effectiveKey : null;
          const currentConfidence = persisted.confidence?.[sub.id];

          const subScrollMargin = stickyCaseStem ? '' : 'scroll-mt-20';
          const subScrollStyle = stickyCaseStem
            ? { scrollMarginTop: `${stickyOffsetPx}px` }
            : undefined;

          if (sub.type === 'written') {
            return (
              <section
                key={sub.id}
                id={`subq-${sub.id}`}
                style={subScrollStyle}
                onClick={() => onActivateSubQuestion?.(sub.id)}
                className={`${subScrollMargin} rounded-[16px] transition-all ${
                  isActive ? 'ring-2 ring-[var(--blue)]/35' : ''
                }`}
              >
                <WrittenFlashcard
                  question={enrichedLeaf}
                  embeddedInCase={true}
                  isFocused={isActive}
                  onFocus={() => onActivateSubQuestion?.(sub.id)}
                  isFlipped={Boolean(flippedMap[sub.id])}
                  onToggleFlip={onToggleFlip}
                  grade={persisted.writtenGrades[sub.id] || null}
                  userModelAnswer={persisted.writtenAnswers[sub.id] || ''}
                  isSaved={isSaved}
                  isInWrongBank={isInWrong}
                  isPinnedMastered={isPinned}
                  missedCount={missedCount}
                  note={noteText}
                  onGrade={onGradeWritten}
                  onChangeModelAnswer={onChangeWrittenAnswer}
                  onToggleSave={onToggleSave}
                  onMarkMastered={onMarkMastered}
                  onUndoMastered={onUndoMastered}
                  onChangeNote={onChangeNote}
                  onCopySingle={onCopySingle}
                  onCopyDirectLink={onCopyDirectLink ? () => onCopyDirectLink(enrichedLeaf) : undefined}
                  onReportIssue={onReportIssue || onOpenReportModal ? () => (onReportIssue || onOpenReportModal)?.(enrichedLeaf) : undefined}
                />
              </section>
            );
          }

          return (
            <section
              key={sub.id}
              id={`subq-${sub.id}`}
              style={subScrollStyle}
              onClick={() => onActivateSubQuestion?.(sub.id)}
              className={`${subScrollMargin} rounded-[16px] border bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)] transition-colors sm:p-5 ${
                isActive
                  ? 'border-[var(--blue)] ring-2 ring-[var(--blue)]/20'
                  : isPinned
                    ? 'border-[var(--emerald)]/50'
                    : 'border-[var(--border)]'
              }`}
            >
              {/* Pinned Mastered Banner */}
              {isPinned && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] px-3 py-2"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--emerald)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Mastered — Removed from Wrong Bank · تم إتقانه</span>
                  </span>
                  {onUndoMastered && (
                    <button
                      type="button"
                      onClick={() => onUndoMastered(sub.id)}
                      className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--emerald)]/40 bg-[var(--bg-surface)] px-2.5 text-xs font-bold text-[var(--emerald)] cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Undo</span>
                    </button>
                  )}
                </div>
              )}

              {/* Sub-Question Header Row */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex h-6 min-w-[26px] items-center justify-center rounded-[7px] bg-[var(--navy)] px-2 text-xs font-bold text-white">
                    {sub.label}
                  </span>
                  <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--blue-soft)] px-2 text-[11px] font-bold text-[var(--blue)]">
                    {sub.type === 'tf' ? 'T / F' : 'MCQ'}
                  </span>
                  {showSubDisplaySrc && subDisplaySrc && (
                    <span className="inline-flex h-[22px] items-center rounded-[6px] border border-[var(--navy)]/20 bg-[var(--navy)]/10 px-2 text-[11px] font-bold text-[var(--ink-strong)] dark:border-[var(--blue)]/35 dark:bg-[var(--blue-soft)] dark:text-[var(--blue)]">
                      {subDisplaySrc}
                    </span>
                  )}
                  {subRepeated && (
                    <span className="inline-flex h-[22px] items-center gap-1 rounded-[6px] bg-[var(--amber-soft)] px-2 text-[11px] font-bold text-[#B45309] dark:text-[var(--amber)]">
                      <Repeat className="h-3 w-3" />
                      {sub.repeatCount > 1 ? `Repeated ×${sub.repeatCount}` : 'Repeated'}
                    </span>
                  )}
                  {missedCount >= 2 && (
                    <span className="inline-flex h-[22px] items-center rounded-[6px] border border-[#FCA5A5] bg-[#FEE2E2] px-2 text-[11px] font-bold text-[#991B1B] tabular-nums dark:border-[#F87171]/45 dark:bg-[#450A0A] dark:text-[#FECACA]">
                      Missed ×{missedCount}
                    </span>
                  )}
                  {customKeyOverride && (
                    <span className="inline-flex h-[22px] items-center gap-1 rounded-[6px] bg-[var(--emerald-soft)] px-2 text-[11px] font-bold text-[var(--emerald)]">
                      <KeyRound className="h-3 w-3" />
                      Custom Key: {customKeyOverride.toUpperCase()}
                    </span>
                  )}
                </div>

                {/* Per-sub-question toolbar */}
                <div className="no-print flex flex-wrap items-center gap-1">
                  {isInWrong && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onMarkMastered(sub.id);
                      }}
                      className="inline-flex h-[30px] items-center gap-1 rounded-[7px] border border-[var(--emerald)] bg-[var(--emerald-soft)] px-2.5 text-[11.5px] font-bold text-[var(--emerald)] hover:bg-[var(--emerald)] hover:text-white cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>أتقنته</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSave(sub.id);
                    }}
                    aria-label={isSaved ? `Unsave Part ${sub.label}` : `Save Part ${sub.label}`}
                    title={isSaved ? 'Remove from Saved' : 'Save Sub-question (★)'}
                    className={`inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-[7px] border px-1.5 cursor-pointer ${
                      isSaved
                        ? 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber)]'
                        : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)]'
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setNoteOpenMap((p) => ({ ...p, [sub.id]: !noteOpen }));
                    }}
                    aria-label={`Toggle note for Part ${sub.label}`}
                    title="Personal Note"
                    className={`inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-[7px] border px-1.5 cursor-pointer ${
                      noteText.trim() || noteOpen
                        ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                        : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)]'
                    }`}
                  >
                    <StickyNote className="h-3.5 w-3.5" />
                  </button>

                  {sub.options.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setKeyEditorOpenMap((p) => ({ ...p, [sub.id]: !keyEditorOpen }));
                      }}
                      aria-label={`Override answer key for Part ${sub.label}`}
                      title={!effectiveKey ? 'Set Answer Key' : 'Override Answer Key'}
                      className={`inline-flex h-[30px] items-center justify-center gap-1 rounded-[7px] border px-1.5 text-[11px] font-semibold cursor-pointer ${
                        !effectiveKey
                          ? 'border-[var(--amber)] bg-[var(--amber-soft)] text-[#B45309] dark:text-[var(--amber)]'
                          : keyEditorOpen || customKeyOverride
                            ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                            : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)]'
                      }`}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {onCopyDirectLink && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopyDirectLink(enrichedLeaf);
                      }}
                      aria-label={`Copy direct link to Part ${sub.label}`}
                      title="Copy Direct Link"
                      className="inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-[7px] border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)] cursor-pointer"
                    >
                      <LinkIcon className="h-3.5 w-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCopySingle(enrichedLeaf);
                    }}
                    aria-label={`Copy Part ${sub.label}`}
                    title="Copy Sub-question with Case Context"
                    className="inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-[7px] border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)] cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>

                  {(onReportIssue || onOpenReportModal) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        (onReportIssue || onOpenReportModal)?.(enrichedLeaf);
                      }}
                      aria-label={`Report issue for Part ${sub.label}`}
                      title="Report Issue"
                      className="inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-[7px] border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 text-[var(--ink-muted)] hover:border-[var(--crimson)]/50 hover:text-[var(--crimson)] cursor-pointer"
                    >
                      <Flag className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Inline Custom Key Override */}
              {keyEditorOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--blue)]/30 bg-[var(--blue-soft)] px-3 py-2"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-[var(--ink-strong)]">
                      Override Key (Part {sub.label}):
                    </span>
                    {sub.options.map((opt, optIdx) => {
                      const normOpt = normalizeKey(opt.key);
                      const isSel = effectiveKey === normOpt;
                      return (
                        <button
                          key={`${opt.key}-${optIdx}`}
                          type="button"
                          onClick={() => {
                            if (normOpt) onSetCustomKey(sub.id, normOpt);
                            setKeyEditorOpenMap((p) => ({ ...p, [sub.id]: false }));
                          }}
                          className={`h-7 min-w-[28px] rounded-md border px-2 text-xs font-bold uppercase cursor-pointer ${
                            isSel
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
                        onSetCustomKey(sub.id, null);
                        setKeyEditorOpenMap((p) => ({ ...p, [sub.id]: false }));
                      }}
                      className="text-xs font-bold text-[var(--crimson)] underline cursor-pointer"
                    >
                      Restore Default
                    </button>
                  )}
                </div>
              )}

              {/* Sub-Question Stem */}
              <h3
                dir="auto"
                className="q-stem-text mb-3.5 whitespace-pre-line font-semibold text-[var(--ink-strong)]"
              >
                {sub.question}
              </h3>

              {/* Sub-question Media (Image/Table) */}
              <QuestionMedia
                questionLabel={`${displayNum} · ${sub.label}`}
                image={sub.image}
                table={sub.table}
              />

              {/* Options (supports 2, 3, 4, 5, ... dynamically) */}
              <div
                className="flex flex-col gap-2"
                role="group"
                aria-label={`Options for ${displayNum} Part ${sub.label}`}
              >
                {sub.options.map((opt, optIdx) => {
                  const normOpt = normalizeKey(opt.key);
                  const isPicked = Boolean(selectedKey && normOpt === selectedKey);
                  const isKeyOpt = Boolean(effectiveKey && normOpt === effectiveKey);

                  let cardClass =
                    'border-[var(--border)] bg-[var(--bg-canvas)] hover:border-[var(--blue)] hover:bg-[var(--bg-hover)]';
                  let letterClass =
                    'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-heading)]';

                  if (showFeedback) {
                    if (isKeyOpt) {
                      cardClass = 'border-[var(--emerald)] bg-[var(--emerald-soft)]';
                      letterClass = 'border-[var(--emerald)] bg-[var(--emerald)] text-white';
                    } else if (isPicked && effectiveKey && !isKeyOpt) {
                      cardClass = 'border-[var(--crimson)] bg-[var(--crimson-soft)]';
                      letterClass = 'border-[var(--crimson)] bg-[var(--crimson)] text-white';
                    } else if (isPicked && !effectiveKey) {
                      cardClass = 'border-[var(--blue)] bg-[var(--blue-soft)]';
                      letterClass = 'border-[var(--blue)] bg-[var(--blue)] text-white';
                    }
                  }

                  return (
                    <button
                      key={`${opt.key}-${optIdx}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onActivateSubQuestion?.(sub.id);
                        onSelectOption(sub.id, opt.key, isBlindFresh);
                      }}
                      className={`print-option flex min-h-[48px] w-full items-start gap-3 rounded-[11px] border-[1.5px] px-3.5 py-2.5 text-left transition-all cursor-pointer ${cardClass}`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold uppercase ${letterClass}`}
                      >
                        {opt.key}
                      </span>
                      <span
                        dir="auto"
                        className="q-option-text flex-1 pt-0.5 font-medium text-[var(--ink-strong)]"
                      >
                        {opt.text}
                      </span>
                      {showFeedback && isKeyOpt && (
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--emerald)]"
                          aria-label="Correct option"
                        />
                      )}
                      {showFeedback && isPicked && effectiveKey && !isKeyOpt && (
                        <XCircle
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--crimson)]"
                          aria-label="Incorrect option"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Per-Sub-Question Explanation (ONLY this sub-question's explanation!) */}
              {showFeedback && sub.explanation && sub.explanation.trim() && (
                <div
                  dir="auto"
                  className="mt-3 rounded-[12px] border border-[var(--blue)]/30 border-r-4 border-r-[var(--blue)] bg-[var(--blue-soft)] p-3.5 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span dir="rtl" className="text-[12.5px] font-bold text-[var(--blue)]">
                      ليه دي الإجابة؟
                    </span>
                    {handoutRef && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ink-heading)]">
                        <BookOpen className="h-3 w-3 text-[var(--blue)]" />
                        {handoutRef}
                      </span>
                    )}
                  </div>
                  <p className="whitespace-pre-line text-[13px] leading-relaxed text-[var(--ink-strong)]">
                    {sub.explanation}
                  </p>
                </div>
              )}

              {/* Unkeyed hint */}
              {showFeedback && !effectiveKey && sub.options.length > 0 && (
                <div className="mt-3 rounded-[10px] border border-[var(--amber)]/35 bg-[var(--amber-soft)] px-3.5 py-2 text-xs font-medium text-[#92400E] dark:text-[var(--amber)]">
                  No official answer key is stored for Part {sub.label}.{' '}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setKeyEditorOpenMap((p) => ({ ...p, [sub.id]: true }));
                    }}
                    className="underline font-bold cursor-pointer"
                  >
                    Set Key
                  </button>
                </div>
              )}

              {/* Per-Sub-Question Confidence Selector */}
              {showFeedback && onSelectConfidence && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="no-print mt-3 rounded-[12px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3"
                >
                  <div
                    dir="rtl"
                    className="mb-1.5 flex items-center justify-between text-[11.5px] font-bold text-[var(--ink-heading)]"
                  >
                    <span>درجة ثقتك في سؤال {sub.label}؟</span>
                    {currentConfidence && (
                      <span className="text-[var(--emerald)]">
                        {isWrongChoice
                          ? 'مجدول بكرة ✓'
                          : currentConfidence === 'sure'
                            ? 'بعد أسبوع ثم شهر ✓'
                            : currentConfidence === 'hesitant'
                              ? 'بعد 3 أيام ✓'
                              : 'مجدول بكرة ✓'}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      {
                        id: 'sure' as AnswerConfidence,
                        label: 'متأكد',
                        Icon: CheckCircle2,
                        activeClass: 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald)]',
                      },
                      {
                        id: 'hesitant' as AnswerConfidence,
                        label: 'متردد',
                        Icon: HelpCircle,
                        activeClass: 'border-[var(--amber)] bg-[var(--amber-soft)] text-[#B45309] dark:text-[var(--amber)]',
                      },
                      {
                        id: 'guessed' as AnswerConfidence,
                        label: 'خمّنت',
                        Icon: Dice5,
                        activeClass: 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson)]',
                      },
                    ].map(({ id, label, Icon, activeClass }) => {
                      const active = currentConfidence === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onSelectConfidence(sub.id, id, isCorrect)}
                          className={`flex h-9 items-center justify-center gap-1 rounded-lg border text-[12px] font-bold transition-colors cursor-pointer ${
                            active
                              ? activeClass
                              : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-heading)] hover:border-[var(--blue)]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span dir="rtl">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Per-Sub-Question Note Editor */}
              {noteOpen && (
                <div className="no-print mt-3" onClick={(e) => e.stopPropagation()}>
                  <label
                    htmlFor={`subq-note-${sub.id}`}
                    className="mb-1 block text-[11px] font-bold uppercase tracking-[0.4px] text-[var(--ink-muted)]"
                  >
                    Note for Part {sub.label} (auto-saved locally)
                  </label>
                  <textarea
                    id={`subq-note-${sub.id}`}
                    dir="auto"
                    value={noteText}
                    onChange={(e) => onChangeNote(sub.id, e.target.value)}
                    placeholder={`Add pearl or mnemonic for ${displayNum} · ${sub.label}...`}
                    className="min-h-[64px] w-full resize-y rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
                  />
                </div>
              )}

              {/* Footer Controls */}
              <div className="no-print mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
                {selectedKey && onClearOption ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClearOption(sub.id);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Retry</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleReveal(sub.id);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
                  >
                    {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    <span>{isRevealed ? 'Hide Answer' : 'Show Answer'}</span>
                  </button>
                )}

                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  {isCorrectChoice && (
                    <span className="inline-flex items-center gap-1 text-[var(--emerald)]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Correct
                    </span>
                  )}
                  {isWrongChoice && (
                    <span className="inline-flex items-center gap-1 text-[var(--crimson)]">
                      <XCircle className="h-3.5 w-3.5" />
                      {isInWrong ? 'Incorrect · Added to Wrong Bank' : 'Incorrect'}
                    </span>
                  )}
                  {!selectedKey && isRevealed && effectiveKey && (
                    <span className="text-[var(--blue)]">
                      Answer: {effectiveKey.toUpperCase()}
                    </span>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </article>
  );
}
