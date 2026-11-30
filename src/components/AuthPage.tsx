import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  MailCheck,
  ShieldCheck,
  Smile,
  User,
} from 'lucide-react';
import { auth, db } from '../firebase.js';
import {
  buildDakBoxEmail,
  DAKBOX_DOMAIN,
  DISPLAY_NAME_MAX_LENGTH,
  mapFirebaseAuthError,
  normalizeUsernameInput,
  validateDisplayName,
  validateUsername,
} from '../utils/dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from '../utils/firestoreErrors';
import { DakBoxLogo } from './DakBoxLogo';

type AuthMode = 'login' | 'register';

interface AuthPageProps {
  onRegistered?: () => void;
}

export function AuthPage({ onRegistered }: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>('register');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const normalizedLocal = normalizeUsernameInput(username);
  const previewEmail = normalizedLocal ? buildDakBoxEmail(normalizedLocal) : '';

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage(null);
  };

  const handleUsernameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUsername(e.target.value);
    if (errorMessage) setErrorMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (mode === 'register') {
      const nameError = validateDisplayName(displayName);
      if (nameError) {
        setErrorMessage(nameError);
        return;
      }
    }

    const usernameError = validateUsername(username);
    if (usernameError) {
      setErrorMessage(usernameError);
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }

    const cleanUsername = normalizeUsernameInput(username);
    const fullEmail = buildDakBoxEmail(cleanUsername);
    const cleanDisplayName = displayName.trim();

    setSubmitting(true);

    try {
      if (mode === 'register') {
        const userCredential = await createUserWithEmailAndPassword(
          auth,
          fullEmail,
          password
        );

        await updateProfile(userCredential.user, {
          displayName: cleanDisplayName,
        });

        const directoryPath = `user_directory/${fullEmail}`;
        try {
          await setDoc(doc(db, 'user_directory', fullEmail), {
            uid: userCredential.user.uid,
            email: fullEmail,
            displayName: cleanDisplayName,
            createdAt: serverTimestamp(),
          });
        } catch (firestoreErr) {
          if (isPermissionError(firestoreErr)) {
            try {
              handleFirestoreError(
                firestoreErr,
                OperationType.CREATE,
                directoryPath
              );
            } catch (wrapped) {
              setFatalError(wrapped as Error);
              return;
            }
          }
          throw firestoreErr;
        }

        onRegistered?.();
      } else {
        await signInWithEmailAndPassword(auth, fullEmail, password);
      }
    } catch (err) {
      setErrorMessage(mapFirebaseAuthError(err, mode));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="w-full border-b border-slate-200/80 bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <DakBoxLogo size="sm" />
            <span className="font-display text-xl font-bold tracking-tight text-slate-900">
              DakBox
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-6 text-sm text-slate-600">
            <span className="whitespace-nowrap shrink-0">Internal Directory</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono text-xs text-slate-500 whitespace-nowrap shrink-0">
              @dakbox.com
            </span>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              {mode === 'login' ? 'Create Account' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center py-10 lg:py-16">
        <div className="mx-auto w-full max-w-6xl px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            {/* Left Editorial & Product Preview Column */}
            <section className="lg:col-span-6 space-y-8">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>Closed-loop internal webmail</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-slate-500">Text & emoji only</span>
                </div>

                <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-slate-900 leading-[1.15] [text-wrap:balance]">
                  Direct internal mail for your @dakbox.com workspace.
                </h1>

                <p className="max-w-xl text-base leading-relaxed text-slate-600">
                  Register a single DakBox handle to exchange fast, distraction-free
                  text and emoji messages exclusively with verified members of your
                  internal directory.
                </p>
              </div>

              {/* Crisp Single-Elevation Thread Specimen */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <DakBoxLogo size="md" />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-semibold text-slate-900 truncate">
                        Q4 Release Check-In
                      </p>
                      <p className="font-mono text-xs text-slate-500 truncate">
                        rahim@dakbox.com to team@dakbox.com
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                    09:42 AM
                  </span>
                </div>

                <p className="text-sm leading-relaxed text-slate-700">
                  Morning! Build verification passed on staging. Ready to ship the
                  new emoji compose bar once everyone signs off 🚀📬
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <MailCheck className="h-3.5 w-3.5 text-blue-600" />
                    Verified internal delivery
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Smile className="h-3.5 w-3.5 text-orange-500" />
                    Zero attachments or spam
                  </span>
                </div>
              </div>
            </section>

            {/* Right Auth Card Column */}
            <section className="lg:col-span-6">
              <div className="mx-auto w-full max-w-md lg:max-w-none rounded-2xl border border-slate-200 bg-white p-7 sm:p-9 shadow-sm">
                {/* Segmented Mode Switcher */}
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    onClick={() => switchMode('login')}
                    className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                      mode === 'login'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'register'}
                    onClick={() => switchMode('register')}
                    className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                      mode === 'register'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Register
                  </button>
                </div>

                <div className="mt-6">
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
                    {mode === 'register'
                      ? 'Create your DakBox address'
                      : 'Sign in to DakBox'}
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-600">
                    {mode === 'register'
                      ? 'Your handle automatically creates your @dakbox.com mailbox and directory entry.'
                      : 'Enter your DakBox username and password to open your mailbox.'}
                  </p>
                </div>

                {errorMessage && (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50/90 p-3.5 text-sm text-red-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <span className="leading-relaxed">{errorMessage}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
                  {mode === 'register' && (
                    <div>
                      <label
                        htmlFor="dakbox-display-name"
                        className="block text-sm font-medium text-slate-700"
                      >
                        Display Name
                      </label>
                      <div className="relative mt-1.5">
                        <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          id="dakbox-display-name"
                          name="displayName"
                          type="text"
                          autoComplete="name"
                          required
                          maxLength={DISPLAY_NAME_MAX_LENGTH}
                          value={displayName}
                          onChange={(e) => {
                            setDisplayName(e.target.value);
                            if (errorMessage) setErrorMessage(null);
                          }}
                          placeholder="Rahim Uddin"
                          className="block w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="dakbox-username"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Username
                    </label>
                    <div className="mt-1.5 flex items-stretch rounded-xl border border-slate-300 bg-white transition-colors focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 overflow-hidden">
                      <input
                        id="dakbox-username"
                        name="username"
                        type="text"
                        autoComplete="username"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        required
                        value={username}
                        onChange={handleUsernameChange}
                        placeholder="rahim"
                        aria-describedby="dakbox-domain-suffix"
                        className="min-w-0 flex-1 min-h-[44px] bg-transparent px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                      />
                      <span
                        id="dakbox-domain-suffix"
                        className="flex items-center border-l border-slate-200 bg-slate-50 px-3.5 font-mono text-sm font-medium text-slate-600 select-none whitespace-nowrap shrink-0"
                      >
                        {DAKBOX_DOMAIN}
                      </span>
                    </div>
                    {previewEmail ? (
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                        <CheckCircle2 className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                        <span>Address:</span>
                        <span className="font-mono font-medium text-slate-700 truncate">
                          {previewEmail}
                        </span>
                      </p>
                    ) : (
                      <p className="mt-1.5 text-xs text-slate-500">
                        Allowed characters: lowercase letters, numbers, dots, underscores, hyphens.
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="dakbox-password"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Password
                    </label>
                    <div className="relative mt-1.5">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="dakbox-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={
                          mode === 'register' ? 'new-password' : 'current-password'
                        }
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (errorMessage) setErrorMessage(null);
                        }}
                        placeholder={
                          mode === 'register'
                            ? 'At least 6 characters'
                            : 'Enter your password'
                        }
                        className="block w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-11 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>
                          {mode === 'register'
                            ? 'Creating account...'
                            : 'Signing in...'}
                        </span>
                      </>
                    ) : (
                      <>
                        <span>
                          {mode === 'register'
                            ? 'Create DakBox Account'
                            : 'Sign In to DakBox'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>

                <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
                  {mode === 'register' ? (
                    <span>
                      Already have a DakBox address?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="font-semibold text-blue-600 hover:text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        Sign in
                      </button>
                    </span>
                  ) : (
                    <span>
                      New to DakBox?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('register')}
                        className="font-semibold text-blue-600 hover:text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        Register an account
                      </button>
                    </span>
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
