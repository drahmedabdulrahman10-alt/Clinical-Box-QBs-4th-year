import { useLayoutEffect, useMemo, useState } from 'react';
import { Clock, Play, X } from 'lucide-react';
import type { ExamConfig, Lecture, Question } from '../types/qbank.ts';
import { getLectureDivisions, getUniqueSections } from '../utils/qbankLogic.ts';

interface ExamSetupModalProps {
  isOpen: boolean;
  subjectName: string;
  subjectDivisions?: string[];
  initialDivision?: string;
  lectures: Lecture[];
  questions: Question[];
  onClose: () => void;
  onStartExam: (config: ExamConfig) => void;
}

export function ExamSetupModal({
  isOpen,
  subjectName,
  subjectDivisions,
  initialDivision = 'all',
  lectures,
  questions,
  onClose,
  onStartExam,
}: ExamSetupModalProps) {
  const questionCountByLecture = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of questions) {
      map.set(q.lectureId, (map.get(q.lectureId) || 0) + 1);
    }
    return map;
  }, [questions]);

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
  const [timed, setTimed] = useState<boolean>(true);
  const [durationMinutes, setDurationMinutes] = useState<number>(25);

  // Sync division & lecture selection synchronously before paint whenever the modal opens
  useLayoutEffect(() => {
    if (!isOpen) return;
    const matchedDiv =
      initialDivision !== 'all' && divisions.some((d) => d.group === initialDivision)
        ? initialDivision
        : 'all';
    setActiveDivision(matchedDiv);
    setSection('all');
    if (matchedDiv === 'all') {
      setSelectedLectureIds(examLectures.map((l) => l.id));
    } else {
      const divObj = divisions.find((d) => d.group === matchedDiv);
      setSelectedLectureIds(divObj ? divObj.lectures.map((l) => l.id) : examLectures.map((l) => l.id));
    }
  }, [isOpen, initialDivision, divisions, examLectures]);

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

  // Dynamic sections based on currently selected lectures
  const sections = useMemo(() => {
    if (validLectureIds.length === 0) return getUniqueSections(questions);
    const lecSet = new Set(validLectureIds);
    return getUniqueSections(questions.filter((q) => lecSet.has(q.lectureId)));
  }, [questions, validLectureIds]);

  const matchingCount = useMemo(() => {
    if (validLectureIds.length === 0) return 0;
    const lecSet = new Set(validLectureIds);
    return questions.filter((q) => {
      if (!lecSet.has(q.lectureId)) return false;
      if (section !== 'all' && q.section !== section) return false;
      if (!includeWritten && q.type === 'written') return false;
      if (q.incomplete && q.type !== 'written' && q.options.length === 0) return false;
      return true;
    }).length;
  }, [questions, validLectureIds, section, includeWritten]);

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

  const handleStart = () => {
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
    });
  };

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
          <div>
            <h2 id="exam-modal-title" className="text-lg font-bold text-[var(--ink-strong)]">
              Build Custom Exam
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">{subjectName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-strong)] cursor-pointer"
            aria-label="Close Exam Builder"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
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
                  All ({questions.length.toLocaleString()})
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
            <div className="cb-scroll max-h-[195px] space-y-3 overflow-y-auto rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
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
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--bg-canvas)] px-6 py-4">
          <span className="text-xs font-semibold text-[var(--ink-muted)]">
            Eligible pool: <strong className="text-[var(--ink-strong)]">{matchingCount}</strong> questions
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
              disabled={matchingCount === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--blue)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--blue-hover)] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              Start Exam
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
