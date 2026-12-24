import type {
  Lecture,
  Question,
  QuestionOption,
  SubjectData,
  SubjectIndexEntry,
  SubjectsIndex,
} from '../src/types/qbank.ts';
import { getSubjectIdPrefix } from '../src/utils/qbankLogic.ts';

// ============================================================
// Public Import / Export Schema Types
// ============================================================

export type LectureImportMode = 'replace' | 'append';
export type LectureImportQuestionType = 'mcq' | 'written' | 'case';

export interface LectureImportOption {
  label: string;
  text: string;
  [extra: string]: unknown;
}

export interface LectureImportQuestion {
  id?: string;
  type: LectureImportQuestionType;
  stem: string;
  options?: LectureImportOption[];
  correct_answer?: string;
  sub_questions?: string[];
  model_answer?: string;
  explanation?: string;
  source_tags?: string[];
  display_source?: string;
  repeated?: boolean;
  image?: string | null;
  image_missing?: boolean;
  [extra: string]: unknown;
}

export interface LectureImportPayload {
  subject: string;
  division?: string;
  lecture_code: string;
  lecture_title?: string;
  lecture_id?: string;
  mode?: LectureImportMode;
  questions: LectureImportQuestion[];
  [extra: string]: unknown;
}

export interface LectureExportPayload {
  subject: string;
  division: string;
  lecture_code: string;
  lecture_title: string;
  lecture_id: string;
  mode: 'replace';
  questions: LectureImportQuestion[];
}

export interface LectureValidationError {
  /** 1-based question index when tied to a specific question, or null for root-level errors */
  questionIndex: number | null;
  field: string;
  message: string;
}

export interface LectureQuestionPreview {
  id: string;
  type: 'mcq' | 'tf' | 'written' | 'case';
  stemPreview: string;
  displaySource: string | null;
  repeated: boolean;
  hasImage: boolean;
  imageMissing: boolean;
}

export interface LectureImportDiff {
  currentCount: number;
  newCount: number;
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
  addedIds: string[];
  removedIds: string[];
  unchangedIds: string[];
  orderChanged: boolean;
  addedPreviews: LectureQuestionPreview[];
  removedPreviews: LectureQuestionPreview[];
}

export interface LectureImportPreviewResult {
  valid: boolean;
  errors: LectureValidationError[];
  warnings: string[];
  subjectId: string | null;
  subjectCode: string | null;
  subjectName: string | null;
  lecture: Lecture | null;
  isNewLecture: boolean;
  mode: LectureImportMode;
  finalQuestions: Question[];
  diff: LectureImportDiff | null;
}

export interface StoredLectureOverride {
  subjectId: string;
  lectureId: string;
  lecture: Lecture;
  isNew: boolean;
  updatedAt: number;
  questions: Question[];
}

export interface LectureRevisionSummary {
  revisionId: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  lectureId: string;
  lectureCode: string;
  lectureTitle: string;
  division: string;
  mode: LectureImportMode;
  isNewLecture: boolean;
  previousCount: number;
  newCount: number;
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
  actor: string;
  createdAt: number;
  rolledBackAt: number | null;
  isRollback: boolean;
}

// ============================================================
// Pure-JS Synchronous SHA-256 (Web, Worker, and Node safe)
// ============================================================

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

// ============================================================
// Normalization, Fingerprints & Stable Question IDs
// ============================================================

export function normalizeTextForMatch(raw: string | null | undefined): string {
  if (raw == null) return '';
  return String(raw)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugifyToken(raw: string): string {
  const cleaned = normalizeTextForMatch(raw)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'item';
}

export function getCanonicalImportType(q: Pick<Question, 'type' | 'isCase' | 'subQuestions'>): LectureImportQuestionType {
  if (q.isCase || (Array.isArray(q.subQuestions) && q.subQuestions.length > 0)) {
    return 'case';
  }
  if (q.type === 'written') return 'written';
  return 'mcq';
}

export function computeQuestionContentFingerprint(input: {
  type: LectureImportQuestionType;
  stem: string;
  optionTexts?: string[];
  subQuestions?: string[];
}): string {
  const normType = input.type;
  const normStem = normalizeTextForMatch(input.stem);
  const parts = [normType, normStem];
  if (normType === 'mcq' && Array.isArray(input.optionTexts)) {
    parts.push(...input.optionTexts.map((t) => normalizeTextForMatch(t)));
  } else if (normType === 'case' && Array.isArray(input.subQuestions)) {
    parts.push(...input.subQuestions.map((s) => normalizeTextForMatch(s)));
  }
  return sha256Hex(parts.join('\u001f'));
}

export function computeExistingQuestionFingerprint(q: Question): string {
  const importType = getCanonicalImportType(q);
  return computeQuestionContentFingerprint({
    type: importType,
    stem: q.stem,
    optionTexts: importType === 'mcq' ? (q.options || []).map((o) => o.text) : undefined,
    subQuestions: importType === 'case' ? (q.subQuestions || []) : undefined,
  });
}

export function deriveStableQuestionId(
  subjectId: string,
  explicitId: string | null | undefined,
  fingerprint: string,
  existingByFingerprint?: Map<string, string>
): string {
  const cleanExplicit = typeof explicitId === 'string' ? explicitId.trim() : '';
  if (cleanExplicit.length > 0) return cleanExplicit;
  const existingId = existingByFingerprint?.get(fingerprint);
  if (existingId) return existingId;
  return `${getSubjectIdPrefix(subjectId)}q_${fingerprint.slice(0, 14)}`;
}

function isTrueFalseOptions(options: QuestionOption[]): boolean {
  if (options.length !== 2) return false;
  const texts = options.map((o) => normalizeTextForMatch(o.text)).sort();
  return texts[0] === 'false' && texts[1] === 'true';
}

function isValidImageReference(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  return false;
}

function normalizeSourceTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = normalizeTextForMatch(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function buildQuestionPreview(q: Question): LectureQuestionPreview {
  const canonicalType = getCanonicalImportType(q);
  const displayType: LectureQuestionPreview['type'] =
    canonicalType === 'case' ? 'case' : q.type;
  return {
    id: q.id,
    type: displayType,
    stemPreview: q.stem.replace(/\s+/g, ' ').trim().slice(0, 140),
    displaySource: q.displaySource ?? q.examTag ?? null,
    repeated: Boolean(q.repeated),
    hasImage: Boolean(q.image && q.image.trim().length > 0),
    imageMissing: Boolean(q.imageMissing),
  };
}

// ============================================================
// Subject & Lecture Resolution
// ============================================================

export function resolveSubjectFromCatalog(
  input: string | null | undefined,
  subjects: SubjectIndexEntry[]
): SubjectIndexEntry | null {
  const target = normalizeTextForMatch(input);
  if (!target) return null;
  return (
    subjects.find((s) => normalizeTextForMatch(s.id) === target) ||
    subjects.find((s) => normalizeTextForMatch(s.code) === target) ||
    subjects.find((s) => normalizeTextForMatch(s.name) === target) ||
    null
  );
}

export function getExistingDivisions(subjectData: SubjectData): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (val: string | undefined) => {
    const trimmed = (val || '').trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    out.push(trimmed);
  };
  for (const d of subjectData.subject.divisions || []) add(d);
  for (const l of subjectData.lectures) add(l.group);
  return out;
}

export function isMultiDivisionSubject(subjectData: SubjectData): boolean {
  if (subjectData.subject.divisions && subjectData.subject.divisions.length > 1) return true;
  const groups = new Set(subjectData.lectures.map((l) => (l.group || 'lectures').trim() || 'lectures'));
  return groups.size > 1;
}

export function resolveLectureFromSubject(
  subjectData: SubjectData,
  query: {
    lectureId?: string | null;
    division?: string | null;
    lectureCode?: string | null;
    lectureTitle?: string | null;
  }
): Lecture | null {
  const cleanId = typeof query.lectureId === 'string' ? query.lectureId.trim() : '';
  if (cleanId) {
    const byId = subjectData.lectures.find((l) => l.id === cleanId);
    if (byId) return byId;
  }

  const normCode = normalizeTextForMatch(query.lectureCode);
  if (!normCode) return null;
  const normDiv = normalizeTextForMatch(query.division);
  const normTitle = normalizeTextForMatch(query.lectureTitle);

  const matchByTitle = (candidates: Lecture[]): Lecture | null => {
    if (candidates.length === 1) return candidates[0];
    if (candidates.length === 0) return null;
    if (normTitle) {
      const exactTitle =
        candidates.find((l) => normalizeTextForMatch(l.title) === normTitle) ||
        candidates.find((l) => normalizeTextForMatch(l.shortTitle) === normTitle);
      if (exactTitle) return exactTitle;
    }
    return null;
  };

  if (normDiv) {
    const inDiv = subjectData.lectures.filter(
      (l) =>
        normalizeTextForMatch(l.group) === normDiv &&
        normalizeTextForMatch(l.code) === normCode
    );
    const matched = matchByTitle(inDiv);
    if (matched) return matched;
  }

  const inAll = subjectData.lectures.filter(
    (l) => normalizeTextForMatch(l.code) === normCode
  );
  return matchByTitle(inAll);
}

export function generateNewLectureId(
  subjectData: SubjectData,
  division: string,
  lectureCode: string
): string {
  const prefix = getSubjectIdPrefix(subjectData.subject.id);
  const multiDiv = isMultiDivisionSubject(subjectData);
  const divSlug = slugifyToken(division);
  const codeSlug = slugifyToken(lectureCode);
  const baseId = multiDiv && divSlug !== 'lectures'
    ? `${prefix}lec_${divSlug}_${codeSlug}`
    : `${prefix}lec_${codeSlug}`;

  const existingIds = new Set(subjectData.lectures.map((l) => l.id));
  if (!existingIds.has(baseId)) return baseId;
  let counter = 2;
  while (existingIds.has(`${baseId}_${counter}`)) {
    counter += 1;
  }
  return `${baseId}_${counter}`;
}

// ============================================================
// Validation, Normalization & Diffing
// ============================================================

export function computeLectureDiff(
  existingQuestions: Question[],
  finalQuestions: Question[]
): LectureImportDiff {
  const existingIds = new Set(existingQuestions.map((q) => q.id));
  const finalIds = new Set(finalQuestions.map((q) => q.id));

  const addedQuestions: Question[] = [];
  const unchangedIds: string[] = [];
  for (const q of finalQuestions) {
    if (existingIds.has(q.id)) unchangedIds.push(q.id);
    else addedQuestions.push(q);
  }

  const removedQuestions = existingQuestions.filter((q) => !finalIds.has(q.id));

  const existingCommonOrder = existingQuestions
    .filter((q) => finalIds.has(q.id))
    .map((q) => q.id);
  const finalCommonOrder = finalQuestions
    .filter((q) => existingIds.has(q.id))
    .map((q) => q.id);
  const orderChanged =
    existingCommonOrder.length === finalCommonOrder.length &&
    existingCommonOrder.some((id, idx) => id !== finalCommonOrder[idx]);

  return {
    currentCount: existingQuestions.length,
    newCount: finalQuestions.length,
    addedCount: addedQuestions.length,
    removedCount: removedQuestions.length,
    unchangedCount: unchangedIds.length,
    addedIds: addedQuestions.map((q) => q.id),
    removedIds: removedQuestions.map((q) => q.id),
    unchangedIds,
    orderChanged,
    addedPreviews: addedQuestions.slice(0, 25).map(buildQuestionPreview),
    removedPreviews: removedQuestions.slice(0, 25).map(buildQuestionPreview),
  };
}

export function validateAndNormalizeLectureImport(
  raw: unknown,
  subjectsIndex: SubjectIndexEntry[],
  subjectData: SubjectData | null
): LectureImportPreviewResult {
  const errors: LectureValidationError[] = [];
  const warnings: string[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      errors: [{ questionIndex: null, field: 'root', message: 'Payload must be a JSON object.' }],
      warnings,
      subjectId: null,
      subjectCode: null,
      subjectName: null,
      lecture: null,
      isNewLecture: false,
      mode: 'replace',
      finalQuestions: [],
      diff: null,
    };
  }

  const root = raw as Record<string, unknown>;

  // Subject
  const rawSubject = typeof root.subject === 'string' ? root.subject.trim() : '';
  const subjectEntry = rawSubject ? resolveSubjectFromCatalog(rawSubject, subjectsIndex) : null;
  if (!rawSubject) {
    errors.push({ questionIndex: null, field: 'subject', message: 'Missing required field "subject".' });
  } else if (!subjectEntry) {
    errors.push({
      questionIndex: null,
      field: 'subject',
      message: `Unknown subject "${rawSubject}". Available: ${subjectsIndex.map((s) => s.name).join(', ')}.`,
    });
  }

  // Mode
  let mode: LectureImportMode = 'replace';
  if (root.mode !== undefined && root.mode !== null && root.mode !== '') {
    if (root.mode === 'replace' || root.mode === 'append') {
      mode = root.mode;
    } else {
      errors.push({
        questionIndex: null,
        field: 'mode',
        message: `Invalid "mode" value "${String(root.mode)}". Must be "replace" or "append".`,
      });
    }
  }

  // Lecture identifiers
  const rawLectureCode = typeof root.lecture_code === 'string' ? root.lecture_code.trim() : '';
  const rawLectureId = typeof root.lecture_id === 'string' ? root.lecture_id.trim() : '';
  const rawDivision = typeof root.division === 'string' ? root.division.trim() : '';
  const hasLectureTitleField = root.lecture_title !== undefined && root.lecture_title !== null;
  const rawLectureTitle = typeof root.lecture_title === 'string' ? root.lecture_title.trim() : '';

  if (!rawLectureCode) {
    errors.push({
      questionIndex: null,
      field: 'lecture_code',
      message: 'Missing required field "lecture_code".',
    });
  }
  if (hasLectureTitleField && typeof root.lecture_title !== 'string') {
    errors.push({
      questionIndex: null,
      field: 'lecture_title',
      message: '"lecture_title" must be a string.',
    });
  } else if (hasLectureTitleField && !rawLectureTitle) {
    errors.push({
      questionIndex: null,
      field: 'lecture_title',
      message: '"lecture_title" cannot be empty.',
    });
  }

  const effectiveSubjectData =
    subjectData && subjectEntry && subjectData.subject.id === subjectEntry.id
      ? subjectData
      : null;

  let existingLecture: Lecture | null = null;
  let isNewLecture = false;
  let targetLecture: Lecture | null = null;

  if (effectiveSubjectData && rawLectureCode) {
    // Check for ambiguous duplicate lecture codes when neither lecture_id nor unique title resolved it
    const matchesInScope = rawDivision
      ? effectiveSubjectData.lectures.filter(
          (l) =>
            normalizeTextForMatch(l.group) === normalizeTextForMatch(rawDivision) &&
            normalizeTextForMatch(l.code) === normalizeTextForMatch(rawLectureCode)
        )
      : effectiveSubjectData.lectures.filter(
          (l) => normalizeTextForMatch(l.code) === normalizeTextForMatch(rawLectureCode)
        );

    existingLecture = resolveLectureFromSubject(effectiveSubjectData, {
      lectureId: rawLectureId || null,
      division: rawDivision || null,
      lectureCode: rawLectureCode,
      lectureTitle: rawLectureTitle || null,
    });

    if (!existingLecture && matchesInScope.length > 1) {
      errors.push({
        questionIndex: null,
        field: 'lecture_id',
        message: `Multiple lectures match code "${rawLectureCode}". Provide "lecture_id" or an exact "lecture_title" to disambiguate.`,
      });
    } else if (existingLecture) {
      const updatedTitle = rawLectureTitle ? rawLectureTitle : existingLecture.title;
      const updatedShortTitle = rawLectureTitle
        ? rawLectureTitle.replace(/^lecture\s+[a-z0-9.\-]+\s*[:\-–—]\s*/i, '').trim() || rawLectureTitle
        : existingLecture.shortTitle;
      const updatedGroup = rawDivision || existingLecture.group || 'lectures';
      targetLecture = {
        ...existingLecture,
        group: updatedGroup,
        code: rawLectureCode || existingLecture.code,
        title: updatedTitle,
        shortTitle: updatedShortTitle,
      };
    } else {
      isNewLecture = true;
      const multiDiv = isMultiDivisionSubject(effectiveSubjectData);
      if (!rawLectureTitle) {
        errors.push({
          questionIndex: null,
          field: 'lecture_title',
          message: `"lecture_title" is required when creating a new lecture ("${rawLectureCode}").`,
        });
      }
      if (multiDiv && !rawDivision) {
        errors.push({
          questionIndex: null,
          field: 'division',
          message: `"division" is required when creating a new lecture in ${effectiveSubjectData.subject.name}.`,
        });
      }
      const group = rawDivision || 'lectures';
      const newId = rawLectureId || generateNewLectureId(effectiveSubjectData, group, rawLectureCode);
      const shortTitle =
        rawLectureTitle.replace(/^lecture\s+[a-z0-9.\-]+\s*[:\-–—]\s*/i, '').trim() ||
        rawLectureTitle ||
        rawLectureCode;
      targetLecture = {
        id: newId,
        group,
        code: rawLectureCode,
        title: rawLectureTitle || rawLectureCode,
        shortTitle,
        startPage: 0,
        videoUrl: null,
        notes: [],
      };
    }
  }

  // Questions array validation
  if (!Array.isArray(root.questions)) {
    errors.push({
      questionIndex: null,
      field: 'questions',
      message: 'Missing or invalid "questions" array.',
    });
  } else if (root.questions.length === 0) {
    errors.push({
      questionIndex: null,
      field: 'questions',
      message: '"questions" array must contain at least 1 question.',
    });
  }

  const existingLectureQuestions =
    effectiveSubjectData && existingLecture
      ? effectiveSubjectData.questions.filter((q) => q.lectureId === existingLecture!.id)
      : [];

  const existingByFingerprint = new Map<string, string>();
  for (const eq of existingLectureQuestions) {
    const fp = computeExistingQuestionFingerprint(eq);
    if (!existingByFingerprint.has(fp)) {
      existingByFingerprint.set(fp, eq.id);
    }
  }

  const parsedIncoming: Question[] = [];
  const seenStems = new Map<string, number>();
  const seenIds = new Map<string, number>();

  if (Array.isArray(root.questions)) {
    root.questions.forEach((rawQ, idx) => {
      const qNum = idx + 1;
      if (!rawQ || typeof rawQ !== 'object' || Array.isArray(rawQ)) {
        errors.push({
          questionIndex: qNum,
          field: 'question',
          message: `Question #${qNum} must be an object.`,
        });
        return;
      }

      const qObj = rawQ as Record<string, unknown>;
      const rawType = typeof qObj.type === 'string' ? qObj.type.trim().toLowerCase() : '';
      let qType: LectureImportQuestionType | null = null;
      if (rawType === 'mcq' || rawType === 'written' || rawType === 'case') {
        qType = rawType;
      } else {
        errors.push({
          questionIndex: qNum,
          field: 'type',
          message: `Invalid type "${String(qObj.type ?? '')}". Must be "mcq", "written", or "case".`,
        });
      }

      const stem = typeof qObj.stem === 'string' ? qObj.stem.trim() : '';
      if (!stem) {
        errors.push({
          questionIndex: qNum,
          field: 'stem',
          message: 'Missing or empty question stem.',
        });
      } else {
        const normStem = normalizeTextForMatch(stem);
        const firstIdx = seenStems.get(normStem);
        if (firstIdx !== undefined) {
          errors.push({
            questionIndex: qNum,
            field: 'stem',
            message: `Duplicate stem (matches question #${firstIdx} in this file).`,
          });
        } else {
          seenStems.set(normStem, qNum);
        }
      }

      let explicitId: string | null = null;
      if (qObj.id !== undefined && qObj.id !== null) {
        if (typeof qObj.id !== 'string' || !qObj.id.trim()) {
          errors.push({
            questionIndex: qNum,
            field: 'id',
            message: 'If provided, "id" must be a non-empty string.',
          });
        } else {
          explicitId = qObj.id.trim();
        }
      }

      let options: QuestionOption[] = [];
      let answerKey: string | null = null;
      let modelAnswer: string | null = null;
      let subQuestions: string[] | null = null;
      let isCase = false;

      if (qType === 'mcq') {
        if (!Array.isArray(qObj.options) || qObj.options.length < 2) {
          errors.push({
            questionIndex: qNum,
            field: 'options',
            message: 'MCQ questions must include at least 2 options.',
          });
        } else {
          const seenLabels = new Set<string>();
          qObj.options.forEach((rawOpt, optIdx) => {
            if (!rawOpt || typeof rawOpt !== 'object' || Array.isArray(rawOpt)) {
              errors.push({
                questionIndex: qNum,
                field: `options[${optIdx}]`,
                message: `Option #${optIdx + 1} must be an object with "label" and "text".`,
              });
              return;
            }
            const o = rawOpt as Record<string, unknown>;
            const label = typeof o.label === 'string' ? o.label.trim().toLowerCase() : '';
            const text = typeof o.text === 'string' ? o.text.trim() : '';
            if (!label) {
              errors.push({
                questionIndex: qNum,
                field: `options[${optIdx}].label`,
                message: `Option #${optIdx + 1} is missing "label".`,
              });
              return;
            }
            if (!text) {
              errors.push({
                questionIndex: qNum,
                field: `options[${optIdx}].text`,
                message: `Option "${label.toUpperCase()}" is missing "text".`,
              });
              return;
            }
            if (seenLabels.has(label)) {
              errors.push({
                questionIndex: qNum,
                field: `options[${optIdx}].label`,
                message: `Duplicate option label "${label.toUpperCase()}".`,
              });
              return;
            }
            seenLabels.add(label);
            options.push({ key: label, text });
          });

          const rawCorrect =
            typeof qObj.correct_answer === 'string' ? qObj.correct_answer.trim().toLowerCase() : '';
          if (!rawCorrect) {
            errors.push({
              questionIndex: qNum,
              field: 'correct_answer',
              message: 'MCQ question is missing "correct_answer".',
            });
          } else if (!seenLabels.has(rawCorrect)) {
            errors.push({
              questionIndex: qNum,
              field: 'correct_answer',
              message: `"correct_answer" ("${rawCorrect.toUpperCase()}") does not match any option label.`,
            });
          } else {
            answerKey = rawCorrect;
          }
        }
      } else if (qType === 'written') {
        if (qObj.model_answer !== undefined && qObj.model_answer !== null) {
          if (typeof qObj.model_answer !== 'string') {
            errors.push({
              questionIndex: qNum,
              field: 'model_answer',
              message: '"model_answer" must be a string.',
            });
          } else {
            const trimmed = qObj.model_answer.trim();
            modelAnswer = trimmed || null;
          }
        }
      } else if (qType === 'case') {
        isCase = true;
        if (!Array.isArray(qObj.sub_questions) || qObj.sub_questions.length === 0) {
          errors.push({
            questionIndex: qNum,
            field: 'sub_questions',
            message: 'Case questions must include a non-empty "sub_questions" array.',
          });
        } else {
          const cleanSubs: string[] = [];
          qObj.sub_questions.forEach((rawSub, sIdx) => {
            if (typeof rawSub !== 'string' || !rawSub.trim()) {
              errors.push({
                questionIndex: qNum,
                field: `sub_questions[${sIdx}]`,
                message: `Sub-question #${sIdx + 1} must be a non-empty string.`,
              });
            } else {
              cleanSubs.push(rawSub.trim());
            }
          });
          subQuestions = cleanSubs.length > 0 ? cleanSubs : null;
        }
        if (qObj.model_answer !== undefined && qObj.model_answer !== null) {
          if (typeof qObj.model_answer !== 'string') {
            errors.push({
              questionIndex: qNum,
              field: 'model_answer',
              message: '"model_answer" must be a string.',
            });
          } else {
            const trimmed = qObj.model_answer.trim();
            modelAnswer = trimmed || null;
          }
        }
      }

      // Explanation
      let explanation: string | null = null;
      if (qObj.explanation !== undefined && qObj.explanation !== null) {
        if (typeof qObj.explanation !== 'string') {
          errors.push({
            questionIndex: qNum,
            field: 'explanation',
            message: '"explanation" must be a string.',
          });
        } else {
          explanation = qObj.explanation.trim() || null;
        }
      }

      // source_tags & display_source
      if (qObj.source_tags !== undefined && qObj.source_tags !== null && !Array.isArray(qObj.source_tags)) {
        errors.push({
          questionIndex: qNum,
          field: 'source_tags',
          message: '"source_tags" must be an array of strings.',
        });
      }
      const sourceTags = normalizeSourceTags(qObj.source_tags);
      const rawDisplaySource =
        typeof qObj.display_source === 'string' ? qObj.display_source.trim() : '';
      const displaySource = rawDisplaySource || (sourceTags.length > 0 ? sourceTags.join(' · ') : null);

      // repeated (auto-set when 2+ source_tags if omitted)
      let repeated = sourceTags.length >= 2;
      if (qObj.repeated !== undefined && qObj.repeated !== null) {
        if (typeof qObj.repeated !== 'boolean') {
          errors.push({
            questionIndex: qNum,
            field: 'repeated',
            message: '"repeated" must be a boolean.',
          });
        } else {
          repeated = qObj.repeated;
        }
      }
      const repeatCount = repeated ? Math.max(2, sourceTags.length) : 1;

      // image & image_missing
      let image: string | null = null;
      if (qObj.image !== undefined && qObj.image !== null && qObj.image !== '') {
        if (typeof qObj.image !== 'string' || !isValidImageReference(qObj.image)) {
          errors.push({
            questionIndex: qNum,
            field: 'image',
            message: '"image" must be a valid image data URI (data:image/...;base64,...), http(s) URL, or root-relative path.',
          });
        } else {
          image = qObj.image.trim();
        }
      }
      let imageMissing = false;
      if (qObj.image_missing !== undefined && qObj.image_missing !== null) {
        if (typeof qObj.image_missing !== 'boolean') {
          errors.push({
            questionIndex: qNum,
            field: 'image_missing',
            message: '"image_missing" must be a boolean.',
          });
        } else {
          imageMissing = qObj.image_missing;
        }
      }

      if (!qType || !stem || !subjectEntry || !targetLecture) return;

      const fingerprint = computeQuestionContentFingerprint({
        type: qType,
        stem,
        optionTexts: qType === 'mcq' ? options.map((o) => o.text) : undefined,
        subQuestions: qType === 'case' ? subQuestions || [] : undefined,
      });

      const resolvedId = deriveStableQuestionId(
        subjectEntry.id,
        explicitId,
        fingerprint,
        existingByFingerprint
      );

      const prevIdIdx = seenIds.get(resolvedId);
      if (prevIdIdx !== undefined) {
        errors.push({
          questionIndex: qNum,
          field: 'id',
          message: `Duplicate question ID "${resolvedId}" (matches question #${prevIdIdx} in this file).`,
        });
        return;
      }
      seenIds.set(resolvedId, qNum);

      const internalType: Question['type'] =
        qType === 'mcq' ? (isTrueFalseOptions(options) ? 'tf' : 'mcq') : 'written';

      const section =
        qType === 'case'
          ? 'Clinical Cases'
          : qType === 'written'
            ? 'Written Questions'
            : internalType === 'tf'
              ? 'True / False'
              : 'Question Bank';

      parsedIncoming.push({
        id: resolvedId,
        num: `Q${parsedIncoming.length + 1}`,
        lectureId: targetLecture.id,
        section,
        subsection: null,
        page: 0,
        type: internalType,
        repeated,
        repeatCount,
        examTag: displaySource,
        incomplete: false,
        context: null,
        stem,
        options,
        answerKey,
        modelAnswer,
        explanation,
        image,
        imageMissing,
        table: null,
        sourceTags: sourceTags.length > 0 ? sourceTags : null,
        displaySource,
        subQuestions: isCase ? subQuestions : null,
        isCase: isCase || undefined,
      });
    });
  }

  if (errors.length > 0 || !subjectEntry || !targetLecture) {
    return {
      valid: false,
      errors,
      warnings,
      subjectId: subjectEntry?.id ?? null,
      subjectCode: subjectEntry?.code ?? null,
      subjectName: subjectEntry?.name ?? null,
      lecture: targetLecture,
      isNewLecture,
      mode,
      finalQuestions: [],
      diff: null,
    };
  }

  let finalQuestions: Question[];
  if (mode === 'append') {
    const existingIds = new Set(existingLectureQuestions.map((q) => q.id));
    const toAppend = parsedIncoming.filter((q) => !existingIds.has(q.id));
    finalQuestions = [...existingLectureQuestions, ...toAppend].map((q, i) => ({
      ...q,
      num: q.num || `Q${i + 1}`,
    }));
  } else {
    finalQuestions = parsedIncoming.map((q, i) => ({
      ...q,
      num: `Q${i + 1}`,
    }));
  }

  const diff = computeLectureDiff(existingLectureQuestions, finalQuestions);

  return {
    valid: true,
    errors: [],
    warnings,
    subjectId: subjectEntry.id,
    subjectCode: subjectEntry.code,
    subjectName: subjectEntry.name,
    lecture: targetLecture,
    isNewLecture,
    mode,
    finalQuestions,
    diff,
  };
}

// ============================================================
// Round-Trip Export
// ============================================================

export function exportLectureToSchema(
  subjectData: SubjectData,
  lecture: Lecture
): LectureExportPayload {
  const lecQuestions = subjectData.questions.filter((q) => q.lectureId === lecture.id);
  const questions: LectureImportQuestion[] = lecQuestions.map((q) => {
    const canonicalType = getCanonicalImportType(q);
    const sourceTags =
      Array.isArray(q.sourceTags) && q.sourceTags.length > 0
        ? q.sourceTags
        : q.examTag && q.examTag.trim()
          ? [q.examTag.trim()]
          : undefined;

    const base: LectureImportQuestion = {
      id: q.id,
      type: canonicalType,
      stem: q.stem,
    };

    if (canonicalType === 'mcq') {
      base.options = (q.options || []).map((o) => ({
        label: o.key.toUpperCase(),
        text: o.text,
      }));
      if (q.answerKey) {
        base.correct_answer = q.answerKey.toUpperCase();
      }
    } else if (canonicalType === 'case') {
      base.sub_questions = q.subQuestions ? [...q.subQuestions] : [];
      if (q.modelAnswer) base.model_answer = q.modelAnswer;
    } else {
      if (q.modelAnswer) base.model_answer = q.modelAnswer;
    }

    if (q.explanation) base.explanation = q.explanation;
    if (sourceTags && sourceTags.length > 0) base.source_tags = sourceTags;
    if (q.displaySource || q.examTag) {
      base.display_source = q.displaySource || q.examTag || undefined;
    }
    if (typeof q.repeated === 'boolean') base.repeated = q.repeated;
    if (q.image) base.image = q.image;
    if (q.imageMissing) base.image_missing = true;

    return base;
  });

  return {
    subject: subjectData.subject.name,
    division: lecture.group || 'lectures',
    lecture_code: lecture.code,
    lecture_title: lecture.title,
    lecture_id: lecture.id,
    mode: 'replace',
    questions,
  };
}

// ============================================================
// Overlay Merge Helpers (Base JSON + Server Overrides)
// ============================================================

export function recomputeSubjectCounts(data: SubjectData): SubjectData {
  let mcqCount = 0;
  let writtenCount = 0;
  for (const q of data.questions) {
    if (q.type === 'written') writtenCount += 1;
    else mcqCount += 1;
  }

  let divisions = data.subject.divisions ? [...data.subject.divisions] : undefined;
  if (divisions && divisions.length > 0) {
    const seen = new Set(divisions);
    for (const l of data.lectures) {
      const g = (l.group || '').trim();
      if (g && !seen.has(g)) {
        seen.add(g);
        divisions.push(g);
      }
    }
  } else {
    const uniqueGroups = Array.from(
      new Set(data.lectures.map((l) => (l.group || 'lectures').trim() || 'lectures'))
    );
    if (uniqueGroups.length > 1) {
      divisions = uniqueGroups;
    }
  }

  return {
    ...data,
    subject: {
      ...data.subject,
      divisions,
      totalLectures: data.lectures.length,
      totalQuestions: data.questions.length,
      mcqCount,
      writtenCount,
    },
  };
}

export function applyLectureOverridesToSubject(
  baseData: SubjectData,
  overrides: StoredLectureOverride[]
): SubjectData {
  if (!overrides || overrides.length === 0) return baseData;

  const overrideByLectureId = new Map<string, StoredLectureOverride>();
  for (const ov of overrides) {
    overrideByLectureId.set(ov.lectureId, ov);
  }

  // Update existing lectures in place; append newly created lectures in updatedAt order
  const seenLectureIds = new Set<string>();
  const nextLectures: Lecture[] = baseData.lectures.map((lec) => {
    seenLectureIds.add(lec.id);
    const ov = overrideByLectureId.get(lec.id);
    return ov ? { ...lec, ...ov.lecture, id: lec.id } : lec;
  });

  const newOverrides = overrides
    .filter((ov) => !seenLectureIds.has(ov.lectureId))
    .sort((a, b) => a.updatedAt - b.updatedAt);

  for (const ov of newOverrides) {
    nextLectures.push({ ...ov.lecture, id: ov.lectureId });
  }

  // Rebuild questions keeping relative lecture order:
  // For each lecture in base order, either keep base questions or emit overridden questions.
  const nextQuestions: Question[] = [];
  const emittedOverrideIds = new Set<string>();
  const baseLectureIds = new Set(baseData.lectures.map((l) => l.id));

  for (const q of baseData.questions) {
    const ov = overrideByLectureId.get(q.lectureId);
    if (ov) {
      if (!emittedOverrideIds.has(q.lectureId)) {
        emittedOverrideIds.add(q.lectureId);
        nextQuestions.push(...ov.questions);
      }
      continue;
    }
    nextQuestions.push(q);
  }

  // Also emit overridden questions for existing base lectures that previously had 0 questions
  for (const ov of overrides) {
    if (baseLectureIds.has(ov.lectureId) && !emittedOverrideIds.has(ov.lectureId)) {
      emittedOverrideIds.add(ov.lectureId);
      nextQuestions.push(...ov.questions);
    }
  }

  // Emit questions for newly created lectures
  for (const ov of newOverrides) {
    if (!emittedOverrideIds.has(ov.lectureId)) {
      emittedOverrideIds.add(ov.lectureId);
      nextQuestions.push(...ov.questions);
    }
  }

  return recomputeSubjectCounts({
    subject: baseData.subject,
    lectures: nextLectures,
    questions: nextQuestions,
  });
}

export function applyLectureOverridesToIndex(
  baseIndex: SubjectsIndex,
  baseSubjectsById: Record<string, SubjectData>,
  allOverrides: StoredLectureOverride[],
  meta?: { contentVersion?: string; subjectVersions?: Record<string, string> }
): SubjectsIndex {
  const bySubject = new Map<string, StoredLectureOverride[]>();
  for (const ov of allOverrides) {
    const arr = bySubject.get(ov.subjectId);
    if (arr) arr.push(ov);
    else bySubject.set(ov.subjectId, [ov]);
  }

  const nextSubjects: SubjectIndexEntry[] = baseIndex.subjects.map((entry) => {
    const ovs = bySubject.get(entry.id);
    const baseData = baseSubjectsById[entry.id];
    if (!ovs || ovs.length === 0 || !baseData) return entry;
    const merged = applyLectureOverridesToSubject(baseData, ovs);
    return {
      ...entry,
      divisions: merged.subject.divisions,
      totalLectures: merged.subject.totalLectures,
      totalQuestions: merged.subject.totalQuestions,
      mcqCount: merged.subject.mcqCount,
      writtenCount: merged.subject.writtenCount,
    };
  });

  return {
    ...baseIndex,
    subjects: nextSubjects,
    ...(meta?.contentVersion ? { contentVersion: meta.contentVersion } : {}),
    ...(meta?.subjectVersions ? { subjectVersions: meta.subjectVersions } : {}),
  };
}
