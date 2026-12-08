import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void promptInstall()}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--blue)] bg-[var(--blue-soft)] px-2.5 text-xs font-semibold text-[var(--blue)] transition-colors hover:bg-[var(--blue)] hover:text-white cursor-pointer"
        title="Install Clinical Box QBank for Offline Study"
        aria-label="Install Clinical Box QBank App"
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden sm:inline">Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setShowIOSGuide((v) => !v)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
          aria-label="How to install on iOS"
        >
          <Share className="h-3.5 w-3.5 shrink-0 text-[var(--blue)]" />
          <span className="hidden sm:inline">Add to Home</span>
        </button>

        {showIOSGuide && (
          <div className="absolute right-0 top-10 z-50 w-72 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-lg)]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--ink-strong)]">Install on iPhone / iPad</span>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                aria-label="Close iOS install instructions"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[var(--ink-body)]">
              Tap the <strong className="text-[var(--ink-strong)]">Share</strong> button in Safari, then choose{' '}
              <strong className="text-[var(--ink-strong)]">&ldquo;Add to Home Screen&rdquo;</strong> to study offline anytime.
            </p>
          </div>
        )}
      </div>
    );
  }

  return null;
}
