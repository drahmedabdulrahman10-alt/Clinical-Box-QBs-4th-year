import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileEdit,
  FileSpreadsheet,
  Image as ImageIcon,
  Inbox,
  Layers,
  Lock,
  Repeat,
  ShieldCheck,
  Target,
  WifiOff,
} from 'lucide-react';
import type {
  AdminReport,
  AnalyticsStore,
  PersistedState,
  SubjectData,
  SubjectIndexEntry,
} from '../types/qbank.ts';
import {
  buildAdminReportCsv,
  buildAdminReportJson,
  checkAdminSession,
  computeAdminOverview,
  computeDailyActivity,
  computeMostStudiedRanking,
  computeSubjectAndDivisionBreakdown,
  computeTopMissedQuestions,
  fetchServerAdminTelemetry,
  isCloudSyncConfigured,
  loginAdminPasscode,
  logoutAdminSession,
  toggleServerReportStatus,
  triggerFileDownload,
} from '../utils/analytics.ts';
import { AdminLectureQuestionsTab } from './AdminLectureQuestionsTab.tsx';
import { ClinicalBoxLogo } from './ClinicalBoxLogo.tsx';

type AdminTab = 'overview' | 'content' | 'performance' | 'inbox' | 'lectures';

interface AdminDashboardProps {
  subjectsIndex: SubjectIndexEntry[];
  loadedSubjects: Record<string, SubjectData>;
  isLoadingAllSubjects: boolean;
  persisted: PersistedState;
  analytics: AnalyticsStore;
  reports: AdminReport[];
  onToggleReportStatus: (reportId: string) => void;
  onJumpToQuestion: (subjectId: string, lectureId: string | undefined, questionId: string) => void;
  onCatalogUpdated: () => Promise<void>;
  onExitAdmin: () => void;
  onNotify: (msg: string) => void;
}

export function AdminDashboard({
  subjectsIndex,
  loadedSubjects,
  isLoadingAllSubjects,
  persisted,
  analytics,
  reports,
  onToggleReportStatus,
  onJumpToQuestion,
  onCatalogUpdated,
  onExitAdmin,
  onNotify,
}: AdminDashboardProps) {
  const [unlocked, setUnlocked] = useState<boolean>(false);
  const [checkingSession, setCheckingSession] = useState<boolean>(true);
  const [serverAuthAvailable, setServerAuthAvailable] = useState<boolean>(true);
  const [serverAuthConfigured, setServerAuthConfigured] = useState<boolean>(true);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');

  // Server-side telemetry & reports state (falls back cleanly to local device props when offline)
  const [telemetryMode, setTelemetryMode] = useState<'server' | 'local'>('local');
  const [serverAnalytics, setServerAnalytics] = useState<AnalyticsStore | null>(null);
  const [serverReports, setServerReports] = useState<AdminReport[] | null>(null);

  // Reports Inbox Filters
  const [inboxSubjectFilter, setInboxSubjectFilter] = useState<string>('all');
  const [inboxStatusFilter, setInboxStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');

  const cloudSync = isCloudSyncConfigured();

  const loadServerTelemetry = useCallback(async () => {
    const res = await fetchServerAdminTelemetry();
    if (res.ok) {
      setTelemetryMode('server');
      setServerAnalytics({ version: 1, events: res.events });
      setServerReports(res.reports);
    } else {
      setTelemetryMode('local');
    }
  }, []);

  useEffect(() => {
    let active = true;
    void checkAdminSession().then((status) => {
      if (!active) return;
      setServerAuthAvailable(status.serverAvailable);
      setServerAuthConfigured(status.configured);
      setUnlocked(status.authenticated);
      setCheckingSession(false);
      if (status.authenticated) {
        void loadServerTelemetry();
      }
    });
    return () => {
      active = false;
    };
  }, [loadServerTelemetry]);

  const effectiveAnalytics = telemetryMode === 'server' && serverAnalytics ? serverAnalytics : analytics;
  const effectiveReports = telemetryMode === 'server' && serverReports ? serverReports : reports;

  const overview = useMemo(
    () =>
      computeAdminOverview(
        subjectsIndex,
        loadedSubjects,
        persisted,
        effectiveAnalytics,
        effectiveReports
      ),
    [subjectsIndex, loadedSubjects, persisted, effectiveAnalytics, effectiveReports]
  );

  const breakdown = useMemo(
    () =>
      computeSubjectAndDivisionBreakdown(
        subjectsIndex,
        loadedSubjects,
        persisted,
        effectiveAnalytics
      ),
    [subjectsIndex, loadedSubjects, persisted, effectiveAnalytics]
  );

  const hardestQuestions = useMemo(
    () =>
      computeTopMissedQuestions(
        subjectsIndex,
        loadedSubjects,
        persisted,
        effectiveAnalytics,
        20
      ),
    [subjectsIndex, loadedSubjects, persisted, effectiveAnalytics]
  );

  const studiedRanking = useMemo(
    () =>
      computeMostStudiedRanking(
        subjectsIndex,
        loadedSubjects,
        persisted,
        effectiveAnalytics
      ),
    [subjectsIndex, loadedSubjects, persisted, effectiveAnalytics]
  );

  const dailyActivity = useMemo(
    () => computeDailyActivity(effectiveAnalytics, 14),
    [effectiveAnalytics]
  );

  const filteredReports = useMemo(() => {
    return effectiveReports.filter((r) => {
      if (inboxStatusFilter !== 'all' && r.status !== inboxStatusFilter) return false;
      if (inboxSubjectFilter !== 'all') {
        if (inboxSubjectFilter === 'general') {
          if (r.subjectId) return false;
        } else if (r.subjectId !== inboxSubjectFilter) {
          return false;
        }
      }
      return true;
    });
  }, [effectiveReports, inboxStatusFilter, inboxSubjectFilter]);

  const handleToggleReport = async (reportId: string) => {
    if (telemetryMode === 'server') {
      const updated = await toggleServerReportStatus(reportId);
      if (updated) {
        setServerReports((prev) =>
          prev ? prev.map((r) => (r.id === reportId ? updated : r)) : [updated]
        );
      }
    }
    onToggleReportStatus(reportId);
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcodeInput.trim()) {
      setPasscodeError('Please enter the admin passcode.');
      return;
    }
    setIsLoggingIn(true);
    setPasscodeError(null);
    const result = await loginAdminPasscode(passcodeInput);
    setIsLoggingIn(false);
    if (result.ok) {
      setUnlocked(true);
      setPasscodeInput('');
      setPasscodeError(null);
      onNotify('Admin Analytics Dashboard unlocked');
      void loadServerTelemetry();
    } else {
      setPasscodeError(result.error);
    }
  };

  const handleLock = () => {
    void logoutAdminSession();
    setUnlocked(false);
    setServerAnalytics(null);
    setServerReports(null);
    setTelemetryMode('local');
    setPasscodeInput('');
    setPasscodeError(null);
    onNotify('Admin Dashboard locked');
  };

  const handleExportJson = () => {
    const json = buildAdminReportJson({
      overview,
      breakdown,
      hardestQuestions,
      dailyActivity,
      reports: effectiveReports,
    });
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(json, `clinical-box-admin-report-${dateStamp}.json`, 'application/json');
    onNotify('Exported Admin Analytics Report (.json)');
  };

  const handleExportCsv = () => {
    const csv = buildAdminReportCsv({
      overview,
      breakdown,
      hardestQuestions,
      reports: effectiveReports,
    });
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(csv, `clinical-box-admin-report-${dateStamp}.csv`, 'text/csv;charset=utf-8');
    onNotify('Exported Admin Analytics Report (.csv)');
  };

  // ============================================================
  // Passcode Gate View
  // ============================================================
  if (checkingSession) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-62px)] w-full max-w-[460px] flex-col items-center justify-center px-4 py-12 text-xs font-semibold text-[var(--ink-muted)]">
        Checking Admin session...
      </main>
    );
  }

  if (!unlocked) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-62px)] w-full max-w-[460px] flex-col justify-center px-4 py-12">
        <div className="rounded-[16px] border border-[var(--border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-md)] sm:p-7">
          <div className="mb-5 flex items-center gap-3">
            <ClinicalBoxLogo size={48} />
            <div>
              <h1 className="text-[18px] font-bold tracking-[-0.3px] text-[var(--ink-strong)]">
                Admin Analytics Access
              </h1>
              <p className="text-xs text-[var(--ink-muted)]">
                Protected workspace · Verified server-side
              </p>
            </div>
          </div>

          {!serverAuthAvailable && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-[9px] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-3 py-2 text-xs font-medium text-[#92400E] dark:text-[var(--amber)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Admin authentication API is unreachable. Ensure the Worker/API server is running.</span>
            </div>
          )}

          {serverAuthAvailable && !serverAuthConfigured && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-[9px] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-3 py-2 text-xs font-medium text-[#92400E] dark:text-[var(--amber)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Server passcode is not configured. Set the <code className="font-mono font-bold">ADMIN_PASSCODE_HASH</code> environment secret.
              </span>
            </div>
          )}

          <form onSubmit={(e) => void handleUnlockSubmit(e)} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="cb-admin-passcode"
                className="mb-1.5 block text-xs font-semibold text-[var(--ink-heading)]"
              >
                Admin Passcode
              </label>
              <div className="relative">
                <input
                  id="cb-admin-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoFocus
                  value={passcodeInput}
                  onChange={(e) => {
                    setPasscodeInput(e.target.value);
                    if (passcodeError) setPasscodeError(null);
                  }}
                  placeholder="Enter admin passcode..."
                  className="h-10 w-full rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] pl-3.5 pr-10 text-sm font-medium text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((v) => !v)}
                  aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-strong)] cursor-pointer"
                >
                  {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {passcodeError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-[9px] border border-[var(--crimson)]/35 bg-[var(--crimson-soft)] px-3 py-2 text-xs font-semibold text-[var(--crimson)]"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{passcodeError}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={onExitAdmin}
                className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-heading)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to QBank</span>
              </button>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[var(--navy)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--navy-hover)] disabled:opacity-60 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>{isLoggingIn ? 'Verifying...' : 'Unlock Dashboard'}</span>
              </button>
            </div>
          </form>
        </div>
      </main>
    );
  }

  // ============================================================
  // Unlocked Admin Analytics Dashboard
  // ============================================================
  const mcqPct =
    overview.totalQuestions > 0
      ? Math.round((overview.mcqCount / overview.totalQuestions) * 100)
      : 0;
  const writtenPct = overview.totalQuestions > 0 ? 100 - mcqPct : 0;

  const maxDailyTotal = Math.max(
    1,
    ...dailyActivity.map((d) => d.answers + d.sessions + d.reports)
  );
  const total14DayAnswers = dailyActivity.reduce((s, d) => s + d.answers, 0);
  const total14DaySessions = dailyActivity.reduce((s, d) => s + d.sessions, 0);

  return (
    <main className="mx-auto w-full max-w-[1240px] px-4 pb-16 pt-6 sm:px-6">
      {/* Header Row */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] font-bold leading-tight tracking-[-0.4px] text-[var(--ink-strong)] sm:text-[25px]">
              Admin Analytics Dashboard
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-0.5 text-[11px] font-semibold ${
                telemetryMode === 'server' || cloudSync
                  ? 'border-[var(--emerald)]/35 bg-[var(--emerald-soft)] text-[var(--emerald)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-heading)]'
              }`}
            >
              {telemetryMode === 'server' ? (
                <>
                  <Cloud className="h-3 w-3" />
                  <span>Server Telemetry Live</span>
                </>
              ) : cloudSync ? (
                <>
                  <Cloud className="h-3 w-3" />
                  <span>Live Cloud Sync Mode</span>
                </>
              ) : (
                <>
                  <Database className="h-3 w-3" />
                  <span>Local Device Telemetry Only (Offline)</span>
                </>
              )}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Content metrics across {overview.totalSubjects} subjects · {telemetryMode === 'server' ? 'Cross-device server telemetry' : 'Local-device telemetry only'} · Per-lecture updates &amp; reports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleLock}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--crimson)] hover:text-[var(--crimson)] cursor-pointer"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Lock</span>
          </button>
        </div>
      </div>

      {/* Loading banner while lazy-loading all 6 JSON banks */}
      {isLoadingAllSubjects && (
        <div className="mb-4 rounded-[10px] border border-[var(--blue)]/30 bg-[var(--blue-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--blue)]">
          Indexing all {subjectsIndex.length} clinical question banks for exact repeated, image, and division metrics...
        </div>
      )}

      {/* 5-Tab Navigation */}
      <div
        role="tablist"
        aria-label="Admin Dashboard Sections"
        className="mb-6 flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] pb-3"
      >
        {(
          [
            { id: 'overview', label: 'Overview KPIs', icon: BarChart3 },
            { id: 'content', label: 'Content & Subjects', icon: Layers },
            { id: 'performance', label: 'Performance & Hardest', icon: Activity },
            {
              id: 'inbox',
              label: `Reports Inbox (${overview.openReportsCount} open)`,
              icon: Inbox,
            },
            { id: 'lectures', label: 'Lecture Questions', icon: FileEdit },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[9px] border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                isActive
                  ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                  : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-heading)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ============================================================ */}
      {/* TAB 1: OVERVIEW KPIs                                         */}
      {/* ============================================================ */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Primary KPI Strip */}
          <section
            aria-label="Key Performance Indicators"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--ink-muted)]">
                <span>Total Questions</span>
                <BookOpen className="h-4 w-4 text-[var(--blue)]" />
              </div>
              <div className="mt-2 text-[28px] font-bold leading-none tracking-[-0.5px] text-[var(--ink-strong)] tabular-nums">
                {overview.totalQuestions.toLocaleString()}
              </div>
              <div className="mt-2 text-xs text-[var(--ink-muted)] tabular-nums">
                Across {overview.totalSubjects} subjects · {overview.totalLectures} lectures
              </div>
            </div>

            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--ink-muted)]">
                <span>Repeated High-Yield</span>
                <Repeat className="h-4 w-4 text-[var(--amber)]" />
              </div>
              <div className="mt-2 text-[28px] font-bold leading-none tracking-[-0.5px] text-[var(--ink-strong)] tabular-nums">
                {overview.repeatedCount.toLocaleString()}
              </div>
              <div className="mt-2 text-xs text-[var(--ink-muted)] tabular-nums">
                {overview.totalQuestions > 0
                  ? `${Math.round((overview.repeatedCount / overview.totalQuestions) * 100)}% of question bank`
                  : '0% of question bank'}
              </div>
            </div>

            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--ink-muted)]">
                <span>Embedded Clinical Images</span>
                <ImageIcon className="h-4 w-4 text-[var(--blue)]" />
              </div>
              <div className="mt-2 text-[28px] font-bold leading-none tracking-[-0.5px] text-[var(--ink-strong)] tabular-nums">
                {overview.embeddedImagesCount.toLocaleString()}
              </div>
              <div className="mt-2 text-xs text-[var(--ink-muted)]">
                Inline base64 ECG, labs &amp; clinical cases
              </div>
            </div>

            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--ink-muted)]">
                <span>Overall Accuracy</span>
                <Target className="h-4 w-4 text-[var(--emerald)]" />
              </div>
              <div className="mt-2 text-[28px] font-bold leading-none tracking-[-0.5px] text-[var(--ink-strong)] tabular-nums">
                {overview.overallAccuracy !== null ? `${overview.overallAccuracy}%` : '—'}
              </div>
              <div className="mt-2 text-xs text-[var(--ink-muted)] tabular-nums">
                {overview.totalAttempts > 0
                  ? `${overview.correctAttempts.toLocaleString()} / ${overview.totalAttempts.toLocaleString()} correct · ${overview.activeSessions} ${overview.activeSessions === 1 ? 'session' : 'sessions'}`
                  : `${overview.activeSessions} active ${overview.activeSessions === 1 ? 'session' : 'sessions'} recorded`}
              </div>
            </div>
          </section>

          {/* Secondary Row: MCQ vs Written Split + Session & Inbox Summary */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[var(--ink-strong)]">
                    MCQ / T&amp;F vs. Written Flashcards Split
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Distribution of question formats across all {overview.totalSubjects} medical rotations
                  </p>
                </div>
                <span className="text-xs font-bold text-[var(--ink-heading)] tabular-nums">
                  {overview.totalQuestions.toLocaleString()} Total
                </span>
              </div>

              <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div className="flex h-full w-full">
                  <div
                    className="h-full bg-[var(--blue)] transition-[width] duration-300"
                    style={{ width: `${mcqPct}%` }}
                  />
                  <div
                    className="h-full bg-[var(--emerald)] transition-[width] duration-300"
                    style={{ width: `${writtenPct}%` }}
                  />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-3.5">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                    MCQ &amp; True/False
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-xl font-bold text-[var(--blue)] tabular-nums">
                      {overview.mcqCount.toLocaleString()}
                    </span>
                    <span className="text-xs font-semibold text-[var(--ink-muted)] tabular-nums">
                      ({mcqPct}%)
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.4px] text-[var(--ink-muted)]">
                    Written Flashcards
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-xl font-bold text-[var(--emerald)] tabular-nums">
                      {overview.writtenCount.toLocaleString()}
                    </span>
                    <span className="text-xs font-semibold text-[var(--ink-muted)] tabular-nums">
                      ({writtenPct}%)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
              <h2 className="text-sm font-bold text-[var(--ink-strong)]">
                Operations Snapshot
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Live device telemetry &amp; student inbox status
              </p>

              <dl className="mt-4 divide-y divide-[var(--border)] text-xs">
                <div className="flex items-center justify-between py-2">
                  <dt className="font-medium text-[var(--ink-muted)]">Total Subjects / Rotations</dt>
                  <dd className="font-bold text-[var(--ink-strong)] tabular-nums">{overview.totalSubjects}</dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="font-medium text-[var(--ink-muted)]">Total Lectures</dt>
                  <dd className="font-bold text-[var(--ink-strong)] tabular-nums">{overview.totalLectures}</dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="font-medium text-[var(--ink-muted)]">Active Study Sessions</dt>
                  <dd className="font-bold text-[var(--ink-strong)] tabular-nums">{overview.activeSessions}</dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="font-medium text-[var(--ink-muted)]">Student Reports (Open / Total)</dt>
                  <dd className="font-bold text-[var(--ink-strong)] tabular-nums">
                    <button
                      type="button"
                      onClick={() => setActiveTab('inbox')}
                      className="inline-flex items-center gap-1 text-[var(--blue)] hover:underline cursor-pointer"
                    >
                      <span>
                        {overview.openReportsCount} / {overview.totalReportsCount}
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </dd>
                </div>
              </dl>
            </div>
          </section>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 2: CONTENT & SUBJECT BREAKDOWN                           */}
      {/* ============================================================ */}
      {activeTab === 'content' && (
        <section
          aria-label="Content and Subject Breakdown"
          className="overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-[var(--ink-strong)]">
                Subject &amp; Division Content Matrix
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Includes chapter breakdowns for multi-division subjects (Internal Medicine &amp; Obstetrics &amp; Gynecology)
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-semibold text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-[var(--blue)]" />
                MCQ / T&amp;F
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-[var(--emerald)]" />
                Written
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-canvas)] text-[11px] font-bold uppercase tracking-[0.45px] text-[var(--ink-muted)]">
                  <th className="px-5 py-3">Subject / Division</th>
                  <th className="px-3 py-3 text-right">Lectures</th>
                  <th className="px-3 py-3 text-right">Questions</th>
                  <th className="px-4 py-3 w-[220px]">MCQ / Written Ratio</th>
                  <th className="px-3 py-3 text-right">Repeated</th>
                  <th className="px-3 py-3 text-right">Images</th>
                  <th className="px-5 py-3 text-right">Avg Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {breakdown.map((row) => {
                  const rowMcqPct =
                    row.totalQuestions > 0
                      ? Math.round((row.mcqCount / row.totalQuestions) * 100)
                      : 0;
                  return (
                    <SubjectBreakdownGroup key={row.subjectId} row={row} mcqPct={rowMcqPct} />
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ============================================================ */}
      {/* TAB 3: PERFORMANCE & HARDEST QUESTIONS                       */}
      {/* ============================================================ */}
      {activeTab === 'performance' && (
        <div className="space-y-6">
          {/* 14-Day Daily Activity Chart */}
          <section
            aria-label="Daily Study Activity"
            className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[var(--ink-strong)]">
                  Daily Study Activity (Last 14 Days)
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Logged question answers and study sessions per calendar day
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-semibold tabular-nums">
                <span className="text-[var(--blue)]">
                  {total14DayAnswers.toLocaleString()} answers
                </span>
                <span className="text-[var(--ink-muted)]">
                  {total14DaySessions.toLocaleString()} sessions
                </span>
              </div>
            </div>

            <div className="grid h-[180px] grid-cols-[repeat(14,minmax(0,1fr))] items-end gap-1.5 pt-4 sm:gap-2.5">
              {dailyActivity.map((day) => {
                const totalDay = day.answers + day.sessions + day.reports;
                const heightPct = totalDay > 0 ? Math.max(8, Math.round((totalDay / maxDailyTotal) * 100)) : 3;
                return (
                  <div
                    key={day.dateKey}
                    className="group flex h-full flex-col items-center justify-end gap-1.5"
                    title={`${day.label}: ${day.answers} answers, ${day.sessions} sessions, ${day.reports} reports`}
                  >
                    <span className="text-[10px] font-bold text-[var(--ink-muted)] tabular-nums">
                      {totalDay > 0 ? totalDay : ''}
                    </span>
                    <div className="flex w-full flex-1 items-end">
                      <div
                        className={`w-full rounded-t-[5px] transition-all ${
                          totalDay > 0
                            ? 'bg-[var(--blue)] group-hover:bg-[var(--blue-hover)]'
                            : 'bg-[var(--bg-subtle)]'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="w-full truncate text-center text-[10px] font-medium text-[var(--ink-muted)]">
                      {day.label.split(' ')[1]}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-[var(--border)] pt-2 text-[11px] text-[var(--ink-muted)]">
              <span>{dailyActivity[0]?.label}</span>
              <span>{dailyActivity[dailyActivity.length - 1]?.label} (Today)</span>
            </div>
          </section>

          {/* Most Studied Subjects & Lectures */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
              <h2 className="mb-3 text-sm font-bold text-[var(--ink-strong)]">
                Most Studied Subjects
              </h2>
              <div className="divide-y divide-[var(--border)]">
                {studiedRanking.subjects.map((row, idx) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="w-5 text-right font-mono text-[11px] font-bold text-[var(--ink-muted)] tabular-nums">
                        {idx + 1}.
                      </span>
                      <span className="rounded-[5px] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[var(--ink-heading)]">
                        {row.code}
                      </span>
                      <span className="truncate font-semibold text-[var(--ink-strong)]">
                        {row.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <span className="font-semibold text-[var(--ink-heading)]">
                        {row.studyCount} {row.studyCount === 1 ? 'activity' : 'activities'}
                      </span>
                      <span className="w-11 text-right font-bold text-[var(--blue)]">
                        {row.accuracy !== null ? `${row.accuracy}%` : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
              <h2 className="mb-3 text-sm font-bold text-[var(--ink-strong)]">
                Most Studied Lectures
              </h2>
              {studiedRanking.lectures.length === 0 ? (
                <div className="rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-6 text-center text-xs text-[var(--ink-muted)]">
                  No lecture study activity recorded yet. Start answering questions in any lecture to populate this ranking.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {studiedRanking.lectures.map((row, idx) => (
                    <div
                      key={row.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="w-5 text-right font-mono text-[11px] font-bold text-[var(--ink-muted)] tabular-nums">
                          {idx + 1}.
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[var(--ink-strong)]">
                            {row.label}
                          </div>
                          <div className="text-[11px] text-[var(--ink-muted)]">
                            {row.code} · {row.sublabel}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 tabular-nums">
                        <span className="font-semibold text-[var(--ink-heading)]">
                          {row.studyCount} ans
                        </span>
                        <span className="w-11 text-right font-bold text-[var(--emerald)]">
                          {row.accuracy !== null ? `${row.accuracy}%` : '—'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Top 20 Most-Missed Questions */}
          <section
            aria-label="Top 20 Most-Missed Questions"
            className="overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)]"
          >
            <div className="border-b border-[var(--border)] px-5 py-4">
              <h2 className="text-sm font-bold text-[var(--ink-strong)]">
                Top 20 Most-Missed Questions
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Ranked by wrong rate and total misses across recorded attempts &amp; wrong bank
              </p>
            </div>

            {hardestQuestions.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-[var(--ink-muted)]">
                No missed questions logged yet. Wrong MCQ answers and written cards graded &ldquo;محتاج مراجعة&rdquo; will appear here ranked by difficulty.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--bg-canvas)] text-[11px] font-bold uppercase tracking-[0.45px] text-[var(--ink-muted)]">
                      <th className="px-4 py-3">Subject &amp; Lecture</th>
                      <th className="px-3 py-3">Question ID</th>
                      <th className="px-3 py-3">Stem Preview</th>
                      <th className="px-3 py-3 text-right">Wrong / Attempts</th>
                      <th className="px-3 py-3 text-right">Wrong Rate</th>
                      <th className="px-4 py-3 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {hardestQuestions.map((q) => (
                      <tr key={q.questionId} className="hover:bg-[var(--bg-hover)]">
                        <td className="px-4 py-3 align-top">
                          <div className="font-bold text-[var(--ink-strong)]">
                            {q.subjectCode} · {q.lectureCode || q.lectureTitle}
                          </div>
                          <div className="max-w-[180px] truncate text-[11px] text-[var(--ink-muted)]">
                            {q.lectureTitle}
                          </div>
                        </td>
                        <td className="px-3 py-3 align-top font-mono text-[11px] font-semibold text-[var(--ink-heading)] whitespace-nowrap">
                          <div>{q.questionNum}</div>
                          <div className="text-[10.5px] text-[var(--ink-muted)]">{q.questionId}</div>
                        </td>
                        <td className="px-3 py-3 align-top">
                          <p className="line-clamp-2 max-w-[360px] text-[12.5px] leading-snug text-[var(--ink-heading)]">
                            {q.stemPreview}
                          </p>
                        </td>
                        <td className="px-3 py-3 align-top text-right font-mono font-semibold text-[var(--ink-heading)] tabular-nums">
                          {q.wrongCount} / {q.attemptCount}
                        </td>
                        <td className="px-3 py-3 align-top text-right font-mono font-bold text-[var(--crimson)] tabular-nums">
                          {q.wrongRate}%
                        </td>
                        <td className="px-4 py-3 align-top text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onJumpToQuestion(q.subjectId, q.lectureId, q.questionId)
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-[11px] font-semibold text-[var(--ink-heading)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
                          >
                            <span>Open</span>
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 4: REPORTS & MESSAGES INBOX                              */}
      {/* ============================================================ */}
      {activeTab === 'inbox' && (
        <section aria-label="Reports and Messages Inbox" className="space-y-4">
          {/* Inbox Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filter reports by status"
                className="inline-flex items-center rounded-[8px] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5"
              >
                {(['all', 'open', 'resolved'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setInboxStatusFilter(st)}
                    className={`h-7 rounded-[6px] px-3 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                      inboxStatusFilter === st
                        ? 'bg-[var(--navy)] text-white'
                        : 'text-[var(--ink-body)] hover:text-[var(--ink-strong)]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <label className="sr-only" htmlFor="inbox-subject-filter">
                Filter reports by subject
              </label>
              <select
                id="inbox-subject-filter"
                value={inboxSubjectFilter}
                onChange={(e) => setInboxSubjectFilter(e.target.value)}
                className="h-8 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--ink-heading)]"
              >
                <option value="all">All Subjects ({effectiveReports.length})</option>
                <option value="general">General / No Subject</option>
                {subjectsIndex.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="text-xs font-semibold text-[var(--ink-muted)] tabular-nums">
              Showing {filteredReports.length} of {effectiveReports.length} messages
            </div>
          </div>

          {/* Reports List */}
          {filteredReports.length === 0 ? (
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-12 text-center">
              <div className="text-sm font-bold text-[var(--ink-strong)]">
                No reports or messages match this filter
              </div>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Messages submitted via the Contact / Feedback form or inline &ldquo;Report Issue&rdquo; card buttons will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((rep) => {
                const isResolved = rep.status === 'resolved';
                const canJump = Boolean(rep.subjectId && rep.questionId);
                return (
                  <article
                    key={rep.id}
                    className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <span
                          className={`inline-flex h-[22px] items-center rounded-[5px] px-2 ${
                            isResolved
                              ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                              : 'bg-[var(--crimson-soft)] text-[var(--crimson)]'
                          }`}
                        >
                          {isResolved ? 'Resolved' : 'Open'}
                        </span>
                        <span className="inline-flex h-[22px] items-center rounded-[5px] bg-[var(--blue-soft)] px-2 text-[var(--blue)]">
                          {rep.category}
                        </span>
                        {rep.subjectCode && (
                          <span className="inline-flex h-[22px] items-center rounded-[5px] bg-[var(--navy)] px-2 text-white">
                            {rep.subjectCode}
                            {rep.lectureCode ? ` · ${rep.lectureCode}` : ''}
                            {rep.questionNum ? ` · ${rep.questionNum}` : ''}
                          </span>
                        )}
                        {rep.deliveryStatus === 'saved_offline' && (
                          <span className="inline-flex h-[22px] items-center gap-1 rounded-[5px] bg-[var(--amber-soft)] px-2 text-[#B45309] dark:text-[var(--amber)]">
                            <WifiOff className="h-3 w-3" />
                            Saved Offline
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canJump && (
                          <button
                            type="button"
                            onClick={() =>
                              onJumpToQuestion(rep.subjectId!, rep.lectureId, rep.questionId!)
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--blue)]/35 bg-[var(--blue-soft)] px-3 text-xs font-semibold text-[var(--blue)] transition-colors hover:bg-[var(--blue)] hover:text-white cursor-pointer"
                          >
                            <span>Jump to Question</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleToggleReport(rep.id)}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                            isResolved
                              ? 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-heading)] hover:border-[var(--amber)] hover:text-[var(--amber)]'
                              : 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald)] hover:bg-[var(--emerald)] hover:text-white'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{isResolved ? 'Reopen' : 'Mark Resolved'}</span>
                        </button>
                      </div>
                    </div>

                    {rep.questionRefText && (
                      <div className="mt-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[11.5px] text-[var(--ink-heading)]">
                        {rep.questionRefText}
                      </div>
                    )}

                    <p
                      dir="auto"
                      className="mt-2.5 whitespace-pre-line text-[13.5px] leading-relaxed text-[var(--ink-strong)]"
                    >
                      {rep.message}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5 text-[11px] text-[var(--ink-muted)]">
                      <span>
                        From: <strong className="text-[var(--ink-heading)]">{rep.studentName}</strong>
                      </span>
                      <span className="font-mono tabular-nums">
                        {new Date(rep.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ============================================================ */}
      {/* TAB 5: PER-LECTURE QUESTION UPDATES (IMPORT / EXPORT / ROLLBACK) */}
      {/* ============================================================ */}
      {activeTab === 'lectures' && (
        <AdminLectureQuestionsTab
          subjectsIndex={subjectsIndex}
          loadedSubjects={loadedSubjects}
          onCatalogUpdated={onCatalogUpdated}
          onNotify={onNotify}
        />
      )}
    </main>
  );
}

function SubjectBreakdownGroup({
  row,
  mcqPct,
}: {
  row: ReturnType<typeof computeSubjectAndDivisionBreakdown>[number];
  mcqPct: number;
}) {
  return (
    <>
      <tr className="bg-[var(--bg-surface)] font-medium hover:bg-[var(--bg-hover)]">
        <td className="px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-5 min-w-[38px] items-center justify-center rounded-[5px] bg-[var(--navy)] px-1.5 font-mono text-[10.5px] font-bold text-white">
              {row.code}
            </span>
            <span className="font-bold text-[var(--ink-strong)]">{row.name}</span>
          </div>
        </td>
        <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--ink-heading)]">
          {row.lectureCount}
        </td>
        <td className="px-3 py-3 text-right font-mono font-bold tabular-nums text-[var(--ink-strong)]">
          {row.totalQuestions.toLocaleString()}
        </td>
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div className="flex h-full w-full">
                <div className="h-full bg-[var(--blue)]" style={{ width: `${mcqPct}%` }} />
                <div className="h-full bg-[var(--emerald)]" style={{ width: `${100 - mcqPct}%` }} />
              </div>
            </div>
            <span className="w-[82px] text-right font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
              {row.mcqCount}/{row.writtenCount}
            </span>
          </div>
        </td>
        <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--ink-heading)]">
          {row.repeatedCount.toLocaleString()}
        </td>
        <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--ink-heading)]">
          {row.imagesCount.toLocaleString()}
        </td>
        <td className="px-5 py-3 text-right font-mono font-bold tabular-nums text-[var(--ink-strong)]">
          {row.accuracy !== null ? (
            <span
              className={
                row.accuracy >= 70
                  ? 'text-[var(--emerald)]'
                  : row.accuracy >= 50
                    ? 'text-[var(--amber)]'
                    : 'text-[var(--crimson)]'
              }
            >
              {row.accuracy}%
            </span>
          ) : (
            <span className="text-[var(--ink-muted)]">—</span>
          )}
        </td>
      </tr>

      {row.divisions.map((div) => {
        const divMcqPct =
          div.totalQuestions > 0 ? Math.round((div.mcqCount / div.totalQuestions) * 100) : 0;
        return (
          <tr
            key={`${row.subjectId}-${div.group}`}
            className="bg-[var(--bg-canvas)]/70 hover:bg-[var(--bg-hover)]"
          >
            <td className="py-2.5 pl-12 pr-5">
              <span className="text-[12px] font-semibold text-[var(--ink-heading)]">
                ↳ {div.label}
              </span>
            </td>
            <td className="px-3 py-2.5 text-right font-mono text-[11.5px] tabular-nums text-[var(--ink-muted)]">
              {div.lectureCount}
            </td>
            <td className="px-3 py-2.5 text-right font-mono text-[11.5px] font-semibold tabular-nums text-[var(--ink-heading)]">
              {div.totalQuestions.toLocaleString()}
            </td>
            <td className="px-4 py-2.5">
              <div className="flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div className="flex h-full w-full">
                    <div className="h-full bg-[var(--blue)]/80" style={{ width: `${divMcqPct}%` }} />
                    <div
                      className="h-full bg-[var(--emerald)]/80"
                      style={{ width: `${100 - divMcqPct}%` }}
                    />
                  </div>
                </div>
                <span className="w-[82px] text-right font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums">
                  {div.mcqCount}/{div.writtenCount}
                </span>
              </div>
            </td>
            <td className="px-3 py-2.5 text-right font-mono text-[11.5px] tabular-nums text-[var(--ink-muted)]">
              {div.repeatedCount.toLocaleString()}
            </td>
            <td className="px-3 py-2.5 text-right font-mono text-[11.5px] tabular-nums text-[var(--ink-muted)]">
              {div.imagesCount.toLocaleString()}
            </td>
            <td className="px-5 py-2.5 text-right font-mono text-[11.5px] font-semibold tabular-nums">
              {div.accuracy !== null ? (
                <span
                  className={
                    div.accuracy >= 70
                      ? 'text-[var(--emerald)]'
                      : div.accuracy >= 50
                        ? 'text-[var(--amber)]'
                        : 'text-[var(--crimson)]'
                  }
                >
                  {div.accuracy}%
                </span>
              ) : (
                <span className="text-[var(--ink-muted)]">—</span>
              )}
            </td>
          </tr>
        );
      })}
    </>
  );
}
