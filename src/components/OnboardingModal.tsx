import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Download,
  Layers,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { ClinicalBoxLogo } from './ClinicalBoxLogo.tsx';

interface OnboardingModalProps {
  isOpen: boolean;
  onComplete: () => void;
  onExport?: () => void;
}

export function OnboardingModal({ isOpen, onComplete, onExport }: OnboardingModalProps) {
  const [step, setStep] = useState(0);

  if (!isOpen) return null;

  const totalSteps = 3;

  const handleClose = () => {
    setStep(0);
    onComplete();
  };

  return (
    <div
      className="no-print fixed inset-0 z-[90] flex items-center justify-center bg-[#092A4E]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-[560px] flex-col overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div className="flex items-center gap-3">
            <ClinicalBoxLogo size={48} />
            <div>
              <div className="text-[15px] font-bold leading-tight text-[var(--ink-strong)]">
                Welcome to Clinical Box QBank
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--blue)]">
                Quick Guide · Step {step + 1} of {totalSteps}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
            >
              <span dir="ltr">Skip</span>
              <span className="opacity-50">/</span>
              <span dir="rtl">تخطي</span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-strong)] cursor-pointer"
              aria-label="Close onboarding guide"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Step progress bar */}
        <div className="grid grid-cols-3 gap-1.5 bg-[var(--bg-canvas)] px-6 py-2.5 border-b border-[var(--border)]">
          {[0, 1, 2].map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => setStep(i)}
              aria-label={`Go to step ${i + 1}`}
              className={`h-1.5 rounded-full transition-colors cursor-pointer ${
                i <= step ? 'bg-[var(--blue)]' : 'bg-[var(--border-strong)]'
              }`}
            />
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {step === 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue)]">
                  <BookOpen className="h-5 w-5" />
                </div>
                <div>
                  <h2 id="onboarding-title" className="text-lg font-bold text-[var(--ink-strong)]">
                    Subjects Hub, Smart Filters &amp; Exam Mode
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Built for fast clinical rotation revision — zero clutter, instant navigation
                  </p>
                </div>
              </div>

              <div className="grid gap-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="text-[13px] font-bold text-[var(--ink-strong)]">
                    1. Subjects Hub &amp; Lecture Sidebar
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-body)]">
                    Pick any clinical subject (Family Medicine, Psychiatry, and future banks). Browse grouped lectures, quizzes, formatives, and past exams with live completion indicators.
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="text-[13px] font-bold text-[var(--ink-strong)]">
                    2. Section, Repeated &amp; Page Search Filters
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-body)]">
                    Filter by section, question type, <strong className="text-[var(--ink-strong)]">Repeated</strong> high-yield questions, or press <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-bold">/</kbd> to search stems, options, notes, or page numbers like <code className="font-semibold text-[var(--blue)]">p.14</code>.
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="text-[13px] font-bold text-[var(--ink-strong)]">
                    3. Study Mode vs. Timed Exam Mode
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-body)]">
                    Use <strong className="text-[var(--ink-strong)]">Study Mode</strong> for instant feedback and notes, or switch to <strong className="text-[var(--ink-strong)]">Exam Mode</strong> to build custom timed blocks with per-lecture accuracy breakdown.
                  </p>
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--emerald-soft)] text-[var(--emerald)]">
                  <Layers className="h-5 w-5" />
                </div>
                <div>
                  <h2 id="onboarding-title" className="text-lg font-bold text-[var(--ink-strong)]">
                    Instant MCQs, 3D Written Flashcards &amp; Wrong Bank
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Turn every mistake and written case into active recall mastery
                  </p>
                </div>
              </div>

              <div className="grid gap-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--ink-strong)]">
                    <Sparkles className="h-4 w-4 text-[var(--blue)]" />
                    MCQ Instant Feedback &amp; Custom Key Override
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-body)]">
                    Click an option (or press <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-bold">A–E</kbd> / <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-bold">1–5</kbd>) to reveal immediately. Wrong answers are auto-collected into your Wrong Bank. You can also override any answer key locally if needed.
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--ink-strong)]">
                    <Layers className="h-4 w-4 text-[var(--emerald)]" />
                    Written Questions as 3D Flip Flashcards
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-body)]">
                    Essay, short-case, and EMI questions render as interactive 3D flashcards (plus a dedicated <strong className="text-[var(--ink-strong)]">Flashcard Deck</strong> view). Flip with <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-bold">Space</kbd>, write your own auto-saved <strong className="text-[var(--ink-strong)]">إجابتي النموذجية</strong>, and self-grade with <strong className="text-[var(--emerald)]">أتقنته (Got it)</strong> or <strong className="text-[var(--crimson)]">محتاج مراجعة</strong>.
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--ink-strong)]">
                    <CheckCircle2 className="h-4 w-4 text-[var(--amber)]" />
                    Global Wrong Bank &amp; &ldquo;أتقنته&rdquo; Mastery
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-body)]">
                    Review mistakes and starred (<span className="text-[var(--amber)]">★</span>) high-yield questions across all subjects in one place from the Subjects Hub. Tap <strong className="text-[var(--emerald)]">أتقنته</strong> once you master a question to clear it from your Wrong Bank.
                  </p>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber)]">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 id="onboarding-title" className="text-lg font-bold text-[var(--ink-strong)]">
                    Important: 100% Local Storage &amp; Privacy
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    تنبيه مهم حول حفظ التقدم والخصوصية الكاملة
                  </p>
                </div>
              </div>

              {/* Arabic notice */}
              <div
                dir="rtl"
                className="rounded-xl border border-[var(--blue)]/30 bg-[var(--blue-soft)] p-4 text-right"
              >
                <div className="text-sm font-bold text-[var(--ink-strong)]">
                  حفظك محلي 100% على جهازك ومتصفحك فقط (بدون حساب أو سيرفر)
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--ink-heading)]">
                  كل تقدمك — الإجابات المحلولة، الأسئلة المحفوظة (★)، بنك الأخطاء، إجاباتك النموذجية في الكروت، والملاحظات الشخصية — بتتحفظ محلياً على متصفحك (<span dir="ltr" className="font-mono text-xs font-semibold">localStorage</span>) لضمان بقاء <strong>Clinical Box QBank</strong> مجانياً بالكامل وبخصوصية تامة.
                </p>
                <p className="mt-2 text-xs font-semibold text-[var(--blue)]">
                  💡 تذكير مهم: استخدم نفس المتصفح دائماً على جهازك، واعمل <strong>Export JSON</strong> بشكل دوري للنسخ الاحتياطي أو نقل تقدمك لجهاز تاني.
                </p>
              </div>

              {/* English notice */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] p-4">
                <div className="text-[13px] font-bold text-[var(--ink-strong)]">
                  100% Free, Offline-Ready &amp; Private by Design
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-body)]">
                  All progress — solved answers, saved questions, Wrong Bank, custom written answers, key overrides, and personal notes — is stored locally in your browser&apos;s <code className="font-semibold text-[var(--ink-strong)]">localStorage</code> with no login or external server. Stick to one browser on your device and use <strong className="text-[var(--ink-strong)]">Export / Import JSON</strong> anytime to back up or move your study data.
                </p>
                {onExport && (
                  <button
                    type="button"
                    onClick={onExport}
                    className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export JSON Backup Now
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--bg-canvas)] px-6 py-3.5">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-heading)] transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          <div className="flex items-center gap-2">
            {step < totalSteps - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--navy)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--navy-hover)] cursor-pointer"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClose}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--blue)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--blue-hover)] cursor-pointer"
              >
                <span dir="ltr">Start Studying</span>
                <span className="opacity-70">·</span>
                <span dir="rtl">ابدأ المذاكرة</span>
                <CheckCircle2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
