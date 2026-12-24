import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Flag,
  KeyRound,
  RotateCcw,
  Star,
  StickyNote,
  XCircle,
} from 'lucide-react';
import type { EnrichedQuestion, Question } from '../types/qbank.ts';
import { formatQuestionNum, getEffectiveAnswerKey, normalizeKey } from '../utils/qbankLogic.ts';
import { QuestionMedia } from './QuestionMedia.tsx';

interface QuestionCardProps {
  question: Question | EnrichedQuestion;
  displayIndex?: number;
  showSubjectBadge?: boolean;
  isFocused: boolean;
  onFocus: () => void;
  isExamMode: boolean;
  selectedKey: string | null;
  customKeyOverride: string | null;
  isSaved: boolean;
  isInWrongBank: boolean;
  isPinnedMastered?: boolean;
  missedCount?: number;
  previousWrongPick?: string | null;
  note: string;
  isRevealed: boolean;
  onSelectOption: (questionId: string, optionKey: string) => void;
  onClearOption?: (questionId: string) => void;
  onToggleReveal: (questionId: string) => void;
  onToggleSave: (questionId: string) => void;
  onMarkMastered: (questionId: string) => void;
  onUndoMastered?: (questionId: string) => void;
  onChangeNote: (questionId: string, note: string) => void;
  onSetCustomKey: (questionId: string, key: string | null) => void;
  onCopySingle: (question: Question) => void;
  onReportIssue?: (question: Question) => void;
}

export function QuestionCard({
  question,
  displayIndex,
  showSubjectBadge = false,
  isFocused,
  onFocus,
  isExamMode,
  selectedKey,
  customKeyOverride,
  isSaved,
  isInWrongBank,
  isPinnedMastered = false,
  missedCount = 0,
  previousWrongPick = null,
  note,
  isRevealed,
  onSelectOption,
  onClearOption,
  onToggleReveal,
  onToggleSave,
  onMarkMastered,
  onUndoMastered,
  onChangeNote,
  onSetCustomKey,
  onCopySingle,
  onReportIssue,
}: QuestionCardProps) {
  const [noteOpen, setNoteOpen] = useState(Boolean(note.trim()));
  const [keyEditorOpen, setKeyEditorOpen] = useState(false);

  const normSelected = normalizeKey(selectedKey);
  const effectiveKey = getEffectiveAnswerKey(
    question,
    customKeyOverride ? { [question.id]: customKeyOverride } : {}
  );
  const showFeedback = !isExamMode && (Boolean(normSelected) || isRevealed || Boolean(isPinnedMastered));
  const isCorrectChoice = Boolean(normSelected && effectiveKey && normSelected === effectiveKey);
  const isWrongChoice = Boolean(normSelected && effectiveKey && normSelected !== effectiveKey);

  const enriched = question as EnrichedQuestion;
  const displayNum = formatQuestionNum(question.num);
  const isIncompleteNoOptions = Boolean(question.incomplete && question.options.length === 0);

  return (
    <article
      id={`qcard-${question.id}`}
      onClick={onFocus}
      className={`print-card rounded-[14px] border bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)] transition-colors ${
        isFocused
          ? 'border-[var(--blue)] ring-1 ring-[var(--blue)]/25'
          : isPinnedMastered && !isExamMode
            ? 'border-[var(--emerald)]/50'
            : 'border-[var(--border)]'
      }`}
    >
      {/* Pinned Mastered Banner with One-Click Undo */}
      {!isExamMode && isPinnedMastered && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="no-print mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] px-3.5 py-2"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--emerald)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>✓ Mastered — Removed from Wrong Bank · تم إتقانه</span>
          </span>
          {onUndoMastered && (
            <button
              type="button"
              onClick={() => onUndoMastered(question.id)}
              className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--emerald)]/40 bg-[var(--bg-surface)] px-2.5 text-xs font-bold text-[var(--emerald)] transition-colors hover:bg-[var(--emerald)] hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Undo</span>
            </button>
          )}
        </div>
      )}

      {/* Archived / Removed Question Banner */}
      {question.archived && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mb-3.5 flex items-start gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs text-[var(--ink-heading)]"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--amber)]" />
          <div>
            <span className="font-bold">Archived / Removed from lecture:</span> This question was replaced in a newer lecture update. Your saved progress, notes, and Wrong Bank entry are preserved.
          </div>
        </div>
      )}

      {/* Header Row: Badges + Tools */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {displayIndex !== undefined && (
            <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--bg-subtle)] px-2 text-[11px] font-bold text-[var(--ink-heading)] tabular-nums">
              #{displayIndex}
            </span>
          )}
          <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--navy)] px-2 text-[11px] font-bold text-white">
            {displayNum}
          </span>
          {question.archived && (
            <span className="inline-flex h-[22px] items-center rounded-[6px] border border-[var(--amber)]/45 bg-[var(--amber-soft)] px-2 text-[11px] font-bold text-[#92400E] dark:text-[var(--amber)]">
              Removed
            </span>
          )}
          {showSubjectBadge && enriched.subjectCode && (
            <span
              title={[
                enriched.subjectName || enriched.subjectCode,
                enriched.lectureCode,
                enriched.lectureFullTitle || enriched.lectureTitle,
              ]
                .filter(Boolean)
                .join(' · ')}
              className="inline-flex h-[22px] max-w-[220px] items-center rounded-[6px] bg-[var(--blue)] px-2 text-[11px] font-bold text-white sm:max-w-[340px]"
            >
              <span className="truncate">
                {enriched.subjectCode}
                {enriched.lectureCode ? ` · ${enriched.lectureCode}` : ''}
                {enriched.lectureTitle ? ` — ${enriched.lectureTitle}` : ''}
              </span>
            </span>
          )}
          {!isExamMode && missedCount >= 2 && (
            <span
              title={`Missed ${missedCount} times`}
              className="inline-flex h-[22px] items-center rounded-[6px] border border-[#FCA5A5] bg-[#FEE2E2] px-2 text-[11px] font-bold text-[#991B1B] tabular-nums dark:border-[#F87171]/45 dark:bg-[#450A0A] dark:text-[#FECACA]"
            >
              Missed ×{missedCount}
            </span>
          )}
          <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--blue-soft)] px-2 text-[11px] font-bold text-[var(--blue)]">
            {question.section}
          </span>
          {question.subsection && !question.context && (
            <span className="inline-flex h-[22px] items-center rounded-[6px] border border-[var(--border)] bg-[var(--bg-canvas)] px-2 text-[11px] font-semibold text-[var(--ink-heading)]">
              {question.subsection}
            </span>
          )}
          {(question.displaySource || question.examTag || (question.sourceTags && question.sourceTags.length > 0)) && (
            <span
              title={
                Array.isArray(question.sourceTags) && question.sourceTags.length > 0
                  ? `Sources: ${question.sourceTags.join(', ')}`
                  : undefined
              }
              className="inline-flex h-[22px] items-center rounded-[6px] border border-[var(--navy)]/20 bg-[var(--navy)]/10 px-2 text-[11px] font-bold text-[var(--ink-strong)] dark:border-[var(--blue)]/35 dark:bg-[var(--blue-soft)] dark:text-[var(--blue)]"
            >
              {question.displaySource || question.examTag || question.sourceTags!.join(' · ')}
            </span>
          )}
          {question.page > 0 && (
            <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--bg-subtle)] px-2 text-[11px] font-semibold text-[var(--ink-muted)]">
              p.{question.page}
            </span>
          )}
          {question.type === 'tf' && (
            <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--bg-subtle)] px-2 text-[11px] font-bold text-[var(--ink-heading)]">
              T / F
            </span>
          )}
          {question.repeated && (
            <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--amber-soft)] px-2 text-[11px] font-bold text-[#B45309] dark:text-[var(--amber)]">
              {question.repeatCount > 1 ? `Repeated ×${question.repeatCount}` : 'Repeated'}
            </span>
          )}
          {question.incomplete && (
            <span className="inline-flex h-[22px] items-center gap-1 rounded-[6px] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-2 text-[11px] font-bold text-[#B45309] dark:text-[var(--amber)]">
              <AlertTriangle className="h-3 w-3" />
              Incomplete in source
            </span>
          )}
          {customKeyOverride && !isExamMode && (
            <span className="inline-flex h-[22px] items-center gap-1 rounded-[6px] bg-[var(--emerald-soft)] px-2 text-[11px] font-bold text-[var(--emerald)]">
              <KeyRound className="h-3 w-3" />
              Custom Key: {customKeyOverride.toUpperCase()}
            </span>
          )}
        </div>

        {/* Tools */}
        {!isExamMode && (
          <div className="no-print flex flex-wrap items-center gap-1.5">
            {isInWrongBank && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMarkMastered(question.id);
                }}
                className="inline-flex h-[30px] items-center gap-1 rounded-[7px] border border-[var(--emerald)] bg-[var(--emerald-soft)] px-2.5 text-[11.5px] font-bold text-[var(--emerald)] transition-colors hover:bg-[var(--emerald)] hover:text-white cursor-pointer"
                title="Mark mastered and remove from Wrong Bank"
              >
                <Check className="h-3.5 w-3.5" />
                <span>أتقنته</span>
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSave(question.id);
              }}
              aria-label={isSaved ? `Unsave ${displayNum}` : `Save ${displayNum}`}
              title={isSaved ? 'Remove from Saved' : 'Save High-Yield (★)'}
              className={`inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-[7px] border px-1.5 transition-colors cursor-pointer ${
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
                setNoteOpen((o) => !o);
              }}
              aria-label={`Toggle note for ${displayNum}`}
              title="Personal Note"
              className={`inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-[7px] border px-1.5 transition-colors cursor-pointer ${
                note.trim() || noteOpen
                  ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                  : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)]'
              }`}
            >
              <StickyNote className="h-3.5 w-3.5" />
            </button>

            {!isIncompleteNoOptions && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setKeyEditorOpen((o) => !o);
                }}
                aria-label={`Override answer key for ${displayNum}`}
                title={!effectiveKey ? 'Set Answer Key' : 'Override Answer Key'}
                className={`inline-flex h-[30px] items-center justify-center gap-1 rounded-[7px] border px-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                  !effectiveKey
                    ? 'border-[var(--amber)] bg-[var(--amber-soft)] text-[#B45309] dark:text-[var(--amber)]'
                    : keyEditorOpen || customKeyOverride
                      ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                      : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)]'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                {!effectiveKey && <span>Set Key</span>}
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCopySingle(question);
              }}
              aria-label={`Copy ${displayNum}`}
              title="Copy question"
              className="inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-[7px] border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 text-[var(--ink-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)] cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>

            {onReportIssue && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onReportIssue(question);
                }}
                aria-label={`Report issue for ${displayNum}`}
                title="Report Issue"
                className="inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-[7px] border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 text-[var(--ink-muted)] transition-colors hover:border-[var(--crimson)]/50 hover:text-[var(--crimson)] cursor-pointer"
              >
                <Flag className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Inline Custom Answer Key Override Bar */}
      {!isExamMode && keyEditorOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="no-print mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--blue)]/30 bg-[var(--blue-soft)] px-3 py-2"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-[var(--ink-strong)]">
              Local Answer Key Override:
            </span>
            {question.options.map((opt, optIdx) => {
              const normOpt = normalizeKey(opt.key);
              const isSelectedOverride = effectiveKey === normOpt;
              return (
                <button
                  key={`${opt.key}-${optIdx}`}
                  type="button"
                  onClick={() => {
                    if (normOpt) onSetCustomKey(question.id, normOpt);
                    setKeyEditorOpen(false);
                  }}
                  className={`h-7 min-w-[28px] rounded-md border px-2 text-xs font-bold uppercase transition-colors cursor-pointer ${
                    isSelectedOverride
                      ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                      : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-heading)] hover:border-[var(--blue)]'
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
                onSetCustomKey(question.id, null);
                setKeyEditorOpen(false);
              }}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-[11px] font-semibold text-[var(--ink-body)] hover:text-[var(--crimson)] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Restore Default
            </button>
          )}
        </div>
      )}

      {/* Optional Context Box (Clinical Case / EMQ Theme & Shared Instruction) */}
      {question.context && (
        <div className="mb-3.5 rounded-[10px] border border-[var(--border)] border-l-[3px] border-l-[var(--blue)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
          <div
            className={`mb-1 flex items-center gap-1.5 font-bold text-[var(--blue)] ${
              question.subsection
                ? 'text-[12px] tracking-[0.1px]'
                : 'text-[11px] uppercase tracking-[0.5px]'
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span>{question.subsection || 'Case Scenario / Shared Context'}</span>
          </div>
          <p dir="auto" className="whitespace-pre-line text-[13px] leading-relaxed text-[var(--ink-heading)]">
            {question.context}
          </p>
        </div>
      )}

      {/* Stem */}
      <h3 dir="auto" className="mb-4 whitespace-pre-line text-[15.5px] font-semibold leading-[1.55] text-[var(--ink-strong)]">
        {question.stem}
      </h3>

      {/* Clinical Image & Data Table */}
      <QuestionMedia
        questionLabel={displayNum}
        image={question.image}
        imageMissing={question.imageMissing}
        table={question.table}
      />

      {/* Incomplete Question Notice OR Options */}
      {isIncompleteNoOptions ? (
        <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--amber)]/35 bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[#92400E] dark:text-[var(--amber)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <span className="font-bold">Incomplete in source file:</span> Options and answer key were not included in the original exam booklet. You can still star this case or attach a personal study note.
          </div>
        </div>
      ) : (
      <div className="flex flex-col gap-2" role="group" aria-label={`Options for ${displayNum}`}>
        {question.options.map((opt, optIdx) => {
          const normOpt = normalizeKey(opt.key);
          const isPicked = Boolean(normSelected && normOpt === normSelected);
          const isKeyOpt = Boolean(effectiveKey && normOpt === effectiveKey);

          let cardClass =
            'border-[var(--border)] bg-[var(--bg-canvas)] hover:border-[var(--blue)] hover:bg-[var(--bg-hover)]';
          let letterClass =
            'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-heading)]';

          if (isExamMode) {
            if (isPicked) {
              cardClass = 'border-[var(--blue)] bg-[var(--blue-soft)]';
              letterClass = 'border-[var(--blue)] bg-[var(--blue)] text-white';
            }
          } else if (showFeedback) {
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
                onFocus();
                onSelectOption(question.id, opt.key);
              }}
              className={`print-option flex w-full items-start gap-3 rounded-[10px] border px-3.5 py-2.5 text-left transition-all cursor-pointer ${cardClass}`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border text-xs font-bold uppercase ${letterClass}`}
              >
                {opt.key}
              </span>
              <span dir="auto" className="flex-1 pt-0.5 text-[13.5px] leading-[1.45] text-[var(--ink-heading)]">
                {opt.text}
              </span>
              {!isExamMode && showFeedback && isKeyOpt && (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--emerald)]" aria-label="Correct option" />
              )}
              {!isExamMode && showFeedback && isPicked && effectiveKey && !isKeyOpt && (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--crimson)]" aria-label="Incorrect option" />
              )}
            </button>
          );
        })}
      </div>
      )}

      {/* Unkeyed Question Hint */}
      {!isExamMode && !isIncompleteNoOptions && showFeedback && !effectiveKey && (
        <div className="mt-3 rounded-[10px] border border-[var(--amber)]/35 bg-[var(--amber-soft)] px-3.5 py-2 text-xs font-medium text-[#92400E] dark:text-[var(--amber)]">
          No official answer key is stored for this question yet. Use{' '}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setKeyEditorOpen(true);
            }}
            className="underline font-bold cursor-pointer"
          >
            Set Key
          </button>{' '}
          to save your verified answer locally.
        </div>
      )}

      {/* Optional Explanation */}
      {!isExamMode && (showFeedback || isIncompleteNoOptions) && question.explanation && (
        <div
          dir="auto"
          className="mt-3 whitespace-pre-line rounded-[10px] border-l-[3px] border-l-[var(--blue)] bg-[var(--blue-soft)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--ink-heading)]"
        >
          <span className="font-bold text-[var(--blue)]">Explanation: </span>
          {question.explanation}
        </div>
      )}

      {/* Personal Note */}
      {!isExamMode && noteOpen && (
        <div className="no-print mt-3" onClick={(e) => e.stopPropagation()}>
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
            Personal Note (auto-saved locally)
          </label>
          <textarea
            dir="auto"
            value={note}
            onChange={(e) => onChangeNote(question.id, e.target.value)}
            placeholder="Add high-yield mnemonic, textbook page note, or pearl..."
            className="min-h-[68px] w-full resize-y rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
          />
        </div>
      )}

      {/* Footer */}
      {!isExamMode && !isIncompleteNoOptions && (
        <div className="no-print mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
          {normSelected && onClearOption ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClearOption(question.id);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Retry Question</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleReveal(question.id);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
            >
              {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span>{isRevealed ? 'Hide Answer' : 'Show Answer'}</span>
            </button>
          )}

          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            {previousWrongPick && (
              <span className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--amber)]/35 bg-[var(--amber-soft)] px-2 py-0.5 text-[11px] font-semibold text-[#92400E] dark:text-[var(--amber)]">
                Previous wrong pick: {previousWrongPick.toUpperCase()} · اختيارك السابق: {previousWrongPick.toUpperCase()}
              </span>
            )}
            {isCorrectChoice && (
              <span className="inline-flex items-center gap-1 text-[var(--emerald)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Correct Answer
              </span>
            )}
            {isWrongChoice && (
              <span className="inline-flex items-center gap-1 text-[var(--crimson)]">
                <XCircle className="h-3.5 w-3.5" />
                {isInWrongBank ? 'Incorrect · Added to Wrong Bank' : 'Incorrect'}
              </span>
            )}
            {!normSelected && isRevealed && effectiveKey && (
              <span className="text-[var(--blue)]">
                Answer: {effectiveKey.toUpperCase()}
              </span>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
