import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Clock, Play, Shuffle, X } from 'lucide-react';
import type {
  ExamConfig,
  ExamQuestionPool,
  Lecture,
  MistakesQuizConfig,
  PersistedState,
  Question,
} from '../types/qbank.ts';
import {
  computeExamPoolCounts,
  countAtomicQuestions,
  getLectureDivisions,
  getQuestionLeafCount,
} from '../utils/qbankLogic.ts';
import { getUniqueUnifiedSources } from '../utils/sourceNormalization.ts';

interface ExamSetupModalProps {
  isOpen: boolean;
  mode?: 'subject_exam' | 'mistakes_quiz';
  subjectName: string;
  subjectDivisions?: string[];
  initialDivision?: string;
  initialLectureIds?: string[];
  lectures: Lecture[];
  questions: Question[];
  persisted?: Pick<PersistedState, 'answers' | 'writtenGrades' | 'wrongBank' | 'saved'>;
  mistakesScopeLabel?: string;
  mistakesPoolCount?: number;
  onClose: () => void;
  onStartExam: (config: ExamConfig) => void;
  onStartMistakesQuiz?: (config: MistakesQuizConfig) => void;
}

const POOL_OPTIONS: {
  id: ExamQuestionPool;
  label: string;
  hint: string;
}[] = [
  { id: 'all', label: 'All Questions', hint: 'Full filtered pool' },
  { id: 'wrong', label: 'Wrong Questions Only ✗', hint: 'Your recorded mistakes' },
  { id: 'unanswered', label: 'Unanswered Only', hint: 'Not yet solved/graded' },
  { id: 'saved', label: 'Saved ★', hint: 'Starred high-yield' },
];

const EMPTY_POOL_STATE: Pick<
  PersistedState,
  'answers' | 'writtenGrades' | 'wrongBank' | 'saved'
> = {
  answers: {},
  writtenGrades: {},
  wrongBank: {},
  saved: {},
};

export function ExamSetupModal({
  isOpen,
  mode = 'subject_exam',
  subjectName,
  subjectDivisions,
  initialDivision = 'all',
  initialLectureIds,
  lectures,
  questions,
  persisted = EMPTY_POOL_STATE,
  mistakesScopeLabel = 'Global Wrong Bank',
  mistakesPoolCount = 0,
  onClose,
  onStartExam,
  onStartMistakesQuiz,
}: ExamSetupModalProps) {
  const questionCountByLecture = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of questions) {
      map.set(q.lectureId, (map.get(q.lectureId) || 0) + getQuestionLeafCount(q));
    }
    return map;
  }, [questions]);
  const totalAtomicQuestions = useMemo(() => countAtomicQuestions(questions), [questions]);

  // Only show lectures that have at least 1 question in the exam builder
  const examLectures = useMemo(
    () => lectures.filter((l) => (questionCountByLecture.get(l.id) || 0) > 0),
    [lectures, questionCountByLecture]
  );

  const divisions = useMemo(
    () => getLectureDivisions(examLectures, questions, subjectDivisions),
    [examLectures, questions, subjectDivisions]
  );

  const [activeDivision, setActiveDivision] = useState<string>(() =>
    initialDivision !== 'all' && divisions.some((d) => d.group === initialDivision)
      ? initialDivision
      : 'all'
  );
  const [selectedLectureIds, setSelectedLectureIds] = useState<string[]>(() =>
    examLectures.map((l) => l.id)
  );
  const [countMode, setCountMode] = useState<'20' | '50' | 'all' | 'custom'>('20');
  const [customCount, setCustomCount] = useState<number>(30);
  const [section, setSection] = useState<string>('all');
  const [includeWritten, setIncludeWritten] = useState<boolean>(false);
  const [questionPool, setQuestionPool] = useState<ExamQuestionPool>('all');
  const [timed, setTimed] = useState<boolean>(true);
  const [durationMinutes, setDurationMinutes] = useState<number>(25);

  // Mistakes Quiz state
  const [quizCountMode, setQuizCountMode] = useState<'10' | '20' | '30' | 'all' | 'custom'>('10');
  const [quizCustomCount, setQuizCustomCount] = useState<number>(15);
  const [quizTimed, setQuizTimed] = useState<boolean>(true);
  const [quizDurationMinutes, setQuizDurationMinutes] = useState<number>(10);
  const [quizShuffle, setQuizShuffle] = useState<boolean>(true);
  const userEditedQuizDurationRef = useRef<boolean>(false);

  const poolSize = Math.max(0, mistakesPoolCount);

  // Sync modal state synchronously before paint whenever opened
  useLayoutEffect(() => {
    if (!isOpen) return;
    if (mode === 'mistakes_quiz') {
      const defaultMode = poolSize <= 10 ? 'all' : '10';
      const initialCount = defaultMode === 'all' ? Math.max(1, poolSize) : 10;
      setQuizCountMode(defaultMode);
      setQuizCustomCount(Math.min(15, Math.max(1, poolSize)));
      setQuizTimed(true);
      setQuizDurationMinutes(initialCount);
      setQuizShuffle(true);
      userEditedQuizDurationRef.current = false;
      return;
    }

    const matchedDiv =
      initialDivision !== 'all' && divisions.some((d) => d.group === initialDivision)
        ? initialDivision
        : 'all';
    setActiveDivision(matchedDiv);
    setSection('all');
    setQuestionPool('all');
    if (initialLectureIds && initialLectureIds.length > 0) {
      setSelectedLectureIds(initialLectureIds);
    } else if (matchedDiv === 'all') {
      setSelectedLectureIds(examLectures.map((l) => l.id));
    } else {
      const divObj = divisions.find((d) => d.group === matchedDiv);
      setSelectedLectureIds(divObj ? divObj.lectures.map((l) => l.id) : examLectures.map((l) => l.id));
    }
  }, [isOpen, mode, poolSize, initialDivision, initialLectureIds, divisions, examLectures]);

  const handleSelectDivision = (divGroup: string) => {
    setActiveDivision(divGroup);
    setSection('all');
    if (divGroup === 'all') {
      setSelectedLectureIds(examLectures.map((l) => l.id));
    } else {
      const divObj = divisions.find((d) => d.group === divGroup);
      setSelectedLectureIds(divObj ? divObj.lectures.map((l) => l.id) : []);
    }
  };

  // Keep selected lectures synced if subject changes
  const validLectureIds = useMemo(() => {
    const validSet = new Set(examLectures.map((l) => l.id));
    return selectedLectureIds.filter((id) => validSet.has(id));
  }, [examLectures, selectedLectureIds]);

  const visibleDivisions = useMemo(
    () =>
      activeDivision === 'all'
        ? divisions
        : divisions.filter((d) => d.group === activeDivision),
    [divisions, activeDivision]
  );

  const visibleLectureIds = useMemo(
    () => visibleDivisions.flatMap((d) => d.lectures.map((l) => l.id)),
    [visibleDivisions]
  );

  // Dynamic unified sources based on currently selected lectures
  const sections = useMemo(() => {
    if (validLectureIds.length === 0) return getUniqueUnifiedSources(questions).map((s) => s.name);
    const lecSet = new Set(validLectureIds);
    return getUniqueUnifiedSources(questions.filter((q) => lecSet.has(q.lectureId))).map((s) => s.name);
  }, [questions, validLectureIds]);

  const poolCounts = useMemo(
    () =>
      computeExamPoolCounts(
        questions,
        {
          lectureIds: validLectureIds,
          section,
          includeWritten,
          requireLectureSelection: true,
        },
        persisted
      ),
    [questions, validLectureIds, section, includeWritten, persisted]
  );

  const matchingCount = poolCounts[questionPool];

  const effectiveQuizCount = useMemo(() => {
    if (poolSize === 0) return 0;
    if (quizCountMode === 'all') return poolSize;
    if (quizCountMode === 'custom') return Math.max(1, Math.min(poolSize, quizCustomCount));
    return Math.min(poolSize, Number(quizCountMode));
  }, [poolSize, quizCountMode, quizCustomCount]);

  if (!isOpen) return null;

  const toggleLecture = (id: string) => {
    setSelectedLectureIds((prev) => {
      const validSet = new Set(examLectures.map((l) => l.id));
      const base = prev.filter((x) => validSet.has(x));
      if (base.includes(id)) return base.filter((x) => x !== id);
      return [...base, id];
    });
  };

  const selectAllLectures = () => setSelectedLectureIds(visibleLectureIds);
  const clearAllLectures = () => setSelectedLectureIds([]);

  const handleSelectQuizCountMode = (nextMode: '10' | '20' | '30' | 'all' | 'custom') => {
    setQuizCountMode(nextMode);
    if (!userEditedQuizDurationRef.current && poolSize > 0) {
      const nextCount =
        nextMode === 'all'
          ? poolSize
          : nextMode === 'custom'
            ? Math.max(1, Math.min(poolSize, quizCustomCount))
            : Math.min(poolSize, Number(nextMode));
      setQuizDurationMinutes(Math.max(1, nextCount));
    }
  };

  const handleChangeQuizCustomCount = (val: number) => {
    const clamped = Math.max(1, val);
    setQuizCustomCount(clamped);
    if (!userEditedQuizDurationRef.current && poolSize > 0) {
      setQuizDurationMinutes(Math.max(1, Math.min(poolSize, clamped)));
    }
  };

  const handleStart = () => {
    if (mode === 'mistakes_quiz') {
      if (poolSize === 0) return;
      let questionCount: number | 'all' = 'all';
      if (quizCountMode === '10') questionCount = 10;
      else if (quizCountMode === '20') questionCount = 20;
      else if (quizCountMode === '30') questionCount = 30;
      else if (quizCountMode === 'custom') questionCount = Math.max(1, quizCustomCount);

      onStartMistakesQuiz?.({
        questionCount,
        timed: quizTimed,
        durationMinutes: Math.max(1, quizDurationMinutes),
        shuffle: quizShuffle,
      });
      return;
    }

    if (matchingCount === 0) return;
    let questionCount: number | 'all' = 'all';
    if (countMode === '20') questionCount = 20;
    else if (countMode === '50') questionCount = 50;
    else if (countMode === 'custom') questionCount = Math.max(1, customCount);

    onStartExam({
      lectureIds: validLectureIds,
      questionCount,
      section,
      includeWritten,
      timed,
      durationMinutes: Math.max(1, durationMinutes),
      questionPool,
    });
  };

  const selectedPoolLabel = POOL_OPTIONS.find((p) => p.id === questionPool)?.label || 'selected pool';

  return (
    <div
      className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-[#092A4E]/52 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-[580px] flex-col overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div className="min-w-0">
            <h2 id="exam-modal-title" className="text-lg font-bold text-[var(--ink-strong)]">
              {mode === 'mistakes_quiz' ? 'Start Mistakes Quiz' : 'Build Custom Exam'}
            </h2>
            <p className="truncate text-xs text-[var(--ink-muted)]">
              {mode === 'mistakes_quiz' ? mistakesScopeLabel : subjectName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-strong)] cursor-pointer"
            aria-label="Close Exam Builder"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        {mode === 'mistakes_quiz' ? (
          <div className="cb-scroll flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div className="rounded-[12px] border border-[var(--crimson)]/30 bg-[var(--crimson-soft)] px-4 py-3 text-xs">
              <div className="font-bold text-[var(--crimson)]">
                Scoped to current filtered Wrong Bank
              </div>
              <div className="mt-0.5 text-[var(--ink-heading)]">
                {mistakesScopeLabel} · <strong className="tabular-nums">{poolSize}</strong> active wrong{' '}
                {poolSize === 1 ? 'question' : 'questions'} ready for drill.
              </div>
            </div>

            {/* Quiz Question Count */}
            <div>
              <span className="mb-1.5 block text-xs font-bold text-[var(--ink-heading)]">
                Question Count
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: '10', label: '10 Qs' },
                    { id: '20', label: '20 Qs' },
                    { id: '30', label: '30 Qs' },
                    { id: 'all', label: `All (${poolSize})` },
                    { id: 'custom', label: 'Custom' },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => handleSelectQuizCountMode(chip.id)}
                    className={`h-[34px] rounded-[10px] border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                      quizCountMode === chip.id
                        ? 'border-[var(--crimson)] bg-[var(--crimson)] text-white'
                        : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--crimson)]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}

                {quizCountMode === 'custom' && (
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, poolSize)}
                    value={quizCustomCount}
                    onChange={(e) =>
                      handleChangeQuizCustomCount(Math.max(1, Number(e.target.value) || 1))
                    }
                    aria-label="Custom mistakes quiz question count"
                    className="h-[34px] w-24 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-strong)]"
                  />
                )}
              </div>
            </div>

            {/* Timer + Shuffle */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ink-heading)]">
                  <input
                    type="checkbox"
                    checked={quizTimed}
                    onChange={(e) => setQuizTimed(e.target.checked)}
                    className="h-4 w-4 accent-[var(--blue)]"
                  />
                  <Clock className="h-3.5 w-3.5 text-[var(--blue)]" />
                  <span>Timer (min)</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={300}
                  disabled={!quizTimed}
                  value={quizDurationMinutes}
                  onChange={(e) => {
                    userEditedQuizDurationRef.current = true;
                    setQuizDurationMinutes(Math.max(1, Number(e.target.value) || 1));
                  }}
                  aria-label="Mistakes quiz duration in minutes"
                  className="h-7 w-16 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-center text-xs font-bold text-[var(--ink-strong)] disabled:opacity-45"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3 text-xs font-semibold text-[var(--ink-heading)]">
                <input
                  type="checkbox"
                  checked={quizShuffle}
                  onChange={(e) => setQuizShuffle(e.target.checked)}
                  className="h-4 w-4 accent-[var(--blue)]"
                />
                <Shuffle className="h-3.5 w-3.5 text-[var(--blue)]" />
                <span>Shuffle Order</span>
              </label>
            </div>

            <p className="text-[11.5px] leading-relaxed text-[var(--ink-muted)]">
              Correct answers automatically clear questions from your Wrong Bank on submission; missed items stay in Wrong Bank with an updated miss count.
            </p>

            {poolSize === 0 && (
              <div className="flex items-start gap-2 rounded-[10px] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs font-semibold text-[#92400E] dark:text-[var(--amber)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>No active wrong questions match the current filters. Reset filters or pick another scope to start a quiz.</span>
              </div>
            )}
          </div>
        ) : (
          <div className="cb-scroll flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {/* Optional Division Quick Filter Pills */}
            {divisions.length > 1 && (
              <div>
                <span className="mb-1.5 block text-xs font-bold text-[var(--ink-heading)]">
                  Division / Chapter
                </span>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Exam Division Filter">
                  <button
                    type="button"
                    onClick={() => handleSelectDivision('all')}
                    className={`h-7 rounded-[6px] border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                      activeDivision === 'all'
                        ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                        : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-body)] hover:border-[var(--blue)]'
                    }`}
                  >
                    All ({totalAtomicQuestions.toLocaleString()})
                  </button>
                  {divisions.map((div) => (
                    <button
                      key={div.group}
                      type="button"
                      onClick={() => handleSelectDivision(div.group)}
                      className={`h-7 rounded-[6px] border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                        activeDivision === div.group
                          ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                          : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-body)] hover:border-[var(--blue)]'
                      }`}
                    >
                      {div.label} ({div.questionCount.toLocaleString()})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Lecture selection */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--ink-heading)]">
                  Select Lectures ({validLectureIds.length} / {visibleLectureIds.length})
                </span>
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={selectAllLectures}
                    className="text-[var(--blue)] hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <span className="text-[var(--border-strong)]">|</span>
                  <button
                    type="button"
                    onClick={clearAllLectures}
                    className="text-[var(--ink-muted)] hover:text-[var(--crimson)] cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="cb-scroll max-h-[175px] space-y-3 overflow-y-auto rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
                {visibleDivisions.map((div) => (
                  <div key={div.group}>
                    {visibleDivisions.length > 1 && (
                      <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.5px] text-[var(--ink-muted)]">
                        {div.label} ({div.questionCount.toLocaleString()} Qs)
                      </div>
                    )}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {div.lectures.map((lec) => {
                        const checked = validLectureIds.includes(lec.id);
                        return (
                          <label
                            key={lec.id}
                            className="flex cursor-pointer items-center gap-2 text-xs text-[var(--ink-heading)]"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleLecture(lec.id)}
                              className="h-4 w-4 shrink-0 accent-[var(--blue)]"
                            />
                            <span className="truncate">
                              <strong className="text-[var(--ink-strong)]">{lec.code}</strong> · {lec.shortTitle}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Question Pool Selector */}
            <div>
              <span className="mb-1.5 block text-xs font-bold text-[var(--ink-heading)]">
                Question Pool
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Question Pool">
                {POOL_OPTIONS.map((opt) => {
                  const count = poolCounts[opt.id];
                  const isSelected = questionPool === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setQuestionPool(opt.id)}
                      className={`flex items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[var(--blue)] bg-[var(--blue-soft)]'
                          : 'border-[var(--border)] bg-[var(--bg-canvas)] hover:border-[var(--blue)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`truncate text-xs font-bold ${
                            isSelected ? 'text-[var(--blue)]' : 'text-[var(--ink-strong)]'
                          }`}
                        >
                          {opt.label}
                        </div>
                        <div className="truncate text-[10.5px] text-[var(--ink-muted)]">
                          {opt.hint}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                          isSelected
                            ? 'bg-[var(--blue)] text-white'
                            : 'bg-[var(--bg-subtle)] text-[var(--ink-heading)]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section Filter */}
            <div>
              <label htmlFor="exam-section-select" className="mb-1.5 block text-xs font-bold text-[var(--ink-heading)]">
                Section Filter
              </label>
              <select
                id="exam-section-select"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className="h-[38px] w-full rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-[13px] font-medium text-[var(--ink-strong)]"
              >
                <option value="all">All Sections</option>
                {sections.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>

            {/* Question Count */}
            <div>
              <span className="mb-1.5 block text-xs font-bold text-[var(--ink-heading)]">
                Question Count
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: '20', label: '20 Qs' },
                    { id: '50', label: '50 Qs' },
                    { id: 'all', label: `All (${matchingCount})` },
                    { id: 'custom', label: 'Custom' },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setCountMode(chip.id)}
                    className={`h-[34px] rounded-[10px] border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                      countMode === chip.id
                        ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                        : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}

                {countMode === 'custom' && (
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, matchingCount)}
                    value={customCount}
                    onChange={(e) => setCustomCount(Math.max(1, Number(e.target.value) || 1))}
                    aria-label="Custom question count"
                    className="h-[34px] w-24 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-strong)]"
                  />
                )}
              </div>
            </div>

            {/* Written Toggle + Timer */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3 text-xs font-semibold text-[var(--ink-heading)]">
                <input
                  type="checkbox"
                  checked={includeWritten}
                  onChange={(e) => setIncludeWritten(e.target.checked)}
                  className="h-4 w-4 accent-[var(--blue)]"
                />
                <span>Include Written Flashcards</span>
              </label>

              <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ink-heading)]">
                  <input
                    type="checkbox"
                    checked={timed}
                    onChange={(e) => setTimed(e.target.checked)}
                    className="h-4 w-4 accent-[var(--blue)]"
                  />
                  <Clock className="h-3.5 w-3.5 text-[var(--blue)]" />
                  <span>Timer (min)</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={300}
                  disabled={!timed}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value) || 10))}
                  aria-label="Exam duration in minutes"
                  className="h-7 w-16 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-center text-xs font-bold text-[var(--ink-strong)] disabled:opacity-45"
                />
              </div>
            </div>

            {matchingCount === 0 && (
              <div className="flex items-start gap-2 rounded-[10px] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs font-semibold text-[#92400E] dark:text-[var(--amber)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {validLectureIds.length === 0
                    ? 'Select at least one lecture above to include questions in your exam.'
                    : `No matching questions in "${selectedPoolLabel}" for the selected lectures/filters. Switch Question Pool or enable Written Flashcards.`}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--bg-canvas)] px-6 py-4">
          <span className="text-xs font-semibold text-[var(--ink-muted)]">
            {mode === 'mistakes_quiz' ? (
              <>
                Quiz size:{' '}
                <strong className="text-[var(--ink-strong)]">{effectiveQuizCount}</strong> of{' '}
                {poolSize} questions
              </>
            ) : (
              <>
                Eligible pool:{' '}
                <strong className="text-[var(--ink-strong)]">{matchingCount}</strong> questions
              </>
            )}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleStart}
              disabled={mode === 'mistakes_quiz' ? poolSize === 0 : matchingCount === 0}
              className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] px-4 text-xs font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer ${
                mode === 'mistakes_quiz'
                  ? 'bg-[var(--crimson)] hover:opacity-90'
                  : 'bg-[var(--blue)] hover:bg-[var(--blue-hover)]'
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              {mode === 'mistakes_quiz' ? 'Start Mistakes Quiz' : 'Start Exam'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
