import { Download, ShieldCheck, X } from 'lucide-react';

interface LocalStorageBannerProps {
  onDismiss: () => void;
  onExport: () => void;
  compact?: boolean;
}

export function LocalStorageBanner({ onDismiss, onExport, compact = false }: LocalStorageBannerProps) {
  return (
    <div
      role="region"
      aria-label="Local Storage Privacy Notice"
      className={`no-print flex items-start justify-between gap-3 rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)] ${
        compact ? 'px-3.5 py-2.5' : 'mb-6 px-4 py-3.5'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--blue-soft)] text-[var(--blue)]">
          <ShieldCheck className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p
            dir="rtl"
            className="text-right text-[13px] font-semibold leading-relaxed text-[var(--ink-strong)] sm:text-left"
            style={{ unicodeBidi: 'plaintext' }}
          >
            حفظك محلي على متصفحك فقط لضمان الخدمة المجانية والخصوصية الكاملة — استخدم متصفح واحد واعمل Export JSON للنسخ الاحتياطي
          </p>
          {!compact && (
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              100% private &amp; local to this browser — no account required. Export JSON regularly to back up or transfer your progress.
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onExport}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
          aria-label="Export JSON backup from privacy notice"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Export JSON</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-strong)] cursor-pointer"
          aria-label="Dismiss local storage notice"
          title="Dismiss notice"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
