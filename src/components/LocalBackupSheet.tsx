import { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  HardDrive,
  MessageSquare,
  Share,
  Smartphone,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import type { FontSizeOption, ReportCategory, SubjectsIndex } from '../types/qbank.ts';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { checkOfflineDataReadiness } from '../utils/storage.ts';

interface LocalBackupSheetProps {
  isOpen: boolean;
  fontSize: FontSizeOption;
  subjectsIndex: SubjectsIndex | null;
  totalQuestions: number;
  solvedCount: number;
  savedCount: number;
  wrongCount: number;
  onClose: () => void;
  onChangeFontSize: (size: FontSizeOption) => void;
  onExport: () => void;
  onTriggerImport: () => void;
  onOpenOnboarding: () => void;
  onOpenContact: (category?: ReportCategory) => void;
}

const FONT_OPTIONS: { id: FontSizeOption; label: string; sample: string }[] = [
  { id: 'sm', label: 'Small', sample: 'A' },
  { id: 'md', label: 'Default', sample: 'A' },
  { id: 'lg', label: 'Large', sample: 'A' },
];

export function LocalBackupSheet({
  isOpen,
  fontSize,
  subjectsIndex,
  totalQuestions,
  solvedCount,
  savedCount,
  wrongCount,
  onClose,
  onChangeFontSize,
  onExport,
  onTriggerImport,
  onOpenOnboarding,
  onOpenContact,
}: LocalBackupSheetProps) {
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [offlineStatus, setOfflineStatus] = useState<{
    ready: boolean;
    cachedCount: number;
    totalCount: number;
  }>({ ready: false, cachedCount: 0, totalCount: subjectsIndex?.subjects.length || 6 });

  useEffect(() => {
    if (!isOpen || !subjectsIndex) return;
    let active = true;
    const refresh = async () => {
      const res = await checkOfflineDataReadiness(subjectsIndex);
      if (active) setOfflineStatus(res);
    };
    void refresh();
    const onWarmed = () => void refresh();
    window.addEventListener('cb-offline-cache-warmed', onWarmed);
    return () => {
      active = false;
      window.removeEventListener('cb-offline-cache-warmed', onWarmed);
    };
  }, [isOpen, subjectsIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="local-backup-title"
      className="no-print fixed inset-0 z-[90] flex items-end justify-center bg-[#092A4E]/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] max-h-[90vh] overflow-y-auto rounded-t-[24px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-lg)] sm:rounded-[22px]"
      >
        {/* Header */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue)]">
              <HardDrive className="h-5 w-5" />
            </span>
            <div>
              <h2 id="local-backup-title" className="text-[16px] font-bold text-[var(--ink-strong)]">
                Local Storage &amp; Settings
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">Saved on this device only · No account</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close local storage sheet"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Local-only status */}
        <div className="mb-4 rounded-2xl border border-[var(--blue)]/25 bg-[var(--blue-soft)] p-3.5">
          <p dir="rtl" className="text-right text-[12.5px] font-semibold leading-relaxed text-[var(--ink-strong)]">
            تقدمك محفوظ محليًا 100% في متصفحك بدون حساب أو مزامنة سحابية. اعمل Export JSON دوريًا للنسخ الاحتياطي أو لنقل تقدمك.
          </p>
          <div className="mt-2.5 grid grid-cols-3 gap-2 text-center text-[11px] font-bold tabular-nums">
            <div className="rounded-xl bg-[var(--bg-surface)] px-2 py-1.5 text-[var(--ink-strong)]">
              {solvedCount.toLocaleString()} Solved
            </div>
            <div className="rounded-xl bg-[var(--bg-surface)] px-2 py-1.5 text-[var(--crimson)]">
              {wrongCount.toLocaleString()} Wrong
            </div>
            <div className="rounded-xl bg-[var(--bg-surface)] px-2 py-1.5 text-[var(--amber)]">
              {savedCount.toLocaleString()} Saved
            </div>
          </div>
        </div>

        {/* Export / Import */}
        <div className="mb-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onExport}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--navy)] px-3 text-xs font-bold text-white transition-colors hover:bg-[var(--navy-hover)] cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onTriggerImport();
            }}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-bold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            <span>Import JSON</span>
          </button>
        </div>

        {/* Question Font Size */}
        <div className="mb-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--ink-strong)]">Question Font Size</span>
            <span dir="rtl" className="text-[11px] font-semibold text-[var(--ink-muted)]">
              حجم خط الأسئلة
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {FONT_OPTIONS.map((opt) => {
              const active = fontSize === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeFontSize(opt.id)}
                  className={`flex h-11 flex-col items-center justify-center rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                      : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-heading)] hover:border-[var(--blue)]'
                  }`}
                >
                  <span
                    className={
                      opt.id === 'sm' ? 'text-[12px]' : opt.id === 'lg' ? 'text-[17px]' : 'text-[14.5px]'
                    }
                  >
                    Aa · {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="q-option-text mt-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--ink-heading)]">
            Preview: A 54-year-old woman presents with fasting glucose 142 mg/dL.
          </p>
        </div>

        {/* Offline / PWA */}
        <div className="mb-4 space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--ink-strong)]">
              {offlineStatus.ready ? (
                <CheckCircle2 className="h-4 w-4 text-[var(--emerald)]" />
              ) : (
                <WifiOff className="h-4 w-4 text-[var(--amber)]" />
              )}
              {offlineStatus.ready ? 'Ready Offline (PWA)' : 'Offline Cache'}
            </span>
            <span className="font-semibold text-[var(--ink-muted)] tabular-nums">
              {offlineStatus.cachedCount}/{offlineStatus.totalCount} banks · {totalQuestions.toLocaleString()} Qs
            </span>
          </div>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--blue)] px-3 text-xs font-bold text-white hover:bg-[var(--blue-hover)] cursor-pointer"
            >
              <Smartphone className="h-4 w-4" />
              <span>Install App for Offline Study</span>
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <div className="flex items-start gap-2 rounded-xl bg-[var(--bg-surface)] p-2.5 text-[11.5px] text-[var(--ink-body)]">
              <Share className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--blue)]" />
              <span>
                In Safari, tap <strong>Share</strong> → <strong>Add to Home Screen</strong> to install offline.
              </span>
            </div>
          )}
        </div>

        {/* Quick Links */}
        <div className="grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenOnboarding();
            }}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5 text-[var(--blue)]" />
            <span>Quick Guide</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenContact('General Message');
            }}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] text-xs font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] cursor-pointer"
          >
            <MessageSquare className="h-3.5 w-3.5 text-[var(--blue)]" />
            <span>Contact / Feedback</span>
          </button>
        </div>
      </div>
    </div>
  );
}
