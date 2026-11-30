import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
} from 'lucide-react';
import { db } from '../firebase.js';
import {
  buildDakBoxEmail,
  EMAIL_MAX_LENGTH,
  hashRecoveryKey,
  normalizeRecoveryGmail,
  normalizeRecoveryKeyInput,
  normalizeUsernameInput,
  RECOVERY_GMAIL_MAX_LENGTH,
  validateFullDakBoxEmail,
  validateRecoveryGmail,
  validateRecoveryKey,
  validateStrongPassword,
  validateUsername,
} from '../utils/dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from '../utils/firestoreErrors';
import { PasswordRequirementsChecklist } from './PasswordRequirementsChecklist';

type RecoveryMethod = 'recovery_key' | 'recovery_gmail';

interface PasswordRecoveryViewProps {
  initialUsername?: string;
  onBackToSignIn: () => void;
  onFatalError: (error: Error) => void;
}

export function PasswordRecoveryView({
  initialUsername = '',
  onBackToSignIn,
  onFatalError,
}: PasswordRecoveryViewProps) {
  const initialDakboxEmail =
    initialUsername.trim() && validateUsername(initialUsername) === null
      ? buildDakBoxEmail(normalizeUsernameInput(initialUsername))
      : '';

  const [method, setMethod] = useState<RecoveryMethod>('recovery_key');

  // Method 1 & shared DakBox Email
  const [dakboxEmail, setDakboxEmail] = useState(initialDakboxEmail);
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  // Method 2: Recovery Gmail
  const [recoveryGmailInput, setRecoveryGmailInput] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  const handleMethodSwitch = (nextMethod: RecoveryMethod) => {
    setMethod(nextMethod);
    setErrorMessage(null);
  };

  const handleSubmitRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    const emailErr = validateFullDakBoxEmail(dakboxEmail);
    if (emailErr) {
      setErrorMessage(emailErr);
      return;
    }
    const cleanEmail = dakboxEmail.trim().toLowerCase();

    const recoveryApiUrl = import.meta.env.VITE_RECOVERY_API_URL?.trim();

    if (method === 'recovery_key') {
      const keyErr = validateRecoveryKey(recoveryKeyInput);
      if (keyErr) {
        setErrorMessage(keyErr);
        return;
      }
      const passwordPolicyErr = validateStrongPassword(newPassword);
      if (passwordPolicyErr) {
        setErrorMessage(passwordPolicyErr);
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setErrorMessage("Those new passwords didn't match. Try again.");
        return;
      }

      setSubmitting(true);
      try {
        const normalizedKey = normalizeRecoveryKeyInput(recoveryKeyInput);
        const recoveryKeyHash = await hashRecoveryKey(normalizedKey);

        if (recoveryApiUrl) {
          const response = await fetch(recoveryApiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: cleanEmail,
              method: 'recovery_key',
              recoveryKeyHash,
              newPassword,
            }),
          });

          if (!response.ok) {
            let apiMessage =
              'Could not verify recovery details. Please check your entries and try again.';
            try {
              const data = (await response.json()) as {
                message?: string;
                error?: string;
              };
              if (data?.message) apiMessage = data.message;
              else if (data?.error) apiMessage = data.error;
            } catch {
              // Keep default message if response is non-JSON
            }
            setErrorMessage(apiMessage);
            return;
          }
        } else {
          // Client-only safe fallback: never store plaintext newPassword in Firestore
          await addDoc(collection(db, 'password_reset_requests'), {
            email: cleanEmail,
            method: 'recovery_key',
            recoveryKeyHashAttempt: recoveryKeyHash,
            status: 'pending',
            requestedAt: serverTimestamp(),
          });
        }

        setNewPassword('');
        setConfirmNewPassword('');
        setRecoveryKeyInput('');
        setSubmittedSuccess(true);
      } catch (error) {
        if (isPermissionError(error)) {
          try {
            handleFirestoreError(
              error,
              OperationType.CREATE,
              'password_reset_requests'
            );
          } catch (wrapped) {
            onFatalError(wrapped as Error);
            return;
          }
        }
        setErrorMessage(
          'Unable to submit your recovery request right now. Please try again.'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Method 2: Recover with Recovery Gmail
    const gmailErr = validateRecoveryGmail(recoveryGmailInput);
    if (gmailErr) {
      setErrorMessage(gmailErr);
      return;
    }
    const cleanRecoveryGmail = normalizeRecoveryGmail(recoveryGmailInput);

    setSubmitting(true);
    try {
      if (recoveryApiUrl) {
        const response = await fetch(recoveryApiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cleanEmail,
            method: 'recovery_gmail',
            recoveryGmail: cleanRecoveryGmail,
          }),
        });

        if (!response.ok) {
          let apiMessage =
            'Could not verify your Recovery Gmail. Please check your details and try again.';
          try {
            const data = (await response.json()) as {
              message?: string;
              error?: string;
            };
            if (data?.message) apiMessage = data.message;
            else if (data?.error) apiMessage = data.error;
          } catch {
            // Keep default message
          }
          setErrorMessage(apiMessage);
          return;
        }
      } else {
        await addDoc(collection(db, 'password_reset_requests'), {
          email: cleanEmail,
          method: 'recovery_gmail',
          recoveryGmailAttempt: cleanRecoveryGmail,
          status: 'pending',
          requestedAt: serverTimestamp(),
        });
      }

      setSubmittedSuccess(true);
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(
            error,
            OperationType.CREATE,
            'password_reset_requests'
          );
        } catch (wrapped) {
          onFatalError(wrapped as Error);
          return;
        }
      }
      setErrorMessage(
        'Unable to submit your recovery request right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedSuccess) {
    return (
      <div className="mt-6 space-y-5">
        <div className="flex items-start gap-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/50 p-5">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div className="space-y-1.5">
            <h2
              id="dakbox-auth-modal-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Recovery Request Received
            </h2>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              Recovery verification submitted! If your details match, your password reset will be processed.
            </p>
          </div>
        </div>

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
            onClick={() => {
              setSubmittedSuccess(false);
              setErrorMessage(null);
            }}
            className="min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
          >
            Submit another request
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
          Recover your DakBox account
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Choose your preferred recovery verification method below.
        </p>
      </div>

      {/* Recovery Method Tabs */}
      <div
        role="tablist"
        aria-label="Password recovery method"
        className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={method === 'recovery_key'}
          disabled={submitting}
          onClick={() => handleMethodSwitch('recovery_key')}
          className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
            method === 'recovery_key'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <KeyRound className="h-3.5 w-3.5 shrink-0" />
          <span>Recovery Key</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={method === 'recovery_gmail'}
          disabled={submitting}
          onClick={() => handleMethodSwitch('recovery_gmail')}
          className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
            method === 'recovery_gmail'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Mail className="h-3.5 w-3.5 shrink-0" />
          <span>Recovery Gmail</span>
        </button>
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
              type="email"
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
        </div>

        {method === 'recovery_key' ? (
          <>
            <div>
              <label
                htmlFor="recovery-backup-key"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Backup Recovery Key
              </label>
              <div className="relative mt-1.5">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  id="recovery-backup-key"
                  name="recoveryKey"
                  type="text"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  maxLength={24}
                  disabled={submitting}
                  value={recoveryKeyInput}
                  onChange={(e) => {
                    setRecoveryKeyInput(e.target.value.toUpperCase());
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="DAK-XXXX-XXXX-XXXX"
                  className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 font-mono text-sm uppercase tracking-wider text-slate-900 dark:text-slate-100 placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
                />
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Hashed locally with SHA-256 before verification.
              </p>
            </div>

            <div>
              <label
                htmlFor="recovery-new-password"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                New Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  id="recovery-new-password"
                  name="newPassword"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  disabled={submitting}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="8+ chars, upper, lower & number"
                  className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-11 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((prev) => !prev)}
                  aria-label={
                    showPasswords ? 'Hide passwords' : 'Show passwords'
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPasswords ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <PasswordRequirementsChecklist password={newPassword} />

            <div>
              <label
                htmlFor="recovery-confirm-password"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Confirm New Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  id="recovery-confirm-password"
                  name="confirmNewPassword"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  disabled={submitting}
                  value={confirmNewPassword}
                  onChange={(e) => {
                    setConfirmNewPassword(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Re-enter your new password"
                  className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
                />
              </div>
            </div>
          </>
        ) : (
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
                required
                maxLength={RECOVERY_GMAIL_MAX_LENGTH}
                disabled={submitting}
                value={recoveryGmailInput}
                onChange={(e) => {
                  setRecoveryGmailInput(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="example@gmail.com"
                className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
              />
            </div>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Enter the Recovery Gmail address saved on your DakBox account.
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Submitting verification...</span>
            </>
          ) : (
            <>
              <span>Submit Recovery Request</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>
    </div>
  );
}
