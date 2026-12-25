import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Layers,
  LayoutList,
  Link as LinkIcon,
  MoreHorizontal,
  Play,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Timer,
  X,
} from 'lucide-react';
import type {
  AnswerConfidence,
  FilterState,
  Lecture,
  PageSizeOption,
  PersistedState,
  Question,
  SubjectMeta,
  WrittenGrade,
} from '../types/qbank.ts';
import {
  cleanLectureNoteText,
  countAtomicQuestions,
  evaluateMcqAnswer,
  expandQuestionsToLeaves,
  filterQuestions,
  formatQuestionNum,
  getCaseProgress,
  getEffectiveAnswerKey,
  getNormalizedSubQuestions,
  isGroupedCase,
  isWrittenLikeQuestion,
  normalizeKey,
  paginateItems,
  shuffleArray,
} from '../utils/qbankLogic.ts';
import { getCompactLectureRowTag } from '../utils/sourceNormalization.ts';
import { getSubjectTheme } from '../utils/subjectTheme.ts';
import { countActiveFilters, FoldedFiltersSheet } from './FoldedFiltersSheet.tsx';
import { HighlightText } from './GlobalSearchView.tsx';
import { GroupedCaseCard } from './GroupedCaseCard.tsx';
import { PaginationBar } from './PaginationBar.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { WrittenFlashcard } from './WrittenFlashcard.tsx';

interface LectureDetailViewProps {
  subjectMeta: SubjectMeta;
  lecture: Lecture;
  lectureQuestions: Question[];
  persisted: PersistedState;
  filter: FilterState;
  viewMode: 'overview' | 'list';
  copyWithAnswer: boolean;
  onChangeViewMode: (mode: 'overview' | 'list') => void;
  onChangeFilter: (updater: (prev: FilterState) => FilterState) => void;
  onResetFilters: () => void;
  onBack: () => void;
  onStartStudyFocus: (startQuestionId?: string) => void;
  onOpenFlashcards: () => void;
  onOpenLectureQuiz: () => void;
  onCopyLectureLink: () => void;
  onCopyTopic: (label: string, qs: Question[]) => void;
  onToggleCopyWithAnswer: (val: boolean) => void;
  onRequestResetLecture: () => void;
  onPrint: () => void;
  // List view card callbacks
  onSelectStudyOption: (qId: string, key: string) => void;
  onClearStudyOption: (qId: string) => void;
  onSelectConfidence?: (qId: string, confidence: AnswerConfidence, isCorrect: boolean | null) => void;
  onGradeWritten: (qId: string, grade: WrittenGrade) => void;
  onChangeWrittenAnswer: (qId: string, val: string) => void;
  onToggleSave: (qId: string) => void;
  onMarkMastered: (qId: string) => void;
  onChangeNote: (qId: string, val: string) => void;
  onSetCustomKey: (qId: string, key: string | null) => void;
  onCopySingle: (q: Question) => void;
  onReportIssue: (q: Question) => void;
}

export function LectureDetailView({
  subjectMeta,
  lecture,
  lectureQuestions,
  persisted,
  filter,
  viewMode,
  copyWithAnswer,
  onChangeViewMode,
  onChangeFilter,
  onResetFilters,
  onBack,
  onStartStudyFocus,
  onOpenFlashcards,
  onOpenLectureQuiz,
  onCopyLectureLink,
  onCopyTopic,
  onToggleCopyWithAnswer,
  onRequestResetLecture,
  onPrint,
  onSelectStudyOption,
  onClearStudyOption,
  onSelectConfidence,
  onGradeWritten,
  onChangeWrittenAnswer,
  onToggleSave,
  onMarkMastered,
  onChangeNote,
  onSetCustomKey,
  onCopySingle,
  onReportIssue,
}: LectureDetailViewProps) {
  const [searchOpen, setSearchOpen] = useState(Boolean(filter.search.trim()));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(25);
  const [revealedMap, setRevealedMap] = useState<Record<string, boolean>>({});
  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});
  const [allRevealed, setAllRevealed] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const token = getSubjectTheme(subjectMeta.id, persisted.theme);

  const filteredQuestions = useMemo(
    () => filterQuestions(lectureQuestions, { ...filter, division: 'all', lectureId: 'all' }, persisted),
    [lectureQuestions, filter, persisted]
  );

  const filteredLeafCount = useMemo(
    () => countAtomicQuestions(filteredQuestions),
    [filteredQuestions]
  );

  const lecStats = useMemo(() => {
    const leaves = expandQuestionsToLeaves(lectureQuestions);
    let solved = 0;
    let graded = 0;
    let correct = 0;
    let writtenCount = 0;
    for (const q of leaves) {
      if (q.type === 'written') {
        writtenCount += 1;
        const g = persisted.writtenGrades[q.id];
        if (g) {
          solved += 1;
          graded += 1;
          if (g === 'got_it') correct += 1;
        }
      } else if (persisted.answers[q.id]) {
        solved += 1;
        const ev = evaluateMcqAnswer(q, persisted.answers[q.id], persisted.customKeys);
        if (ev !== null) {
          graded += 1;
          if (ev) correct += 1;
        }
      }
    }
    const total = leaves.length;
    const pct = total > 0 ? Math.round((solved / total) * 100) : 0;
    const accuracy = graded > 0 ? Math.round((correct / graded) * 100) : null;
    return { total, solved, pct, accuracy, writtenCount };
  }, [lectureQuestions, persisted]);

  const cleanedNotes = useMemo(
    () => (lecture.notes || []).map(cleanLectureNoteText).filter(Boolean),
    [lecture.notes]
  );

  const activeFilterCount = countActiveFilters(filter);
  const pagination = useMemo(
    () => paginateItems(filteredQuestions, page, pageSize),
    [filteredQuestions, page, pageSize]
  );

  const toggleAllAnswers = () => {
    const next = !allRevealed;
    setAllRevealed(next);
    const rev: Record<string, boolean> = {};
    const flp: Record<string, boolean> = {};
    for (const q of pagination.items) {
      if (isGroupedCase(q)) {
        for (const sub of getNormalizedSubQuestions(q)) {
          if (sub.type === 'written') flp[sub.id] = next;
          else rev[sub.id] = next;
        }
      } else if (isWrittenLikeQuestion(q)) {
        flp[q.id] = next;
      } else {
        rev[q.id] = next;
      }
    }
    setRevealedMap(rev);
    setFlippedMap(flp);
  };

  return (
    <main className="mx-auto w-full max-w-[920px] px-4 pb-24 pt-3 sm:px-6 lg:pb-12 lg:pt-6">
      {/* Header matching 05_Inside_Lecture */}
      <header className="mb-4 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to subject lectures"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)] hover:border-[var(--blue)] cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="truncate text-[12px] font-bold" style={{ color: token.color }}>
              {subjectMeta.name}
            </div>
            <h1 className="truncate text-[17px] font-bold leading-tight text-[var(--ink-strong)] sm:text-[19px]">
              {lecture.code} · {lecture.shortTitle || lecture.title}
            </h1>
          </div>
        </div>

        <div className="relative flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Search inside lecture"
            className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
              searchOpen || filter.search.trim()
                ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)]'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            aria-label="Open filters"
            className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)] hover:border-[var(--blue)] cursor-pointer"
          >
            <SlidersHorizontal className="h-4 w-4" />
            {activeFilterCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--blue)] px-1 text-[10px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Lecture options"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-strong)] hover:border-[var(--blue)] cursor-pointer"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="no-print absolute right-0 top-12 z-40 w-56 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-lg)]">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onChangeViewMode(viewMode === 'list' ? 'overview' : 'list');
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <LayoutList className="h-4 w-4 text-[var(--blue)]" />
                <span>{viewMode === 'list' ? 'Compact Overview' : 'Full List View'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onCopyLectureLink();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <LinkIcon className="h-4 w-4 text-[var(--blue)]" />
                <span>Copy Direct Link</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onCopyTopic(`${subjectMeta.name} · ${lecture.code} ${lecture.shortTitle}`, filteredQuestions);
                }}
                disabled={filteredQuestions.length === 0}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] disabled:opacity-45 cursor-pointer"
              >
                <Copy className="h-4 w-4 text-[var(--blue)]" />
                <span>Copy Topic</span>
              </button>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--ink-body)]">
                <input
                  type="checkbox"
                  checked={copyWithAnswer}
                  onChange={(e) => onToggleCopyWithAnswer(e.target.checked)}
                  className="h-4 w-4 accent-[var(--blue)]"
                />
                <span dir="rtl">نسخ بالإجابة</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onPrint();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <Printer className="h-4 w-4 text-[var(--blue)]" />
                <span>Print A4 / PDF</span>
              </button>
              {lecStats.solved > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onRequestResetLecture();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Reset Lecture</span>
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Inline Search */}
      {searchOpen && (
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--blue)]" />
          <input
            type="search"
            dir="auto"
            autoFocus
            value={filter.search}
            onChange={(e) => onChangeFilter((p) => ({ ...p, search: e.target.value }))}
            placeholder="Search inside this lecture (stem, options, p.14)..."
            className="h-11 w-full rounded-2xl border border-[var(--blue)] bg-[var(--bg-surface)] pl-10 pr-9 text-[13.5px] font-medium text-[var(--ink-strong)] focus:outline-none"
          />
          {filter.search && (
            <button
              type="button"
              onClick={() => onChangeFilter((p) => ({ ...p, search: '' }))}
              className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Progress & Accuracy Card */}
      <section className="mb-4 rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14.5px] font-bold tabular-nums">
          <span className="text-[var(--ink-strong)]">
            {lecStats.solved} / {lecStats.total} Solved
          </span>
          <span className="text-[var(--border-strong)]">·</span>
          <span className={lecStats.accuracy !== null ? 'text-[var(--emerald)]' : 'text-[var(--ink-muted)] font-medium text-[13px]'}>
            {lecStats.accuracy !== null ? `${lecStats.accuracy}% Accuracy` : 'Start solving to track accuracy'}
          </span>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{
              width: `${lecStats.pct}%`,
              background: 'linear-gradient(90deg, var(--blue) 0%, var(--emerald) 100%)',
            }}
          />
        </div>
      </section>

      {/* 3 Primary Actions: Study / Flashcards / Quiz */}
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => onStartStudyFocus()}
          disabled={filteredQuestions.length === 0}
          className="inline-flex h-11 flex-1 min-w-[120px] items-center justify-center gap-2 rounded-2xl bg-[var(--blue)] px-4 text-[14px] font-bold text-white shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--blue-hover)] disabled:opacity-45 cursor-pointer"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Study</span>
        </button>

        {lecStats.writtenCount > 0 && (
          <button
            type="button"
            onClick={onOpenFlashcards}
            className="inline-flex h-11 flex-1 min-w-[140px] items-center justify-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-[13.5px] font-bold text-[var(--ink-strong)] hover:border-[var(--blue)] cursor-pointer"
          >
            <Layers className="h-4 w-4 text-[var(--ink-heading)]" />
            <span>Flashcards</span>
            <span className="rounded-md bg-[var(--blue-soft)] px-1.5 py-0.5 text-[11.5px] font-bold text-[var(--blue)] tabular-nums">
              {lecStats.writtenCount}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenLectureQuiz}
          disabled={lecStats.total === 0}
          className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-[13.5px] font-bold text-[var(--ink-strong)] hover:border-[var(--blue)] disabled:opacity-45 cursor-pointer"
        >
          <Timer className="h-4 w-4" />
          <span>Quiz</span>
        </button>
      </div>

      {/* Collapsible Lecture Note */}
      {cleanedNotes.length > 0 && (
        <section className="mb-4 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]">
          <button
            type="button"
            onClick={() => setNotesExpanded((e) => !e)}
            aria-expanded={notesExpanded}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left cursor-pointer"
          >
            <span className="flex min-w-0 items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-[var(--blue)]" />
              <span className="truncate text-[13.5px] font-bold text-[var(--ink-strong)]">
                Lecture Note
              </span>
              {!notesExpanded && (
                <span className="truncate text-[12px] text-[var(--ink-muted)]">
                  · {cleanedNotes[0].slice(0, 48)}
                </span>
              )}
            </span>
            {notesExpanded ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
            )}
          </button>
          {notesExpanded && (
            <div className="space-y-2 border-t border-[var(--border)] px-4 py-3 text-[13px] leading-relaxed text-[var(--ink-heading)]">
              {cleanedNotes.map((n, i) => (
                <p key={i} dir="auto" className="whitespace-pre-line">
                  {n}
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Questions List (Compact Overview matching 05 OR Full Interactive List View) */}
      {filteredQuestions.length === 0 ? (
        <div className="rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-10 text-center">
          <div className="text-[15.5px] font-bold text-[var(--ink-strong)]">
            {lectureQuestions.length === 0
              ? 'This section has revision notes only'
              : 'No questions match the current filters'}
          </div>
          <p dir="rtl" className="mt-1 text-[13px] text-[var(--ink-muted)]">
            {lectureQuestions.length === 0
              ? 'افتح الملاحظة فوق للمراجعة السريعة أو ارجع لقائمة المحاضرات.'
              : 'امسح الفلاتر المفعّلة أو غيّر كلمة البحث لعرض باقي أسئلة المحاضرة.'}
          </p>
          {lectureQuestions.length > 0 && (
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-4 inline-flex h-10 items-center rounded-xl bg-[var(--blue)] px-4 text-xs font-bold text-white cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : viewMode === 'list' ? (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-2.5">
            <span className="text-xs font-bold text-[var(--ink-strong)]">
              List View ({filteredLeafCount} Qs{filteredLeafCount !== filteredQuestions.length ? ` · ${filteredQuestions.length} items` : ''})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleAllAnswers}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] cursor-pointer"
              >
                {allRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{allRevealed ? 'Hide Answers' : 'Show Answers'}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('overview')}
                className="inline-flex h-8 items-center rounded-lg bg-[var(--blue-soft)] px-2.5 text-xs font-bold text-[var(--blue)] cursor-pointer"
              >
                Compact View
              </button>
            </div>
          </div>

          <PaginationBar
            page={pagination.page}
            totalPages={pagination.totalPages}
            pageSize={pageSize}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            total={pagination.total}
            onPageChange={(p) => {
              setPage(p);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />

          <div className="flex flex-col gap-4">
            {pagination.items.map((q, idx) =>
              isGroupedCase(q) ? (
                <GroupedCaseCard
                  key={q.id}
                  question={q}
                  displayIndex={pagination.startIndex + idx}
                  stickyCaseStem={false}
                  lectureCode={lecture.code}
                  persisted={persisted}
                  revealedMap={revealedMap}
                  flippedMap={flippedMap}
                  onToggleReveal={(subId) => setRevealedMap((p) => ({ ...p, [subId]: !p[subId] }))}
                  onToggleFlip={(subId) => setFlippedMap((p) => ({ ...p, [subId]: !p[subId] }))}
                  onSelectOption={(subId, key) => onSelectStudyOption(subId, key)}
                  onClearOption={onClearStudyOption}
                  onSelectConfidence={onSelectConfidence}
                  onGradeWritten={onGradeWritten}
                  onChangeWrittenAnswer={onChangeWrittenAnswer}
                  onToggleSave={onToggleSave}
                  onMarkMastered={onMarkMastered}
                  onChangeNote={onChangeNote}
                  onSetCustomKey={onSetCustomKey}
                  onCopySingle={onCopySingle}
                  onReportIssue={(target) => onReportIssue(target)}
                />
              ) : isWrittenLikeQuestion(q) ? (
                <WrittenFlashcard
                  key={q.id}
                  question={q}
                  displayIndex={pagination.startIndex + idx}
                  isFocused={focusedId === q.id}
                  onFocus={() => setFocusedId(q.id)}
                  isFlipped={Boolean(flippedMap[q.id])}
                  onToggleFlip={(id) => setFlippedMap((p) => ({ ...p, [id]: !p[id] }))}
                  grade={persisted.writtenGrades[q.id] || null}
                  userModelAnswer={persisted.writtenAnswers[q.id] || ''}
                  isSaved={Boolean(persisted.saved[q.id])}
                  isInWrongBank={Boolean(persisted.wrongBank[q.id])}
                  missedCount={persisted.wrongMeta?.[q.id]?.count ?? 0}
                  note={persisted.notes[q.id] || ''}
                  onGrade={onGradeWritten}
                  onChangeModelAnswer={onChangeWrittenAnswer}
                  onToggleSave={onToggleSave}
                  onMarkMastered={onMarkMastered}
                  onChangeNote={onChangeNote}
                  onCopySingle={onCopySingle}
                  onReportIssue={onReportIssue}
                />
              ) : (
                <QuestionCard
                  key={q.id}
                  question={q}
                  displayIndex={pagination.startIndex + idx}
                  isFocused={focusedId === q.id}
                  onFocus={() => setFocusedId(q.id)}
                  isExamMode={false}
                  selectedKey={persisted.answers[q.id] || null}
                  customKeyOverride={persisted.customKeys[q.id] || null}
                  isSaved={Boolean(persisted.saved[q.id])}
                  isInWrongBank={Boolean(persisted.wrongBank[q.id])}
                  missedCount={persisted.wrongMeta?.[q.id]?.count ?? 0}
                  note={persisted.notes[q.id] || ''}
                  isRevealed={Boolean(revealedMap[q.id])}
                  onSelectOption={onSelectStudyOption}
                  onClearOption={onClearStudyOption}
                  onToggleReveal={(id) => setRevealedMap((p) => ({ ...p, [id]: !p[id] }))}
                  onToggleSave={onToggleSave}
                  onMarkMastered={onMarkMastered}
                  onChangeNote={onChangeNote}
                  onSetCustomKey={onSetCustomKey}
                  onCopySingle={onCopySingle}
                  onReportIssue={onReportIssue}
                />
              )
            )}
          </div>
        </div>
      ) : (
        <section className="overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <h2 className="text-[11.5px] font-bold uppercase tracking-[0.7px] text-[var(--ink-muted)]">
              Questions ({filteredLeafCount})
            </h2>
            <button
              type="button"
              onClick={() => onChangeViewMode('list')}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 text-[11.5px] font-bold text-[var(--ink-heading)] hover:border-[var(--blue)] cursor-pointer"
            >
              <LayoutList className="h-3.5 w-3.5" />
              <span>List Mode</span>
            </button>
          </div>

          <div className="divide-y divide-[var(--border)]">
            {filteredQuestions.map((q) => {
              const compactTag = getCompactLectureRowTag(q);

              if (isGroupedCase(q)) {
                const cp = getCaseProgress(q, persisted);
                const subs = getNormalizedSubQuestions(q);
                const dotState: 'correct' | 'wrong' | 'saved' | 'partial' | 'idle' =
                  cp.wrong > 0
                    ? 'wrong'
                    : cp.total > 0 && cp.correct === cp.total
                      ? 'correct'
                      : cp.solved > 0
                        ? 'partial'
                        : cp.saved > 0
                          ? 'saved'
                          : 'idle';

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onStartStudyFocus(q.id)}
                    className="flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer sm:items-center"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center sm:mt-0">
                      {dotState === 'saved' ? (
                        <Star className="h-4 w-4 fill-[var(--amber)] text-[var(--amber)]" aria-label="Saved" />
                      ) : (
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            dotState === 'correct'
                              ? 'bg-[var(--emerald)]'
                              : dotState === 'wrong'
                                ? 'bg-[var(--crimson)]'
                                : dotState === 'partial'
                                  ? 'bg-[var(--blue)]'
                                  : 'bg-[var(--border-strong)]'
                          }`}
                          aria-label={dotState}
                        />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <span
                        dir="auto"
                        className="line-clamp-2 block text-[13.5px] font-medium leading-snug text-[var(--ink-strong)]"
                      >
                        <span className="mr-1 font-bold text-[var(--ink-muted)] tabular-nums">
                          {formatQuestionNum(q.num)} ·
                        </span>
                        <HighlightText text={q.stem} query={filter.search} />
                      </span>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-full bg-[var(--blue-soft)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--blue)] tabular-nums">
                          Case · {cp.solved}/{cp.total}
                        </span>
                        <div className="flex flex-wrap items-center gap-1" aria-label={`Sub-questions progress ${cp.solved} of ${cp.total}`}>
                          {subs.map((sub) => {
                            let subDot = 'bg-[var(--border-strong)]';
                            if (sub.type === 'written') {
                              const g = persisted.writtenGrades[sub.id];
                              if (g === 'got_it') subDot = 'bg-[var(--emerald)]';
                              else if (g === 'need_review' || persisted.wrongBank[sub.id]) subDot = 'bg-[var(--crimson)]';
                            } else {
                              const picked = normalizeKey(persisted.answers[sub.id]);
                              if (picked) {
                                const eff = normalizeKey(persisted.customKeys[sub.id]) || normalizeKey(sub.answerKey);
                                if (eff) subDot = picked === eff ? 'bg-[var(--emerald)]' : 'bg-[var(--crimson)]';
                                else subDot = 'bg-[var(--blue)]';
                              } else if (persisted.wrongBank[sub.id]) {
                                subDot = 'bg-[var(--crimson)]';
                              }
                            }
                            return (
                              <span
                                key={sub.id}
                                title={`${sub.label} (${sub.type.toUpperCase()})`}
                                className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold ${
                                  subDot === 'bg-[var(--border-strong)]'
                                    ? 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
                                    : `${subDot} text-white`
                                }`}
                              >
                                {sub.label}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <span className="shrink-0 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-bold text-[var(--ink-heading)] tabular-nums">
                      {compactTag}
                    </span>
                  </button>
                );
              }

              const isSaved = Boolean(persisted.saved[q.id]);
              const isWrong = Boolean(persisted.wrongBank[q.id]);
              let dotState: 'correct' | 'wrong' | 'saved' | 'idle' = 'idle';
              if (isWrittenLikeQuestion(q)) {
                const g = persisted.writtenGrades[q.id];
                if (g === 'got_it') dotState = 'correct';
                else if (g === 'need_review' || isWrong) dotState = 'wrong';
                else if (isSaved) dotState = 'saved';
              } else {
                const picked = persisted.answers[q.id];
                if (picked) {
                  const ev = evaluateMcqAnswer(q, picked, persisted.customKeys);
                  if (ev === true) dotState = isSaved ? 'saved' : 'correct';
                  else if (ev === false) dotState = 'wrong';
                  else if (isSaved) dotState = 'saved';
                } else if (isSaved) {
                  dotState = 'saved';
                }
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => onStartStudyFocus(q.id)}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                    {dotState === 'saved' ? (
                      <Star className="h-4 w-4 fill-[var(--amber)] text-[var(--amber)]" aria-label="Saved" />
                    ) : (
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          dotState === 'correct'
                            ? 'bg-[var(--emerald)]'
                            : dotState === 'wrong'
                              ? 'bg-[var(--crimson)]'
                              : 'bg-[var(--border-strong)]'
                        }`}
                        aria-label={dotState}
                      />
                    )}
                  </span>

                  <span
                    dir="auto"
                    className="line-clamp-2 flex-1 text-[13.5px] font-medium leading-snug text-[var(--ink-strong)]"
                  >
                    <span className="mr-1 font-bold text-[var(--ink-muted)] tabular-nums">
                      {formatQuestionNum(q.num)} ·
                    </span>
                    <HighlightText text={q.stem} query={filter.search} />
                  </span>

                  <span className="shrink-0 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-bold text-[var(--ink-heading)] tabular-nums">
                    {compactTag}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <FoldedFiltersSheet
        isOpen={filtersOpen}
        filter={filter}
        questionsForSources={lectureQuestions}
        matchingCount={filteredLeafCount}
        onClose={() => setFiltersOpen(false)}
        onChangeFilter={(updater) => {
          setPage(1);
          onChangeFilter(updater);
        }}
        onShuffle={() =>
          onChangeFilter((p) => ({ ...p, shuffledIds: shuffleArray(filteredQuestions.map((q) => q.id)) }))
        }
        onResetAll={() => {
          setPage(1);
          onResetFilters();
        }}
      />
    </main>
  );
}
