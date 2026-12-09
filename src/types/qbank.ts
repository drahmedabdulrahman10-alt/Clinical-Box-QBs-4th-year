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
  table?: string[][] | null;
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
  subjectName: string;
  lectureCode?: string;
  lectureTitle?: string;
}

export type WrittenGrade = 'got_it' | 'need_review';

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
  /** question.id -> personal study note */
  notes: Record<string, string>;
  /** question.id -> custom answer key override (normalized lowercase option key) */
  customKeys: Record<string, string>;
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

export type PageSizeOption = 25 | 50 | 'all';

export interface FilterState {
  division: string;  // 'all' or lecture.group
  lectureId: string; // 'all' or lecture.id
  section: string;   // 'all' or section name
  status: StatusFilter;
  search: string;
  shuffledIds: string[] | null;
}

export type WorkspaceScope =
  | { kind: 'subject'; subjectId: string }
  | { kind: 'global_wrong' }
  | { kind: 'global_saved' };

export type AppScreen = 'hub' | 'workspace' | 'results';

export interface ExamConfig {
  lectureIds: string[];
  questionCount: number | 'all';
  section: string; // 'all' or specific section
  includeWritten: boolean;
  timed: boolean;
  durationMinutes: number;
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
  total: number;
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
  timeTakenSeconds: number;
  breakdown: LectureBreakdown[];
}
