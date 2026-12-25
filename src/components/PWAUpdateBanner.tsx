import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';

export function PWAUpdateBanner() {
  const [updateReady, setUpdateReady] = useState(
    () => typeof window !== 'undefined' && Boolean(window.__cbPWAUpdateReady)
  );
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (window.__cbPWAUpdateReady) setUpdateReady(true);
    const onUpdate = () => setUpdateReady(true);
    window.addEventListener('cb-pwa-update-available', onUpdate);
    return () => window.removeEventListener('cb-pwa-update-available', onUpdate);
  }, []);

  if (!updateReady) return null;

  const handleApply = async () => {
    setApplying(true);
    try {
      await window.__cbApplyPWAUpdate?.();
    } catch {
      window.location.reload();
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-[76px] left-3 right-3 z-[90] mx-auto flex max-w-[460px] items-center justify-between gap-3 rounded-2xl border border-[var(--blue)]/40 bg-[var(--navy)] px-4 py-3 text-white shadow-[var(--shadow-lg)] lg:bottom-5"
    >
      <div className="min-w-0">
        <div className="text-[12.5px] font-bold">New Update Ready</div>
        <div dir="rtl" className="text-[11.5px] text-white/85">
          تحديث جديد للأسئلة متاح — تقدمك محفوظ محليًا ولن يُفقد.
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={applying}
          onClick={() => void handleApply()}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--blue)] px-3.5 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${applying ? 'animate-spin' : ''}`} />
          <span>{applying ? 'Updating...' : 'حدّث الآن'}</span>
        </button>
        <button
          type="button"
          onClick={() => setUpdateReady(false)}
          aria-label="Dismiss update banner"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-white/75 hover:bg-white/15 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
