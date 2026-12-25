import type { ThemeMode } from '../types/qbank.ts';

export type SubjectIconKey =
  | 'heart_pulse'
  | 'heart_handshake'
  | 'brain'
  | 'syringe'
  | 'stethoscope'
  | 'baby'
  | 'book_open';

export interface SubjectThemeToken {
  id: string;
  code: string;
  iconKey: SubjectIconKey;
  lightColor: string;
  lightSoft: string;
  darkColor: string;
  darkSoft: string;
  color: string;
  soft: string;
}

const SUBJECT_TOKENS: Record<string, Omit<SubjectThemeToken, 'color' | 'soft'>> = {
  internal_medicine: {
    id: 'internal_medicine',
    code: 'IM',
    iconKey: 'heart_pulse',
    lightColor: '#0363E4',
    lightSoft: 'rgba(3, 99, 228, 0.10)',
    darkColor: '#60A5FA',
    darkSoft: 'rgba(96, 165, 250, 0.16)',
  },
  obgyn: {
    id: 'obgyn',
    code: 'OBG',
    iconKey: 'heart_handshake',
    lightColor: '#DB2777',
    lightSoft: 'rgba(219, 39, 119, 0.10)',
    darkColor: '#F472B6',
    darkSoft: 'rgba(244, 114, 182, 0.16)',
  },
  psychiatry: {
    id: 'psychiatry',
    code: 'PSY',
    iconKey: 'brain',
    lightColor: '#7C3AED',
    lightSoft: 'rgba(124, 58, 237, 0.10)',
    darkColor: '#A78BFA',
    darkSoft: 'rgba(167, 139, 250, 0.16)',
  },
  anesthesia: {
    id: 'anesthesia',
    code: 'ANES',
    iconKey: 'syringe',
    lightColor: '#DC2626',
    lightSoft: 'rgba(220, 38, 38, 0.10)',
    darkColor: '#F87171',
    darkSoft: 'rgba(248, 113, 113, 0.16)',
  },
  family_medicine: {
    id: 'family_medicine',
    code: 'FM',
    iconKey: 'stethoscope',
    lightColor: '#0D9488',
    lightSoft: 'rgba(13, 148, 136, 0.10)',
    darkColor: '#2DD4BF',
    darkSoft: 'rgba(45, 212, 191, 0.16)',
  },
  pediatrics: {
    id: 'pediatrics',
    code: 'PEDS',
    iconKey: 'baby',
    lightColor: '#D97706',
    lightSoft: 'rgba(217, 119, 6, 0.12)',
    darkColor: '#FBBF24',
    darkSoft: 'rgba(251, 191, 36, 0.16)',
  },
};

const CODE_TO_ID: Record<string, string> = {
  IM: 'internal_medicine',
  OBG: 'obgyn',
  PSY: 'psychiatry',
  ANES: 'anesthesia',
  FM: 'family_medicine',
  PEDS: 'pediatrics',
};

const FALLBACK_TOKEN: Omit<SubjectThemeToken, 'color' | 'soft'> = {
  id: 'default',
  code: 'CB',
  iconKey: 'book_open',
  lightColor: '#0363E4',
  lightSoft: 'rgba(3, 99, 228, 0.10)',
  darkColor: '#60A5FA',
  darkSoft: 'rgba(96, 165, 250, 0.16)',
};

export function getSubjectTheme(subjectIdOrCode: string | null | undefined, theme: ThemeMode): SubjectThemeToken {
  const raw = (subjectIdOrCode || '').trim();
  const resolvedId = SUBJECT_TOKENS[raw] ? raw : CODE_TO_ID[raw.toUpperCase()] || '';
  const base = SUBJECT_TOKENS[resolvedId] || FALLBACK_TOKEN;
  return {
    ...base,
    color: theme === 'dark' ? base.darkColor : base.lightColor,
    soft: theme === 'dark' ? base.darkSoft : base.lightSoft,
  };
}
