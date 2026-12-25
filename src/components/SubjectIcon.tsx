import {
  Baby,
  BookOpen,
  Brain,
  HeartHandshake,
  HeartPulse,
  Stethoscope,
  Syringe,
} from 'lucide-react';
import { getSubjectTheme } from '../utils/subjectTheme.ts';

interface SubjectIconProps {
  subjectIdOrCode: string | null | undefined;
  className?: string;
}

export function SubjectIcon({ subjectIdOrCode, className = 'h-5 w-5' }: SubjectIconProps) {
  const { iconKey } = getSubjectTheme(subjectIdOrCode, 'light');
  switch (iconKey) {
    case 'heart_pulse':
      return <HeartPulse className={className} aria-hidden="true" />;
    case 'heart_handshake':
      return <HeartHandshake className={className} aria-hidden="true" />;
    case 'brain':
      return <Brain className={className} aria-hidden="true" />;
    case 'syringe':
      return <Syringe className={className} aria-hidden="true" />;
    case 'stethoscope':
      return <Stethoscope className={className} aria-hidden="true" />;
    case 'baby':
      return <Baby className={className} aria-hidden="true" />;
    default:
      return <BookOpen className={className} aria-hidden="true" />;
  }
}
