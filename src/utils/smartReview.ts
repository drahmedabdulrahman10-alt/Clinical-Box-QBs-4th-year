import type {
  AnalyticsStore,
  AnswerConfidence,
  DailyStudyStat,
  EnrichedQuestion,
  PersistedState,
  ReviewScheduleEntry,
  SubjectData,
  SubjectIndexEntry,
} from '../types/qbank.ts';
import { toLocalDateKey } from './analytics.ts';
import {
  expandQuestionsToLeaves,
  getSubjectQuestionCounts,
  orderExamQuestionsKeepingCasesGrouped,
} from './caseUtils.ts';
import { evaluateMcqAnswer, formatDivisionLabel, isQuestionSolved } from './qbankLogic.ts';

export const WEAKNESS_EXAM_ID = 'weakness_exam';

export function startOfLocalDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function endOfLocalDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

export function addLocalDays(ts: number, days: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export function isDueTodayOrEarlier(dueAt: number, now: number = Date.now()): boolean {
  return dueAt <= endOfLocalDay(now);
}

/**
 * Computes the next Smart Review schedule entry for a question:
 * - Wrong answer OR guessed: returns tomorrow (+1 day), streak reset.
 * - Correct + hesitant: returns in 3 days.
 * - Correct + sure: returns in 7 days, then 30 days on the next sure & correct review.
 * - Correct without explicit confidence: only advances if already tracked in wrong/saved/schedule.
 */
export function scheduleQuestionReview(params: {
  prev: ReviewScheduleEntry | undefined;
  isCorrect: boolean | null;
  confidence?: AnswerConfidence;
  inWrongOrSaved?: boolean;
  now?: number;
}): ReviewScheduleEntry | null {
  const { prev, isCorrect, confidence, inWrongOrSaved = false, now = Date.now() } = params;

  if (isCorrect === false) {
    return {
      dueAt: addLocalDays(now, 1),
      intervalDays: 1,
      reason: 'wrong',
      lastConfidence: confidence,
      sureStreak: 0,
      updatedAt: now,
      mastered: false,
    };
  }

  if (confidence === 'guessed') {
    return {
      dueAt: addLocalDays(now, 1),
      intervalDays: 1,
      reason: 'guessed',
      lastConfidence: 'guessed',
      sureStreak: 0,
      updatedAt: now,
      mastered: false,
    };
  }

  if (confidence === 'hesitant') {
    return {
      dueAt: addLocalDays(now, 3),
      intervalDays: 3,
      reason: 'hesitant',
      lastConfidence: 'hesitant',
      sureStreak: 0,
      updatedAt: now,
      mastered: false,
    };
  }

  if (confidence === 'sure' && isCorrect === true) {
    const prevStreak = prev && !prev.mastered ? prev.sureStreak : 0;
    const intervalDays: 7 | 30 = prevStreak >= 1 ? 30 : 7;
    return {
      dueAt: addLocalDays(now, intervalDays),
      intervalDays,
      reason: 'review',
      lastConfidence: 'sure',
      sureStreak: prevStreak + 1,
      updatedAt: now,
      mastered: false,
    };
  }

  // No explicit confidence selected: only advance if already tracked in review/wrong/saved
  if (isCorrect === true && (inWrongOrSaved || (prev && !prev.mastered))) {
    const prevStreak = prev && !prev.mastered ? prev.sureStreak : 0;
    const intervalDays: 7 | 30 = prevStreak >= 1 ? 30 : 7;
    return {
      dueAt: addLocalDays(now, intervalDays),
      intervalDays,
      reason: 'review',
      lastConfidence: prev?.lastConfidence,
      sureStreak: prevStreak + 1,
      updatedAt: now,
      mastered: false,
    };
  }

  return prev ?? null;
}

export function scheduleSavedQuestion(
  schedule: Record<string, ReviewScheduleEntry> | undefined,
  questionId: string,
  isSavedNow: boolean,
  now: number = Date.now()
): Record<string, ReviewScheduleEntry> {
  const next = { ...(schedule || {}) };
  if (isSavedNow) {
    const existing = next[questionId];
    if (!existing || existing.mastered) {
      next[questionId] = {
        dueAt: addLocalDays(now, 1),
        intervalDays: 1,
        reason: 'saved',
        sureStreak: 0,
        updatedAt: now,
        mastered: false,
      };
    }
  } else if (next[questionId]?.reason === 'saved') {
    delete next[questionId];
  }
  return next;
}

export function markScheduleMastered(
  schedule: Record<string, ReviewScheduleEntry> | undefined,
  questionId: string,
  now: number = Date.now()
): Record<string, ReviewScheduleEntry> {
  const prev = schedule?.[questionId];
  return {
    ...(schedule || {}),
    [questionId]: {
      dueAt: prev?.dueAt ?? now,
      intervalDays: prev?.intervalDays ?? 7,
      reason: prev?.reason ?? 'review',
      lastConfidence: prev?.lastConfidence,
      sureStreak: prev?.sureStreak ?? 1,
      updatedAt: now,
      mastered: true,
    },
  };
}

export function recordDailyActivityStat(
  dailyActivity: Record<string, DailyStudyStat> | undefined,
  isCorrect: boolean | null,
  now: number = Date.now()
): Record<string, DailyStudyStat> {
  const key = toLocalDateKey(now);
  const prev = dailyActivity?.[key] || { solved: 0, correct: 0, graded: 0 };
  const gradedInc = isCorrect === null ? 0 : 1;
  const correctInc = isCorrect === true ? 1 : 0;
  return {
    ...(dailyActivity || {}),
    [key]: {
      solved: prev.solved + 1,
      correct: prev.correct + correctInc,
      graded: prev.graded + gradedInc,
    },
  };
}

export type DueReviewReason = 'wrong' | 'guessed' | 'hesitant' | 'saved_due' | 'scheduled_due';

export interface ReviewQueueItem {
  question: EnrichedQuestion;
  dueReason: DueReviewReason;
  missedCount: number;
  intervalDays?: number;
  dueAt?: number;
}

export interface ReviewHubQueues {
  dueToday: ReviewQueueItem[];
  upcomingCount: number;
  wrongItems: EnrichedQuestion[];
  savedItems: EnrichedQuestion[];
  cardItems: EnrichedQuestion[];
}

export function enrichQuestion(
  q: SubjectData['questions'][number],
  entry: SubjectIndexEntry,
  lecture: SubjectData['lectures'][number] | undefined
): EnrichedQuestion {
  return {
    ...q,
    subjectId: entry.id,
    subjectCode: entry.code,
    subjectShortName: entry.code,
    subjectName: entry.name,
    lectureCode: lecture?.code,
    lectureTitle: lecture?.shortTitle,
    lectureFullTitle: lecture?.title || lecture?.shortTitle,
    divisionTitle: lecture?.group ? formatDivisionLabel(lecture.group) : undefined,
  };
}

export function buildReviewHubQueues(
  subjectsIndex: SubjectIndexEntry[],
  loadedSubjects: Record<string, SubjectData>,
  persisted: PersistedState,
  now: number = Date.now(),
  pinnedMasteredIds?: ReadonlySet<string>
): ReviewHubQueues {
  const schedule = persisted.reviewSchedule || {};
  const dueToday: ReviewQueueItem[] = [];
  const wrongItems: EnrichedQuestion[] = [];
  const savedItems: EnrichedQuestion[] = [];
  const cardItems: EnrichedQuestion[] = [];
  const seenDue = new Set<string>();
  const dueIds = new Set<string>();
  let upcomingCount = 0;

  const endToday = endOfLocalDay(now);

  for (const [qId, entry] of Object.entries(schedule)) {
    if (!entry.mastered && entry.dueAt > endToday) {
      upcomingCount += 1;
    }
  }

  for (const subjEntry of subjectsIndex) {
    const data = loadedSubjects[subjEntry.id];
    if (!data) continue;
    const lecMap = new Map(data.lectures.map((l) => [l.id, l]));

    for (const q of expandQuestionsToLeaves(data.questions)) {
      const enriched = enrichQuestion(q, subjEntry, lecMap.get(q.lectureId));
      const inWrong = Boolean(persisted.wrongBank[q.id]);
      const inSaved = Boolean(persisted.saved[q.id]);
      const isPinned = Boolean(pinnedMasteredIds?.has(q.id));
      const sch = schedule[q.id];
      const missedCount = persisted.wrongMeta?.[q.id]?.count ?? 0;

      if (inWrong || isPinned) {
        wrongItems.push(enriched);
      }
      if (inSaved) {
        savedItems.push(enriched);
      }
      if (q.type === 'written') {
        cardItems.push(enriched);
      }

      if (isPinned && !seenDue.has(q.id)) {
        // Keep mastered item pinned briefly in current review session for undo
        // without injecting future-scheduled items into Today's due queue
        if (!sch || sch.dueAt <= endToday) {
          seenDue.add(q.id);
          dueIds.add(q.id);
          dueToday.push({
            question: enriched,
            dueReason: sch?.reason === 'guessed' ? 'guessed' : sch?.reason === 'hesitant' ? 'hesitant' : 'wrong',
            missedCount,
            intervalDays: sch?.intervalDays,
            dueAt: sch?.dueAt,
          });
        }
        continue;
      }

      if (sch?.mastered) continue;

      let reason: DueReviewReason | null = null;
      if (inWrong && (!sch || sch.dueAt <= endToday)) {
        reason = 'wrong';
      } else if (sch && sch.dueAt <= endToday) {
        if (sch.reason === 'wrong') reason = 'wrong';
        else if (sch.reason === 'guessed') reason = 'guessed';
        else if (sch.reason === 'hesitant') reason = 'hesitant';
        else if (sch.reason === 'saved') reason = 'saved_due';
        else reason = 'scheduled_due';
      } else if (inSaved && !sch) {
        // Legacy saved questions (created before smart scheduling) are immediately seeded as due today
        reason = 'saved_due';
      }

      if (reason && !seenDue.has(q.id)) {
        seenDue.add(q.id);
        dueIds.add(q.id);
        dueToday.push({
          question: enriched,
          dueReason: reason,
          missedCount,
          intervalDays: sch?.intervalDays,
          dueAt: sch?.dueAt,
        });
      }
    }
  }

  const priority: Record<DueReviewReason, number> = {
    wrong: 0,
    guessed: 1,
    hesitant: 2,
    scheduled_due: 3,
    saved_due: 4,
  };
  dueToday.sort((a, b) => {
    const pDiff = priority[a.dueReason] - priority[b.dueReason];
    if (pDiff !== 0) return pDiff;
    if (b.missedCount !== a.missedCount) return b.missedCount - a.missedCount;
    return (a.dueAt ?? 0) - (b.dueAt ?? 0);
  });

  return { dueToday, upcomingCount, wrongItems, savedItems, cardItems };
}

/**
 * Counts Smart Review items due today using persisted metadata directly (works before all JSONs finish loading).
 */
export function countDueTodayLightweight(persisted: PersistedState, now: number = Date.now()): number {
  const schedule = persisted.reviewSchedule || {};
  const endToday = endOfLocalDay(now);
  const dueIds = new Set<string>();

  for (const [id, active] of Object.entries(persisted.wrongBank)) {
    if (!active) continue;
    const sch = schedule[id];
    if (sch?.mastered) continue;
    if (!sch || sch.dueAt <= endToday) dueIds.add(id);
  }
  for (const [id, sch] of Object.entries(schedule)) {
    if (!sch.mastered && sch.dueAt <= endToday) dueIds.add(id);
  }
  for (const [id, active] of Object.entries(persisted.saved)) {
    if (!active) continue;
    const sch = schedule[id];
    if (sch?.mastered) continue;
    if (!sch) dueIds.add(id);
  }
  return dueIds.size;
}

export interface DayBarPoint {
  dateKey: string;
  label: string;
  solved: number;
  correct: number;
  graded: number;
}

export interface WeakTopicRow {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  lectureId: string;
  lectureCode: string;
  lectureTitle: string;
  attempted: number;
  correct: number;
  wrong: number;
  accuracy: number;
}

export interface StudentProgressSummary {
  totalQuestions: number;
  totalSolved: number;
  completionPct: number;
  overallAccuracy: number | null;
  last7DaysAccuracy: number | null;
  last7Days: DayBarPoint[];
  avg7d: number;
  streakDays: number;
  hasTimestampedHistory: boolean;
  weakTopics: WeakTopicRow[];
}

function buildMergedDailyMap(
  persisted: PersistedState,
  analytics?: AnalyticsStore | null
): Map<string, DailyStudyStat> {
  const fromAnalytics = new Map<string, DailyStudyStat>();
  if (analytics?.events) {
    for (const ev of analytics.events) {
      if (ev.type !== 'question_answered') continue;
      const key = ev.dateKey || toLocalDateKey(ev.timestamp);
      const cur = fromAnalytics.get(key) || { solved: 0, correct: 0, graded: 0 };
      cur.solved += 1;
      if (ev.isCorrect !== null && ev.isCorrect !== undefined) {
        cur.graded += 1;
        if (ev.isCorrect) cur.correct += 1;
      }
      fromAnalytics.set(key, cur);
    }
  }

  const merged = new Map<string, DailyStudyStat>();
  const allKeys = new Set<string>([
    ...Object.keys(persisted.dailyActivity || {}),
    ...fromAnalytics.keys(),
  ]);

  for (const key of allKeys) {
    const a = persisted.dailyActivity?.[key];
    const b = fromAnalytics.get(key);
    if (a && !b) {
      merged.set(key, { ...a });
    } else if (!a && b) {
      merged.set(key, { ...b });
    } else if (a && b) {
      // Avoid double counting same-day events recorded in both stores
      merged.set(key, {
        solved: Math.max(a.solved, b.solved),
        correct: Math.max(a.correct, b.correct),
        graded: Math.max(a.graded, b.graded),
      });
    }
  }

  return merged;
}

export function computeWeakestTopics(
  subjectsIndex: SubjectIndexEntry[],
  loadedSubjects: Record<string, SubjectData>,
  persisted: PersistedState,
  limit = 5
): WeakTopicRow[] {
  const rows: WeakTopicRow[] = [];

  for (const entry of subjectsIndex) {
    const data = loadedSubjects[entry.id];
    if (!data) continue;
    const lecStats = new Map<string, { attempted: number; correct: number; wrong: number }>();

    for (const q of expandQuestionsToLeaves(data.questions)) {
      let isCorrect: boolean | null = null;
      if (q.type === 'written') {
        const g = persisted.writtenGrades[q.id];
        if (g === 'got_it') isCorrect = true;
        else if (g === 'need_review') isCorrect = false;
      } else {
        const picked = persisted.answers[q.id];
        if (picked) {
          isCorrect = evaluateMcqAnswer(q, picked, persisted.customKeys);
        }
      }
      if (isCorrect === null) continue;
      const cur = lecStats.get(q.lectureId) || { attempted: 0, correct: 0, wrong: 0 };
      cur.attempted += 1;
      if (isCorrect) cur.correct += 1;
      else cur.wrong += 1;
      lecStats.set(q.lectureId, cur);
    }

    const lecMap = new Map(data.lectures.map((l) => [l.id, l]));
    for (const [lecId, st] of lecStats.entries()) {
      if (st.attempted === 0) continue;
      const accuracy = Math.round((st.correct / st.attempted) * 100);
      if (st.wrong === 0 && accuracy >= 75) continue;
      const lec = lecMap.get(lecId);
      rows.push({
        subjectId: entry.id,
        subjectCode: entry.code,
        subjectName: entry.name,
        lectureId: lecId,
        lectureCode: lec?.code || lecId,
        lectureTitle: lec?.shortTitle || lec?.title || lecId,
        attempted: st.attempted,
        correct: st.correct,
        wrong: st.wrong,
        accuracy,
      });
    }
  }

  rows.sort((a, b) => {
    if (a.accuracy !== b.accuracy) return a.accuracy - b.accuracy;
    if (b.wrong !== a.wrong) return b.wrong - a.wrong;
    return b.attempted - a.attempted;
  });

  return rows.slice(0, limit);
}

/**
 * Computes real student progress analytics.
 * NEVER fabricates past days or streaks when no timestamped history exists.
 */
export function computeStudentProgressSummary(
  subjectsIndex: SubjectIndexEntry[],
  loadedSubjects: Record<string, SubjectData>,
  persisted: PersistedState,
  analytics?: AnalyticsStore | null,
  now: number = Date.now()
): StudentProgressSummary {
  const totalQuestions = subjectsIndex.reduce(
    (sum, s) => sum + getSubjectQuestionCounts(s, loadedSubjects[s.id]).totalQuestions,
    0
  );

  let overallGraded = 0;
  let overallCorrect = 0;
  const solvedIds = new Set<string>();

  for (const subjEntry of subjectsIndex) {
    const data = loadedSubjects[subjEntry.id];
    if (!data) continue;
    for (const q of expandQuestionsToLeaves(data.questions)) {
      if (isQuestionSolved(q, persisted)) solvedIds.add(q.id);
      if (q.type === 'written') {
        const g = persisted.writtenGrades[q.id];
        if (g === 'got_it') {
          overallGraded += 1;
          overallCorrect += 1;
        } else if (g === 'need_review') {
          overallGraded += 1;
        }
      } else if (persisted.answers[q.id]) {
        const ev = evaluateMcqAnswer(q, persisted.answers[q.id], persisted.customKeys);
        if (ev !== null) {
          overallGraded += 1;
          if (ev) overallCorrect += 1;
        }
      }
    }
  }

  // Fallback for any subjects not yet loaded
  if (Object.keys(loadedSubjects).length < subjectsIndex.length) {
    for (const id of Object.keys(persisted.answers)) {
      if (persisted.answers[id]) solvedIds.add(id);
    }
    for (const id of Object.keys(persisted.writtenGrades)) {
      if (persisted.writtenGrades[id]) solvedIds.add(id);
    }
  }

  const totalSolved = Math.min(totalQuestions || solvedIds.size, solvedIds.size);
  const completionPct =
    totalQuestions > 0 ? Math.min(100, Math.round((totalSolved / totalQuestions) * 100)) : 0;
  const overallAccuracy =
    overallGraded > 0 ? Math.round((overallCorrect / overallGraded) * 100) : null;

  const dailyMap = buildMergedDailyMap(persisted, analytics);
  const hasTimestampedHistory = Array.from(dailyMap.values()).some((d) => d.solved > 0);

  const last7Days: DayBarPoint[] = [];
  let sum7Solved = 0;
  let sum7Graded = 0;
  let sum7Correct = 0;

  for (let i = 6; i >= 0; i--) {
    const dayTs = addLocalDays(now, -i);
    const key = toLocalDateKey(dayTs);
    const stat = dailyMap.get(key) || { solved: 0, correct: 0, graded: 0 };
    const d = new Date(dayTs);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    last7Days.push({
      dateKey: key,
      label,
      solved: stat.solved,
      correct: stat.correct,
      graded: stat.graded,
    });
    sum7Solved += stat.solved;
    sum7Graded += stat.graded;
    sum7Correct += stat.correct;
  }

  const avg7d = Math.round(sum7Solved / 7);
  const last7DaysAccuracy = sum7Graded > 0 ? Math.round((sum7Correct / sum7Graded) * 100) : null;

  // Real consecutive-day streak ending today or yesterday
  let streakDays = 0;
  if (hasTimestampedHistory) {
    const todayKey = toLocalDateKey(addLocalDays(now, 0));
    const yesterdayKey = toLocalDateKey(addLocalDays(now, -1));
    let cursorOffset = (dailyMap.get(todayKey)?.solved || 0) > 0 ? 0 : (dailyMap.get(yesterdayKey)?.solved || 0) > 0 ? -1 : null;
    if (cursorOffset !== null) {
      while (true) {
        const key = toLocalDateKey(addLocalDays(now, cursorOffset));
        if ((dailyMap.get(key)?.solved || 0) > 0) {
          streakDays += 1;
          cursorOffset -= 1;
        } else {
          break;
        }
      }
    }
  }

  const weakTopics = computeWeakestTopics(subjectsIndex, loadedSubjects, persisted, 5);

  return {
    totalQuestions,
    totalSolved,
    completionPct,
    overallAccuracy,
    last7DaysAccuracy,
    last7Days,
    avg7d,
    streakDays,
    hasTimestampedHistory,
    weakTopics,
  };
}

export function buildWeaknessExamQuestions(
  subjectsIndex: SubjectIndexEntry[],
  loadedSubjects: Record<string, SubjectData>,
  persisted: PersistedState,
  limit = 20
): EnrichedQuestion[] {
  const weakTopics = computeWeakestTopics(subjectsIndex, loadedSubjects, persisted, 8);
  const weakLectureKeys = new Set(weakTopics.map((w) => `${w.subjectId}::${w.lectureId}`));

  const bucketWrongWeak: EnrichedQuestion[] = [];
  const bucketGuessWeak: EnrichedQuestion[] = [];
  const bucketWrongOther: EnrichedQuestion[] = [];
  const bucketUnansweredWeak: EnrichedQuestion[] = [];
  const seen = new Set<string>();

  for (const subjEntry of subjectsIndex) {
    const data = loadedSubjects[subjEntry.id];
    if (!data) continue;
    const lecMap = new Map(data.lectures.map((l) => [l.id, l]));

    for (const q of expandQuestionsToLeaves(data.questions)) {
      // Exam pool skips optionless incomplete MCQs
      if (q.incomplete && q.type !== 'written' && q.options.length === 0) continue;
      if (q.type !== 'written' && q.options.length === 0) continue;

      const isWeakLec = weakLectureKeys.has(`${subjEntry.id}::${q.lectureId}`);
      const isWrong = Boolean(persisted.wrongBank[q.id]);
      const conf = persisted.confidence?.[q.id];
      const isGuessedOrHes = conf === 'guessed' || conf === 'hesitant';
      const isSolved = isQuestionSolved(q, persisted);

      const enriched = enrichQuestion(q, subjEntry, lecMap.get(q.lectureId));
      if (isWrong && isWeakLec) {
        if (!seen.has(q.id)) {
          seen.add(q.id);
          bucketWrongWeak.push(enriched);
        }
      } else if (isGuessedOrHes && isWeakLec) {
        if (!seen.has(q.id)) {
          seen.add(q.id);
          bucketGuessWeak.push(enriched);
        }
      } else if (isWrong) {
        if (!seen.has(q.id)) {
          seen.add(q.id);
          bucketWrongOther.push(enriched);
        }
      } else if (isWeakLec && !isSolved && q.type !== 'written') {
        if (!seen.has(q.id)) {
          seen.add(q.id);
          bucketUnansweredWeak.push(enriched);
        }
      }
    }
  }

  const selected = [
    ...bucketWrongWeak,
    ...bucketGuessWeak,
    ...bucketWrongOther,
    ...bucketUnansweredWeak,
  ].slice(0, limit);

  return orderExamQuestionsKeepingCasesGrouped(selected, false);
}
