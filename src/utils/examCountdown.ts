export const EXAM_COUNTDOWN_HIDE_KEY = 'cb_hide_exam_countdown';

// Official Assiut National University 4th-Year 2026/2027 Academic Calendar (Africa/Cairo)
// Note: Cairo is on EET (UTC+2) in Mar/Apr and EEST Daylight Saving Time (UTC+3) from late Apr to late Oct.
export const MIDTERM_START_ISO = '2027-03-14T09:00:00+02:00';
export const MIDTERM_END_ISO = '2027-04-01T23:59:59+02:00';
export const FINAL_START_ISO = '2027-08-15T09:00:00+03:00';
export const FINAL_END_ISO = '2027-10-07T23:59:59+03:00';

export const MIDTERM_START_MS = Date.parse(MIDTERM_START_ISO);
export const MIDTERM_END_MS = Date.parse(MIDTERM_END_ISO);
export const FINAL_START_MS = Date.parse(FINAL_START_ISO);
export const FINAL_END_MS = Date.parse(FINAL_END_ISO);

export type ExamCalendarPhase =
  | 'pre_midterm'
  | 'midterm_in_progress'
  | 'post_midterm'
  | 'finals_in_progress'
  | 'post_finals';

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  totalMs: number;
  isPast: boolean;
}

export interface DailyPaceInfo {
  remainingQuestions: number;
  daysRemaining: number;
  qsPerDay: number;
  isPastTarget: boolean;
}

export function getCountdownParts(targetMs: number, nowMs: number): CountdownParts {
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, totalMs: 0, isPast: true };
  }
  const totalMinutes = Math.floor(diff / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  return {
    days,
    hours,
    minutes,
    totalMs: diff,
    isPast: false,
  };
}

export function getExamCalendarPhase(nowMs: number): ExamCalendarPhase {
  if (nowMs < MIDTERM_START_MS) return 'pre_midterm';
  if (nowMs <= MIDTERM_END_MS) return 'midterm_in_progress';
  if (nowMs < FINAL_START_MS) return 'post_midterm';
  if (nowMs <= FINAL_END_MS) return 'finals_in_progress';
  return 'post_finals';
}

export function computeDailyPace(
  totalQuestions: number,
  solvedQuestions: number,
  nowMs: number,
  targetMs: number = FINAL_START_MS
): DailyPaceInfo {
  const safeTotal = Math.max(0, totalQuestions);
  const safeSolved = Math.max(0, Math.min(safeTotal, solvedQuestions));
  const remainingQuestions = Math.max(0, safeTotal - safeSolved);
  const diffMs = targetMs - nowMs;

  if (diffMs <= 0) {
    return {
      remainingQuestions,
      daysRemaining: 0,
      qsPerDay: remainingQuestions,
      isPastTarget: true,
    };
  }

  const daysRemaining = Math.max(1, Math.ceil(diffMs / 86_400_000));
  const qsPerDay = remainingQuestions === 0 ? 0 : Math.ceil(remainingQuestions / daysRemaining);

  return {
    remainingQuestions,
    daysRemaining,
    qsPerDay,
    isPastTarget: false,
  };
}

export function isExamCountdownHidden(): boolean {
  try {
    return (
      typeof localStorage !== 'undefined' &&
      localStorage.getItem(EXAM_COUNTDOWN_HIDE_KEY) === '1'
    );
  } catch {
    return false;
  }
}

export function setExamCountdownHidden(hidden: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (hidden) {
      localStorage.setItem(EXAM_COUNTDOWN_HIDE_KEY, '1');
    } else {
      localStorage.removeItem(EXAM_COUNTDOWN_HIDE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}
