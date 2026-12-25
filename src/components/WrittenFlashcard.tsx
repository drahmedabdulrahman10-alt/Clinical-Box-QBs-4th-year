import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Flag,
  Link as LinkIcon,
  Repeat,
  RotateCcw,
  RotateCw,
  Star,
  StickyNote,
  AlertCircle,
} from 'lucide-react';
import type { EnrichedQuestion, Question, WrittenGrade } from '../types/qbank.ts';
import { indexToSubLabel } from '../utils/caseUtils.ts';
import { formatQuestionNum } from '../utils/qbankLogic.ts';
import { formatValidPage, normalizeExamTag, normalizeSourceName } from '../utils/sourceNormalization.ts';
import { CaseContextBox } from './CaseContextBox.tsx';
import { QuestionMedia } from './QuestionMedia.tsx';

interface WrittenFlashcardProps {
  question: Question | EnrichedQuestion;
  displayIndex?: number;
  showSubjectBadge?: boolean;
  embeddedInCase?: boolean;
  isFocused: boolean;
  onFocus: () => void;
  isFlipped: boolean;
  onToggleFlip: (questionId: string) => void;
  isExamMode?: boolean;
  grade: WrittenGrade | null;
  userModelAnswer: string;
  isSaved: boolean;
  isInWrongBank: boolean;
  isPinnedMastered?: boolean;
  missedCount?: number;
  note: string;
  onGrade: (questionId: string, grade: WrittenGrade) => void;
  onChangeModelAnswer: (questionId: string, value: string) => void;
  onToggleSave: (questionId: string) => void;
  onMarkMastered: (questionId: string) => void;
  onUndoMastered?: (questionId: string) => void;
  onChangeNote: (questionId: string, value: string) => void;
  onCopySingle: (question: Question) => void;
  onCopyDirectLink?: (question: Question) => void;
  onReportIssue?: (question: Question) => void;
  deckMode?: boolean;
}

export function WrittenFlashcard({
  question,
  displayIndex,
  showSubjectBadge = false,
  embeddedInCase = false,
  isFocused,
  onFocus,
  isFlipped,
  onToggleFlip,
  isExamMode = false,
  grade,
  userModelAnswer,
  isSaved,
  isInWrongBank,
  isPinnedMastered = false,
  missedCount = 0,
  note,
  onGrade,
  onChangeModelAnswer,
  onToggleSave,
  onMarkMastered,
  onUndoMastered,
  onChangeNote,
  onCopySingle,
  onCopyDirectLink,
  onReportIssue,
  deckMode = false,
}: WrittenFlashcardProps) {
  const [noteOpen, setNoteOpen] = useState(Boolean(note.trim()));
  const enriched = question as EnrichedQuestion;
  const displayNum = formatQuestionNum(question.num);

  const hasOfficialModelAnswer = Boolean(question.modelAnswer && question.modelAnswer.trim());
  const isLegacyCaseCard = question.type === 'case' || Boolean(question.legacySubQuestions?.length);
  const subLabel = question.subQuestionLabel;

  return (
    <article
      id={`qcard-${question.id}`}
      onClick={onFocus}
      className={`flashcard-scene print-card w-full ${deckMode ? 'mx-auto max-w-[760px]' : ''}`}
    >
      {/* Pinned Mastered Banner (kept outside 3D flip faces so it stays visible and clickable on both sides) */}
      {!isExamMode && isPinnedMastered && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="no-print mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] px-3.5 py-2"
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

      <div
        className={`flashcard-inner grid ${isFlipped ? 'is-flipped' : ''}`}
      >
        {/* ================= FRONT FACE ================= */}
        <div
          inert={isFlipped || undefined}
          className={`flashcard-face col-start-1 row-start-1 flex flex-col justify-between rounded-[14px] border bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)] transition-colors ${
            isFocused
              ? 'border-[var(--blue)] ring-1 ring-[var(--blue)]/25'
              : isPinnedMastered && !isExamMode
                ? 'border-[var(--emerald)]/50'
                : 'border-[var(--border)]'
          } ${isFlipped ? 'pointer-events-none print:pointer-events-auto' : ''} ${
            deckMode ? 'min-h-[340px] p-6 sm:p-7' : ''
          }`}
        >
          <div>
            {/* Badges & Tools */}
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {!embeddedInCase && displayIndex !== undefined && (
                  <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--bg-subtle)] px-2 text-[11px] font-bold text-[var(--ink-heading)] tabular-nums">
                    #{displayIndex}
                  </span>
                )}
                <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--navy)] px-2 text-[11px] font-bold text-white">
                  {embeddedInCase && subLabel ? subLabel : displayNum}
                </span>
                <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--emerald-soft)] px-2 text-[11px] font-bold text-[var(--emerald)]">
                  {isLegacyCaseCard ? 'Clinical Case' : embeddedInCase ? 'Written' : 'Written Flashcard'}
                </span>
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
                {(() => {
                  if (embeddedInCase) {
                    const subTag = question.displaySource || question.examTag;
                    return subTag ? (
                      <span className="inline-flex h-[22px] items-center rounded-[6px] border border-[var(--navy)]/20 bg-[var(--navy)]/10 px-2 text-[11px] font-bold text-[var(--ink-strong)] dark:border-[var(--blue)]/35 dark:bg-[var(--blue-soft)] dark:text-[var(--blue)]">
                        {subTag}
                      </span>
                    ) : null;
                  }
                  const unified = normalizeSourceName(question.section);
                  const rawTag = question.displaySource || question.examTag;
                  const normTag = normalizeExamTag(rawTag, unified);
                  const validPage = formatValidPage(question.page);
                  return (
                    <>
                      <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--blue-soft)] px-2 text-[11px] font-bold text-[var(--blue)]">
                        {unified}
                      </span>
                      {question.subsection && !question.context && (
                        <span className="inline-flex h-[22px] items-center rounded-[6px] border border-[var(--border)] bg-[var(--bg-canvas)] px-2 text-[11px] font-semibold text-[var(--ink-heading)]">
                          {question.subsection}
                        </span>
                      )}
                      {normTag && (
                        <span className="inline-flex h-[22px] items-center rounded-[6px] border border-[var(--navy)]/20 bg-[var(--navy)]/10 px-2 text-[11px] font-bold text-[var(--ink-strong)] dark:border-[var(--blue)]/35 dark:bg-[var(--blue-soft)] dark:text-[var(--blue)]">
                          {normTag}
                        </span>
                      )}
                      {validPage && (
                        <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--bg-subtle)] px-2 text-[11px] font-semibold text-[var(--ink-muted)] tabular-nums">
                          {validPage}
                        </span>
                      )}
                    </>
                  );
                })()}
                {question.repeated && (
                  <span className="inline-flex h-[22px] items-center gap-1 rounded-[6px] bg-[var(--amber-soft)] px-2 text-[11px] font-bold text-[#B45309] dark:text-[var(--amber)]">
                    <Repeat className="h-3 w-3" />
                    {question.repeatCount > 1 ? `Repeated ×${question.repeatCount}` : 'Repeated'}
                  </span>
                )}
                {question.incomplete && (
                  <span className="inline-flex h-[22px] items-center gap-1 rounded-[6px] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-2 text-[11px] font-bold text-[#B45309] dark:text-[var(--amber)]">
                    <AlertTriangle className="h-3 w-3" />
                    Incomplete in source
                  </span>
                )}
              </div>

              {!isExamMode && (
                <div className="no-print flex items-center gap-1.5">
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
                    className={`inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-[7px] border px-1.5 transition-colors cursor-pointer ${
                      note.trim() || noteOpen
                        ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                        : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)]'
                    }`}
                  >
                    <StickyNote className="h-3.5 w-3.5" />
                  </button>
                  {onCopyDirectLink && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopyDirectLink(question);
                      }}
                      aria-label={`Copy direct link for ${displayNum}`}
                      title="Copy Direct Link"
                      className="inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-[7px] border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 text-[var(--ink-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)] cursor-pointer"
                    >
                      <LinkIcon className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCopySingle(question);
                    }}
                    aria-label={`Copy ${displayNum}`}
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

            {/* Optional Context Box (hidden when embedded inside GroupedCaseCard) */}
            {!embeddedInCase && question.context && (
              <CaseContextBox
                title={question.subsection || 'Case Scenario / Shared Context'}
                partBadge={
                  question.subQuestionLabel
                    ? question.subQuestionTotal
                      ? `Part ${question.subQuestionLabel} · ${(question.subQuestionIndex ?? 0) + 1} of ${question.subQuestionTotal}`
                      : `Part ${question.subQuestionLabel}`
                    : null
                }
                context={question.context}
                contextImage={question.contextImage}
                contextTable={question.contextTable}
                className="mb-3.5"
              />
            )}

            {/* Question Stem */}
            <h3
              dir="auto"
              className={`q-stem-text whitespace-pre-line font-semibold text-[var(--ink-strong)] ${
                deckMode ? 'my-3' : 'mb-3.5'
              }`}
            >
              {question.stem}
            </h3>

            {/* Legacy string sub-questions fallback display */}
            {question.legacySubQuestions && question.legacySubQuestions.length > 0 && (
              <ol className="mb-4 space-y-2 rounded-[12px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
                {question.legacySubQuestions.map((subText, i) => (
                  <li
                    key={i}
                    dir="auto"
                    className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-[var(--ink-heading)]"
                  >
                    <span className="mt-0.5 flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-[5px] bg-[var(--blue-soft)] px-1 text-[11px] font-bold text-[var(--blue)]">
                      {indexToSubLabel(i)}
                    </span>
                    <span className="flex-1 whitespace-pre-line">{subText}</span>
                  </li>
                ))}
              </ol>
            )}

            {/* Clinical Image & Data Table */}
            <QuestionMedia
              questionLabel={displayNum}
              image={question.image}
              table={question.table}
            />

            {/* Optional Note on Front */}
            {!isExamMode && noteOpen && (
              <div className="no-print mb-3" onClick={(e) => e.stopPropagation()}>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                  Personal Note (auto-saved locally)
                </label>
                <textarea
                  dir="auto"
                  value={note}
                  onChange={(e) => onChangeNote(question.id, e.target.value)}
                  placeholder="Add study note or mnemonic..."
                  className="min-h-[60px] w-full resize-y rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
                />
              </div>
            )}
          </div>

          {/* Front Footer: Flip Button + Status */}
          <div className="no-print mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border)] pt-3.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFocus();
                onToggleFlip(question.id);
              }}
              className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-[var(--navy)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--navy-hover)] cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Flip Card / اقلب الكارت</span>
            </button>

            <div className="flex items-center gap-2 text-xs font-semibold">
              {grade === 'got_it' && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--emerald-soft)] px-2.5 py-1 text-[var(--emerald)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  أتقنته (Got it)
                </span>
              )}
              {grade === 'need_review' && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--crimson-soft)] px-2.5 py-1 text-[var(--crimson)]">
                  <AlertCircle className="h-3.5 w-3.5" />
                  محتاج مراجعة
                </span>
              )}
              {!grade && (
                <span className="text-[var(--ink-muted)]">
                  Active Recall · Press Space to flip
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ================= BACK FACE ================= */}
        <div
          inert={!isFlipped || undefined}
          className={`flashcard-face flashcard-back col-start-1 row-start-1 flex flex-col justify-between rounded-[14px] border border-[var(--blue)]/40 bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-md)] ${
            !isFlipped ? 'pointer-events-none print:pointer-events-auto' : ''
          } ${deckMode ? 'min-h-[340px] p-6 sm:p-7' : ''}`}
        >
          <div>
            {/* Back Header */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-[22px] items-center rounded-[6px] bg-[var(--blue)] px-2 text-[11px] font-bold text-white">
                  {displayNum}
                </span>
                <span className="text-xs font-bold text-[var(--ink-strong)]">
                  {hasOfficialModelAnswer
                    ? 'Model Answer · الإجابة النموذجية'
                    : 'My Model Answer / إجابتي النموذجية'}
                </span>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFlip(question.id);
                }}
                className="no-print inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>Flip Back / السؤال</span>
              </button>
            </div>

            {/* Brief stem reminder */}
            <p dir="auto" className="mb-3 line-clamp-2 text-xs font-medium text-[var(--ink-muted)]">
              {question.stem}
            </p>

            {/* Official Model Answer OR Editable Personal Model Answer */}
            {hasOfficialModelAnswer ? (
              <div className="space-y-3">
                <div className="rounded-[10px] border border-[var(--emerald)]/35 bg-[var(--emerald-soft)] p-3.5">
                  <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.4px] text-[var(--emerald)]">
                    Official Model Answer
                  </div>
                  <p dir="auto" className="q-option-text whitespace-pre-line text-[var(--ink-strong)]">
                    {question.modelAnswer}
                  </p>
                </div>

                {!isExamMode && (
                  <div className="no-print" onClick={(e) => e.stopPropagation()}>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label
                        htmlFor={`written-back-note-${question.id}`}
                        className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[var(--ink-heading)]"
                      >
                        <StickyNote className="h-3.5 w-3.5 text-[var(--blue)]" />
                        <span>Personal Note / ملاحظتي الشخصية</span>
                      </label>
                      <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                        {note.trim() ? 'Saved automatically' : 'Auto-saved locally'}
                      </span>
                    </div>
                    <textarea
                      id={`written-back-note-${question.id}`}
                      dir="auto"
                      value={note}
                      onChange={(e) => onChangeNote(question.id, e.target.value)}
                      placeholder="Add your own note, mnemonic, or extra points..."
                      className="min-h-[68px] w-full resize-y rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] leading-relaxed text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div onClick={(e) => e.stopPropagation()}>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor={`written-ans-${question.id}`}
                    className="text-xs font-semibold text-[var(--ink-heading)]"
                  >
                    My Model Answer / إجابتي النموذجية
                  </label>
                  <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                    {userModelAnswer.trim() ? 'Saved automatically' : 'Auto-saved to browser'}
                  </span>
                </div>
                <textarea
                  id={`written-ans-${question.id}`}
                  dir="auto"
                  value={userModelAnswer}
                  onChange={(e) => onChangeModelAnswer(question.id, e.target.value)}
                  placeholder="Write key bullet points, diagnosis, or your model answer here to revise next time..."
                  className="min-h-[110px] w-full resize-y rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
                />
              </div>
            )}

            {question.explanation && (
              <div
                dir="auto"
                className="mt-3 whitespace-pre-line rounded-[10px] border-l-[3px] border-l-[var(--blue)] bg-[var(--blue-soft)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--ink-heading)]"
              >
                <span className="font-bold text-[var(--blue)]">Explanation: </span>
                {question.explanation}
              </div>
            )}
          </div>

          {/* Self-grade buttons */}
          <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border)] pt-3.5">
            <span className="text-xs font-semibold text-[var(--ink-muted)]">
              Self-grade this card:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onGrade(question.id, 'got_it');
                }}
                className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3.5 text-xs font-bold transition-colors cursor-pointer ${
                  grade === 'got_it'
                    ? 'bg-[#047857] text-white shadow-[var(--shadow-sm)]'
                    : 'border border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald)] hover:bg-[#047857] hover:text-white'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>أتقنته (Got it)</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onGrade(question.id, 'need_review');
                }}
                className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3.5 text-xs font-bold transition-colors cursor-pointer ${
                  grade === 'need_review'
                    ? 'bg-[var(--crimson)] text-white shadow-[var(--shadow-sm)]'
                    : 'border border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson)] hover:bg-[var(--crimson)] hover:text-white'
                }`}
              >
                <AlertCircle className="h-4 w-4" />
                <span>محتاج مراجعة (Need Review)</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
