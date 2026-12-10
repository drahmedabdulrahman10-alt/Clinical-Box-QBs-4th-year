import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Flag,
  Loader2,
  MessageSquare,
  Send,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AdminReport,
  QuestionReportContext,
  ReportCategory,
} from '../types/qbank.ts';
import {
  buildQuestionReferenceText,
  REPORT_CATEGORIES,
  submitContactReport,
} from '../utils/analytics.ts';

interface ContactReportModalProps {
  isOpen: boolean;
  initialCategory?: ReportCategory;
  questionContext?: QuestionReportContext | null;
  onClose: () => void;
  onSubmitted: (report: AdminReport, deliveredOnline: boolean) => void;
}

export function ContactReportModal({
  isOpen,
  initialCategory = 'General Message',
  questionContext = null,
  onClose,
  onSubmitted,
}: ContactReportModalProps) {
  const [studentName, setStudentName] = useState('');
  const [category, setCategory] = useState<ReportCategory>(initialCategory);
  const [questionRefText, setQuestionRefText] = useState('');
  const [message, setMessage] = useState('');
  const [botcheck, setBotcheck] = useState('');
  const [draftReportId, setDraftReportId] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isOfflineWarning, setIsOfflineWarning] = useState(false);

  const messageRef = useRef<HTMLTextAreaElement | null>(null);

  // Sync pre-filled fields whenever the modal opens or target question changes
  useEffect(() => {
    if (!isOpen) return;
    setCategory(questionContext ? 'Report Error in Question' : initialCategory);
    setQuestionRefText(questionContext ? buildQuestionReferenceText(questionContext) : '');
    setMessage('');
    setBotcheck('');
    setDraftReportId(undefined);
    setErrorMsg(null);
    setIsOfflineWarning(typeof navigator !== 'undefined' && navigator.onLine === false);
    const timer = window.setTimeout(() => {
      messageRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialCategory, questionContext]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOnlineChange = () => {
      setIsOfflineWarning(typeof navigator !== 'undefined' && navigator.onLine === false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('online', handleOnlineChange);
    window.addEventListener('offline', handleOnlineChange);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('online', handleOnlineChange);
      window.removeEventListener('offline', handleOnlineChange);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const isQuestionReport = Boolean(questionContext);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedMessage = message.trim();
    if (!trimmedMessage) {
      setErrorMsg('Please write your message or issue details before sending.');
      messageRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const result = await submitContactReport({
        reportId: draftReportId,
        studentName,
        category,
        questionRefText,
        message: trimmedMessage,
        botcheck,
        questionContext,
      });

      if (result.ok) {
        setDraftReportId(undefined);
        onSubmitted(result.report, true);
        onClose();
      } else {
        // Saved locally in cb_admin_reports; retain ID so retrying updates in-place instead of duplicating
        setDraftReportId(result.report.id);
        onSubmitted(result.report, false);
        setIsOfflineWarning(result.offline);
        setErrorMsg(
          result.errorMessage ||
            'تعذر إرسال الرسالة حالياً. تم حفظ نسخة محلية — يرجى المحاولة عند توفر اتصال بالإنترنت.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-[#092A4E]/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-report-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-[540px] overflow-hidden rounded-[16px] border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${
                isQuestionReport
                  ? 'bg-[var(--crimson-soft)] text-[var(--crimson)]'
                  : 'bg-[var(--blue-soft)] text-[var(--blue)]'
              }`}
            >
              {isQuestionReport ? (
                <Flag className="h-[18px] w-[18px]" />
              ) : (
                <MessageSquare className="h-[18px] w-[18px]" />
              )}
            </div>
            <div>
              <h2
                id="contact-report-title"
                className="text-[16px] font-bold leading-snug text-[var(--ink-strong)]"
              >
                {isQuestionReport ? 'Report Question Issue' : 'Contact & Student Feedback'}
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Send corrections, missing answers, or suggestions directly to Clinical Box
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-strong)] disabled:opacity-40 cursor-pointer"
            aria-label="Close contact dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4" noValidate>
          <input
            type="checkbox"
            name="botcheck"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            checked={Boolean(botcheck)}
            onChange={(e) => setBotcheck(e.target.checked ? '1' : '')}
            className="hidden"
          />
          {isOfflineWarning && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[10px] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[#92400E] dark:text-[var(--amber)]"
            >
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-bold">Offline Mode Detected</div>
                <p className="mt-0.5">
                  Email delivery needs an internet connection. You can still submit now to save a local copy on this device, or retry once you are back online.
                </p>
              </div>
            </div>
          )}

          {/* Name / Batch + Category */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cb-contact-name"
                className="mb-1 block text-xs font-semibold text-[var(--ink-heading)]"
              >
                Name / Batch <span className="font-normal text-[var(--ink-muted)]">(Optional)</span>
              </label>
              <input
                id="cb-contact-name"
                type="text"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="e.g. Ahmed · Batch 2026"
                className="h-9 w-full rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-[13px] text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
              />
            </div>

            <div>
              <label
                htmlFor="cb-contact-category"
                className="mb-1 block text-xs font-semibold text-[var(--ink-heading)]"
              >
                Category
              </label>
              <select
                id="cb-contact-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ReportCategory)}
                className="h-9 w-full rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-[13px] font-medium text-[var(--ink-strong)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
              >
                {REPORT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Question Reference */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="cb-contact-ref"
                className="block text-xs font-semibold text-[var(--ink-heading)]"
              >
                Question Reference{' '}
                <span className="font-normal text-[var(--ink-muted)]">(Optional)</span>
              </label>
              {questionContext && (
                <span className="text-[11px] font-semibold text-[var(--blue)]">
                  Auto-filled from card
                </span>
              )}
            </div>
            {questionContext ? (
              <textarea
                id="cb-contact-ref"
                rows={2}
                value={questionRefText}
                onChange={(e) => setQuestionRefText(e.target.value)}
                className="w-full resize-none rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[11.5px] leading-relaxed text-[var(--ink-strong)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
              />
            ) : (
              <input
                id="cb-contact-ref"
                type="text"
                value={questionRefText}
                onChange={(e) => setQuestionRefText(e.target.value)}
                placeholder="e.g. Internal Medicine · L3 · Q42"
                className="h-9 w-full rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-[12.5px] text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
              />
            )}
          </div>

          {/* Message */}
          <div>
            <label
              htmlFor="cb-contact-message"
              className="mb-1 block text-xs font-semibold text-[var(--ink-heading)]"
            >
              Message <span className="text-[var(--crimson)]">*</span>
            </label>
            <textarea
              ref={messageRef}
              id="cb-contact-message"
              required
              rows={4}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={
                isQuestionReport
                  ? 'Describe the issue (e.g., typo in stem, wrong answer key, missing explanation)...'
                  : 'Write your question, suggestion, or message here...'
              }
              dir="auto"
              className="min-h-[104px] w-full resize-y rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)] focus:border-[var(--blue)] focus:bg-[var(--bg-surface)]"
            />
          </div>

          {/* Validation / Error Banner */}
          {errorMsg && (
            <div
              role="alert"
              dir="auto"
              className="flex items-start gap-2 rounded-[9px] border border-[var(--crimson)]/35 bg-[var(--crimson-soft)] px-3 py-2 text-xs font-medium leading-relaxed text-[var(--crimson)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--border)] pt-3.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-9 rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[var(--blue)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--blue-hover)] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Sending...</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Send Message</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
