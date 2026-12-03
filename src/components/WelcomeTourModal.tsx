import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  Mic,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';

interface WelcomeTourModalProps {
  isOpen: boolean;
  displayName: string;
  dakboxEmail: string;
  saving?: boolean;
  onComplete: () => void;
  onSkip: () => void;
}

interface TourStep {
  id: string;
  badge: string;
  title: string;
  description: string;
  highlights: { label: string; detail: string }[];
  accentClass: string;
  icon: React.ReactNode;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'anti-denial',
    badge: 'Power 1 of 3 · Trust & Integrity',
    title: 'Anti-Denial Edit Lock & Digital Proof IDs',
    description:
      'Every message you send carries a cryptographic Digital Proof ID (DAK-PROOF-...) and an immutable snapshot of what was originally sent.',
    highlights: [
      {
        label: 'Locked Unsend Once Read',
        detail:
          'You can only unsend before your recipient opens the message — no silent cover-ups.',
      },
      {
        label: 'Full Edit Audit Trail',
        detail:
          'Editing a viewed email records every prior revision permanently alongside the original snapshot.',
      },
      {
        label: 'Official Proof PDF Export',
        detail:
          'Click "Print / Save PDF" inside any email to export a verified record with timestamps and Proof ID.',
      },
    ],
    accentClass:
      'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
    icon: <ShieldCheck className="h-6 w-6" />,
  },
  {
    id: 'encryption-spotlight',
    badge: 'Power 2 of 3 · Zero-Trust Privacy',
    title: 'Password-Locked & Hold-to-Read Emails',
    description:
      'Lock sensitive emails with a browser-only AES-256-GCM password or shield eyes-only notes behind Anti-Capture Spotlight protection.',
    highlights: [
      {
        label: 'Client-Side AES-256-GCM Encryption',
        detail:
          'Locked emails are encrypted before leaving your device and only decrypted temporarily in browser memory.',
      },
      {
        label: 'Hold-to-Reveal Spotlight',
        detail:
          'Anti-Capture messages stay blurred with a repeating viewer watermark unless the reader actively holds to view.',
      },
      {
        label: 'Self-Destruct Timers',
        detail:
          'Set messages to auto-expire 1 minute, 10 minutes, 1 hour, or 24 hours after the recipient reads them.',
      },
    ],
    accentClass:
      'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
    icon: <Lock className="h-6 w-6" />,
  },
  {
    id: 'voice-vault',
    badge: 'Power 3 of 3 · Expressive & Organized',
    title: 'Voice Notes, Burner Aliases & Secret Vault',
    description:
      'Record 60-second voice notes, spin up disposable @dakbox.com aliases, and tuck confidential threads behind a 4-digit Secret Vault PIN.',
    highlights: [
      {
        label: '60s Voice Notes & Rich Markdown',
        detail:
          'Format messages cleanly with bold, italic, code, lists, quotes, celebratory vibes, and crisp audio notes.',
      },
      {
        label: '4-Digit Secret Vault & Screen Lock',
        detail:
          'Move any message to Vault 🔐 behind your personal PIN, or lock your entire inbox instantly.',
      },
      {
        label: 'Superfast ⌘K Command Palette',
        detail:
          'Press Ctrl+K / Cmd+K anytime to jump folders, toggle Dark Mode or Privacy Blur, or email contacts in milliseconds.',
      },
    ],
    accentClass:
      'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
    icon: <Mic className="h-6 w-6" />,
  },
];

export const WelcomeTourModal: React.FC<WelcomeTourModalProps> = ({
  isOpen,
  displayName,
  dakboxEmail,
  saving = false,
  onComplete,
  onSkip,
}) => {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setStepIndex(0);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.preventDefault();
        onSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, saving, onSkip]);

  if (!isOpen) return null;

  const currentStep = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dakbox-welcome-tour-title"
      className="dakbox-no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/80 p-0 sm:p-6 backdrop-blur-[3px] animate-dakbox-fade"
    >
      <div className="relative flex w-full max-w-xl flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-dakbox-modal">
        {/* Top Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-5 sm:px-6 py-4">
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
              <Sparkles className="h-3 w-3 shrink-0" />
              <span>Welcome to DakBox, {displayName}</span>
            </div>
            <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
              {dakboxEmail} · We dropped a welcome note in your Inbox 🎉
            </p>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onSkip}
            aria-label="Skip welcome tour"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 sm:px-6 py-5 space-y-5">
          {/* Step Progress Pills */}
          <div className="flex items-center gap-2" role="tablist" aria-label="Tour steps">
            {TOUR_STEPS.map((step, idx) => {
              const active = idx === stepIndex;
              const visited = idx < stepIndex;
              return (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStepIndex(idx)}
                  className={`h-2 flex-1 rounded-full transition-all cursor-pointer ${
                    active
                      ? 'bg-blue-600 dark:bg-blue-500'
                      : visited
                        ? 'bg-emerald-500/80 dark:bg-emerald-400/70'
                        : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700'
                  }`}
                  aria-label={`Step ${idx + 1}: ${step.title}`}
                />
              );
            })}
          </div>

          {/* Active Step Card */}
          <div className="space-y-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${currentStep.accentClass}`}
              >
                {currentStep.icon}
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {currentStep.badge}
                </p>
                <h2
                  id="dakbox-welcome-tour-title"
                  className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white"
                >
                  {currentStep.title}
                </h2>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {currentStep.description}
            </p>

            <ul className="space-y-2.5">
              {currentStep.highlights.map((item) => (
                <li
                  key={item.label}
                  className="flex items-start gap-2.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-950/60 p-3"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {item.label}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-5 sm:px-6 py-3.5">
          <button
            type="button"
            disabled={saving}
            onClick={onSkip}
            className="text-xs font-medium text-slate-500 dark:text-slate-400 transition-colors hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-50 cursor-pointer"
          >
            Skip tour
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>
            )}

            {isLast ? (
              <button
                type="button"
                disabled={saving}
                onClick={onComplete}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm shadow-blue-600/25 transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <span>Get Started</span>
                    <Sparkles className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  setStepIndex((prev) =>
                    Math.min(TOUR_STEPS.length - 1, prev + 1)
                  )
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm shadow-blue-600/25 transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                <span>Next</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
