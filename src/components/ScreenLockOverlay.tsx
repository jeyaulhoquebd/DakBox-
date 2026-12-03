import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Delete,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import {
  BRUTE_FORCE_COOLDOWN_MS,
  BRUTE_FORCE_MAX_ATTEMPTS,
  hashAppLockPin,
} from '../utils/dakboxAuth';
import { UserAvatar } from './UserAvatar';

interface ScreenLockOverlayProps {
  isOpen: boolean;
  uid: string;
  appLockPinHash: string;
  displayName: string;
  emailAddress: string;
  avatarUrl?: string | null;
  avatarColor?: string | null;
  avatarEmoji?: string | null;
  signingOut: boolean;
  onUnlocked: () => void;
  onLogout: () => Promise<void> | void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export function ScreenLockOverlay({
  isOpen,
  uid,
  appLockPinHash,
  displayName,
  emailAddress,
  avatarUrl,
  avatarColor,
  avatarEmoji,
  signingOut,
  onUnlocked,
  onLogout,
}: ScreenLockOverlayProps) {
  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!isOpen) {
      setPin('');
      setError(null);
      setVerifying(false);
      return;
    }
    setPin('');
    setError(null);
    setNowMs(Date.now());
  }, [isOpen]);

  useEffect(() => {
    if (!lockoutUntil) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= lockoutUntil) {
        setLockoutUntil(null);
        setError(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutUntil]);

  const isLockedOut = Boolean(lockoutUntil && nowMs < lockoutUntil);
  const cooldownSeconds = lockoutUntil
    ? Math.max(0, Math.ceil((lockoutUntil - nowMs) / 1000))
    : 0;

  const verifyPin = useCallback(
    async (candidatePin: string) => {
      if (verifying || signingOut) return;
      if (lockoutUntil && Date.now() < lockoutUntil) {
        return;
      }
      if (!/^\d{4}$/.test(candidatePin)) {
        setError('Enter your 4-digit Screen Lock PIN.');
        return;
      }

      setVerifying(true);
      setError(null);

      try {
        const candidateHash = await hashAppLockPin(uid, candidatePin);
        if (candidateHash !== appLockPinHash) {
          const nextAttempts = failedAttempts + 1;
          setPin('');
          if (nextAttempts >= BRUTE_FORCE_MAX_ATTEMPTS) {
            setFailedAttempts(0);
            const until = Date.now() + BRUTE_FORCE_COOLDOWN_MS;
            setLockoutUntil(until);
            setNowMs(Date.now());
            setError(
              'Too many wrong attempts (5/5). Screen Lock cooldown active for 60 seconds.'
            );
          } else {
            setFailedAttempts(nextAttempts);
            const remaining = BRUTE_FORCE_MAX_ATTEMPTS - nextAttempts;
            setError(
              `Incorrect PIN. ${remaining} ${
                remaining === 1 ? 'attempt' : 'attempts'
              } remaining.`
            );
          }
          return;
        }

        setPin('');
        setError(null);
        setFailedAttempts(0);
        setLockoutUntil(null);
        onUnlocked();
      } catch {
        setPin('');
        setError('Unable to verify Screen Lock PIN in this browser.');
      } finally {
        setVerifying(false);
      }
    },
    [
      verifying,
      signingOut,
      lockoutUntil,
      uid,
      appLockPinHash,
      failedAttempts,
      onUnlocked,
    ]
  );

  const handleDigitPress = useCallback(
    (digit: string) => {
      if (verifying || signingOut || isLockedOut) return;
      if (pin.length >= 4) return;
      if (error) setError(null);
      const nextPin = `${pin}${digit}`;
      setPin(nextPin);
      if (nextPin.length === 4) {
        void verifyPin(nextPin);
      }
    },
    [verifying, signingOut, isLockedOut, pin, error, verifyPin]
  );

  const handleBackspace = useCallback(() => {
    if (verifying || signingOut || isLockedOut) return;
    if (error) setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [verifying, signingOut, isLockedOut, error]);

  const handleClear = useCallback(() => {
    if (verifying || signingOut || isLockedOut) return;
    setError(null);
    setPin('');
  }, [verifying, signingOut, isLockedOut]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        handleDigitPress(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      } else if (e.key === 'Enter' && pin.length === 4) {
        e.preventDefault();
        void verifyPin(pin);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, pin, handleDigitPress, handleBackspace, handleClear, verifyPin]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="screen-lock-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 dark:bg-slate-950/80 backdrop-blur-2xl p-4 sm:p-6 animate-dakbox-fade"
    >
      <div className="w-full max-w-sm rounded-3xl border border-white/25 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 p-6 sm:p-7 shadow-2xl backdrop-blur-xl animate-dakbox-modal">
        {/* User Profile Identity */}
        <div className="flex flex-col items-center text-center">
          <div className="relative">
            <UserAvatar
              displayName={displayName}
              email={emailAddress}
              avatarUrl={avatarUrl}
              avatarColor={avatarColor}
              avatarEmoji={avatarEmoji}
              size="xl"
              className="ring-4 ring-blue-500/15 dark:ring-blue-400/20"
            />
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white dark:border-slate-900 bg-blue-600 text-white shadow-sm"
            >
              <Lock className="h-3.5 w-3.5" />
            </span>
          </div>

          <h2
            id="screen-lock-title"
            className="mt-4 font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white"
          >
            DakBox Locked 🔒
          </h2>
          <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100 truncate max-w-full">
            {displayName}
          </p>
          <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate max-w-full">
            {emailAddress}
          </p>
          <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
            Enter your 4-digit Screen Lock PIN to continue
          </p>
        </div>

        {/* 4-Digit PIN Indicator Dots */}
        <div
          aria-label={`Entered ${pin.length} of 4 PIN digits`}
          className="mt-5 flex items-center justify-center gap-3.5"
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < pin.length;
            return (
              <div
                key={idx}
                className={`flex h-11 w-11 items-center justify-center rounded-2xl border transition-all duration-150 ${
                  error && !isLockedOut
                    ? 'border-red-300 dark:border-red-700 bg-red-50/70 dark:bg-red-950/40'
                    : filled
                      ? 'border-blue-600 dark:border-blue-400 bg-blue-50 dark:bg-blue-950/60 shadow-2xs scale-105'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70'
                }`}
              >
                <span
                  className={`h-3 w-3 rounded-full transition-all duration-150 ${
                    filled
                      ? 'bg-blue-600 dark:bg-blue-400 scale-100'
                      : 'bg-slate-300 dark:bg-slate-700 scale-75'
                  }`}
                />
              </div>
            );
          })}
        </div>

        {/* Status / Error / Cooldown Banner */}
        <div className="mt-4 min-h-[40px] flex items-center justify-center">
          {isLockedOut ? (
            <div
              role="alert"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-200"
            >
              <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="font-mono tabular-nums">
                Locked for {cooldownSeconds}s (too many wrong attempts)
              </span>
            </div>
          ) : verifying ? (
            <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Verifying PIN...</span>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="flex w-full items-start gap-2 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-800 dark:text-red-200"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
              <span>{error}</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Protected with SHA-256 PIN Lock</span>
            </div>
          )}
        </div>

        {/* 4-Digit Numeric PIN Pad */}
        <div
          role="group"
          aria-label="Screen Lock PIN keypad"
          className="mt-3 grid grid-cols-3 gap-2.5"
        >
          {KEYPAD_KEYS.map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={verifying || signingOut || isLockedOut}
              onClick={() => handleDigitPress(digit)}
              className="flex h-12 items-center justify-center rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-slate-50/90 dark:bg-slate-800/90 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 shadow-2xs transition-all hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {digit}
            </button>
          ))}

          <button
            type="button"
            disabled={verifying || signingOut || isLockedOut || pin.length === 0}
            onClick={handleClear}
            className="flex h-12 items-center justify-center rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-500 dark:text-slate-400 transition-all hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Clear
          </button>

          <button
            type="button"
            disabled={verifying || signingOut || isLockedOut}
            onClick={() => handleDigitPress('0')}
            className="flex h-12 items-center justify-center rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-slate-50/90 dark:bg-slate-800/90 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 shadow-2xs transition-all hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            0
          </button>

          <button
            type="button"
            disabled={verifying || signingOut || isLockedOut || pin.length === 0}
            onClick={handleBackspace}
            aria-label="Backspace"
            className="flex h-12 items-center justify-center rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 transition-all hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Delete className="h-4 w-4" />
          </button>
        </div>

        {/* Footer: Logout Option */}
        <div className="mt-5 border-t border-slate-200/80 dark:border-slate-800 pt-4 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            Forgot PIN? Sign out to reset via login.
          </span>
          <button
            type="button"
            disabled={signingOut || verifying}
            onClick={() => void onLogout()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50/70 dark:bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 transition-colors hover:bg-red-100 dark:hover:bg-red-950/70 disabled:opacity-55 whitespace-nowrap shrink-0"
          >
            {signingOut ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LogOut className="h-3.5 w-3.5" />
            )}
            <span>Logout</span>
          </button>
        </div>
      </div>
    </div>
  );
}
