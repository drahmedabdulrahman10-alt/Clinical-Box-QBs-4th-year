export type LectureGroup = string;

export type QuestionType = 'mcq' | 'tf' | 'written' | 'case';

export interface SubjectIndexEntry {
  id: string;
  code: string;
  name: string;
  subtitle: string;
  divisions?: string[];
  file: string;
  totalLectures: number;
  totalQuestions: number;
  mcqCount: number;
  writtenCount: number;
}

export interface SubjectsIndex {
  brand: string;
  version: string;
  subjects: SubjectIndexEntry[];
}

export interface Lecture {
  id: string;
  group: LectureGroup;
  code: string;
  title: string;
  shortTitle: string;
  startPage: number;
  videoUrl: string | null;
  notes?: string[];
}

export interface QuestionOption {
  key: string;
  text: string;
}

export interface SubQuestion {
  id: string;
  label: string;
  type: 'mcq' | 'tf' | 'written';
  question: string;
  options: QuestionOption[];
  answerKey: string | null;
  modelAnswer: string | null;
  explanation: string | null;
  displaySource?: string | null;
  repeated: boolean;
  repeatCount: number;
  image?: string | null;
  table?: string[][] | null;
}

export interface Question {
  id: string;
  num: string | number;
  lectureId: string;
  section: string;
  subsection?: string | null;
  page: number;
  type: QuestionType;
  repeated: boolean;
  repeatCount: number;
  examTag?: string | null;
  incomplete?: boolean;
  context: string | null;
  stem: string;
  options: QuestionOption[];
  answerKey: string | null;
  modelAnswer: string | null;
  explanation: string | null;
  image?: string | null;
  table?: string[][] | null;
  /** Structured sub-questions for grouped clinical cases (type: 'case') */
  subQuestions?: SubQuestion[];
  /** Legacy string sub-questions for unmigrated type: 'case' records */
  legacySubQuestions?: string[];
  sourceTags?: string[];
  displaySource?: string | null;
  legacyId?: string | null;
  /** Projected leaf metadata when a sub-question or legacy case is expanded */
  contextImage?: string | null;
  contextTable?: string[][] | null;
  parentCaseId?: string;
  parentCaseNum?: string | number;
  subQuestionLabel?: string;
  subQuestionIndex?: number;
  subQuestionTotal?: number;
  originType?: QuestionType;
}

export interface SubjectMeta {
  id: string;
  code: string;
  name: string;
  subtitle: string;
  divisions?: string[];
  totalLectures: number;
  totalQuestions: number;
  mcqCount: number;
  writtenCount: number;
}

export interface SubjectData {
  subject: SubjectMeta;
  lectures: Lecture[];
  questions: Question[];
}

/** Enriched question used in Global Wrong / Global Saved views */
export interface EnrichedQuestion extends Question {
  subjectId: string;
  subjectCode: string;
  subjectShortName?: string;
  subjectName: string;
  lectureCode?: string;
  lectureTitle?: string;
  lectureFullTitle?: string;
  divisionTitle?: string;
}

export type WrittenGrade = 'got_it' | 'need_review';

export interface WrongQuestionMeta {
  count: number;
  lastWrongAt: number;
  lastWrongKey?: string;
}

export type WrongSortOption = 'lecture_order' | 'most_missed' | 'recently_missed';

export type ExamQuestionPool = 'all' | 'wrong' | 'unanswered' | 'saved';

export interface MistakesQuizConfig {
  questionCount: number | 'all';
  timed: boolean;
  durationMinutes: number;
  shuffle: boolean;
}

export interface PinnedMasteredEntry {
  questionId: string;
  priorAnswer?: string;
  priorWrittenGrade?: WrittenGrade;
  hadPriorSessionAttempt?: boolean;
}

export type ThemeMode = 'light' | 'dark';

export type FontSizeOption = 'sm' | 'md' | 'lg';

export type AnswerConfidence = 'sure' | 'hesitant' | 'guessed';

export type StudyViewMode = 'focus' | 'list' | 'deck' | 'lecture';

export interface SavedSessionFilters {
  division?: string;
  section?: string;
  status?: StatusFilter;
  search?: string;
}

export interface ReviewScheduleEntry {
  dueAt: number;
  intervalDays: 1 | 3 | 7 | 30;
  reason: 'wrong' | 'guessed' | 'hesitant' | 'saved' | 'review';
  lastConfidence?: AnswerConfidence;
  sureStreak: number;
  updatedAt: number;
  mastered?: boolean;
}

export interface DailyStudyStat {
  solved: number;
  correct: number;
  graded: number;
}

export interface LastSession {
  subjectId: string;
  lectureId: string | null;
  mode: 'study' | 'exam';
  timestamp: number;
  questionId?: string | null;
  viewMode?: StudyViewMode;
  filters?: SavedSessionFilters;
}

export interface PersistedState {
  version: number;
  theme: ThemeMode;
  lastSubjectId: string | null;
  lastLectureId: string | null;
  lastSession: LastSession | null;
  /** question.id -> selected normalized option key (for mcq/tf) */
  answers: Record<string, string>;
  /** question.id -> self-grade for written flashcards */
  writtenGrades: Record<string, WrittenGrade>;
  /** question.id -> user's custom model answer for written questions */
  writtenAnswers: Record<string, string>;
  /** question.id -> true if starred/saved */
  saved: Record<string, boolean>;
  /** question.id -> true if currently in auto-collected Wrong Bank */
  wrongBank: Record<string, boolean>;
  /** question.id -> mistake frequency, recency timestamp, and last wrong option key */
  wrongMeta?: Record<string, WrongQuestionMeta>;
  /** question.id -> personal study note */
  notes: Record<string, string>;
  /** question.id -> custom answer key override (normalized lowercase option key) */
  customKeys: Record<string, string>;
  /** Persisted question font size preference */
  fontSize?: FontSizeOption;
  /** question.id -> student's confidence selection */
  confidence?: Record<string, AnswerConfidence>;
  /** question.id -> local smart review SRS schedule entry */
  reviewSchedule?: Record<string, ReviewScheduleEntry>;
  /** YYYY-MM-DD (local date) -> real recorded daily activity stats */
  dailyActivity?: Record<string, DailyStudyStat>;
  /** parent case id (or legacyId) -> true once legacy parent progress was migrated to sub-questions */
  migratedCaseParents?: Record<string, boolean>;
}

export type StatusFilter =
  | 'all'
  | 'cases'
  | 'mcq'
  | 'written'
  | 'repeated'
  | 'saved'
  | 'wrong'
  | 'unanswered'
  | 'notes';

export type PageSizeOption = 25 | 50 | 100 | 'all';

export interface FilterState {
  division: string;  // 'all' or lecture.group
  lectureId: string; // 'all' or lecture.id
  section: string;   // 'all' or section name (raw or unified source name)
  status: StatusFilter;
  search: string;
  shuffledIds: string[] | null;
  wrongSort?: WrongSortOption;
}

export type WorkspaceScope =
  | { kind: 'subject'; subjectId: string }
  | { kind: 'global_wrong' }
  | { kind: 'global_saved' };

export type AppScreen =
  | 'home'
  | 'subjects'
  | 'subject'
  | 'lecture'
  | 'focus'
  | 'hub'
  | 'workspace'
  | 'review'
  | 'progress'
  | 'search'
  | 'results'
  | 'admin';

export interface ExamConfig {
  lectureIds: string[];
  questionCount: number | 'all';
  section: string; // 'all' or specific section/unified source
  includeWritten: boolean;
  timed: boolean;
  durationMinutes: number;
  questionPool?: ExamQuestionPool;
  shuffle?: boolean;
}

export interface ExamSession {
  subjectId: string;
  subjectName: string;
  questionIds: string[];
  /** Answers picked during this exam session only (neutral until submit) */
  examAnswers: Record<string, string>;
  /** Written self-grades during this exam session */
  examWrittenGrades: Record<string, WrittenGrade>;
  /** Flagged question IDs during this exam session */
  flaggedIds?: Record<string, boolean>;
  /** Last active question index in this exam session */
  currentIndex?: number;
  timed: boolean;
  durationSeconds: number;
  remainingSeconds: number;
  startedAt: number;
}

export interface LectureBreakdown {
  lectureId: string;
  lectureCode: string;
  lectureTitle: string;
  correct: number;
  total: number;
  accuracy: number;
}

export interface GroupAccuracyBreakdown {
  key: string;
  label: string;
  correct: number;
  total: number;
  accuracy: number;
}

export interface ExamResultSummary {
  subjectId: string;
  subjectName: string;
  questionIds: string[];
  wrongQuestionIds: string[];
  skippedQuestionIds: string[];
  total: number;
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
  timeTakenSeconds: number;
  breakdown: LectureBreakdown[];
  divisionBreakdown?: GroupAccuracyBreakdown[];
  sourceBreakdown?: GroupAccuracyBreakdown[];
}

export type ReportCategory =
  | 'Report Error in Question'
  | 'Missing/Unclear Answer'
  | 'Suggestion / Feature Request'
  | 'General Message';

export type ReportStatus = 'open' | 'resolved';

export interface QuestionReportContext {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  lectureId: string;
  lectureCode: string;
  lectureTitle: string;
  questionId: string;
  questionNum: string;
  stemPreview: string;
}

export interface AdminReport {
  id: string;
  createdAt: number;
  studentName: string;
  category: ReportCategory;
  questionRefText: string;
  message: string;
  status: ReportStatus;
  deliveryStatus: 'sent' | 'saved_offline';
  subjectId?: string;
  subjectCode?: string;
  subjectName?: string;
  lectureId?: string;
  lectureCode?: string;
  lectureTitle?: string;
  questionId?: string;
  questionNum?: string;
  stemPreview?: string;
}

export type AnalyticsEventType =
  | 'session_started'
  | 'question_answered'
  | 'report_submitted';

export interface AnalyticsEvent {
  id: string;
  type: AnalyticsEventType;
  timestamp: number;
  dateKey: string; // YYYY-MM-DD (local date)
  sessionId: string;
  subjectId?: string;
  lectureId?: string;
  questionId?: string;
  questionType?: QuestionType;
  isCorrect?: boolean | null;
  mode?: 'study' | 'exam';
  category?: ReportCategory;
}

export interface AnalyticsStore {
  version: number;
  events: AnalyticsEvent[];
}

export interface AdminOverviewMetrics {
  totalSubjects: number;
  totalLectures: number;
  totalQuestions: number;
  mcqCount: number;
  writtenCount: number;
  repeatedCount: number;
  embeddedImagesCount: number;
  activeSessions: number;
  totalAttempts: number;
  correctAttempts: number;
  overallAccuracy: number | null;
  openReportsCount: number;
  totalReportsCount: number;
}

export interface DivisionBreakdownRow {
  group: string;
  label: string;
  lectureCount: number;
  totalQuestions: number;
  mcqCount: number;
  writtenCount: number;
  repeatedCount: number;
  imagesCount: number;
  attempts: number;
  correct: number;
  accuracy: number | null;
}

export interface SubjectBreakdownRow {
  subjectId: string;
  code: string;
  name: string;
  lectureCount: number;
  totalQuestions: number;
  mcqCount: number;
  writtenCount: number;
  repeatedCount: number;
  imagesCount: number;
  attempts: number;
  correct: number;
  accuracy: number | null;
  divisions: DivisionBreakdownRow[];
}

export interface HardestQuestionRow {
  questionId: string;
  questionNum: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  lectureId: string;
  lectureCode: string;
  lectureTitle: string;
  stemPreview: string;
  wrongCount: number;
  attemptCount: number;
  wrongRate: number; // 0-100
}

export interface StudiedRankRow {
  id: string;
  code: string;
  label: string;
  sublabel?: string;
  subjectId: string;
  studyCount: number;
  accuracy: number | null;
}

export interface DailyActivityPoint {
  dateKey: string;
  label: string;
  answers: number;
  sessions: number;
  reports: number;
}

