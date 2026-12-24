export type LectureGroup = string;

export type QuestionType = 'mcq' | 'tf' | 'written';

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
  contentVersion?: string;
  subjectVersions?: Record<string, string>;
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
  imageMissing?: boolean;
  table?: string[][] | null;
  sourceTags?: string[] | null;
  displaySource?: string | null;
  subQuestions?: string[] | null;
  isCase?: boolean;
  archived?: boolean;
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

export interface LastSession {
  subjectId: string;
  lectureId: string | null;
  mode: 'study' | 'exam';
  timestamp: number;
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
  /** question.id -> compact text snapshot kept locally so removed questions stay resolvable offline */
  archivedSnapshots?: Record<string, ArchivedQuestionSnapshot>;
}

export interface ArchivedQuestionSnapshot {
  question: Question;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  lectureId: string;
  lectureCode?: string;
  lectureTitle?: string;
  divisionTitle?: string;
  savedAt: number;
}

export type StatusFilter =
  | 'all'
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
  section: string;   // 'all' or section name
  status: StatusFilter;
  search: string;
  shuffledIds: string[] | null;
  wrongSort?: WrongSortOption;
}

export type WorkspaceScope =
  | { kind: 'subject'; subjectId: string }
  | { kind: 'global_wrong' }
  | { kind: 'global_saved' };

export type AppScreen = 'hub' | 'workspace' | 'results' | 'admin';

export interface ExamConfig {
  lectureIds: string[];
  questionCount: number | 'all';
  section: string; // 'all' or specific section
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

