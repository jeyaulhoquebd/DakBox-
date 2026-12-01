import React, { useEffect, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { auth, db } from '../firebase.js';
import {
  buildDakBoxEmail,
  DAKBOX_DOMAIN,
  EMAIL_MAX_LENGTH,
  normalizeRecoveryGmail,
  normalizeUsernameInput,
  RECOVERY_GMAIL_MAX_LENGTH,
  UserDirectoryEntry,
  validateFullDakBoxEmail,
  validateRecoveryGmail,
  validateUsername,
} from '../utils/dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from '../utils/firestoreErrors';

interface PasswordRecoveryViewProps {
  initialUsername?: string;
  onBackToSignIn: () => void;
  onFatalError: (error: Error) => void;
}

const RESEND_COOLDOWN_MS = 60 * 1000;

export function PasswordRecoveryView({
  initialUsername = '',
  onBackToSignIn,
  onFatalError,
}: PasswordRecoveryViewProps) {
  const initialDakboxEmail =
    initialUsername.trim() && validateUsername(initialUsername) === null
      ? buildDakBoxEmail(normalizeUsernameInput(initialUsername))
      : '';

  const [dakboxEmail, setDakboxEmail] = useState(initialDakboxEmail);
  const [recoveryGmail, setRecoveryGmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sentInfo, setSentInfo] = useState<{
    dakboxEmail: string;
    recoveryGmail: string;
    authEmail: string;
  } | null>(null);
  const [resendCooldownUntil, setResendCooldownUntil] = useState<number | null>(
    null
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!resendCooldownUntil) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= resendCooldownUntil) {
        setResendCooldownUntil(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownUntil]);

  const isResendCooling = Boolean(
    resendCooldownUntil && nowMs < resendCooldownUntil
  );
  const resendCooldownSeconds = resendCooldownUntil
    ? Math.max(0, Math.ceil((resendCooldownUntil - nowMs) / 1000))
    : 0;

  const resolveInputDakboxEmail = (): { email?: string; error?: string } => {
    const raw = dakboxEmail.trim().toLowerCase();
    if (!raw) {
      return { error: 'Please enter your DakBox email address.' };
    }
    if (raw.includes('@')) {
      const err = validateFullDakBoxEmail(raw);
      if (err) return { error: err };
      return { email: raw };
    }
    const userErr = validateUsername(raw);
    if (userErr) return { error: userErr };
    return { email: buildDakBoxEmail(normalizeUsernameInput(raw)) };
  };

  const handleSubmitRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    const resolved = resolveInputDakboxEmail();
    if (resolved.error || !resolved.email) {
      setErrorMessage(resolved.error || 'Enter a valid @dakbox.com address.');
      return;
    }

    const gmailErr = validateRecoveryGmail(recoveryGmail);
    if (gmailErr) {
      setErrorMessage(gmailErr);
      return;
    }

    const cleanDakboxEmail = resolved.email;
    const cleanRecoveryGmail = normalizeRecoveryGmail(recoveryGmail);
    setSubmitting(true);

    try {
      const directoryPath = `user_directory/${cleanDakboxEmail}`;
      let dirSnap;
      try {
        dirSnap = await getDoc(doc(db, 'user_directory', cleanDakboxEmail));
      } catch (fsErr) {
        if (isPermissionError(fsErr)) {
          try {
            handleFirestoreError(fsErr, OperationType.GET, directoryPath);
          } catch (wrapped) {
            onFatalError(wrapped as Error);
            return;
          }
        }
        throw fsErr;
      }

      if (!dirSnap.exists()) {
        setErrorMessage('No DakBox account found with this address.');
        return;
      }

      const dirData = dirSnap.data() as UserDirectoryEntry;
      const rawAuthEmail = (dirData.authEmail || '').trim();
      const normalizedAuthEmail = rawAuthEmail.toLowerCase();

      if (!normalizedAuthEmail || normalizedAuthEmail.endsWith(DAKBOX_DOMAIN)) {
        setErrorMessage(
          'No Recovery Gmail is linked to this DakBox account yet.'
        );
        return;
      }

      if (normalizedAuthEmail !== cleanRecoveryGmail) {
        setErrorMessage(
          'The Recovery Gmail you entered does not match this DakBox account!'
        );
        return;
      }

      await sendPasswordResetEmail(auth, rawAuthEmail);
      setSentInfo({
        dakboxEmail: cleanDakboxEmail,
        recoveryGmail: cleanRecoveryGmail,
        authEmail: rawAuthEmail,
      });
      setResendCooldownUntil(Date.now() + RESEND_COOLDOWN_MS);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/too-many-requests') {
        setErrorMessage(
          'Too many reset requests. Please wait a few minutes before trying again.'
        );
      } else if (code === 'auth/user-not-found') {
        setErrorMessage(
          'No authentication record was found for the Recovery Gmail linked to this account.'
        );
      } else if (code === 'auth/network-request-failed') {
        setErrorMessage(
          'Network error while sending the reset link. Check your connection and try again.'
        );
      } else {
        setErrorMessage(
          'Could not send the password reset link right now. Please try again.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendResetLink = async () => {
    if (!sentInfo || submitting || isResendCooling) return;
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, sentInfo.authEmail);
      setResendCooldownUntil(Date.now() + RESEND_COOLDOWN_MS);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/too-many-requests') {
        setErrorMessage(
          'Too many reset requests. Please wait a moment before trying again.'
        );
      } else {
        setErrorMessage(
          'Could not resend the password reset link. Please try again.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (sentInfo) {
    return (
      <div className="mt-6 space-y-5 animate-dakbox-slide-up">
        <div className="flex items-start gap-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/50 p-5">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div className="space-y-2 min-w-0">
            <h2
              id="dakbox-auth-modal-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Password Reset Link Sent
            </h2>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              A password reset link has been sent directly from Firebase to{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 break-all">
                {sentInfo.recoveryGmail}
              </span>
              . Please open your Gmail, click the link to set your new password,
              and then come back to sign in using your DakBox email (
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {sentInfo.dakboxEmail}
              </span>
              ) and your new password.
            </p>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50/90 dark:bg-red-950/50 p-3.5 text-sm text-red-800 dark:text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span className="leading-relaxed">{errorMessage}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onBackToSignIn}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Sign In</span>
          </button>

          <button
            type="button"
            disabled={submitting || isResendCooling}
            onClick={() => void handleResendResetLink()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Sending...</span>
              </>
            ) : isResendCooling ? (
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Clock className="h-3.5 w-3.5" />
                <span>Resend in {resendCooldownSeconds}s</span>
              </span>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />
                <span>Resend Reset Link</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-5 animate-dakbox-slide-up">
      <div>
        <button
          type="button"
          disabled={submitting}
          onClick={onBackToSignIn}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline disabled:opacity-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Sign In</span>
        </button>

        <h2
          id="dakbox-auth-modal-title"
          className="mt-3 font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
        >
          Reset your DakBox password
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Confirm your DakBox address and Recovery Gmail to receive a Firebase password reset link.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50/90 dark:bg-red-950/50 p-3.5 text-sm text-red-800 dark:text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <span className="leading-relaxed">{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmitRecovery} className="space-y-4" noValidate>
        <div>
          <label
            htmlFor="recovery-dakbox-email"
            className="block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            DakBox Email
          </label>
          <div className="relative mt-1.5">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              id="recovery-dakbox-email"
              name="dakboxEmail"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              maxLength={EMAIL_MAX_LENGTH}
              disabled={submitting}
              value={dakboxEmail}
              onChange={(e) => {
                setDakboxEmail(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="rahim@dakbox.com"
              className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
            />
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Enter your full address or username (@dakbox.com is added automatically).
          </p>
        </div>

        <div>
          <label
            htmlFor="recovery-gmail-input"
            className="block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Recovery Gmail
          </label>
          <div className="relative mt-1.5">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              id="recovery-gmail-input"
              name="recoveryGmail"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              maxLength={RECOVERY_GMAIL_MAX_LENGTH}
              disabled={submitting}
              value={recoveryGmail}
              onChange={(e) => {
                setRecoveryGmail(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="yourname@gmail.com"
              className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
            />
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Must match the verified Recovery Gmail linked to your DakBox account.
          </p>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Sending reset link...</span>
            </>
          ) : (
            <>
              <span>Send Password Reset Link</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>
    </div>
  );
}
