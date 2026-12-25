import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Dice5,
  EyeOff,
  HelpCircle,
  Layers,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  Timer,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  EnrichedQuestion,
  PersistedState,
  PinnedMasteredEntry,
  SubjectData,
  SubjectIndexEntry,
  WrongSortOption,
} from '../types/qbank.ts';
import { formatQuestionNum, sortWrongQuestions } from '../utils/qbankLogic.ts';
import type { ReviewTab } from '../utils/routing.ts';
import { buildReviewHubQueues, type DueReviewReason } from '../utils/smartReview.ts';
import { getSubjectTheme } from '../utils/subjectTheme.ts';

interface ReviewHubViewProps {
  subjects: SubjectIndexEntry[];
  loadedSubjects: Record<string, SubjectData>;
  persisted: PersistedState;
  activeTab: ReviewTab;
  selectedSubjectId: string;
  blindRetryMode: boolean;
  pinnedMasteredMap: Record<string, PinnedMasteredEntry>;
  isLoadingAll: boolean;
  onEnsureAllLoaded: () => void;
  onChangeTab: (tab: ReviewTab) => void;
  onSelectSubject: (subjectId: string) => void;
  onToggleBlindRetry: (val: boolean) => void;
  onStartPracticeQueue: (questions: EnrichedQuestion[], title: string, startQuestionId?: string) => void;
  onOpenFlashcardDeck: (questions: EnrichedQuestion[]) => void;
  onOpenMistakesQuiz: (questions: EnrichedQuestion[], label: string) => void;
  onMarkMastered: (qId: string) => void;
  onUndoMastered: (qId: string) => void;
  onRequestClearScope: (kind: 'global_wrong' | 'global_saved') => void;
  onGoSubjects: () => void;
}

const DUE_BADGE: Record<DueReviewReason, { label: string; className: string; Icon: typeof XCircle }> = {
  wrong: {
    label: 'لسه غلط',
    className: 'bg-[var(--crimson-soft)] text-[var(--crimson)]',
    Icon: XCircle,
  },
  guessed: {
    label: 'خمّنته',
    className: 'bg-[var(--amber-soft)] text-[#B45309] dark:text-[var(--amber)]',
    Icon: Dice5,
  },
  hesitant: {
    label: 'متردد',
    className: 'bg-[var(--blue-soft)] text-[var(--blue)]',
    Icon: HelpCircle,
  },
  scheduled_due: {
    label: 'مراجعة مستحقة',
    className: 'bg-[var(--blue-soft)] text-[var(--blue)]',
    Icon: Sparkles,
  },
  saved_due: {
    label: 'محفوظ ★',
    className: 'bg-[var(--amber-soft)] text-[#B45309] dark:text-[var(--amber)]',
    Icon: Star,
  },
};

export function ReviewHubView({
  subjects,
  loadedSubjects,
  persisted,
  activeTab,
  selectedSubjectId,
  blindRetryMode,
  pinnedMasteredMap,
  isLoadingAll,
  onEnsureAllLoaded,
  onChangeTab,
  onSelectSubject,
  onToggleBlindRetry,
  onStartPracticeQueue,
  onOpenFlashcardDeck,
  onOpenMistakesQuiz,
  onMarkMastered,
  onUndoMastered,
  onRequestClearScope,
  onGoSubjects,
}: ReviewHubViewProps) {
  const [wrongSort, setWrongSort] = useState<WrongSortOption>('lecture_order');
  const [cardsFilter, setCardsFilter] = useState<'all' | 'review'>('all');

  useEffect(() => {
    onEnsureAllLoaded();
  }, [onEnsureAllLoaded]);

  const pinnedIds = useMemo(() => new Set(Object.keys(pinnedMasteredMap)), [pinnedMasteredMap]);

  const queues = useMemo(
    () => buildReviewHubQueues(subjects, loadedSubjects, persisted, Date.now(), pinnedIds),
    [subjects, loadedSubjects, persisted, pinnedIds]
  );

  const filterBySubject = (list: EnrichedQuestion[]) =>
    selectedSubjectId === 'all' ? list : list.filter((q) => q.subjectId === selectedSubjectId);

  const dueFiltered = useMemo(
    () =>
      selectedSubjectId === 'all'
        ? queues.dueToday
        : queues.dueToday.filter((i) => i.question.subjectId === selectedSubjectId),
    [queues.dueToday, selectedSubjectId]
  );

  const wrongFiltered = useMemo(() => {
    const base = filterBySubject(queues.wrongItems);
    return sortWrongQuestions(base, wrongSort, persisted.wrongMeta);
  }, [queues.wrongItems, selectedSubjectId, wrongSort, persisted.wrongMeta]);

  const savedFiltered = useMemo(() => filterBySubject(queues.savedItems), [queues.savedItems, selectedSubjectId]);

  const cardsFiltered = useMemo(() => {
    const base = filterBySubject(queues.cardItems);
    if (cardsFilter === 'review') {
      return base.filter(
        (q) =>
          persisted.writtenGrades[q.id] === 'need_review' ||
          Boolean(persisted.wrongBank[q.id]) ||
          Boolean(persisted.saved[q.id])
      );
    }
    return base;
  }, [queues.cardItems, selectedSubjectId, cardsFilter, persisted.writtenGrades, persisted.wrongBank, persisted.saved]);

  const dueActive = useMemo(
    () => dueFiltered.filter((i) => !pinnedIds.has(i.question.id)),
    [dueFiltered, pinnedIds]
  );

  const wrongActive = useMemo(
    () => wrongFiltered.filter((q) => !pinnedIds.has(q.id)),
    [wrongFiltered, pinnedIds]
  );

  const activeListCount =
    activeTab === 'today'
      ? dueFiltered.length
      : activeTab === 'wrong'
        ? wrongFiltered.length
        : activeTab === 'saved'
          ? savedFiltered.length
          : cardsFiltered.length;

  const activePracticeCount =
    activeTab === 'today'
      ? dueActive.length
      : activeTab === 'wrong'
        ? wrongActive.length
        : activeTab === 'saved'
          ? savedFiltered.length
          : cardsFiltered.length;

  const subjectCountsForTab = useMemo(() => {
    const map: Record<string, number> = {};
    const source =
      activeTab === 'today'
        ? queues.dueToday.map((i) => i.question)
        : activeTab === 'wrong'
          ? queues.wrongItems
          : activeTab === 'saved'
            ? queues.savedItems
            : queues.cardItems;
    for (const q of source) {
      map[q.subjectId] = (map[q.subjectId] || 0) + 1;
    }
    return map;
  }, [activeTab, queues]);

  const handlePrimaryAction = () => {
    if (activeTab === 'today') {
      onStartPracticeQueue(
        dueActive.map((i) => i.question),
        'Daily Smart Review'
      );
    } else if (activeTab === 'wrong') {
      onStartPracticeQueue(wrongActive, 'Wrong Bank Practice');
    } else if (activeTab === 'saved') {
      onStartPracticeQueue(savedFiltered, 'Saved High-Yield Practice');
    } else {
      onOpenFlashcardDeck(cardsFiltered);
    }
  };

  return (
    <main className="mx-auto w-full max-w-[920px] px-4 pb-24 pt-5 sm:px-6 lg:pb-12 lg:pt-7">
      {/* Header matching 09_Review_Hub.jpg */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-bold leading-tight tracking-[-0.6px] text-[var(--ink-strong)]">
          Review
        </h1>

        <button
          type="button"
          role="switch"
          aria-checked={blindRetryMode}
          onClick={() => onToggleBlindRetry(!blindRetryMode)}
          className="inline-flex h-10 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 text-[12.5px] font-bold text-[var(--ink-strong)] shadow-[var(--shadow-sm)] cursor-pointer"
        >
          <EyeOff className="h-4 w-4 text-[var(--ink-heading)]" />
          <span>Active Recall</span>
          <span
            className={`relative h-5 w-9 rounded-full transition-colors ${
              blindRetryMode ? 'bg-[var(--blue)]' : 'bg-[var(--border-strong)]'
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                blindRetryMode ? 'left-[18px]' : 'left-0.5'
              }`}
            />
          </span>
        </button>
      </div>

      {/* Segmented Tabs: Today (Smart Review) / Wrong / Saved / Cards */}
      <div className="mb-4 grid grid-cols-4 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-sm)]">
        {[
          { id: 'today' as ReviewTab, label: 'Today', count: queues.dueToday.filter((i) => !pinnedIds.has(i.question.id)).length },
          { id: 'wrong' as ReviewTab, label: 'Wrong', count: queues.wrongItems.filter((q) => !pinnedIds.has(q.id)).length },
          { id: 'saved' as ReviewTab, label: 'Saved', count: queues.savedItems.length },
          { id: 'cards' as ReviewTab, label: 'Cards', count: queues.cardItems.length },
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`flex h-10 flex-col items-center justify-center rounded-xl text-[11.5px] font-bold leading-tight transition-colors cursor-pointer sm:flex-row sm:gap-1 sm:text-[12.5px] ${
                active
                  ? 'bg-[#092A4E] text-white dark:bg-[var(--blue)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-strong)]'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`text-[10.5px] tabular-nums ${active ? 'opacity-90' : 'opacity-75'}`}>
                ({tab.count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Schedule Info Strip on Today (Smart Review) */}
      {activeTab === 'today' && (
        <div
          dir="rtl"
          className="mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--blue)]/25 bg-[var(--blue-soft)] px-3.5 py-2.5 text-[11.5px] font-semibold text-[var(--blue)]"
        >
          <span>غلط / تخمين: تاني يوم · متردد: 3 أيام · متأكد وصح: أسبوع ثم شهر</span>
          {queues.upcomingCount > 0 && (
            <span className="rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-bold tabular-nums">
              مجدول لاحقًا: {queues.upcomingCount}
            </span>
          )}
        </div>
      )}

      {/* Subject Filter Pills (canonical colors) */}
      <div className="no-scrollbar mb-4 flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => onSelectSubject('all')}
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-bold cursor-pointer ${
            selectedSubjectId === 'all'
              ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
              : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-heading)]'
          }`}
        >
          <span className="h-2 w-2 rounded-full bg-[var(--blue)]" />
          <span>All</span>
        </button>
        {subjects.map((subj) => {
          const token = getSubjectTheme(subj.id, persisted.theme);
          const count = subjectCountsForTab[subj.id] || 0;
          const active = selectedSubjectId === subj.id;
          return (
            <button
              key={subj.id}
              type="button"
              onClick={() => onSelectSubject(subj.id)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold transition-colors cursor-pointer"
              style={
                active
                  ? { borderColor: token.color, backgroundColor: token.soft, color: token.color }
                  : { borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface)', color: 'var(--ink-heading)' }
              }
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: token.color }} />
              <span>{subj.code}</span>
              {count > 0 && <span className="text-[11px] opacity-75 tabular-nums">{count}</span>}
            </button>
          );
        })}
      </div>

      {/* Sub-controls for Wrong / Cards tabs */}
      {activeTab === 'wrong' && wrongFiltered.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'lecture_order', label: 'Lecture Order' },
                { id: 'most_missed', label: 'Most Missed' },
                { id: 'recently_missed', label: 'Recent' },
              ] as { id: WrongSortOption; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setWrongSort(opt.id)}
                className={`h-8 rounded-lg border px-2.5 text-[11.5px] font-bold cursor-pointer ${
                  wrongSort === opt.id
                    ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                    : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-body)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onOpenMistakesQuiz(
                  wrongFiltered.filter((q) => !pinnedIds.has(q.id) && (q.type === 'written' || q.options.length > 0)),
                  'Wrong Bank Mistakes Quiz'
                )
              }
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--crimson)] px-3 text-[11.5px] font-bold text-white cursor-pointer"
            >
              <Timer className="h-3.5 w-3.5" />
              <span>Timed Quiz</span>
            </button>
            <button
              type="button"
              onClick={() => onRequestClearScope('global_wrong')}
              aria-label="Clear Wrong Bank"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:border-[var(--crimson)] hover:text-[var(--crimson)] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {activeTab === 'cards' && (
        <div className="mb-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCardsFilter('all')}
            className={`h-8 rounded-full border px-3 text-xs font-bold cursor-pointer ${
              cardsFilter === 'all'
                ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-body)]'
            }`}
          >
            All Written Cards
          </button>
          <button
            type="button"
            onClick={() => setCardsFilter('review')}
            className={`h-8 rounded-full border px-3 text-xs font-bold cursor-pointer ${
              cardsFilter === 'review'
                ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-body)]'
            }`}
          >
            Needs Review / Saved
          </button>
        </div>
      )}

      {/* Primary Practice CTA */}
      {activePracticeCount > 0 && (
        <button
          type="button"
          onClick={handlePrimaryAction}
          className="mb-4 flex h-12 w-full items-center justify-between rounded-2xl bg-[var(--blue)] px-4 text-[14.5px] font-bold text-white shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--blue-hover)] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[var(--blue)]">
              {activeTab === 'cards' ? <Layers className="h-4 w-4" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
            </span>
            <span>
              {activeTab === 'today'
                ? `Start Smart Review (${activePracticeCount} Qs)`
                : activeTab === 'wrong'
                  ? `Practice ${activePracticeCount} Wrong Qs`
                  : activeTab === 'saved'
                    ? `Practice ${activePracticeCount} Saved Qs`
                    : `Open 3D Flashcards (${activePracticeCount})`}
            </span>
          </span>
          <ChevronRight className="h-5 w-5 opacity-90" />
        </button>
      )}

      {/* Loading State */}
      {isLoadingAll && Object.keys(loadedSubjects).length === 0 ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]" />
          ))}
        </div>
      ) : activeListCount === 0 ? (
        <div className="rounded-[22px] border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-12 text-center shadow-[var(--shadow-sm)]">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--emerald-soft)] text-[var(--emerald)]">
            {activeTab === 'saved' ? <Star className="h-6 w-6" /> : <Check className="h-6 w-6" />}
          </div>
          <div className="text-[16px] font-bold text-[var(--ink-strong)]">
            {activeTab === 'today'
              ? 'No questions due right now!'
              : activeTab === 'wrong'
                ? 'Your Wrong Bank is empty'
                : activeTab === 'saved'
                  ? 'No saved questions yet'
                  : 'No matching flashcards'}
          </div>
          <p dir="rtl" className="mx-auto mt-1.5 max-w-sm text-[13px] leading-relaxed text-[var(--ink-muted)]">
            {activeTab === 'today'
              ? 'ممتاز! مفيش أسئلة مستحقة للمراجعة اليوم. حل محاضرة جديدة، وأي سؤال تغلط فيه أو تخمّنه أو تحفظه هيرجعلك تلقائيًا في ميعاده.'
              : activeTab === 'wrong'
                ? 'لسه مفيش أخطاء هنا — حل محاضرة أو امتحان قصير وأي سؤال تغلط فيه هيتجمع تلقائيًا للمراجعة.'
                : activeTab === 'saved'
                  ? 'دوس على علامة النجمة ★ جنب أي سؤال مهم عشان ترجع له بسرعة من هنا.'
                  : 'غيّر الفلتر أو المادة لعرض باقي كروت الأسئلة المقالية.'}
          </p>
          <button
            type="button"
            onClick={onGoSubjects}
            className="mt-5 inline-flex h-10 items-center rounded-xl bg-[var(--blue)] px-5 text-xs font-bold text-white cursor-pointer"
          >
            Browse Subjects
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {activeTab === 'today' &&
            dueFiltered.map(({ question: q, dueReason, missedCount }) => {
              const token = getSubjectTheme(q.subjectId, persisted.theme);
              const isPinned = pinnedIds.has(q.id);
              const badge = DUE_BADGE[dueReason];
              const BadgeIcon = badge.Icon;
              return (
                <div
                  key={q.id}
                  className="relative flex overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]"
                >
                  <div className="w-[5px] shrink-0" style={{ backgroundColor: token.color }} />
                  <div className="flex flex-1 items-center gap-3 p-4">
                    <button
                      type="button"
                      onClick={() =>
                        onStartPracticeQueue(
                          dueFiltered.map((i) => i.question),
                          'Daily Smart Review',
                          q.id
                        )
                      }
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                          style={{ backgroundColor: token.soft, color: token.color }}
                        >
                          {q.subjectCode} · {q.lectureCode || ''}
                        </span>
                        {q.parentCaseId && (
                          <span className="rounded-full bg-[var(--navy)]/10 px-2.5 py-0.5 text-[11px] font-bold text-[var(--ink-strong)] dark:bg-[var(--blue-soft)] dark:text-[var(--blue)]">
                            Case {formatQuestionNum(q.parentCaseNum)}
                            {q.subQuestionLabel ? ` · ${q.subQuestionLabel}` : ''}
                          </span>
                        )}
                        {isPinned ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--emerald-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--emerald)]">
                            <Check className="h-3 w-3" />
                            أتقنته
                          </span>
                        ) : (
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.className}`}>
                            <BadgeIcon className="h-3 w-3" />
                            <span dir="rtl">{badge.label}</span>
                          </span>
                        )}
                        {!isPinned && missedCount >= 2 && (
                          <span className="rounded-full bg-[var(--amber-soft)] px-2 py-0.5 text-[11px] font-bold text-[#B45309] dark:text-[var(--amber)] tabular-nums">
                            Missed ×{missedCount}
                          </span>
                        )}
                      </div>
                      {q.parentCaseId && q.context && (
                        <div dir="auto" className="mb-0.5 truncate text-[11.5px] font-medium text-[var(--ink-muted)]">
                          {q.context}
                        </div>
                      )}
                      <div dir="auto" className="line-clamp-2 text-[14px] font-bold leading-snug text-[var(--ink-strong)]">
                        {q.stem}
                      </div>
                    </button>

                    {isPinned ? (
                      <button
                        type="button"
                        onClick={() => onUndoMastered(q.id)}
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-[var(--emerald)] bg-[var(--emerald-soft)] px-3 text-[11.5px] font-bold text-[var(--emerald)] cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Undo</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onMarkMastered(q.id)}
                        title="Mark mastered and remove from Smart Review"
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-[11.5px] font-bold text-[var(--ink-heading)] transition-colors hover:border-[var(--emerald)] hover:bg-[var(--emerald-soft)] hover:text-[var(--emerald)] cursor-pointer"
                      >
                        <span dir="rtl">أتقنته</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

          {activeTab === 'wrong' &&
            wrongFiltered.map((q) => {
              const token = getSubjectTheme(q.subjectId, persisted.theme);
              const isPinned = pinnedIds.has(q.id);
              const missedCount = persisted.wrongMeta?.[q.id]?.count ?? 0;
              return (
                <div
                  key={q.id}
                  className="relative flex overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]"
                >
                  <div className="w-[5px] shrink-0" style={{ backgroundColor: token.color }} />
                  <div className="flex flex-1 items-center gap-3 p-4">
                    <button
                      type="button"
                      onClick={() => onStartPracticeQueue(wrongFiltered, 'Wrong Bank Practice', q.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                          style={{ backgroundColor: token.soft, color: token.color }}
                        >
                          {q.subjectCode} · {q.lectureCode || ''}
                        </span>
                        {q.parentCaseId && (
                          <span className="rounded-full bg-[var(--navy)]/10 px-2.5 py-0.5 text-[11px] font-bold text-[var(--ink-strong)] dark:bg-[var(--blue-soft)] dark:text-[var(--blue)]">
                            Case {formatQuestionNum(q.parentCaseNum)}
                            {q.subQuestionLabel ? ` · ${q.subQuestionLabel}` : ''}
                          </span>
                        )}
                        {isPinned ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--emerald-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--emerald)]">
                            <Check className="h-3 w-3" />
                            أتقنته
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--crimson-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--crimson)]">
                            <XCircle className="h-3 w-3" />
                            <span dir="rtl">لسه غلط</span>
                          </span>
                        )}
                        {!isPinned && missedCount >= 2 && (
                          <span className="rounded-full bg-[var(--amber-soft)] px-2 py-0.5 text-[11px] font-bold text-[#B45309] dark:text-[var(--amber)] tabular-nums">
                            Missed ×{missedCount}
                          </span>
                        )}
                      </div>
                      {q.parentCaseId && q.context && (
                        <div dir="auto" className="mb-0.5 truncate text-[11.5px] font-medium text-[var(--ink-muted)]">
                          {q.context}
                        </div>
                      )}
                      <div dir="auto" className="line-clamp-2 text-[14px] font-bold leading-snug text-[var(--ink-strong)]">
                        {q.stem}
                      </div>
                    </button>

                    {isPinned ? (
                      <button
                        type="button"
                        onClick={() => onUndoMastered(q.id)}
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-[var(--emerald)] bg-[var(--emerald-soft)] px-3 text-[11.5px] font-bold text-[var(--emerald)] cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Undo</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onMarkMastered(q.id)}
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-[11.5px] font-bold text-[var(--ink-heading)] hover:border-[var(--emerald)] hover:bg-[var(--emerald-soft)] hover:text-[var(--emerald)] cursor-pointer"
                      >
                        <span dir="rtl">أتقنته</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

          {activeTab === 'saved' &&
            savedFiltered.map((q) => {
              const token = getSubjectTheme(q.subjectId, persisted.theme);
              return (
                <div
                  key={q.id}
                  className="relative flex overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]"
                >
                  <div className="w-[5px] shrink-0" style={{ backgroundColor: token.color }} />
                  <button
                    type="button"
                    onClick={() => onStartPracticeQueue(savedFiltered, 'Saved High-Yield Practice', q.id)}
                    className="flex flex-1 items-center gap-3 p-4 text-left cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                          style={{ backgroundColor: token.soft, color: token.color }}
                        >
                          {q.subjectCode} · {q.lectureCode || ''}
                        </span>
                        {q.parentCaseId && (
                          <span className="rounded-full bg-[var(--navy)]/10 px-2.5 py-0.5 text-[11px] font-bold text-[var(--ink-strong)] dark:bg-[var(--blue-soft)] dark:text-[var(--blue)]">
                            Case {formatQuestionNum(q.parentCaseNum)}
                            {q.subQuestionLabel ? ` · ${q.subQuestionLabel}` : ''}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--amber-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[#B45309] dark:text-[var(--amber)]">
                          <Star className="h-3 w-3 fill-current" />
                          Saved
                        </span>
                      </div>
                      {q.parentCaseId && q.context && (
                        <div dir="auto" className="mb-0.5 truncate text-[11.5px] font-medium text-[var(--ink-muted)]">
                          {q.context}
                        </div>
                      )}
                      <div dir="auto" className="line-clamp-2 text-[14px] font-bold leading-snug text-[var(--ink-strong)]">
                        {q.stem}
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 shrink-0 text-[var(--ink-muted)]" />
                  </button>
                </div>
              );
            })}

          {activeTab === 'cards' &&
            cardsFiltered.slice(0, 80).map((q) => {
              const token = getSubjectTheme(q.subjectId, persisted.theme);
              const grade = persisted.writtenGrades[q.id];
              return (
                <div
                  key={q.id}
                  className="relative flex overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]"
                >
                  <div className="w-[5px] shrink-0" style={{ backgroundColor: token.color }} />
                  <button
                    type="button"
                    onClick={() => onStartPracticeQueue(cardsFiltered, 'Written Flashcards', q.id)}
                    className="flex flex-1 items-center gap-3 p-4 text-left cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                          style={{ backgroundColor: token.soft, color: token.color }}
                        >
                          {q.subjectCode} · {q.lectureCode || ''}
                        </span>
                        {q.parentCaseId && (
                          <span className="rounded-full bg-[var(--navy)]/10 px-2.5 py-0.5 text-[11px] font-bold text-[var(--ink-strong)] dark:bg-[var(--blue-soft)] dark:text-[var(--blue)]">
                            Case {formatQuestionNum(q.parentCaseNum)}
                            {q.subQuestionLabel ? ` · ${q.subQuestionLabel}` : ''}
                          </span>
                        )}
                        {grade === 'got_it' ? (
                          <span className="rounded-full bg-[var(--emerald-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--emerald)]">
                            أتقنته ✓
                          </span>
                        ) : grade === 'need_review' ? (
                          <span className="rounded-full bg-[var(--crimson-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--crimson)]">
                            محتاج مراجعة
                          </span>
                        ) : (
                          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--ink-muted)]">
                            Flashcard
                          </span>
                        )}
                      </div>
                      {q.parentCaseId && q.context && (
                        <div dir="auto" className="mb-0.5 truncate text-[11.5px] font-medium text-[var(--ink-muted)]">
                          {q.context}
                        </div>
                      )}
                      <div dir="auto" className="line-clamp-2 text-[14px] font-bold leading-snug text-[var(--ink-strong)]">
                        {q.stem}
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 shrink-0 text-[var(--ink-muted)]" />
                  </button>
                </div>
              );
            })}
        </div>
      )}
    </main>
  );
}
