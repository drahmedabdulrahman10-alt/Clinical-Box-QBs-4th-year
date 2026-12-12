import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Download,
  HelpCircle,
  MessageSquare,
  Moon,
  Printer,
  Sun,
  Upload,
} from 'lucide-react';
import type {
  AppScreen,
  ReportCategory,
  ThemeMode,
  WorkspaceScope,
} from '../types/qbank.ts';
import { ClinicalBoxLogo } from './ClinicalBoxLogo.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface TopBarProps {
  screen: AppScreen;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onGoHub: () => void;
  onLogoClick?: () => void;
  onOpenOnboarding: () => void;
  onOpenContact: (category?: ReportCategory) => void;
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
  onLogoClick,
  onOpenOnboarding,
  onOpenContact,
  onExport,
  onTriggerImport,
  scope,
  studyOrExam = 'study',
  onSwitchMode,
  onPrint,
}: TopBarProps) {
  const [helpMenuOpen, setHelpMenuOpen] = useState(false);
  const helpMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!helpMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (helpMenuRef.current && !helpMenuRef.current.contains(e.target as Node)) {
        setHelpMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHelpMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [helpMenuOpen]);

  return (
    <header className="no-print sticky top-0 z-40 flex h-[62px] items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-surface)] px-4 sm:px-6">
      {/* Left */}
      <div className="flex items-center gap-3 min-w-0">
        {screen === 'hub' ? (
          <button
            type="button"
            onClick={() => {
              onLogoClick?.();
            }}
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

            {screen === 'workspace' &&
              scope?.kind === 'global_wrong' &&
              (studyOrExam === 'exam' ? (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--crimson-soft)] px-2.5 py-1 text-xs font-bold text-[var(--crimson)]">
                    Mistakes Quiz
                  </span>
                  {onSwitchMode && (
                    <button
                      type="button"
                      onClick={() => onSwitchMode('study')}
                      className="inline-flex h-7 items-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      Exit Quiz
                    </button>
                  )}
                </div>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--crimson-soft)] px-2.5 py-1 text-xs font-bold text-[var(--crimson)]">
                  Global Wrong Bank
                </span>
              ))}

            {screen === 'workspace' && scope?.kind === 'global_saved' && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--amber-soft)] px-2.5 py-1 text-xs font-bold text-[var(--amber)]">
                Global Saved Questions
              </span>
            )}

            {screen === 'results' && (
              <button
                type="button"
                onClick={onLogoClick}
                className="hidden items-center gap-2 sm:flex cursor-pointer"
              >
                <ClinicalBoxLogo size={26} />
                <span className="text-sm font-bold text-[var(--ink-strong)]">Exam Results Summary</span>
              </button>
            )}

            {screen === 'admin' && (
              <div className="hidden items-center gap-2 sm:flex">
                <ClinicalBoxLogo size={26} />
                <span className="text-sm font-bold text-[var(--ink-strong)]">Clinical Box Admin</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Right */}
      <div className="flex items-center gap-2 shrink-0">
        {screen !== 'admin' && <PWAInstallButton />}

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

        {/* Help Menu Dropdown (Quick Guide + Contact / Feedback) */}
        <div ref={helpMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setHelpMenuOpen((o) => !o)}
            aria-expanded={helpMenuOpen}
            aria-haspopup="menu"
            className={`flex h-9 w-9 items-center justify-center rounded-[10px] border transition-colors cursor-pointer ${
              helpMenuOpen
                ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-body)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--blue)]'
            }`}
            title="Help & Feedback"
            aria-label="Help Menu"
          >
            <HelpCircle className="h-[18px] w-[18px]" />
          </button>

          {helpMenuOpen && (
            <div
              role="menu"
              aria-label="Help and Feedback Options"
              className="absolute right-0 mt-2 w-56 overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-lg)] z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setHelpMenuOpen(false);
                  onOpenOnboarding();
                }}
                className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--blue)] cursor-pointer"
              >
                <BookOpen className="h-4 w-4 shrink-0 text-[var(--blue)]" />
                <div>
                  <div>Quick Guide &amp; Storage</div>
                  <div className="text-[10.5px] font-normal text-[var(--ink-muted)]">
                    Shortcuts &amp; local backup info
                  </div>
                </div>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setHelpMenuOpen(false);
                  onOpenContact('General Message');
                }}
                className="mt-0.5 flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--blue)] cursor-pointer"
              >
                <MessageSquare className="h-4 w-4 shrink-0 text-[var(--blue)]" />
                <div>
                  <div>Contact / Feedback</div>
                  <div className="text-[10.5px] font-normal text-[var(--ink-muted)]">
                    Report an error or send a note
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>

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

