import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDailyPace,
  FINAL_END_MS,
  FINAL_START_MS,
  getCountdownParts,
  getExamCalendarPhase,
  MIDTERM_END_MS,
  MIDTERM_START_MS,
} from './examCountdown.ts';

test('getCountdownParts breaks down Days, Hours, and Minutes accurately in Cairo UTC+2', () => {
  // Exactly 10 days, 5 hours, 30 minutes before Midterm start
  const offsetMs = (10 * 24 * 60 + 5 * 60 + 30) * 60_000;
  const now = MIDTERM_START_MS - offsetMs;
  const parts = getCountdownParts(MIDTERM_START_MS, now);
  assert.equal(parts.days, 10);
  assert.equal(parts.hours, 5);
  assert.equal(parts.minutes, 30);
  assert.equal(parts.isPast, false);

  // Past target clamps cleanly to 0
  const past = getCountdownParts(MIDTERM_START_MS, MIDTERM_START_MS + 120_000);
  assert.equal(past.days, 0);
  assert.equal(past.hours, 0);
  assert.equal(past.minutes, 0);
  assert.equal(past.isPast, true);
});

test('getExamCalendarPhase transitions cleanly across all 2026/2027 academic milestones', () => {
  // Before Mar 14, 2027 09:00 +02:00
  assert.equal(getExamCalendarPhase(Date.parse('2026-12-10T12:00:00+02:00')), 'pre_midterm');
  assert.equal(getExamCalendarPhase(MIDTERM_START_MS - 1), 'pre_midterm');

  // Mar 14 – Apr 1, 2027 (Midterm in progress)
  assert.equal(getExamCalendarPhase(MIDTERM_START_MS), 'midterm_in_progress');
  assert.equal(getExamCalendarPhase(Date.parse('2027-03-25T10:00:00+02:00')), 'midterm_in_progress');
  assert.equal(getExamCalendarPhase(MIDTERM_END_MS), 'midterm_in_progress');

  // Mar 14, 2027 09:00 Cairo EET (UTC+2) === 07:00 UTC
  assert.equal(MIDTERM_START_MS, Date.parse('2027-03-14T07:00:00Z'));
  // Aug 15, 2027 09:00 Cairo EEST Summer Time (UTC+3) === 06:00 UTC
  assert.equal(FINAL_START_MS, Date.parse('2027-08-15T06:00:00Z'));

  // After Apr 1, 2027 and before Aug 15, 2027 09:00 +03:00
  assert.equal(getExamCalendarPhase(MIDTERM_END_MS + 1), 'post_midterm');
  assert.equal(getExamCalendarPhase(Date.parse('2027-06-01T09:00:00+03:00')), 'post_midterm');
  assert.equal(getExamCalendarPhase(FINAL_START_MS - 1), 'post_midterm');

  // Aug 15 – Oct 7, 2027 (Finals in progress, Cairo EEST +03:00)
  assert.equal(getExamCalendarPhase(FINAL_START_MS), 'finals_in_progress');
  assert.equal(getExamCalendarPhase(FINAL_END_MS), 'finals_in_progress');

  // After Oct 7, 2027 23:59:59 +03:00
  assert.equal(getExamCalendarPhase(FINAL_END_MS + 1), 'post_finals');
});

test('computeDailyPace calculates remaining questions per day dynamically before Finals', () => {
  const hundredDaysBefore = FINAL_START_MS - 100 * 86_400_000;

  // 6,050 remaining / 100 days = 61 Qs/day (ceil)
  const fresh = computeDailyPace(6050, 0, hundredDaysBefore, FINAL_START_MS);
  assert.equal(fresh.remainingQuestions, 6050);
  assert.equal(fresh.daysRemaining, 100);
  assert.equal(fresh.qsPerDay, 61);
  assert.equal(fresh.isPastTarget, false);

  // After solving 3,050 questions -> 3,000 remaining / 100 days = 30 Qs/day
  const midway = computeDailyPace(6050, 3050, hundredDaysBefore, FINAL_START_MS);
  assert.equal(midway.remainingQuestions, 3000);
  assert.equal(midway.qsPerDay, 30);

  // All solved -> 0 Qs/day
  const done = computeDailyPace(6050, 6050, hundredDaysBefore, FINAL_START_MS);
  assert.equal(done.remainingQuestions, 0);
  assert.equal(done.qsPerDay, 0);
});
