import { Flag, MessageSquare, Sparkles } from 'lucide-react';
import type { ReportCategory } from '../types/qbank.ts';

interface AppFooterProps {
  onOpenContact: (category?: ReportCategory) => void;
}

export function AppFooter({ onOpenContact }: AppFooterProps) {
  return (
    <footer className="no-print mt-12 border-t border-[var(--border)] pt-7">
      <div className="rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--blue-soft)] text-[var(--blue)]">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-[var(--ink-strong)]">
                Contact / Feedback
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                Spotted a typo, missing answer key, or have a feature idea? Send a direct note to the Clinical Box team.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenContact('Report Error in Question')}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
            >
              <Flag className="h-3.5 w-3.5" />
              <span>Report Question</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenContact('Suggestion / Feature Request')}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Suggest Feature</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenContact('General Message')}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[var(--navy)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--navy-hover)] cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Send Message</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[var(--ink-muted)]">
        <span>Clinical Box QBank · Offline-ready local study companion</span>
        <span>All personal answers &amp; notes remain privately on your device</span>
      </div>
    </footer>
  );
}
