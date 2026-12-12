import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  FileText,
  FilterX,
  Layers,
  LayoutList,
  Menu,
  RotateCcw,
  Search,
  Shuffle,
  Star,
} from 'lucide-react';
import type {
  EnrichedQuestion,
  ExamSession,
  FilterState,
  Lecture,
  PageSizeOption,
  PersistedState,
  Question,
  StatusFilter,
  SubjectIndexEntry,
  SubjectMeta,
  WorkspaceScope,
  WrittenGrade,
} from '../types/qbank.ts';
import {
  cleanLectureNoteText,
  countLectureProgress,
  filterQuestions,
  getLectureDivisions,
  getUniqueSections,
  paginateItems,
  shuffleArray,
} from '../utils/qbankLogic.ts';
import { ClinicalBoxLogo } from './ClinicalBoxLogo.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { ExamBanner } from './ExamBanner.tsx';
import { FlashcardDeckView } from './FlashcardDeckView.tsx';
import { PaginationBar } from './PaginationBar.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { Sidebar } from './Sidebar.tsx';
import { WrittenFlashcard } from './WrittenFlashcard.tsx';

interface WorkspaceViewProps {
  scope: WorkspaceScope;
  subjectMeta: SubjectMeta | null;
  lectures: Lecture[];
  allQuestions: (Question | EnrichedQuestion)[];
  subjectsIndex: SubjectIndexEntry[];
  persisted: PersistedState;
  stats: { solved: number; wrong: number; saved: number };
  isLoadingData: boolean;
  // Filter state
  filter: FilterState;
  onChangeFilter: (updater: (prev: FilterState) => FilterState) => void;
  onResetFilters: () => void;
  // Global view subject sub-filter
  selectedGlobalSubjectId: string;
  onSelectGlobalSubject: (subjectId: string) => void;
  globalSubjectCounts: Record<string, number>;
  // Review subset (e.g. after Exam Results)
  reviewQuestionIds: string[] | null;
  reviewBannerLabel: string | null;
  onExitReviewFilter: () => void;
  // Active Exam
  examSession: ExamSession | null;
  onSelectExamOption: (questionId: string, optionKey: string) => void;
  onGradeExamWritten: (questionId: string, grade: WrittenGrade) => void;
  onSubmitExam: () => void;
  // Study interactions
  onSelectStudyOption: (questionId: string, optionKey: string) => void;
  onClearStudyOption: (questionId: string) => void;
  onGradeWritten: (questionId: string, grade: WrittenGrade) => void;
  onChangeWrittenAnswer: (questionId: string, value: string) => void;
  onToggleSave: (questionId: string) => void;
  onMarkMastered: (questionId: string) => void;
  onChangeNote: (questionId: string, value: string) => void;
  onSetCustomKey: (questionId: string, key: string | null) => void;
  // Copy
  copyWithAnswer: boolean;
  onToggleCopyWithAnswer: (val: boolean) => void;
  onCopySingle: (q: Question) => void;
  onCopyTopic: (label: string, qs: Question[]) => void;
  // Sidebar footer & reporting
  onExport: () => void;
  onTriggerImport: () => void;
  onRequestResetProgress: () => void;
  onResetLecture: (lectureId: string) => void;
  onReportIssue?: (q: Question) => void;
  onLogoClick?: () => void;
}

const STATUS_PILLS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All Types' },
  { id: 'mcq', label: 'MCQ / T&F' },
  { id: 'written', label: 'Written Flashcards' },
  { id: 'repeated', label: 'Repeated' },
  { id: 'saved', label: 'Saved ★' },
  { id: 'wrong', label: 'Wrong ✗' },
  { id: 'unanswered', label: 'Unanswered' },
  { id: 'notes', label: 'With Notes' },
];

export function WorkspaceView({
  scope,
  subjectMeta,
  lectures,
  allQuestions,
  subjectsIndex,
  persisted,
  stats,
  isLoadingData,
  filter,
  onChangeFilter,
  onResetFilters,
  selectedGlobalSubjectId,
  onSelectGlobalSubject,
  globalSubjectCounts,
  reviewQuestionIds,
  reviewBannerLabel,
  onExitReviewFilter,
  examSession,
  onSelectExamOption,
  onGradeExamWritten,
  onSubmitExam,
  onSelectStudyOption,
  onClearStudyOption,
  onGradeWritten,
  onChangeWrittenAnswer,
  onToggleSave,
  onMarkMastered,
  onChangeNote,
  onSetCustomKey,
  copyWithAnswer,
  onToggleCopyWithAnswer,
  onCopySingle,
  onCopyTopic,
  onExport,
  onTriggerImport,
  onRequestResetProgress,
  onResetLecture,
  onReportIssue,
  onLogoClick,
}: WorkspaceViewProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(25);
  const [focusedQuestionId, setFocusedQuestionId] = useState<string | null>(null);
  const [revealedMap, setRevealedMap] = useState<Record<string, boolean>>({});
  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});
  const [allAnswersRevealed, setAllAnswersRevealed] = useState(false);
  const [deckView, setDeckView] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [resetLectureDialogOpen, setResetLectureDialogOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const isExamMode = Boolean(examSession);
  const isGlobalView = scope.kind !== 'subject';

  // Divisions for multi-division subjects (e.g. Internal Medicine's 3 chapters)
  const divisions = useMemo(
    () =>
      isGlobalView
        ? []
        : getLectureDivisions(lectures, allQuestions, subjectMeta?.divisions),
    [isGlobalView, lectures, allQuestions, subjectMeta?.divisions]
  );

  // Sections dynamically derived from current division / lecture subset
  const uniqueSections = useMemo(() => {
    if (isGlobalView) return getUniqueSections(allQuestions);
    let base = allQuestions;
    if (filter.division !== 'all') {
      const divLecIds = new Set(
        lectures.filter((l) => l.group === filter.division).map((l) => l.id)
      );
      base = base.filter((q) => divLecIds.has(q.lectureId));
    }
    if (filter.lectureId !== 'all') {
      base = base.filter((q) => q.lectureId === filter.lectureId);
    }
    return getUniqueSections(base);
  }, [isGlobalView, allQuestions, lectures, filter.division, filter.lectureId]);

  // Base questions list (either Exam questions, Review subset, Global-filtered, or Full Subject)
  const scopedQuestions = useMemo(() => {
    if (examSession) {
      const qMap = new Map(allQuestions.map((q) => [q.id, q]));
      return examSession.questionIds
        .map((id) => qMap.get(id))
        .filter((q): q is Question | EnrichedQuestion => Boolean(q));
    }

    let list = allQuestions;

    if (reviewQuestionIds) {
      const set = new Set(reviewQuestionIds);
      list = list.filter((q) => set.has(q.id));
    }

    if (isGlobalView && selectedGlobalSubjectId !== 'all') {
      list = list.filter((q) => (q as EnrichedQuestion).subjectId === selectedGlobalSubjectId);
    }

    return list;
  }, [examSession, allQuestions, reviewQuestionIds, isGlobalView, selectedGlobalSubjectId]);

  const deferredSearch = useDeferredValue(filter.search);

  const filteredQuestions = useMemo(() => {
    if (examSession) return scopedQuestions;
    const effectiveFilter =
      deferredSearch === filter.search ? filter : { ...filter, search: deferredSearch };
    return filterQuestions(scopedQuestions, effectiveFilter, persisted, lectures);
  }, [examSession, scopedQuestions, filter, deferredSearch, persisted, lectures]);

  // Written questions in current filtered result (for Deck Mode)
  const writtenInFiltered = useMemo(
    () => filteredQuestions.filter((q) => q.type === 'written'),
    [filteredQuestions]
  );

  // Reset pagination to page 1 when filters or scope change
  useEffect(() => {
    setPage(1);
  }, [
    filter.division,
    filter.lectureId,
    filter.section,
    filter.status,
    filter.search,
    selectedGlobalSubjectId,
    scope,
    reviewQuestionIds,
  ]);

  // Reset long-notes collapse state and lecture reset dialog when switching lectures
  useEffect(() => {
    setNotesExpanded(false);
    setResetLectureDialogOpen(false);
  }, [filter.lectureId, scope]);

  // Turn off Deck View if there are no written questions or entering exam mode
  useEffect(() => {
    if (isExamMode || writtenInFiltered.length === 0) {
      setDeckView(false);
    }
  }, [isExamMode, writtenInFiltered.length]);

  const pagination = useMemo(() => {
    if (isExamMode) {
      return paginateItems(filteredQuestions, 1, 'all');
    }
    return paginateItems(filteredQuestions, page, pageSize);
  }, [filteredQuestions, page, pageSize, isExamMode]);

  const visibleQuestions = pagination.items;

  // Keep focused question valid
  useEffect(() => {
    if (visibleQuestions.length === 0) {
      setFocusedQuestionId(null);
      return;
    }
    if (!focusedQuestionId || !visibleQuestions.some((q) => q.id === focusedQuestionId)) {
      setFocusedQuestionId(visibleQuestions[0].id);
    }
  }, [visibleQuestions, focusedQuestionId]);

  const toggleRevealSingle = useCallback((qId: string) => {
    setRevealedMap((prev) => ({ ...prev, [qId]: !prev[qId] }));
  }, []);

  const toggleFlipSingle = useCallback((qId: string) => {
    setFlippedMap((prev) => ({ ...prev, [qId]: !prev[qId] }));
  }, []);

  const handleToggleAllAnswers = () => {
    const next = !allAnswersRevealed;
    setAllAnswersRevealed(next);
    const nextRevealed: Record<string, boolean> = {};
    const nextFlipped: Record<string, boolean> = {};
    for (const q of visibleQuestions) {
      if (q.type === 'written') {
        nextFlipped[q.id] = next;
      } else {
        nextRevealed[q.id] = next;
      }
    }
    setRevealedMap(nextRevealed);
    setFlippedMap(nextFlipped);
  };

  const handleShuffle = () => {
    const shuffled = shuffleArray(filteredQuestions.map((q) => q.id));
    onChangeFilter((prev) => ({ ...prev, shuffledIds: shuffled }));
  };

  const scrollToQuestion = useCallback((qId: string) => {
    setFocusedQuestionId(qId);
    const el = document.getElementById(`qcard-${qId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const stepFocus = useCallback(
    (delta: number) => {
      if (visibleQuestions.length === 0) return;
      const idx = visibleQuestions.findIndex((q) => q.id === focusedQuestionId);
      const nextIdx = Math.max(0, Math.min(visibleQuestions.length - 1, (idx < 0 ? 0 : idx) + delta));
      scrollToQuestion(visibleQuestions[nextIdx].id);
    },
    [visibleQuestions, focusedQuestionId, scrollToQuestion]
  );

  // Desktop Keyboard Shortcuts: / to search, A-E or 1-5 to pick option, Space to reveal or flip
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (resetLectureDialogOpen) return;

      if (e.key === '/' && !inInput && !isExamMode) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (inInput || deckView) return;

      const focused = visibleQuestions.find((q) => q.id === focusedQuestionId) || visibleQuestions[0];
      if (!focused) return;

      // Space: Reveal answer (MCQ/TF in study mode) or Flip flashcard (Written)
      if (e.code === 'Space') {
        if (focused.type === 'written') {
          e.preventDefault();
          toggleFlipSingle(focused.id);
        } else if (!isExamMode) {
          e.preventDefault();
          toggleRevealSingle(focused.id);
        }
        return;
      }

      // A-I or 1-9: Select MCQ/TF/EMQ option
      if (focused.type !== 'written' && focused.options.length > 0 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const keyLower = e.key.toLowerCase();
        const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
        let optionIdx = letters.indexOf(keyLower);
        if (optionIdx === -1 && /^[1-9]$/.test(keyLower)) {
          optionIdx = Number(keyLower) - 1;
        }
        if (optionIdx >= 0 && optionIdx < focused.options.length) {
          e.preventDefault();
          const chosen = focused.options[optionIdx];
          if (isExamMode) {
            onSelectExamOption(focused.id, chosen.key);
          } else {
            onSelectStudyOption(focused.id, chosen.key);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isExamMode,
    deckView,
    resetLectureDialogOpen,
    visibleQuestions,
    focusedQuestionId,
    toggleFlipSingle,
    toggleRevealSingle,
    onSelectExamOption,
    onSelectStudyOption,
  ]);

  // Compute current topic label for Print header & Copy Topic
  const activeLecture =
    scope.kind === 'subject' && filter.lectureId !== 'all'
      ? lectures.find((l) => l.id === filter.lectureId)
      : null;

  const activeLectureNotes = useMemo(() => {
    if (!activeLecture?.notes || activeLecture.notes.length === 0) return [];
    return activeLecture.notes.map(cleanLectureNoteText).filter(Boolean);
  }, [activeLecture]);

  const activeLectureTotalQuestions = useMemo(() => {
    if (!activeLecture) return 0;
    return allQuestions.filter((q) => q.lectureId === activeLecture.id).length;
  }, [activeLecture, allQuestions]);

  const activeLectureProgressCount = useMemo(() => {
    if (!activeLecture) return 0;
    return countLectureProgress(allQuestions, activeLecture.id, persisted);
  }, [activeLecture, allQuestions, persisted]);

  const handleConfirmResetLecture = () => {
    if (!activeLecture) return;
    const lectureQIds = new Set(
      allQuestions.filter((q) => q.lectureId === activeLecture.id).map((q) => q.id)
    );
    setRevealedMap((prev) => {
      const next: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!lectureQIds.has(k)) next[k] = v;
      }
      return next;
    });
    setFlippedMap((prev) => {
      const next: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!lectureQIds.has(k)) next[k] = v;
      }
      return next;
    });
    setAllAnswersRevealed(false);
    setResetLectureDialogOpen(false);
    onResetLecture(activeLecture.id);
  };

  const isNotesOnlyLecture = Boolean(
    activeLecture && activeLectureNotes.length > 0 && activeLectureTotalQuestions === 0
  );

  const activeDivisionObj =
    filter.division !== 'all'
      ? divisions.find((d) => d.group === filter.division) || null
      : null;

  const topicTitle = isExamMode
    ? `${examSession?.subjectName || 'Exam'} — Exam Session`
    : scope.kind === 'global_wrong'
      ? 'Global Wrong Bank'
      : scope.kind === 'global_saved'
        ? 'Global Saved Questions'
        : activeLecture
          ? `${subjectMeta?.name || ''} · ${activeLecture.code} ${activeLecture.shortTitle}`
          : activeDivisionObj
            ? `${subjectMeta?.name || ''} · ${activeDivisionObj.label}`
            : `${subjectMeta?.name || 'Subject'} · All Lectures`;

  const handleSelectDivisionPill = (divGroup: string) => {
    onChangeFilter((prev) => {
      let nextLectureId = prev.lectureId;
      if (divGroup !== 'all' && prev.lectureId !== 'all') {
        const lec = lectures.find((l) => l.id === prev.lectureId);
        if (!lec || lec.group !== divGroup) {
          nextLectureId = 'all';
        }
      }
      return {
        ...prev,
        division: divGroup,
        lectureId: nextLectureId,
        section: 'all',
        shuffledIds: null,
      };
    });
  };

  const handleSelectSidebarLecture = (lectureId: string) => {
    onChangeFilter((prev) => {
      if (lectureId === 'all') {
        return { ...prev, division: 'all', lectureId: 'all', section: 'all' };
      }
      const lec = lectures.find((l) => l.id === lectureId);
      const nextDivision =
        prev.division !== 'all' && lec && lec.group !== prev.division
          ? lec.group
          : prev.division;
      return { ...prev, division: nextDivision, lectureId, section: 'all' };
    });
  };

  const focusedQuestion = visibleQuestions.find((q) => q.id === focusedQuestionId) || visibleQuestions[0] || null;

  return (
    <div className="print-workspace-grid grid min-h-[calc(100vh-62px)] grid-cols-1 lg:grid-cols-[290px_1fr]">
      {/* Left Sidebar */}
      <Sidebar
        scope={scope}
        subjectMeta={subjectMeta}
        lectures={lectures}
        allQuestions={allQuestions}
        subjectsIndex={subjectsIndex}
        globalSubjectCounts={globalSubjectCounts}
        selectedGlobalSubjectId={selectedGlobalSubjectId}
        onSelectGlobalSubject={onSelectGlobalSubject}
        selectedDivision={filter.division}
        selectedLectureId={filter.lectureId}
        onSelectLecture={handleSelectSidebarLecture}
        persisted={persisted}
        stats={stats}
        isOpenMobile={drawerOpen}
        onCloseMobile={() => setDrawerOpen(false)}
        onExport={onExport}
        onTriggerImport={onTriggerImport}
        onRequestResetProgress={onRequestResetProgress}
        onLogoClick={onLogoClick}
      />

      {/* Main Column */}
      <main className="print-workspace-main mx-auto w-full max-w-[960px] px-3.5 pb-24 pt-5 sm:px-7">
        {/* Print-only Header */}
        <div className="print-only-header">
          <div className="flex items-center gap-2.5">
            <ClinicalBoxLogo size={32} forceLight />
            <div>
              <strong className="text-lg">Clinical Box QBank</strong>
              <div className="text-xs text-[#3D5671]">{topicTitle}</div>
            </div>
          </div>
          <div className="text-xs text-[#68819A]">
            {filteredQuestions.length} Questions · A4 Revision Sheet
          </div>
        </div>

        {/* Review Subset Banner (when reviewing after exam) */}
        {!isExamMode && reviewQuestionIds && reviewBannerLabel && (
          <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--blue)]/40 bg-[var(--blue-soft)] px-4 py-2.5">
            <span className="text-xs font-bold text-[var(--ink-strong)]">
              {reviewBannerLabel} ({reviewQuestionIds.length} Qs)
            </span>
            <button
              type="button"
              onClick={onExitReviewFilter}
              className="rounded-lg bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--blue)] border border-[var(--blue)]/30 hover:bg-[var(--blue)] hover:text-white cursor-pointer"
            >
              Show Full Subject
            </button>
          </div>
        )}

        {/* Active Exam Banner */}
        {examSession && (
          <ExamBanner
            session={examSession}
            focusedQuestionId={focusedQuestionId}
            onJumpToQuestion={scrollToQuestion}
            onSubmitExam={onSubmitExam}
          />
        )}

        {/* Study Mode Filter Panel */}
        {!isExamMode && (
          <section
            aria-label="Search and Filters"
            className="no-print mb-4 flex flex-col gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)]"
          >
            {/* Optional Division Filter Pills (when subject has multiple divisions/chapters) */}
            {!isGlobalView && divisions.length > 1 && (
              <div
                className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] pb-3"
                role="group"
                aria-label="Division Filter"
              >
                <button
                  type="button"
                  onClick={() => handleSelectDivisionPill('all')}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    filter.division === 'all'
                      ? 'border-[var(--blue)] bg-[var(--blue)] text-white shadow-[var(--shadow-sm)]'
                      : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)]'
                  }`}
                >
                  <span>All</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10.5px] font-bold tabular-nums ${
                      filter.division === 'all'
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
                    }`}
                  >
                    {allQuestions.length.toLocaleString()}
                  </span>
                </button>
                {divisions.map((div) => {
                  const isActive = filter.division === div.group;
                  return (
                    <button
                      key={div.group}
                      type="button"
                      onClick={() => handleSelectDivisionPill(div.group)}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                        isActive
                          ? 'border-[var(--blue)] bg-[var(--blue)] text-white shadow-[var(--shadow-sm)]'
                          : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)]'
                      }`}
                    >
                      <span>{div.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.2 text-[10.5px] font-bold tabular-nums ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
                        }`}
                      >
                        {div.questionCount.toLocaleString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Row 1: Search + Copy Topic + نسخ بالإجابة */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                <input
                  ref={searchInputRef}
                  type="search"
                  dir="auto"
                  value={filter.search}
                  onChange={(e) => onChangeFilter((prev) => ({ ...prev, search: e.target.value }))}
                  placeholder="Search questions, options, page (e.g. p.14), or notes... (/)"
                  aria-label="Search questions"
                  className="h-[38px] w-full rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] pl-9 pr-3.5 text-[13px] text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onCopyTopic(topicTitle, filteredQuestions)}
                  disabled={filteredQuestions.length === 0}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] disabled:opacity-45 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Topic</span>
                </button>
                <label className="inline-flex cursor-pointer select-none items-center gap-1.5 text-[12.5px] font-semibold text-[var(--ink-heading)]">
                  <input
                    type="checkbox"
                    checked={copyWithAnswer}
                    onChange={(e) => onToggleCopyWithAnswer(e.target.checked)}
                    className="h-4 w-4 accent-[var(--blue)]"
                  />
                  <span>نسخ بالإجابة</span>
                </label>
              </div>
            </div>

            {/* Row 2: Dynamic Section Pills */}
            {uniqueSections.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Section Filter">
                <button
                  type="button"
                  onClick={() => onChangeFilter((prev) => ({ ...prev, section: 'all' }))}
                  className={`h-7 rounded-[6px] border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    filter.section === 'all'
                      ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                      : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-body)] hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)]'
                  }`}
                >
                  All Sections
                </button>
                {uniqueSections.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => onChangeFilter((prev) => ({ ...prev, section: sec }))}
                    className={`h-7 rounded-[6px] border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                      filter.section === sec
                        ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                        : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-body)] hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)]'
                    }`}
                  >
                    {sec}
                  </button>
                ))}
              </div>
            )}

            {/* Row 3: Status / Type Pills */}
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Type and Status Filter">
              {STATUS_PILLS.map((pill) => {
                // Hide redundant pills in dedicated Global views
                if (scope.kind === 'global_wrong' && pill.id === 'wrong') return null;
                if (scope.kind === 'global_saved' && pill.id === 'saved') return null;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => onChangeFilter((prev) => ({ ...prev, status: pill.id }))}
                    className={`h-7 rounded-[6px] border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                      filter.status === pill.id
                        ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                        : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-body)] hover:border-[var(--border-strong)] hover:text-[var(--ink-strong)]'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {/* Row 4: Summary & Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
              <div className="text-xs font-semibold text-[var(--ink-muted)]">
                <strong className="text-[var(--ink-strong)]">{filteredQuestions.length.toLocaleString()}</strong>{' '}
                questions in view · <span className="text-[var(--ink-heading)]">{topicTitle}</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {writtenInFiltered.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDeckView((d) => !d)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                      deckView || filter.status === 'written'
                        ? 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald)] hover:bg-[var(--emerald)] hover:text-white'
                        : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)]'
                    }`}
                  >
                    {deckView ? <LayoutList className="h-3.5 w-3.5" /> : <Layers className="h-3.5 w-3.5" />}
                    <span>
                      {deckView ? 'List View' : `Flashcard Deck (${writtenInFiltered.length})`}
                    </span>
                  </button>
                )}

                {!deckView && (
                  <button
                    type="button"
                    onClick={handleToggleAllAnswers}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    {allAnswersRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    <span>{allAnswersRevealed ? 'Hide Answers' : 'Show Answers'}</span>
                  </button>
                )}

                {!deckView && (
                  <button
                    type="button"
                    onClick={handleShuffle}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    <span>Shuffle</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setDeckView(false);
                    onResetFilters();
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
                  title="Clear search, section, lecture, and status filters without clearing your saved progress"
                >
                  <FilterX className="h-3.5 w-3.5" />
                  <span>Reset Filters</span>
                </button>

                {activeLecture && !reviewQuestionIds && activeLectureProgressCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setResetLectureDialogOpen(true)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--crimson)]/35 bg-[var(--crimson-soft)] px-2.5 text-xs font-semibold text-[var(--crimson)] transition-colors hover:bg-[var(--crimson)] hover:text-white cursor-pointer"
                    title={`Reset ${activeLectureProgressCount} answered/studied ${
                      activeLectureProgressCount === 1 ? 'question' : 'questions'
                    } in this lecture (Wrong Bank, Saved, and Notes will NOT be deleted)`}
                    aria-label={`Reset Lecture ${activeLecture.code} ${activeLecture.shortTitle} (${activeLectureProgressCount} answered)`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset Lecture</span>
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Lecture Notes Banner (when a lecture has study notes) */}
        {!isExamMode && !isLoadingData && activeLecture && activeLectureNotes.length > 0 && (() => {
          const totalLen = activeLectureNotes.reduce((sum, n) => sum + n.length, 0);
          const isLong = totalLen > 450 && !isNotesOnlyLecture;
          const showFull = !isLong || notesExpanded;
          return (
            <section
              aria-label="Lecture Notes"
              className="mb-4 rounded-[14px] border border-[var(--blue)]/30 border-l-[4px] border-l-[var(--blue)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] bg-[var(--blue-soft)] text-[var(--blue)]">
                    <FileText className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-xs font-bold uppercase tracking-[0.45px] text-[var(--blue)]">
                    {isNotesOnlyLecture
                      ? `${activeLecture.code} · High-Yield Revision Notes`
                      : `Lecture Notes · ${activeLecture.code} ${activeLecture.shortTitle}`}
                  </span>
                </div>
                {isLong && (
                  <button
                    type="button"
                    onClick={() => setNotesExpanded((e) => !e)}
                    aria-expanded={notesExpanded}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
                  >
                    {notesExpanded ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" />
                        <span>Collapse Notes</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        <span>Expand Full Notes</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div
                className={`mt-2.5 space-y-2 text-[13.5px] leading-[1.65] text-[var(--ink-heading)] ${
                  isLong && notesExpanded ? 'cb-scroll max-h-[420px] overflow-y-auto pr-1.5' : ''
                }`}
              >
                {activeLectureNotes.map((noteText, idx) => (
                  <p
                    key={idx}
                    dir="auto"
                    className={`whitespace-pre-line ${!showFull ? 'line-clamp-3' : ''}`}
                  >
                    {noteText}
                  </p>
                ))}
              </div>
            </section>
          );
        })()}

        {/* Loading State */}
        {isLoadingData ? (
          <div className="space-y-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-[220px] animate-pulse rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)]"
              />
            ))}
          </div>
        ) : deckView && !isExamMode ? (
          <FlashcardDeckView
            questions={writtenInFiltered}
            showSubjectBadge={isGlobalView}
            persisted={persisted}
            flippedMap={flippedMap}
            onToggleFlip={toggleFlipSingle}
            onGrade={onGradeWritten}
            onChangeModelAnswer={onChangeWrittenAnswer}
            onToggleSave={onToggleSave}
            onMarkMastered={onMarkMastered}
            onChangeNote={onChangeNote}
            onCopySingle={onCopySingle}
            onReportIssue={onReportIssue}
            onShuffle={handleShuffle}
            onExitDeckView={() => setDeckView(false)}
          />
        ) : filteredQuestions.length === 0 ? (
          isNotesOnlyLecture ? (
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] px-5 py-4 text-center text-xs font-medium text-[var(--ink-muted)]">
              This high-yield section contains revision notes only (no MCQ or written questions).
            </div>
          ) : (
          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-12 text-center shadow-[var(--shadow-sm)]">
            <div className="text-base font-bold text-[var(--ink-strong)]">
              {scope.kind === 'global_wrong' && allQuestions.length === 0
                ? 'Your Global Wrong Bank is empty!'
                : scope.kind === 'global_saved' && allQuestions.length === 0
                  ? 'No saved high-yield questions yet'
                  : 'No questions match the current filters'}
            </div>
            <p className="mt-1.5 text-[13px] text-[var(--ink-muted)]">
              {scope.kind === 'global_wrong' && allQuestions.length === 0
                ? 'Missed MCQs and written cards marked "محتاج مراجعة" appear here automatically across all subjects.'
                : scope.kind === 'global_saved' && allQuestions.length === 0
                  ? 'Tap the ★ star icon on any question to build your cross-subject high-yield revision queue.'
                  : 'Try resetting your active filters or broadening your search term.'}
            </p>
            {allQuestions.length > 0 && (
              <button
                type="button"
                onClick={onResetFilters}
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--navy)] px-4 text-xs font-semibold text-white hover:bg-[var(--navy-hover)] cursor-pointer"
              >
                <FilterX className="h-3.5 w-3.5" />
                Reset Filters
              </button>
            )}
          </div>
          )
        ) : (
          <div className="space-y-4">
            {/* Top Pagination */}
            {!isExamMode && (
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
            )}

            {/* Question Cards List */}
            <div className="flex flex-col gap-4">
              {visibleQuestions.map((q, idx) => {
                const displayNumber = pagination.startIndex + idx;
                if (q.type === 'written') {
                  return (
                    <WrittenFlashcard
                      key={q.id}
                      question={q}
                      displayIndex={displayNumber}
                      showSubjectBadge={isGlobalView}
                      isFocused={focusedQuestionId === q.id}
                      onFocus={() => setFocusedQuestionId(q.id)}
                      isFlipped={Boolean(flippedMap[q.id])}
                      onToggleFlip={toggleFlipSingle}
                      isExamMode={isExamMode}
                      grade={
                        isExamMode
                          ? examSession?.examWrittenGrades[q.id] || null
                          : persisted.writtenGrades[q.id] || null
                      }
                      userModelAnswer={persisted.writtenAnswers[q.id] || ''}
                      isSaved={Boolean(persisted.saved[q.id])}
                      isInWrongBank={Boolean(persisted.wrongBank[q.id])}
                      note={persisted.notes[q.id] || ''}
                      onGrade={isExamMode ? onGradeExamWritten : onGradeWritten}
                      onChangeModelAnswer={onChangeWrittenAnswer}
                      onToggleSave={onToggleSave}
                      onMarkMastered={onMarkMastered}
                      onChangeNote={onChangeNote}
                      onCopySingle={onCopySingle}
                      onReportIssue={onReportIssue}
                    />
                  );
                }

                return (
                  <QuestionCard
                    key={q.id}
                    question={q}
                    displayIndex={displayNumber}
                    showSubjectBadge={isGlobalView}
                    isFocused={focusedQuestionId === q.id}
                    onFocus={() => setFocusedQuestionId(q.id)}
                    isExamMode={isExamMode}
                    selectedKey={
                      isExamMode
                        ? examSession?.examAnswers[q.id] || null
                        : persisted.answers[q.id] || null
                    }
                    customKeyOverride={persisted.customKeys[q.id] || null}
                    isSaved={Boolean(persisted.saved[q.id])}
                    isInWrongBank={Boolean(persisted.wrongBank[q.id])}
                    note={persisted.notes[q.id] || ''}
                    isRevealed={Boolean(revealedMap[q.id])}
                    onSelectOption={isExamMode ? onSelectExamOption : onSelectStudyOption}
                    onClearOption={isExamMode ? undefined : onClearStudyOption}
                    onToggleReveal={toggleRevealSingle}
                    onToggleSave={onToggleSave}
                    onMarkMastered={onMarkMastered}
                    onChangeNote={onChangeNote}
                    onSetCustomKey={onSetCustomKey}
                    onCopySingle={onCopySingle}
                    onReportIssue={onReportIssue}
                  />
                );
              })}
            </div>

            {/* Bottom Pagination */}
            {!isExamMode && pagination.totalPages > 1 && (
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
            )}
          </div>
        )}
      </main>

      {/* Mobile Bottom Action Bar */}
      <nav
        aria-label="Mobile Quick Actions"
        className="no-print fixed bottom-0 left-0 right-0 z-40 flex h-[58px] items-center justify-around border-t border-[var(--border)] bg-[var(--bg-surface)] px-2 lg:hidden"
      >
        <button
          type="button"
          onClick={() => stepFocus(-1)}
          className="flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10.5px] font-semibold text-[var(--ink-body)] cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Prev</span>
        </button>

        <button
          type="button"
          onClick={() => stepFocus(1)}
          className="flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10.5px] font-semibold text-[var(--ink-body)] cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" />
          <span>Next</span>
        </button>

        {!isExamMode && focusedQuestion && (
          <button
            type="button"
            onClick={() => {
              if (focusedQuestion.type === 'written') {
                toggleFlipSingle(focusedQuestion.id);
              } else {
                toggleRevealSingle(focusedQuestion.id);
              }
            }}
            className="flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10.5px] font-semibold text-[var(--blue)] cursor-pointer"
          >
            <Eye className="h-4 w-4" />
            <span>{focusedQuestion.type === 'written' ? 'Flip' : 'Answer'}</span>
          </button>
        )}

        {!isExamMode && focusedQuestion && (
          <button
            type="button"
            onClick={() => onToggleSave(focusedQuestion.id)}
            className={`flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
              persisted.saved[focusedQuestion.id] ? 'text-[var(--amber)]' : 'text-[var(--ink-body)]'
            }`}
          >
            <Star
              className={`h-4 w-4 ${persisted.saved[focusedQuestion.id] ? 'fill-current' : ''}`}
            />
            <span>Save</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10.5px] font-semibold text-[var(--ink-body)] cursor-pointer"
        >
          <Menu className="h-4 w-4" />
          <span>{isGlobalView ? 'Subjects' : 'Lectures'}</span>
        </button>
      </nav>

      {/* Safe Confirmation Dialog for Per-Lecture Reset */}
      {activeLecture && (
        <ConfirmDialog
          isOpen={resetLectureDialogOpen}
          title={`Reset ${activeLecture.code} ${activeLecture.shortTitle}?`}
          description={`This will reset ${activeLectureProgressCount} answered/studied ${
            activeLectureProgressCount === 1 ? 'question' : 'questions'
          } in this lecture so you can redo it from scratch. Your Wrong Bank entries, Starred/Saved bookmarks, and personal Notes will NOT be deleted.`}
          confirmLabel="Reset Lecture"
          onConfirm={handleConfirmResetLecture}
          onCancel={() => setResetLectureDialogOpen(false)}
        />
      )}
    </div>
  );
}
