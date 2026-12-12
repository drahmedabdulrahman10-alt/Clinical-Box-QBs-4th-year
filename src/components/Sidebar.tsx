import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Layers,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  EnrichedQuestion,
  Lecture,
  PersistedState,
  Question,
  SubjectIndexEntry,
  SubjectMeta,
  WorkspaceScope,
} from '../types/qbank.ts';
import { getLectureDivisions, isQuestionSolved } from '../utils/qbankLogic.ts';
import { ClinicalBoxLogo } from './ClinicalBoxLogo.tsx';

interface SidebarProps {
  scope: WorkspaceScope;
  subjectMeta: SubjectMeta | null;
  lectures: Lecture[];
  allQuestions: Question[];
  subjectsIndex: SubjectIndexEntry[];
  globalSubjectCounts: Record<string, number>;
  selectedGlobalSubjectId: string; // 'all' or subjectId
  onSelectGlobalSubject: (subjectId: string) => void;
  selectedDivision?: string; // 'all' or division group name
  onSelectDivision?: (division: string) => void;
  selectedLectureId: string; // 'all' or lecture.id
  onSelectLecture: (lectureId: string) => void;
  persisted: PersistedState;
  stats: { solved: number; wrong: number; saved: number };
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onExport: () => void;
  onTriggerImport: () => void;
  onRequestResetProgress: () => void;
  onLogoClick?: () => void;
  isExamMode?: boolean;
}

export function Sidebar({
  scope,
  subjectMeta,
  lectures,
  allQuestions,
  subjectsIndex,
  globalSubjectCounts,
  selectedGlobalSubjectId,
  onSelectGlobalSubject,
  selectedDivision = 'all',
  onSelectDivision,
  selectedLectureId,
  onSelectLecture,
  persisted,
  stats,
  isOpenMobile,
  onCloseMobile,
  onExport,
  onTriggerImport,
  onRequestResetProgress,
  onLogoClick,
  isExamMode = false,
}: SidebarProps) {
  const isSubjectMode = scope.kind === 'subject';
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Reset collapse state when switching subjects so all divisions start expanded
  useEffect(() => {
    setCollapsedGroups({});
  }, [subjectMeta?.id]);

  // Ensure the division containing the active lecture or selected division stays expanded
  useEffect(() => {
    if (selectedDivision !== 'all') {
      setCollapsedGroups((prev) => (prev[selectedDivision] ? { ...prev, [selectedDivision]: false } : prev));
    }
  }, [selectedDivision]);

  useEffect(() => {
    if (selectedLectureId === 'all') return;
    const lec = lectures.find((l) => l.id === selectedLectureId);
    if (lec?.group) {
      setCollapsedGroups((prev) => (prev[lec.group] ? { ...prev, [lec.group]: false } : prev));
    }
  }, [selectedLectureId, lectures]);

  // Precompute question counts and solved counts per lecture
  const lecCounts = useMemo(() => {
    const map = new Map<string, { total: number; solved: number }>();
    if (isSubjectMode) {
      for (const q of allQuestions) {
        const entry = map.get(q.lectureId) || { total: 0, solved: 0 };
        entry.total += 1;
        if (isQuestionSolved(q, persisted)) entry.solved += 1;
        map.set(q.lectureId, entry);
      }
    }
    return map;
  }, [isSubjectMode, allQuestions, persisted]);

  // Live wrong counts per lecture for active subject in Global Wrong Bank
  const lecWrongCounts = useMemo(() => {
    const map = new Map<string, number>();
    if (scope.kind === 'global_wrong' && selectedGlobalSubjectId !== 'all' && lectures.length > 0) {
      for (const q of allQuestions) {
        if (
          (q as EnrichedQuestion).subjectId === selectedGlobalSubjectId &&
          persisted.wrongBank[q.id]
        ) {
          map.set(q.lectureId, (map.get(q.lectureId) || 0) + 1);
        }
      }
    }
    return map;
  }, [scope.kind, selectedGlobalSubjectId, lectures.length, allQuestions, persisted.wrongBank]);

  // Dynamically group lectures by their `group` property
  const groupedLectures = useMemo(
    () =>
      getLectureDivisions(
        lectures,
        isSubjectMode ? allQuestions : [],
        subjectMeta?.divisions
      ),
    [lectures, isSubjectMode, allQuestions, subjectMeta?.divisions]
  );

  const selectedGlobalSubject =
    !isSubjectMode && selectedGlobalSubjectId !== 'all'
      ? subjectsIndex.find((s) => s.id === selectedGlobalSubjectId) || null
      : null;

  const clearButtonLabel = isSubjectMode
    ? 'Reset Progress'
    : scope.kind === 'global_wrong'
      ? selectedGlobalSubject
        ? `Clear ${selectedGlobalSubject.name} Wrong`
        : 'Clear Wrong Bank'
      : selectedGlobalSubject
        ? `Clear ${selectedGlobalSubject.name} Saved`
        : 'Clear Saved Questions';

  const clearButtonDisabled = isSubjectMode
    ? false
    : scope.kind === 'global_wrong'
      ? (selectedGlobalSubject ? globalSubjectCounts[selectedGlobalSubject.id] || 0 : stats.wrong) === 0
      : (selectedGlobalSubject ? globalSubjectCounts[selectedGlobalSubject.id] || 0 : stats.saved) === 0;

  const showGroupHeadings = groupedLectures.length > 1;

  const toggleGroup = (group: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          className="no-print fixed inset-0 z-50 bg-[#092A4E]/45 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Lectures and Navigation Sidebar"
        className={`no-print fixed bottom-0 left-0 top-0 z-[60] flex h-screen w-[290px] flex-col overflow-hidden border-r border-[var(--border)] bg-[var(--bg-surface)] transition-transform duration-200 lg:sticky lg:top-[62px] lg:z-20 lg:h-[calc(100vh-62px)] lg:translate-x-0 ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="border-b border-[var(--border)] px-4 pb-3.5 pt-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={onLogoClick}
                className="shrink-0 cursor-pointer"
                aria-label="Clinical Box Logo"
              >
                <ClinicalBoxLogo size={26} />
              </button>
              <div className="min-w-0">
                <div className="truncate text-[15px] font-bold leading-snug text-[var(--ink-strong)]">
                  {isSubjectMode
                    ? subjectMeta?.name || 'Subject'
                    : scope.kind === 'global_wrong'
                      ? 'Global Wrong Bank'
                      : 'Global Saved Questions'}
                </div>
                <div className="text-[11.5px] text-[var(--ink-muted)]">
                  {isSubjectMode
                    ? `${lectures.length} Lectures · ${allQuestions.length.toLocaleString()} Qs`
                    : `${allQuestions.length.toLocaleString()} Questions across all subjects`}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseMobile}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] lg:hidden cursor-pointer"
              aria-label="Close lectures drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 3-Column Live Stats */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-[6px] border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 py-2 text-center">
              <div className="text-base font-bold leading-tight text-[var(--emerald)] tabular-nums">
                {stats.solved}
              </div>
              <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                Solved
              </div>
            </div>
            <div className="rounded-[6px] border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 py-2 text-center">
              <div className="text-base font-bold leading-tight text-[var(--crimson)] tabular-nums">
                {stats.wrong}
              </div>
              <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                Wrong
              </div>
            </div>
            <div className="rounded-[6px] border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 py-2 text-center">
              <div className="text-base font-bold leading-tight text-[var(--amber)] tabular-nums">
                {stats.saved}
              </div>
              <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                Saved
              </div>
            </div>
          </div>
        </div>

        {/* Lecture List OR Global Subject Filter List */}
        <nav className="cb-scroll flex-1 overflow-y-auto px-2.5 py-2.5" aria-label="Topics">
          {isSubjectMode ? (
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  onSelectLecture('all');
                  onCloseMobile();
                }}
                className={`flex w-full items-center gap-2.5 rounded-[10px] border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  selectedLectureId === 'all' && selectedDivision === 'all'
                    ? 'border-[var(--blue)]/30 bg-[var(--blue-soft)]'
                    : 'border-transparent hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[11px] font-bold text-white ${
                    selectedLectureId === 'all' && selectedDivision === 'all'
                      ? 'bg-[var(--blue)]'
                      : 'bg-[var(--navy)]'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-semibold text-[var(--ink-heading)]">
                    All Lectures &amp; Topics
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    {stats.solved} / {allQuestions.length} solved
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ink-body)] tabular-nums">
                  {allQuestions.length}
                </span>
              </button>

              {groupedLectures.map(({ group, label, lectures: items, questionCount }) => {
                const isCollapsed = showGroupHeadings && Boolean(collapsedGroups[group]);
                const isDivisionActive = selectedDivision === group;

                return (
                  <div key={group} className="mt-2">
                    {showGroupHeadings && (
                      <button
                        type="button"
                        onClick={() => toggleGroup(group)}
                        aria-expanded={!isCollapsed}
                        className={`mb-1 flex w-full items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 text-left transition-colors cursor-pointer ${
                          isDivisionActive
                            ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                            : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-heading)]'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          {isCollapsed ? (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="truncate text-[11px] font-bold uppercase tracking-[0.5px]">
                            {label}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                            isDivisionActive
                              ? 'bg-[var(--blue)] text-white'
                              : 'bg-[var(--bg-subtle)] text-[var(--ink-body)]'
                          }`}
                        >
                          {questionCount.toLocaleString()} Qs
                        </span>
                      </button>
                    )}

                    {!isCollapsed && (
                      <div className="flex flex-col gap-0.5">
                        {items.map((lec) => {
                          const c = lecCounts.get(lec.id) || { total: 0, solved: 0 };
                          const isNotesOnly = c.total === 0 && Boolean(lec.notes && lec.notes.length > 0);
                          const isDone = c.total > 0 && c.solved >= c.total;
                          const isActive = selectedLectureId === lec.id;
                          return (
                            <div key={lec.id} className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectLecture(lec.id);
                                  onCloseMobile();
                                }}
                                className={`flex min-w-0 flex-1 items-center gap-2 rounded-[10px] border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                                  isActive
                                    ? 'border-[var(--blue)]/30 bg-[var(--blue-soft)]'
                                    : 'border-transparent hover:bg-[var(--bg-hover)]'
                                }`}
                              >
                                <span
                                  className={`flex h-6 min-w-[26px] shrink-0 items-center justify-center rounded-[6px] px-1.5 text-[10px] font-bold whitespace-nowrap text-white ${
                                    isActive ? 'bg-[var(--blue)]' : 'bg-[var(--navy)]'
                                  }`}
                                >
                                  {lec.code}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div
                                    className="truncate text-[12.5px] font-semibold text-[var(--ink-heading)]"
                                    title={lec.title}
                                  >
                                    {lec.shortTitle}
                                  </div>
                                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                                    {isNotesOnly ? (
                                      <span className="inline-flex items-center gap-1 text-[var(--blue)] font-medium">
                                        <FileText className="h-3 w-3" />
                                        High-Yield Notes
                                      </span>
                                    ) : (
                                      <>
                                        <span>
                                          {c.solved}/{c.total} solved
                                        </span>
                                        {isDone && (
                                          <span className="inline-flex items-center gap-0.5 font-semibold text-[var(--emerald)]">
                                            <CheckCircle2 className="h-3 w-3" />
                                            Done
                                          </span>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                                <span className="shrink-0 rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--ink-body)] tabular-nums">
                                  {isNotesOnly ? 'Notes' : c.total}
                                </span>
                              </button>

                              {lec.videoUrl && (
                                <a
                                  href={lec.videoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--blue)] hover:bg-[var(--blue-soft)]"
                                  title={`Watch video for ${lec.shortTitle}`}
                                  aria-label={`Watch video for ${lec.shortTitle}`}
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <div className="mb-1 px-2 text-[10.5px] font-bold uppercase tracking-[0.6px] text-[var(--ink-muted)]">
                Filter by Subject
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectGlobalSubject('all');
                  onCloseMobile();
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-[10px] border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  selectedGlobalSubjectId === 'all'
                    ? 'border-[var(--blue)]/30 bg-[var(--blue-soft)]'
                    : 'border-transparent hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span className="text-[12.5px] font-semibold text-[var(--ink-heading)]">
                  All Subjects
                </span>
                <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ink-body)] tabular-nums">
                  {scope.kind === 'global_wrong'
                    ? stats.wrong
                    : scope.kind === 'global_saved'
                      ? stats.saved
                      : allQuestions.length}
                </span>
              </button>

              {subjectsIndex.map((subj) => {
                const count = globalSubjectCounts[subj.id] || 0;
                const isActive = selectedGlobalSubjectId === subj.id;
                return (
                  <div key={subj.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectGlobalSubject(subj.id);
                        onCloseMobile();
                      }}
                      className={`flex w-full items-center gap-2 rounded-[10px] border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'border-[var(--blue)]/30 bg-[var(--blue-soft)]'
                          : 'border-transparent hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <span
                        className={`flex h-6 min-w-[28px] shrink-0 items-center justify-center rounded-[6px] px-1 text-[10.5px] font-bold text-white ${
                          isActive ? 'bg-[var(--blue)]' : 'bg-[var(--navy)]'
                        }`}
                      >
                        {subj.code}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[var(--ink-heading)]">
                        {subj.name}
                      </span>
                      <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ink-body)] tabular-nums">
                        {count}
                      </span>
                    </button>

                    {scope.kind === 'global_wrong' && isActive && lectures.length > 0 && (
                      <div className="ml-3 mt-1 mb-1.5 flex flex-col gap-0.5 border-l-2 border-[var(--border)] pl-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectLecture('all');
                            onCloseMobile();
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 text-left text-[11.5px] font-semibold transition-colors cursor-pointer ${
                            selectedDivision === 'all' && selectedLectureId === 'all'
                              ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                              : 'text-[var(--ink-body)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-strong)]'
                          }`}
                        >
                          <span className="truncate">All Lectures</span>
                          <span className="shrink-0 rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink-body)] tabular-nums">
                            {count}
                          </span>
                        </button>

                        {groupedLectures.length > 1
                          ? groupedLectures.map((div) => {
                              const divWrongCount = div.lectures.reduce(
                                (sum, lec) => sum + (lecWrongCounts.get(lec.id) || 0),
                                0
                              );
                              const wrongLectures = div.lectures.filter(
                                (lec) =>
                                  (lecWrongCounts.get(lec.id) || 0) > 0 ||
                                  selectedLectureId === lec.id
                              );
                              if (
                                divWrongCount === 0 &&
                                selectedDivision !== div.group &&
                                wrongLectures.length === 0
                              ) {
                                return null;
                              }
                              const isDivActive =
                                selectedDivision === div.group && selectedLectureId === 'all';
                              return (
                                <div key={div.group} className="mt-1 flex flex-col gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectDivision?.(isDivActive ? 'all' : div.group);
                                      onCloseMobile();
                                    }}
                                    className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2 py-1 text-left text-[10.5px] font-bold uppercase tracking-[0.45px] transition-colors cursor-pointer ${
                                      isDivActive
                                        ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                                        : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-heading)]'
                                    }`}
                                  >
                                    <span className="truncate">{div.label}</span>
                                    <span
                                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                        isDivActive
                                          ? 'bg-[var(--blue)] text-white'
                                          : 'bg-[var(--bg-subtle)] text-[var(--ink-body)]'
                                      }`}
                                    >
                                      {divWrongCount}
                                    </span>
                                  </button>

                                  {wrongLectures.map((lec) => {
                                    const wCount = lecWrongCounts.get(lec.id) || 0;
                                    const isLecActive = selectedLectureId === lec.id;
                                    return (
                                      <button
                                        key={lec.id}
                                        type="button"
                                        title={lec.title}
                                        onClick={() => {
                                          onSelectLecture(lec.id);
                                          onCloseMobile();
                                        }}
                                        className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 text-left text-[11.5px] transition-colors cursor-pointer ${
                                          isLecActive
                                            ? 'bg-[var(--blue-soft)] font-semibold text-[var(--blue)]'
                                            : 'text-[var(--ink-body)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-strong)]'
                                        }`}
                                      >
                                        <span className="min-w-0 truncate">
                                          <strong className="font-bold">{lec.code}</strong> · {lec.shortTitle}
                                        </span>
                                        <span className="shrink-0 rounded-full bg-[var(--crimson-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--crimson)] tabular-nums">
                                          {wCount}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })
                          : lectures
                              .filter(
                                (lec) =>
                                  (lecWrongCounts.get(lec.id) || 0) > 0 ||
                                  selectedLectureId === lec.id
                              )
                              .map((lec) => {
                                const wCount = lecWrongCounts.get(lec.id) || 0;
                                const isLecActive = selectedLectureId === lec.id;
                                return (
                                  <button
                                    key={lec.id}
                                    type="button"
                                    title={lec.title}
                                    onClick={() => {
                                      onSelectLecture(lec.id);
                                      onCloseMobile();
                                    }}
                                    className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 text-left text-[11.5px] transition-colors cursor-pointer ${
                                      isLecActive
                                        ? 'bg-[var(--blue-soft)] font-semibold text-[var(--blue)]'
                                        : 'text-[var(--ink-body)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-strong)]'
                                    }`}
                                  >
                                    <span className="min-w-0 truncate">
                                      <strong className="font-bold">{lec.code}</strong> · {lec.shortTitle}
                                    </span>
                                    <span className="shrink-0 rounded-full bg-[var(--crimson-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--crimson)] tabular-nums">
                                      {wCount}
                                    </span>
                                  </button>
                                );
                              })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </nav>

        {/* Footer: Export / Import + Scoped Reset / Clear */}
        <div className="border-t border-[var(--border)] px-3.5 py-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onExport}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={onTriggerImport}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Import JSON
            </button>
          </div>
          <button
            type="button"
            disabled={clearButtonDisabled || isExamMode}
            onClick={onRequestResetProgress}
            title={clearButtonLabel}
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--crimson)]/30 bg-[var(--crimson-soft)] px-2 text-xs font-semibold text-[var(--crimson)] transition-colors hover:bg-[var(--crimson)] hover:text-white disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{clearButtonLabel}</span>
          </button>
        </div>
      </aside>
    </>
  );
}
