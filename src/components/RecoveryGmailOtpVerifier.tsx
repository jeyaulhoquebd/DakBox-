import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  BRUTE_FORCE_COOLDOWN_MS,
  normalizeRecoveryGmail,
  RECOVERY_GMAIL_MAX_LENGTH,
  validateRecoveryGmail,
} from '../utils/dakboxAuth';
import {
  generateSixDigitOtp,
  OTP_EXPIRY_MS,
  OTP_MAX_ATTEMPTS,
  sendRecoveryOtpEmail,
} from '../utils/recoveryOtp';

interface OtpChallengeState {
  code: string;
  targetEmail: string;
  expiresAt: number;
  attempts: number;
  isTestMode: boolean;
}

interface RecoveryGmailOtpVerifierProps {
  idPrefix: string;
  emailValue: string;
  onEmailChange: (value: string) => void;
  verifiedEmail: string | null;
  onVerified: (verifiedGmail: string) => void | Promise<void>;
  onVerificationCleared?: () => void;
  disabled?: boolean;
  label?: string;
  helperText?: string;
  submitButtonLabel?: string;
  verifyingLabel?: string;
}

function formatRemainingMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function RecoveryGmailOtpVerifier({
  idPrefix,
  emailValue,
  onEmailChange,
  verifiedEmail,
  onVerified,
  onVerificationCleared,
  disabled = false,
  label = 'Recovery Gmail',
  helperText = 'Used only for account recovery — verify with a 6-digit code sent to this address.',
  submitButtonLabel = 'Verify',
  verifyingLabel = 'Verifying...',
}: RecoveryGmailOtpVerifierProps) {
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeState | null>(
    null
  );
  const [otpInput, setOtpInput] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const normalizedEmail = normalizeRecoveryGmail(emailValue);
  const isCurrentEmailVerified =
    Boolean(verifiedEmail) && normalizedEmail === verifiedEmail;

  const isCooldownLocked = Boolean(lockoutUntil && nowMs < lockoutUntil);
  const cooldownSeconds = lockoutUntil
    ? Math.max(0, Math.ceil((lockoutUntil - nowMs) / 1000))
    : 0;

  useEffect(() => {
    if ((!otpChallenge && !lockoutUntil) || isCurrentEmailVerified) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (lockoutUntil && current >= lockoutUntil) {
        setLockoutUntil(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpChallenge, lockoutUntil, isCurrentEmailVerified]);

  const handleEmailInputChange = (nextRaw: string) => {
    const nextNormalized = normalizeRecoveryGmail(nextRaw);
    onEmailChange(nextRaw);

    if (statusError) setStatusError(null);
    if (statusNotice) setStatusNotice(null);

    if (verifiedEmail && nextNormalized !== verifiedEmail) {
      onVerificationCleared?.();
    }
    if (otpChallenge && nextNormalized !== otpChallenge.targetEmail) {
      setOtpChallenge(null);
      setOtpInput('');
    }
  };

  const handleSendOtp = async () => {
    if (disabled || sendingOtp || verifyingOtp || isCooldownLocked) return;

    setStatusError(null);
    setStatusNotice(null);

    const validationErr = validateRecoveryGmail(emailValue);
    if (validationErr) {
      setStatusError(validationErr);
      return;
    }

    const cleanGmail = normalizeRecoveryGmail(emailValue);
    const otpCode = generateSixDigitOtp();

    setSendingOtp(true);
    try {
      const result = await sendRecoveryOtpEmail(cleanGmail, otpCode);
      const expiresAt = Date.now() + OTP_EXPIRY_MS;

      setNowMs(Date.now());
      setOtpChallenge({
        code: otpCode,
        targetEmail: cleanGmail,
        expiresAt,
        attempts: 0,
        isTestMode: result.mode === 'test',
      });
      setOtpInput('');
      if (verifiedEmail) {
        onVerificationCleared?.();
      }

      if (result.mode === 'emailjs') {
        setStatusNotice(
          `A 6-digit verification code has been sent to ${cleanGmail}.`
        );
      }
    } catch {
      setStatusError(
        'Could not send the verification email. Check your EmailJS configuration or internet connection and try again.'
      );
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (disabled || sendingOtp || verifyingOtp || !otpChallenge) return;

    setStatusError(null);

    const currentNow = Date.now();
    if (lockoutUntil && currentNow < lockoutUntil) {
      setNowMs(currentNow);
      const waitSec = Math.ceil((lockoutUntil - currentNow) / 1000);
      setStatusError(
        `Too many wrong OTP attempts. Please wait ${waitSec}s before trying again.`
      );
      return;
    }

    if (otpChallenge.targetEmail !== normalizedEmail) {
      setStatusError(
        'Email address changed. Please send a new verification code.'
      );
      setOtpChallenge(null);
      return;
    }

    if (currentNow > otpChallenge.expiresAt) {
      setStatusError(
        'This verification code has expired (5-minute limit). Please request a new code.'
      );
      return;
    }

    if (otpChallenge.attempts >= OTP_MAX_ATTEMPTS) {
      const nextLockUntil = currentNow + BRUTE_FORCE_COOLDOWN_MS;
      setLockoutUntil(nextLockUntil);
      setNowMs(currentNow);
      setStatusError(
        'Too many wrong verification attempts (5/5). Locked for 60s before requesting a new code.'
      );
      return;
    }

    const cleanOtp = otpInput.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setStatusError('Enter the 6-digit verification code.');
      return;
    }

    if (cleanOtp !== otpChallenge.code) {
      const nextAttempts = otpChallenge.attempts + 1;
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
      setOtpChallenge((prev) =>
        prev ? { ...prev, attempts: nextAttempts } : null
      );
      if (remaining === 0) {
        const nextLockUntil = Date.now() + BRUTE_FORCE_COOLDOWN_MS;
        setLockoutUntil(nextLockUntil);
        setNowMs(Date.now());
        setOtpInput('');
        setStatusError(
          'Too many wrong verification attempts (5/5). Please wait 60s before trying again.'
        );
      } else {
        setStatusError(
          `Incorrect verification code. ${remaining} ${
            remaining === 1 ? 'attempt' : 'attempts'
          } remaining.`
        );
      }
      return;
    }

    setVerifyingOtp(true);
    try {
      await onVerified(otpChallenge.targetEmail);
      setOtpChallenge(null);
      setOtpInput('');
      setStatusNotice(null);
      setStatusError(null);
    } catch {
      setStatusError(
        'Verification succeeded, but saving failed. Please try again.'
      );
    } finally {
      setVerifyingOtp(false);
    }
  };

  const remainingMs = otpChallenge
    ? Math.max(0, otpChallenge.expiresAt - nowMs)
    : 0;
  const isExpired = Boolean(otpChallenge) && remainingMs <= 0;
  const isLockedOut =
    Boolean(otpChallenge) &&
    (otpChallenge?.attempts ?? 0) >= OTP_MAX_ATTEMPTS;

  const isBusy = disabled || sendingOtp || verifyingOtp;

  return (
    <div className="space-y-3">
      <div>
        <label
          htmlFor={`${idPrefix}-recovery-gmail`}
          className="block text-sm font-medium text-slate-700 dark:text-slate-200"
        >
          {label} <span className="text-red-600 dark:text-red-400">*</span>
        </label>

        <div className="mt-1.5 flex flex-col sm:flex-row items-stretch gap-2">
          <div className="relative flex-1 min-w-0">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              id={`${idPrefix}-recovery-gmail`}
              name="recoveryGmail"
              type="email"
              autoComplete="email"
              maxLength={RECOVERY_GMAIL_MAX_LENGTH}
              disabled={isBusy}
              value={emailValue}
              onChange={(e) => handleEmailInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSendOtp();
                }
              }}
              placeholder="example@gmail.com"
              className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
            />
          </div>

          <button
            type="button"
            disabled={isBusy || isCooldownLocked || !emailValue.trim()}
            onClick={() => void handleSendOtp()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/90 dark:bg-blue-950/60 px-4 py-2.5 text-xs sm:text-sm font-semibold text-blue-700 dark:text-blue-300 transition-colors hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap shrink-0"
          >
            {sendingOtp ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Sending...</span>
              </>
            ) : isCooldownLocked ? (
              <span className="font-mono tabular-nums">
                Wait {cooldownSeconds}s
              </span>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                <span>
                  {otpChallenge ? 'Resend Code' : 'Send Verification Code'}
                </span>
              </>
            )}
          </button>
        </div>

        {helperText && (
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {helperText}
          </p>
        )}
      </div>

      {isCooldownLocked && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 text-xs font-medium text-amber-950 dark:text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="leading-relaxed">
            Too many failed verification attempts. Try again in{' '}
            <span className="font-mono font-bold tabular-nums">
              {cooldownSeconds}s
            </span>
            .
          </span>
        </div>
      )}

      {statusError && !isCooldownLocked && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <span className="leading-relaxed">{statusError}</span>
        </div>
      )}

      {isCurrentEmailVerified && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="truncate">
            Verified:{' '}
            <span className="font-mono font-semibold">{verifiedEmail}</span>
          </span>
        </div>
      )}

      {otpChallenge && !isCurrentEmailVerified && (
        <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 p-4">
          {otpChallenge.isTestMode ? (
            <div
              role="status"
              className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 text-xs font-medium text-amber-950 dark:text-amber-200"
            >
              [TEST MODE - Configure EmailJS for real Gmail] Your OTP is:{' '}
              <span className="font-mono font-bold tracking-wider">
                {otpChallenge.code}
              </span>
            </div>
          ) : (
            statusNotice && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/50 px-3.5 py-2.5 text-xs text-blue-900 dark:text-blue-200"
              >
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>{statusNotice}</span>
              </div>
            )
          )}

          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Code sent to{' '}
              <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
                {otpChallenge.targetEmail}
              </span>
            </span>
            <span
              className={`font-mono font-semibold tabular-nums shrink-0 ${
                isExpired ? 'text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-slate-200'
              }`}
            >
              {isExpired ? 'Expired' : formatRemainingMs(remainingMs)}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch gap-2">
            <div className="relative flex-1 min-w-0">
              <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                id={`${idPrefix}-otp-code`}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                disabled={isBusy || isExpired || isLockedOut || isCooldownLocked}
                value={otpInput}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setOtpInput(digits);
                  if (statusError) setStatusError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleVerifyOtp();
                  }
                }}
                placeholder="Enter 6-digit OTP"
                aria-label="6-digit verification code"
                className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-4 py-2 font-mono text-sm tracking-[0.25em] text-slate-900 dark:text-slate-100 placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-100 dark:disabled:bg-slate-800"
              />
            </div>

            <button
              type="button"
              disabled={
                isBusy ||
                isExpired ||
                isLockedOut ||
                isCooldownLocked ||
                otpInput.length !== 6
              }
              onClick={() => void handleVerifyOtp()}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap shrink-0"
            >
              {verifyingOtp ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{verifyingLabel}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{submitButtonLabel}</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
