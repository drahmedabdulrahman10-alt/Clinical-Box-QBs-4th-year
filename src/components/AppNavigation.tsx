import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  HardDriveDownload,
  HelpCircle,
  Home,
  Moon,
  Search,
  Sun,
} from 'lucide-react';
import type { FontSizeOption, ThemeMode } from '../types/qbank.ts';
import { ClinicalBoxLogo } from './ClinicalBoxLogo.tsx';

export type MainNavTab = 'home' | 'subjects' | 'review' | 'progress';

const NAV_ITEMS: { id: MainNavTab; label: string; Icon: typeof Home }[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'subjects', label: 'Subjects', Icon: BookOpen },
  { id: 'review', label: 'Review', Icon: ClipboardCheck },
  { id: 'progress', label: 'Progress', Icon: BarChart3 },
];

interface MobileBottomNavProps {
  activeTab: MainNavTab;
  dueTodayCount: number;
  onSelectTab: (tab: MainNavTab) => void;
}

export function MobileBottomNav({ activeTab, dueTodayCount, onSelectTab }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Primary Navigation"
      className="no-print fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="mx-auto grid h-[64px] max-w-[540px] grid-cols-4 items-center px-2">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex h-full flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                active ? 'text-[var(--blue)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink-heading)]'
              }`}
            >
              <span className="relative flex h-6 w-6 items-center justify-center">
                <Icon className="h-[21px] w-[21px]" strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" />
                {id === 'review' && dueTodayCount > 0 && (
                  <span
                    aria-label={`${dueTodayCount} due for review`}
                    className="absolute -right-2.5 -top-1 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[var(--crimson)] px-1 text-[9.5px] font-bold leading-none text-white tabular-nums"
                  >
                    {dueTodayCount > 99 ? '99+' : dueTodayCount}
                  </span>
                )}
              </span>
              <span className={`text-[11px] leading-tight ${active ? 'font-bold' : 'font-medium'}`}>
                {label}
              </span>
              <span
                className={`mt-0.5 h-[4px] w-[4px] rounded-full transition-opacity ${
                  active ? 'bg-[var(--blue)] opacity-100' : 'opacity-0'
                }`}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
    </nav>
  );
}

interface DesktopNavRailProps {
  activeTab: MainNavTab | 'search';
  dueTodayCount: number;
  theme: ThemeMode;
  fontSize: FontSizeOption;
  onSelectTab: (tab: MainNavTab) => void;
  onOpenSearch: () => void;
  onOpenBackup: () => void;
  onToggleTheme: () => void;
  onOpenHelp: () => void;
  onCycleFontSize: () => void;
  onLogoClick: () => void;
}

export function DesktopNavRail({
  activeTab,
  dueTodayCount,
  theme,
  fontSize,
  onSelectTab,
  onOpenSearch,
  onOpenBackup,
  onToggleTheme,
  onOpenHelp,
  onCycleFontSize,
  onLogoClick,
}: DesktopNavRailProps) {
  return (
    <aside
      aria-label="Desktop Navigation"
      className="no-print sticky top-0 hidden h-screen w-[240px] shrink-0 flex-col justify-between border-r border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-5 lg:flex"
    >
      <div className="space-y-6">
        <button
          type="button"
          onClick={onLogoClick}
          className="flex w-full items-center gap-2.5 px-1.5 text-left cursor-pointer"
          aria-label="Clinical Box QBank Home"
        >
          <ClinicalBoxLogo size={32} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[16px] font-bold leading-tight tracking-[-0.3px] text-[var(--ink-strong)]">
                Clinical Box
              </span>
              <span className="rounded bg-[var(--blue)] px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.4px] text-white">
                QBANK
              </span>
            </div>
            <div className="text-[11px] font-medium text-[var(--ink-muted)]">4th Year Medical</div>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          className={`flex h-10 w-full items-center gap-2.5 rounded-xl border px-3 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${
            activeTab === 'search'
              ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
              : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:border-[var(--blue)] hover:text-[var(--ink-strong)]'
          }`}
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="flex-1 truncate">Search all Qs...</span>
          <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink-muted)]">
            /
          </kbd>
        </button>

        <nav className="space-y-1">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`flex h-11 w-full items-center justify-between rounded-xl px-3 text-[13.5px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--blue-soft)] font-bold text-[var(--blue)]'
                    : 'font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.25 : 1.9} />
                  <span>{label}</span>
                </span>
                {id === 'review' && dueTodayCount > 0 && (
                  <span className="rounded-full bg-[var(--crimson)] px-2 py-0.5 text-[10.5px] font-bold text-white tabular-nums">
                    {dueTodayCount > 99 ? '99+' : dueTodayCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-[var(--border)] pt-4">
        <button
          type="button"
          onClick={onOpenBackup}
          className="flex h-10 w-full items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
        >
          <HardDriveDownload className="h-4 w-4 shrink-0 text-[var(--blue)]" />
          <span className="truncate">Local Backup &amp; Offline</span>
        </button>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onCycleFontSize}
            title="Question Font Size"
            aria-label="Change question font size"
            className="flex h-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] text-xs font-bold text-[var(--ink-heading)] hover:border-[var(--blue)] cursor-pointer"
          >
            Aa · {fontSize === 'sm' ? 'S' : fontSize === 'lg' ? 'L' : 'M'}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="flex h-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)] cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenHelp}
            title="Help & Feedback"
            aria-label="Help and Feedback"
            className="flex h-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--blue)] cursor-pointer"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
