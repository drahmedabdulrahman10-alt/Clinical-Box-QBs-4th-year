import {
  ArrowLeft,
  Download,
  HelpCircle,
  Moon,
  Printer,
  Sun,
  Upload,
} from 'lucide-react';
import type { AppScreen, ThemeMode, WorkspaceScope } from '../types/qbank.ts';
import { ClinicalBoxLogo } from './ClinicalBoxLogo.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface TopBarProps {
  screen: AppScreen;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onGoHub: () => void;
  onOpenOnboarding: () => void;
  onExport: () => void;
  onTriggerImport: () => void;
  // Workspace props
  scope?: WorkspaceScope | null;
  studyOrExam?: 'study' | 'exam';
  onSwitchMode?: (mode: 'study' | 'exam') => void;
  onPrint?: () => void;
}

export function TopBar({
  screen,
  theme,
  onToggleTheme,
  onGoHub,
  onOpenOnboarding,
  onExport,
  onTriggerImport,
  scope,
  studyOrExam = 'study',
  onSwitchMode,
  onPrint,
}: TopBarProps) {
  return (
    <header className="no-print sticky top-0 z-40 flex h-[62px] items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-surface)] px-4 sm:px-6">
      {/* Left */}
      <div className="flex items-center gap-3 min-w-0">
        {screen === 'hub' ? (
          <button
            type="button"
            onClick={onGoHub}
            className="inline-flex items-center gap-2.5 text-left cursor-pointer"
            aria-label="Clinical Box QBank Home"
          >
            <ClinicalBoxLogo size={32} />
            <div>
              <div className="text-[17px] font-bold leading-tight tracking-[-0.34px] text-[var(--ink-strong)]">
                Clinical Box
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.45px] text-[var(--blue)]">
                QBank
              </div>
            </div>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onGoHub}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--ink-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span>Subjects</span>
            </button>

            {screen === 'workspace' && scope?.kind === 'subject' && onSwitchMode && (
              <div
                className="inline-flex items-center gap-0.5 rounded-[10px] border border-[var(--border)] bg-[var(--bg-subtle)] p-[3px]"
                role="tablist"
                aria-label="Workspace Mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={studyOrExam === 'study'}
                  onClick={() => onSwitchMode('study')}
                  className={`h-[30px] rounded-[7px] px-3 text-[12.5px] font-semibold transition-all cursor-pointer ${
                    studyOrExam === 'study'
                      ? 'bg-[var(--bg-surface)] text-[var(--ink-strong)] shadow-[var(--shadow-sm)]'
                      : 'text-[var(--ink-body)] hover:text-[var(--ink-strong)]'
                  }`}
                >
                  Study Mode
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={studyOrExam === 'exam'}
                  onClick={() => onSwitchMode('exam')}
                  className={`h-[30px] rounded-[7px] px-3 text-[12.5px] font-semibold transition-all cursor-pointer ${
                    studyOrExam === 'exam'
                      ? 'bg-[var(--bg-surface)] text-[var(--ink-strong)] shadow-[var(--shadow-sm)]'
                      : 'text-[var(--ink-body)] hover:text-[var(--ink-strong)]'
                  }`}
                >
                  Exam Mode
                </button>
              </div>
            )}

            {screen === 'workspace' && scope?.kind === 'global_wrong' && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--crimson-soft)] px-2.5 py-1 text-xs font-bold text-[var(--crimson)]">
                Global Wrong Bank
              </span>
            )}

            {screen === 'workspace' && scope?.kind === 'global_saved' && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--amber-soft)] px-2.5 py-1 text-xs font-bold text-[var(--amber)]">
                Global Saved Questions
              </span>
            )}

            {screen === 'results' && (
              <div className="hidden items-center gap-2 sm:flex">
                <ClinicalBoxLogo size={26} />
                <span className="text-sm font-bold text-[var(--ink-strong)]">Exam Results Summary</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Right */}
      <div className="flex items-center gap-2 shrink-0">
        <PWAInstallButton />

        {screen === 'hub' && (
          <>
            <button
              type="button"
              onClick={onExport}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--ink-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
              title="Export Progress JSON"
              aria-label="Export Progress JSON"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Export JSON</span>
            </button>
            <button
              type="button"
              onClick={onTriggerImport}
              className="hidden h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--ink-muted)] hover:bg-[var(--bg-hover)] sm:inline-flex cursor-pointer"
              title="Import Progress JSON"
              aria-label="Import Progress JSON"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span>Import</span>
            </button>
          </>
        )}

        {screen === 'workspace' && onPrint && (
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--ink-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
            title="Print A4 Revision Sheet"
            aria-label="Print A4 Revision Sheet"
          >
            <Printer className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Print A4</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenOnboarding}
          className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-body)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--blue)] cursor-pointer"
          title="Quick Guide & Local Storage Info"
          aria-label="Open Quick Guide"
        >
          <HelpCircle className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-body)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--blue)] cursor-pointer"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </button>
      </div>
    </header>
  );
}
