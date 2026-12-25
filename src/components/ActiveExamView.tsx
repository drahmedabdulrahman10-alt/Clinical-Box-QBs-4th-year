import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  LayoutGrid,
  X,
} from 'lucide-react';
import type { ExamSession, Question, WrittenGrade } from '../types/qbank.ts';
import { formatQuestionNum, formatTimer, normalizeKey } from '../utils/qbankLogic.ts';
import { CaseContextBox } from './CaseContextBox.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { QuestionMedia } from './QuestionMedia.tsx';
import { WrittenFlashcard } from './WrittenFlashcard.tsx';

interface ActiveExamViewProps {
  session: ExamSession;
  questions: Question[];
  onSelectOption: (qId: string, key: string) => void;
  onGradeWritten: (qId: string, grade: WrittenGrade) => void;
  onToggleFlag: (qId: string) => void;
  onChangeIndex: (index: number) => void;
  onSubmitExam: () => void;
  onExitExam: () => void;
}

export function ActiveExamView({
  session,
  questions,
  onSelectOption,
  onGradeWritten,
  onToggleFlag,
  onChangeIndex,
  onSubmitExam,
  onExitExam,
}: ActiveExamViewProps) {
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(session.currentIndex ?? 0, Math.max(0, questions.length - 1)))
  );
  const [gridOpen, setGridOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});
  const [caseCollapsedMap, setCaseCollapsedMap] = useState<Record<string, boolean>>({});
  const stripRef = useRef<HTMLDivElement | null>(null);

  const safeIndex = Math.max(0, Math.min(index, Math.max(0, questions.length - 1)));
  const current = questions[safeIndex];
  const total = questions.length;
  const flaggedMap = session.flaggedIds || {};

  const answeredCount = questions.filter(
    (q) => Boolean(session.examAnswers[q.id]) || Boolean(session.examWrittenGrades[q.id])
  ).length;
  const isUrgent = session.timed && session.remainingSeconds <= 120;

  useEffect(() => {
    const activePill = stripRef.current?.querySelector(`[data-exam-pill="${safeIndex}"]`) as HTMLElement | null;
    if (activePill) {
      activePill.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [safeIndex]);

  const goTo = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(total - 1, nextIdx));
    setIndex(clamped);
    onChangeIndex(clamped);
    setGridOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(safeIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(safeIndex - 1);
      } else if (current.type !== 'written' && current.options.length > 0 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
        const keyLower = e.key.toLowerCase();
        let idx = letters.indexOf(keyLower);
        if (idx === -1 && /^[1-9]$/.test(keyLower)) idx = Number(keyLower) - 1;
        if (idx >= 0 && idx < current.options.length) {
          e.preventDefault();
          onSelectOption(current.id, current.options[idx].key);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!current) {
    return (
      <main className="mx-auto max-w-[760px] px-4 py-16 text-center text-sm font-semibold text-[var(--ink-muted)]">
        Loading exam questions...
      </main>
    );
  }

  const pickedKey = normalizeKey(session.examAnswers[current.id]);
  const isFlagged = Boolean(flaggedMap[current.id]);

  // Compute contiguous same-case position in this exam
  const caseSpanInfo = (() => {
    if (!current.parentCaseId) return null;
    const matches = questions
      .map((q, i) => ({ q, i }))
      .filter(({ q }) => q.parentCaseId === current.parentCaseId);
    const pos = matches.findIndex(({ i }) => i === safeIndex);
    return {
      caseId: current.parentCaseId,
      caseNum: formatQuestionNum(current.parentCaseNum ?? current.num),
      pos: pos >= 0 ? pos + 1 : 1,
      totalInExam: matches.length,
    };
  })();

  const isCurrentCaseCollapsed = caseSpanInfo
    ? Boolean(caseCollapsedMap[caseSpanInfo.caseId])
    : false;
  const toggleCurrentCaseCollapse = () => {
    if (!caseSpanInfo) return;
    setCaseCollapsedMap((prev) => ({
      ...prev,
      [caseSpanInfo.caseId]: !prev[caseSpanInfo.caseId],
    }));
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      {/* Header matching 07_Active_Exam (no duplicate flag icon!) */}
      <header className="no-print sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-[58px] max-w-[820px] items-center justify-between gap-2 px-3 sm:px-5">
          <button
            type="button"
            onClick={() => setExitOpen(true)}
            aria-label="Exit exam"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--ink-strong)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>

          <div
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[15px] font-bold tabular-nums ${
              isUrgent
                ? 'bg-[var(--crimson)] text-white'
                : 'bg-[#092A4E] text-white dark:bg-[#1E3A5F]'
            }`}
            aria-label="Exam timer"
          >
            <Clock className="h-4 w-4" />
            <span>{session.timed ? formatTimer(session.remainingSeconds) : 'Untimed'}</span>
          </div>

          <button
            type="button"
            onClick={() => setSubmitConfirmOpen(true)}
            className="inline-flex h-10 items-center rounded-full bg-[#092A4E] px-4 text-[13.5px] font-bold text-white hover:bg-[#1B3552] dark:bg-[var(--blue)] cursor-pointer"
          >
            Submit
          </button>
        </div>

        {/* Scrollable Number Strip + Full Navigator Grid Trigger */}
        <div className="mx-auto flex max-w-[820px] items-center gap-2 border-t border-[var(--border)] px-3 py-2 sm:px-5">
          <div ref={stripRef} className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
            {questions.map((q, idx) => {
              const answered = Boolean(session.examAnswers[q.id]) || Boolean(session.examWrittenGrades[q.id]);
              const curr = idx === safeIndex;
              const flg = Boolean(flaggedMap[q.id]);
              const sameCaseAsCurr = Boolean(
                current.parentCaseId && q.parentCaseId === current.parentCaseId
              );
              return (
                <button
                  key={q.id}
                  data-exam-pill={idx}
                  type="button"
                  onClick={() => goTo(idx)}
                  aria-label={`Question ${idx + 1}${q.subQuestionLabel ? ` (Case part ${q.subQuestionLabel})` : ''}${flg ? ' (flagged)' : ''}`}
                  title={q.parentCaseId ? `Case ${formatQuestionNum(q.parentCaseNum)} · ${q.subQuestionLabel || ''}` : undefined}
                  className={`relative flex h-9 min-w-[36px] shrink-0 flex-col items-center justify-center rounded-full border-[1.5px] px-1 text-[12px] font-bold leading-none tabular-nums transition-colors cursor-pointer ${
                    curr
                      ? 'border-[var(--blue)] bg-[var(--bg-surface)] text-[var(--blue)] ring-2 ring-[var(--blue)]/25'
                      : answered
                        ? 'border-transparent bg-[var(--blue-soft)] text-[var(--blue)]'
                        : sameCaseAsCurr
                          ? 'border-[var(--blue)]/40 bg-[var(--bg-canvas)] text-[var(--blue)]'
                          : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-muted)]'
                  }`}
                >
                  <span>{idx + 1}</span>
                  {q.subQuestionLabel && (
                    <span className="text-[8.5px] font-bold uppercase leading-none opacity-80">
                      {q.subQuestionLabel}
                    </span>
                  )}
                  {flg && (
                    <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[var(--amber)] ring-2 ring-[var(--bg-surface)]" />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setGridOpen(true)}
            aria-label="Open full question grid"
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-[11.5px] font-bold text-[var(--ink-heading)] tabular-nums hover:border-[var(--blue)] cursor-pointer"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-[var(--blue)]" />
            <span>
              {answeredCount}/{total}
            </span>
          </button>
        </div>
      </header>

      {/* Main Question Body */}
      <main className="mx-auto w-full max-w-[780px] flex-1 px-4 pb-28 pt-5 sm:px-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold text-[var(--ink-muted)]">
          <span className="truncate">
            {session.subjectName} · <strong className="text-[var(--ink-strong)]">Q {safeIndex + 1} of {total}</strong>
          </span>
          <div className="flex items-center gap-1.5">
            {caseSpanInfo && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--blue-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--blue)] tabular-nums">
                Case {caseSpanInfo.caseNum}
                {current.subQuestionLabel ? ` · ${current.subQuestionLabel}` : ''} ({caseSpanInfo.pos} of {caseSpanInfo.totalInExam})
              </span>
            )}
            {isFlagged && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--amber-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[#B45309] dark:text-[var(--amber)]">
                <Flag className="h-3 w-3 fill-current" />
                Flagged
              </span>
            )}
          </div>
        </div>

        <div className="rounded-[22px] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)] sm:p-6">
          {current.type === 'written' ? (
            <div className="space-y-4">
              {current.context && (
                <CaseContextBox
                  title={
                    caseSpanInfo
                      ? `Clinical Case ${caseSpanInfo.caseNum}`
                      : current.subsection || 'Clinical Case / Shared Context'
                  }
                  partBadge={
                    caseSpanInfo && current.subQuestionLabel
                      ? `Part ${current.subQuestionLabel} · ${caseSpanInfo.pos} of ${caseSpanInfo.totalInExam} in exam`
                      : null
                  }
                  context={current.context}
                  contextImage={current.contextImage}
                  contextTable={current.contextTable}
                  collapsed={caseSpanInfo ? isCurrentCaseCollapsed : undefined}
                  onToggleCollapse={caseSpanInfo ? toggleCurrentCaseCollapse : undefined}
                />
              )}
              <WrittenFlashcard
                question={{ ...current, context: null, contextImage: null, contextTable: null }}
                isFocused={true}
                onFocus={() => {}}
                isFlipped={Boolean(flippedMap[current.id])}
                onToggleFlip={(id) => setFlippedMap((p) => ({ ...p, [id]: !p[id] }))}
                isExamMode={true}
                grade={session.examWrittenGrades[current.id] || null}
                userModelAnswer=""
                isSaved={false}
                isInWrongBank={false}
                note=""
                onGrade={onGradeWritten}
                onChangeModelAnswer={() => {}}
                onToggleSave={() => {}}
                onMarkMastered={() => {}}
                onChangeNote={() => {}}
                onCopySingle={() => {}}
              />
            </div>
          ) : (
            <div className="space-y-4">
              {current.context && (
                <CaseContextBox
                  title={
                    caseSpanInfo
                      ? `Clinical Case ${caseSpanInfo.caseNum}`
                      : current.subsection || 'Clinical Case / Shared Context'
                  }
                  partBadge={
                    caseSpanInfo && current.subQuestionLabel
                      ? `Part ${current.subQuestionLabel} · ${caseSpanInfo.pos} of ${caseSpanInfo.totalInExam} in exam`
                      : null
                  }
                  context={current.context}
                  contextImage={current.contextImage}
                  contextTable={current.contextTable}
                  collapsed={caseSpanInfo ? isCurrentCaseCollapsed : undefined}
                  onToggleCollapse={caseSpanInfo ? toggleCurrentCaseCollapse : undefined}
                />
              )}

              <h1 dir="auto" className="q-stem-text whitespace-pre-line font-bold text-[var(--ink-strong)]">
                {current.stem}
              </h1>

              <QuestionMedia
                questionLabel={formatQuestionNum(current.num)}
                image={current.image}
                table={current.table}
              />

              <div className="space-y-2.5" role="group" aria-label="Exam options">
                {current.options.map((opt, idx) => {
                  const normOpt = normalizeKey(opt.key);
                  const active = Boolean(pickedKey && normOpt === pickedKey);
                  return (
                    <button
                      key={`${opt.key}-${idx}`}
                      type="button"
                      onClick={() => onSelectOption(current.id, opt.key)}
                      className={`flex min-h-[54px] w-full items-center gap-3.5 rounded-2xl border-[1.5px] px-4 py-3 text-left transition-all cursor-pointer ${
                        active
                          ? 'border-[var(--blue)] bg-[var(--blue-soft)]'
                          : 'border-[var(--border)] bg-[var(--bg-canvas)] hover:border-[var(--blue)]'
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[13px] font-bold uppercase ${
                          active
                            ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                            : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-heading)]'
                        }`}
                      >
                        {opt.key}
                      </span>
                      <span dir="auto" className="q-option-text flex-1 font-medium text-[var(--ink-strong)]">
                        {opt.text}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Navigation with SINGLE Flag control */}
      <footer
        className="no-print fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="mx-auto flex h-[68px] max-w-[780px] items-center justify-between gap-3 px-4">
          <button
            type="button"
            disabled={safeIndex <= 0}
            onClick={() => goTo(safeIndex - 1)}
            className="inline-flex h-11 min-w-[88px] items-center justify-center gap-1 rounded-2xl px-3 text-[14px] font-bold text-[var(--ink-strong)] hover:bg-[var(--bg-subtle)] disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Prev</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleFlag(current.id)}
            aria-pressed={isFlagged}
            className={`inline-flex h-11 items-center gap-1.5 rounded-full border px-5 text-[13.5px] font-bold transition-colors cursor-pointer ${
              isFlagged
                ? 'border-[var(--amber)] bg-[var(--amber-soft)] text-[#B45309] dark:text-[var(--amber)]'
                : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-strong)] hover:border-[var(--amber)]'
            }`}
          >
            <Flag className={`h-4 w-4 ${isFlagged ? 'fill-current' : ''}`} />
            <span>{isFlagged ? 'Flagged' : 'Flag'}</span>
          </button>

          {safeIndex < total - 1 ? (
            <button
              type="button"
              onClick={() => goTo(safeIndex + 1)}
              className="inline-flex h-11 min-w-[100px] items-center justify-center gap-1 rounded-2xl bg-[var(--blue)] px-4 text-[14px] font-bold text-white shadow-[var(--shadow-sm)] hover:bg-[var(--blue-hover)] cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSubmitConfirmOpen(true)}
              className="inline-flex h-11 min-w-[100px] items-center justify-center rounded-2xl bg-[#092A4E] px-4 text-[14px] font-bold text-white hover:bg-[#1B3552] dark:bg-[var(--blue)] cursor-pointer"
            >
              Submit
            </button>
          )}
        </div>
      </footer>

      {/* Expandable Full Question Navigator Grid */}
      {gridOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="All exam questions"
          className="no-print fixed inset-0 z-[95] flex items-end justify-center bg-[#092A4E]/55 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setGridOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[540px] max-h-[84vh] overflow-y-auto rounded-t-[24px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-lg)] sm:rounded-[22px]"
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-[15.5px] font-bold text-[var(--ink-strong)]">
                  All Exam Questions ({total})
                </h2>
                <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                  {answeredCount} answered · {Object.values(flaggedMap).filter(Boolean).length} flagged
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGridOpen(false)}
                aria-label="Close question grid"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
              {questions.map((q, idx) => {
                const answered = Boolean(session.examAnswers[q.id]) || Boolean(session.examWrittenGrades[q.id]);
                const curr = idx === safeIndex;
                const flg = Boolean(flaggedMap[q.id]);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => goTo(idx)}
                    title={q.parentCaseId ? `Case ${formatQuestionNum(q.parentCaseNum)} · ${q.subQuestionLabel || ''}` : undefined}
                    className={`relative flex h-10 flex-col items-center justify-center rounded-xl border text-xs font-bold leading-tight tabular-nums cursor-pointer ${
                      curr
                        ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                        : answered
                          ? 'border-[var(--blue)]/30 bg-[var(--blue-soft)] text-[var(--blue)]'
                          : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-body)]'
                    }`}
                  >
                    <span>{idx + 1}</span>
                    {q.subQuestionLabel && (
                      <span className="text-[9px] font-bold uppercase opacity-80">
                        {q.subQuestionLabel}
                      </span>
                    )}
                    {flg && (
                      <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-[var(--amber)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={submitConfirmOpen}
        title="Submit Exam Now?"
        description={`You answered ${answeredCount} of ${total} questions. ${
          total - answeredCount > 0 ? `${total - answeredCount} unanswered will be marked skipped.` : 'All questions are answered.'
        }`}
        confirmLabel="Submit Exam"
        onConfirm={() => {
          setSubmitConfirmOpen(false);
          onSubmitExam();
        }}
        onCancel={() => setSubmitConfirmOpen(false)}
      />

      <ConfirmDialog
        isOpen={exitOpen}
        title="Exit Exam Session?"
        description="Exiting now will end this active exam session without grading."
        confirmLabel="Exit Exam"
        onConfirm={() => {
          setExitOpen(false);
          onExitExam();
        }}
        onCancel={() => setExitOpen(false)}
      />
    </div>
  );
}
