import React, { useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MailCheck,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smile,
  Sun,
  Timer,
  Undo2,
  User,
  X,
} from 'lucide-react';
import { auth, db } from '../firebase.js';
import {
  BRUTE_FORCE_COOLDOWN_MS,
  BRUTE_FORCE_MAX_ATTEMPTS,
  buildDakBoxEmail,
  buildFullDisplayName,
  DAKBOX_DOMAIN,
  FIRST_NAME_MAX_LENGTH,
  GENDER_OPTIONS,
  GenderOption,
  generateUsernameCandidates,
  isStrongPasswordValid,
  LAST_NAME_MAX_LENGTH,
  mapFirebaseAuthError,
  MONTH_OPTIONS,
  normalizeRecoveryGmail,
  normalizeUsernameInput,
  RECOVERY_GMAIL_MAX_LENGTH,
  UserDirectoryEntry,
  validateDobAndAge,
  validateFirstName,
  validateGender,
  validateLastName,
  validateRecoveryGmail,
  validateStrongPassword,
  validateUsername,
} from '../utils/dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from '../utils/firestoreErrors';
import { DakBoxLogo } from './DakBoxLogo';
import { DakBoxIdCard } from './DakBoxIdCard';
import { AvatarPicker } from './AvatarPicker';
import {
  CapsLockWarningBadge,
  useCapsLockMonitor,
} from './CapsLockWarning';
import { PasswordRecoveryView } from './PasswordRecoveryView';
import { PasswordRequirementsChecklist } from './PasswordRequirementsChecklist';
import { useDakBoxTheme } from '../contexts/ThemeContext';
import {
  AVATAR_COLOR_SWATCHES,
  getDeterministicAvatarColor,
} from '../utils/avatars';
import {
  getSavedAccounts,
  removeSavedAccount,
  SavedAccountMetadata,
  upsertSavedAccount,
} from '../utils/savedAccounts';
import {
  recordInitialSignUpDevice,
  recordSignInHistoryAndAlert,
} from '../utils/loginHistory';
import { UserAvatar } from './UserAvatar';
import { ShareDakBoxQrCard } from './ShareDakBoxQrCard';

type AuthMode = 'login' | 'register';
type RegisterStep = 1 | 2 | 3 | 4 | 5;
type AddressSelection = 'suggestion0' | 'suggestion1' | 'custom';
type AvailabilityStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid' | 'error';

interface AuthPageProps {
  authNotice?: string | null;
  initialLoginEmail?: string | null;
  pendingComposeTo?: string | null;
  onDismissAuthNotice?: () => void;
  onClearInitialLoginEmail?: () => void;
  onRegistrationStart?: () => void;
  onRegistrationCancel?: () => void;
  onRegistered?: () => void;
}

const STEP_META: Record<RegisterStep, { label: string; title: string; subtitle: string }> = {
  1: {
    label: 'Name',
    title: 'Create your DakBox Account',
    subtitle: 'Enter your name',
  },
  2: {
    label: 'Basic info',
    title: 'Basic information',
    subtitle: 'Enter your birthday and gender',
  },
  3: {
    label: 'Address',
    title: 'Choose your DakBox address',
    subtitle: 'Pick a DakBox address or create your own',
  },
  4: {
    label: 'Avatar',
    title: 'Customize your avatar',
    subtitle: 'Optional: pick a color & emoji or upload a profile photo',
  },
  5: {
    label: 'Password',
    title: 'Secure your account',
    subtitle: 'Create a strong password and link your Recovery Gmail',
  },
};

const FEATURE_HIGHLIGHTS = [
  {
    title: 'Emoji Reactions',
    description:
      'Express nuance instantly inside conversations with built-in emoji support and clutter-free text threads.',
    icon: Smile,
    iconBg:
      'bg-amber-50 text-amber-600 border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
  },
  {
    title: 'Unsend & Edit Anytime',
    description:
      'Fix typos or retract messages cleanly from both your Sent folder and the recipient inbox.',
    icon: Undo2,
    iconBg:
      'bg-blue-50 text-blue-600 border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
  },
  {
    title: 'Self-Destructing Mail',
    description:
      'Arm disappearing timers so sensitive messages vanish automatically once read by the recipient.',
    icon: Timer,
    iconBg:
      'bg-rose-50 text-rose-600 border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
  },
  {
    title: 'Burner Aliases',
    description:
      'Generate disposable anonymous @dakbox.com handles and burn them anytime without exposing your address.',
    icon: User,
    iconBg:
      'bg-violet-50 text-violet-600 border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70',
  },
  {
    title: 'Secret Vault',
    description:
      'Protect sensitive threads behind a hashed 4-digit PIN with auto-lock when switching folders.',
    icon: Lock,
    iconBg:
      'bg-emerald-50 text-emerald-600 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
  },
  {
    title: 'Recovery Key & Verified Gmail',
    description:
      'Back up your account with a 16-character SHA-256 Recovery Key and Firebase-verified Recovery Gmail.',
    icon: KeyRound,
    iconBg:
      'bg-cyan-50 text-cyan-700 border-cyan-200/80 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800/70',
  },
] as const;

export function AuthPage({
  authNotice,
  initialLoginEmail,
  pendingComposeTo,
  onDismissAuthNotice,
  onClearInitialLoginEmail,
  onRegistrationStart,
  onRegistrationCancel,
  onRegistered,
}: AuthPageProps) {
  const { isDark, toggleTheme } = useDakBoxTheme();
  const [authModalOpen, setAuthModalOpen] = useState(
    Boolean(authNotice || initialLoginEmail || pendingComposeTo)
  );
  const [mode, setMode] = useState<AuthMode>(
    authNotice || initialLoginEmail || pendingComposeTo ? 'login' : 'register'
  );

  // Saved Accounts Switcher state (strictly public display metadata; no passwords stored)
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountMetadata[]>(
    () => getSavedAccounts()
  );

  // Login state
  const [loginUsername, setLoginUsername] = useState(() =>
    initialLoginEmail ? normalizeUsernameInput(initialLoginEmail) : ''
  );
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [recoveryViewOpen, setRecoveryViewOpen] = useState(false);
  const [loginFailedAttempts, setLoginFailedAttempts] = useState(0);
  const [loginLockoutUntil, setLoginLockoutUntil] = useState<number | null>(null);
  const [loginNowMs, setLoginNowMs] = useState<number>(() => Date.now());
  const loginPasswordInputRef = useRef<HTMLInputElement | null>(null);

  // Registration Wizard state
  const [step, setStep] = useState<RegisterStep>(1);

  // Step 1: Name
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');

  // Step 2: Birthday & Gender
  const [birthMonth, setBirthMonth] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [gender, setGender] = useState<string>('');

  // Step 3: DakBox Address
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);
  const [suggestionsKey, setSuggestionsKey] = useState<string>('');
  const [addressChoice, setAddressChoice] = useState<AddressSelection>('suggestion0');
  const [customUsername, setCustomUsername] = useState('');
  const [customAvailability, setCustomAvailability] =
    useState<AvailabilityStatus>('idle');
  const [customAvailabilityMsg, setCustomAvailabilityMsg] = useState<string | null>(
    null
  );
  const [checkingStep3Next, setCheckingStep3Next] = useState(false);

  // Step 4: Avatar (Optional)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarColor, setAvatarColor] = useState<string>(
    AVATAR_COLOR_SWATCHES[0].hex
  );
  const [avatarEmoji, setAvatarEmoji] = useState<string | null>(null);
  const [avatarColorTouched, setAvatarColorTouched] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);

  // Step 5: Password & Recovery Gmail
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [recoveryGmail, setRecoveryGmail] = useState('');

  // Caps Lock monitors for Login & Sign-Up password fields
  const loginCapsMonitor = useCapsLockMonitor();
  const regCapsMonitor = useCapsLockMonitor();
  const confirmCapsMonitor = useCapsLockMonitor();

  // Verify Your Recovery Gmail Screen state
  const [pendingVerification, setPendingVerification] = useState<{
    dakboxEmail: string;
    recoveryGmail: string;
  } | null>(null);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);
  const [resendCooldownUntil, setResendCooldownUntil] = useState<number | null>(null);
  const [verificationNowMs, setVerificationNowMs] = useState<number>(() => Date.now());

  // Submission & Errors
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const customCheckSeqRef = useRef(0);

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    if (!authNotice) return;
    setMode('login');
    setAuthModalOpen(true);
    setRecoveryViewOpen(false);
    setErrorMessage(null);
  }, [authNotice]);

  useEffect(() => {
    if (!initialLoginEmail) return;
    setLoginUsername(normalizeUsernameInput(initialLoginEmail));
    setLoginPassword('');
    setMode('login');
    setAuthModalOpen(true);
    setRecoveryViewOpen(false);
    setErrorMessage(null);
    onClearInitialLoginEmail?.();
    const timer = window.setTimeout(() => {
      loginPasswordInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [initialLoginEmail, onClearInitialLoginEmail]);

  useEffect(() => {
    if (!pendingComposeTo) return;
    setMode('login');
    setAuthModalOpen(true);
  }, [pendingComposeTo]);

  // Close auth modal on Escape when not submitting or awaiting email verification
  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting && !pendingVerification) {
        setAuthModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, submitting, pendingVerification]);

  // Tick 60s verification resend cooldown timer when active
  useEffect(() => {
    if (!resendCooldownUntil) return;
    setVerificationNowMs(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setVerificationNowMs(current);
      if (current >= resendCooldownUntil) {
        setResendCooldownUntil(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownUntil]);

  // Tick 60s login brute-force lockout timer when active
  useEffect(() => {
    if (!loginLockoutUntil) return;
    setLoginNowMs(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setLoginNowMs(current);
      if (current >= loginLockoutUntil) {
        setLoginLockoutUntil(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [loginLockoutUntil]);

  const isResendCooling = Boolean(
    resendCooldownUntil && verificationNowMs < resendCooldownUntil
  );
  const resendCooldownSeconds = resendCooldownUntil
    ? Math.max(0, Math.ceil((resendCooldownUntil - verificationNowMs) / 1000))
    : 0;

  const isLoginLockedOut = Boolean(
    loginLockoutUntil && loginNowMs < loginLockoutUntil
  );
  const loginCooldownSeconds = loginLockoutUntil
    ? Math.max(0, Math.ceil((loginLockoutUntil - loginNowMs) / 1000))
    : 0;

  const normalizedLoginLocal = normalizeUsernameInput(loginUsername);
  const loginPreviewEmail = normalizedLoginLocal
    ? buildDakBoxEmail(normalizedLoginLocal)
    : '';

  const normalizedCustomLocal = normalizeUsernameInput(customUsername);
  const selectedUsername =
    addressChoice === 'suggestion0'
      ? suggestions[0] ?? ''
      : addressChoice === 'suggestion1'
      ? suggestions[1] ?? ''
      : normalizedCustomLocal;
  const selectedFullEmail = selectedUsername
    ? buildDakBoxEmail(selectedUsername)
    : '';

  const currentIdentityKey = `${firstName.trim().toLowerCase()}|${lastName
    .trim()
    .toLowerCase()}|${birthYear.trim()}`;

  const passwordContext = {
    firstName,
    lastName,
    username: selectedUsername,
  };
  const isPasswordPolicyMet = isStrongPasswordValid(regPassword, passwordContext);

  useEffect(() => {
    if (avatarColorTouched) return;
    const seed = selectedFullEmail || buildFullDisplayName(firstName, lastName);
    if (seed) {
      setAvatarColor(getDeterministicAvatarColor(seed));
    }
  }, [avatarColorTouched, selectedFullEmail, firstName, lastName]);

  const openAuthModal = (nextMode: AuthMode) => {
    setMode(nextMode);
    setRecoveryViewOpen(false);
    setErrorMessage(null);
    setAuthModalOpen(true);
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setRecoveryViewOpen(false);
    setErrorMessage(null);
  };

  const checkDirectoryAvailable = async (localPart: string): Promise<boolean> => {
    const fullEmail = buildDakBoxEmail(localPart);
    const docPath = `user_directory/${fullEmail}`;
    try {
      const snap = await getDoc(doc(db, 'user_directory', fullEmail));
      return !snap.exists();
    } catch (err) {
      if (isPermissionError(err)) {
        try {
          handleFirestoreError(err, OperationType.GET, docPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
      throw err;
    }
  };

  const loadAddressSuggestions = async (forceRefresh = false) => {
    if (
      !forceRefresh &&
      suggestionsKey === currentIdentityKey &&
      suggestions.length === 2
    ) {
      return;
    }

    setSuggestionsLoading(true);
    setSuggestionsError(null);

    try {
      const candidates = generateUsernameCandidates(
        firstName,
        lastName,
        birthYear
      );
      const available: string[] = [];

      for (let i = 0; i < candidates.length && available.length < 2; i += 3) {
        const batch = candidates.slice(i, i + 3);
        const results = await Promise.all(
          batch.map(async (candidate) => {
            const isFree = await checkDirectoryAvailable(candidate);
            return isFree ? candidate : null;
          })
        );
        for (const item of results) {
          if (item && available.length < 2) {
            available.push(item);
          }
        }
      }

      if (available.length > 0) {
        setSuggestions(available);
        setSuggestionsKey(currentIdentityKey);
        if (addressChoice !== 'custom') {
          setAddressChoice('suggestion0');
        }
      } else {
        setSuggestions([]);
        setAddressChoice('custom');
        setSuggestionsError(
          'Could not find automatic suggestions right now. Create your own DakBox address below.'
        );
      }
    } catch {
      setSuggestionsError(
        'Could not check available suggestions. You can create your own address or retry.'
      );
      if (suggestions.length === 0) {
        setAddressChoice('custom');
      }
    } finally {
      setSuggestionsLoading(false);
    }
  };

  useEffect(() => {
    if (!authModalOpen || mode !== 'register' || step !== 3) return;
    if (suggestionsKey !== currentIdentityKey || suggestions.length < 2) {
      void loadAddressSuggestions(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authModalOpen, mode, step]);

  useEffect(() => {
    if (
      !authModalOpen ||
      mode !== 'register' ||
      step !== 3 ||
      addressChoice !== 'custom'
    ) {
      return;
    }

    const raw = customUsername.trim();
    if (!raw) {
      setCustomAvailability('idle');
      setCustomAvailabilityMsg(null);
      return;
    }

    const formatErr = validateUsername(raw);
    if (formatErr) {
      setCustomAvailability('invalid');
      setCustomAvailabilityMsg(formatErr);
      return;
    }

    const localPart = normalizeUsernameInput(raw);
    const seq = ++customCheckSeqRef.current;
    setCustomAvailability('checking');
    setCustomAvailabilityMsg('Checking availability...');

    const timer = window.setTimeout(async () => {
      try {
        const isFree = await checkDirectoryAvailable(localPart);
        if (customCheckSeqRef.current !== seq) return;

        if (isFree) {
          setCustomAvailability('available');
          setCustomAvailabilityMsg(`${buildDakBoxEmail(localPart)} is available`);
        } else {
          setCustomAvailability('taken');
          setCustomAvailabilityMsg(
            'That username is already taken. Try another.'
          );
        }
      } catch {
        if (customCheckSeqRef.current !== seq) return;
        setCustomAvailability('error');
        setCustomAvailabilityMsg(
          'Unable to verify availability right now. Try again.'
        );
      }
    }, 350);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customUsername, addressChoice, step, mode, authModalOpen]);

  const handleStep1Next = () => {
    const firstErr = validateFirstName(firstName);
    if (firstErr) {
      setErrorMessage(firstErr);
      return;
    }
    const lastErr = validateLastName(lastName);
    if (lastErr) {
      setErrorMessage(lastErr);
      return;
    }
    setErrorMessage(null);
    setStep(2);
  };

  const handleStep2Next = () => {
    const dobResult = validateDobAndAge(birthMonth, birthDay, birthYear);
    if (dobResult.error) {
      setErrorMessage(dobResult.error);
      return;
    }
    const genderErr = validateGender(gender);
    if (genderErr) {
      setErrorMessage(genderErr);
      return;
    }
    setErrorMessage(null);
    setStep(3);
  };

  const handleStep3Next = async () => {
    setErrorMessage(null);

    let chosenLocal = '';
    if (addressChoice === 'custom') {
      const formatErr = validateUsername(customUsername);
      if (formatErr) {
        setErrorMessage(formatErr);
        return;
      }
      chosenLocal = normalizeUsernameInput(customUsername);
    } else {
      const idx = addressChoice === 'suggestion0' ? 0 : 1;
      const suggestion = suggestions[idx];
      if (!suggestion) {
        setErrorMessage(
          'Please select an available address or create your own DakBox address.'
        );
        return;
      }
      chosenLocal = suggestion;
    }

    setCheckingStep3Next(true);
    try {
      const isFree = await checkDirectoryAvailable(chosenLocal);
      if (!isFree) {
        if (addressChoice === 'custom') {
          setCustomAvailability('taken');
          setCustomAvailabilityMsg(
            'That username is already taken. Try another.'
          );
        }
        setErrorMessage(
          `${buildDakBoxEmail(chosenLocal)} is already taken. Please choose another address.`
        );
        return;
      }

      if (addressChoice === 'custom') {
        setCustomAvailability('available');
        setCustomAvailabilityMsg(`${buildDakBoxEmail(chosenLocal)} is available`);
      }

      setStep(4);
    } catch {
      setErrorMessage(
        'Could not verify address availability. Check your connection and try again.'
      );
    } finally {
      setCheckingStep3Next(false);
    }
  };

  const handleStep4Next = () => {
    if (avatarUploading) return;
    setErrorMessage(null);
    setStep(5);
  };

  const handleCreateAccount = async () => {
    setErrorMessage(null);
    setVerificationNotice(null);

    const passwordPolicyError = validateStrongPassword(
      regPassword,
      passwordContext
    );
    if (passwordPolicyError) {
      setErrorMessage(passwordPolicyError);
      return;
    }

    if (regPassword !== confirmPassword) {
      setErrorMessage("Those passwords didn't match. Try again.");
      return;
    }

    const recoveryGmailError = validateRecoveryGmail(recoveryGmail);
    if (recoveryGmailError) {
      setErrorMessage(recoveryGmailError);
      return;
    }

    const dobResult = validateDobAndAge(birthMonth, birthDay, birthYear);
    if (dobResult.error || !dobResult.dob) {
      setErrorMessage(dobResult.error || 'Invalid date of birth.');
      return;
    }

    const genderErr = validateGender(gender);
    if (genderErr) {
      setErrorMessage(genderErr);
      return;
    }

    const cleanFirstName = firstName.trim();
    const cleanLastName = lastName.trim();
    const cleanDisplayName = buildFullDisplayName(cleanFirstName, cleanLastName);
    const cleanRecoveryGmail = normalizeRecoveryGmail(recoveryGmail);
    const fullEmail = selectedFullEmail;

    if (!fullEmail) {
      setErrorMessage('Please select a valid @dakbox.com address first.');
      setStep(3);
      return;
    }

    setSubmitting(true);

    try {
      const stillAvailable = await checkDirectoryAvailable(selectedUsername);
      if (!stillAvailable) {
        setSubmitting(false);
        setErrorMessage(
          `${fullEmail} was just claimed. Please choose another address.`
        );
        setStep(3);
        return;
      }
    } catch {
      setSubmitting(false);
      setErrorMessage(
        'Could not verify address availability. Check your connection and try again.'
      );
      return;
    }

    onRegistrationStart?.();
    let createdAuthUser = false;

    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        cleanRecoveryGmail,
        regPassword
      );
      createdAuthUser = true;

      await updateProfile(userCredential.user, {
        displayName: cleanDisplayName,
        ...(avatarUrl ? { photoURL: avatarUrl } : {}),
      });

      const uid = userCredential.user.uid;
      const directoryPath = `user_directory/${fullEmail}`;
      const userProfilePath = `users/${uid}`;
      const avatarFields = {
        avatarUrl: avatarUrl || null,
        avatarColor,
        avatarEmoji: !avatarUrl && avatarEmoji ? avatarEmoji : null,
      };

      try {
        const batch = writeBatch(db);
        // Directory lookup with authEmail pointer for DakBox Sign-In & Password Reset
        batch.set(doc(db, 'user_directory', fullEmail), {
          uid,
          email: fullEmail,
          displayName: cleanDisplayName,
          authEmail: cleanRecoveryGmail,
          ...avatarFields,
          createdAt: serverTimestamp(),
        });
        // Private profile strictly readable/writable by users/{uid} owner
        batch.set(doc(db, 'users', uid), {
          uid,
          dakboxEmail: fullEmail,
          recoveryGmail: cleanRecoveryGmail,
          firstName: cleanFirstName,
          lastName: cleanLastName,
          displayName: cleanDisplayName,
          dob: dobResult.dob,
          gender: gender as GenderOption,
          recoveryGmailVerified: false,
          ...avatarFields,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (firestoreErr) {
        if (isPermissionError(firestoreErr)) {
          try {
            handleFirestoreError(
              firestoreErr,
              OperationType.WRITE,
              `${directoryPath}, ${userProfilePath}`
            );
          } catch (wrapped) {
            onRegistrationCancel?.();
            setFatalError(wrapped as Error);
            return;
          }
        }
        throw firestoreErr;
      }

      try {
        await sendEmailVerification(userCredential.user);
        setResendCooldownUntil(Date.now() + 60 * 1000);
        setVerificationNotice(
          `Verification link sent to ${cleanRecoveryGmail}.`
        );
      } catch {
        setErrorMessage(
          'Your account was created, but sending the verification link hit a temporary limit. Click "Resend Verification Link" below.'
        );
      }

      setSavedAccounts(
        upsertSavedAccount({
          dakboxEmail: fullEmail,
          displayName: cleanDisplayName,
          avatarUrl: avatarFields.avatarUrl,
          avatarColor: avatarFields.avatarColor,
          avatarEmoji: avatarFields.avatarEmoji,
        })
      );

      setPendingVerification({
        dakboxEmail: fullEmail,
        recoveryGmail: cleanRecoveryGmail,
      });
    } catch (err) {
      if (createdAuthUser) {
        try {
          await signOut(auth);
        } catch {
          // Ignore secondary cleanup error
        }
      }
      onRegistrationCancel?.();
      setErrorMessage(mapFirebaseAuthError(err, 'register'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerificationContinue = async () => {
    if (!pendingVerification || checkingVerification || resendingVerification) {
      return;
    }
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setErrorMessage('Session expired. Please sign in again to verify.');
      setPendingVerification(null);
      onRegistrationCancel?.();
      setMode('login');
      return;
    }

    setErrorMessage(null);
    setVerificationNotice(null);
    setCheckingVerification(true);

    try {
      await reload(currentUser);
      const refreshedUser = auth.currentUser;
      if (!refreshedUser?.emailVerified) {
        setErrorMessage(
          `Your Recovery Gmail (${pendingVerification.recoveryGmail}) is not verified yet. Open the Firebase link in your Gmail inbox (or Spam folder) and try again.`
        );
        return;
      }

      const userPath = `users/${refreshedUser.uid}`;
      try {
        await updateDoc(doc(db, 'users', refreshedUser.uid), {
          recoveryGmailVerified: true,
          recoveryGmailVerifiedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (fsErr) {
        if (isPermissionError(fsErr)) {
          try {
            handleFirestoreError(fsErr, OperationType.UPDATE, userPath);
          } catch (wrapped) {
            setFatalError(wrapped as Error);
            return;
          }
        }
        throw fsErr;
      }

      await recordInitialSignUpDevice(refreshedUser.uid);

      setPendingVerification(null);
      onRegistered?.();
    } catch {
      setErrorMessage(
        'Could not check your verification status right now. Please try again.'
      );
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendVerificationLink = async () => {
    if (
      !pendingVerification ||
      checkingVerification ||
      resendingVerification ||
      isResendCooling
    ) {
      return;
    }
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setErrorMessage('Session expired. Please sign in again.');
      setPendingVerification(null);
      onRegistrationCancel?.();
      setMode('login');
      return;
    }

    setErrorMessage(null);
    setVerificationNotice(null);
    setResendingVerification(true);
    try {
      await sendEmailVerification(currentUser);
      setResendCooldownUntil(Date.now() + 60 * 1000);
      setVerificationNotice(
        `A fresh verification link has been sent to ${pendingVerification.recoveryGmail}.`
      );
    } catch (err) {
      setErrorMessage(mapFirebaseAuthError(err, 'register'));
    } finally {
      setResendingVerification(false);
    }
  };

  const handleCancelPendingVerification = async () => {
    if (checkingVerification || resendingVerification) return;
    setErrorMessage(null);
    setVerificationNotice(null);
    try {
      await signOut(auth);
    } catch {
      // Ignore signOut failure
    }
    setPendingVerification(null);
    onRegistrationCancel?.();
    setMode('login');
  };

  const handleRegisterFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1) {
      handleStep1Next();
    } else if (step === 2) {
      handleStep2Next();
    } else if (step === 3) {
      void handleStep3Next();
    } else if (step === 4) {
      handleStep4Next();
    } else {
      void handleCreateAccount();
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const currentNow = Date.now();
    if (loginLockoutUntil && currentNow < loginLockoutUntil) {
      setLoginNowMs(currentNow);
      const waitSec = Math.ceil((loginLockoutUntil - currentNow) / 1000);
      setErrorMessage(
        `Too many failed sign-in attempts. Please wait ${waitSec}s before trying again.`
      );
      return;
    }

    const usernameError = validateUsername(loginUsername);
    if (usernameError) {
      setErrorMessage(usernameError);
      return;
    }

    if (loginPassword.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }

    const cleanUsername = normalizeUsernameInput(loginUsername);
    const dakboxEmail = buildDakBoxEmail(cleanUsername);

    const recordCredentialFailure = (customMsg?: string) => {
      const nextAttempts = loginFailedAttempts + 1;
      if (nextAttempts >= BRUTE_FORCE_MAX_ATTEMPTS) {
        const until = Date.now() + BRUTE_FORCE_COOLDOWN_MS;
        setLoginFailedAttempts(0);
        setLoginLockoutUntil(until);
        setLoginNowMs(Date.now());
        setErrorMessage(
          'Too many failed sign-in attempts (5/5). Locked for 60s before trying again.'
        );
      } else {
        setLoginFailedAttempts(nextAttempts);
        const remaining = BRUTE_FORCE_MAX_ATTEMPTS - nextAttempts;
        setErrorMessage(
          `${customMsg || 'Invalid DakBox email or password.'} (${remaining} ${
            remaining === 1 ? 'attempt' : 'attempts'
          } remaining before 60s cooldown.)`
        );
      }
    };

    setSubmitting(true);
    try {
      const dirPath = `user_directory/${dakboxEmail}`;
      let dirSnap;
      try {
        dirSnap = await getDoc(doc(db, 'user_directory', dakboxEmail));
      } catch (fsErr) {
        if (isPermissionError(fsErr)) {
          try {
            handleFirestoreError(fsErr, OperationType.GET, dirPath);
          } catch (wrapped) {
            setFatalError(wrapped as Error);
            return;
          }
        }
        throw fsErr;
      }

      if (!dirSnap.exists()) {
        recordCredentialFailure('Invalid DakBox email or password.');
        return;
      }

      const dirData = dirSnap.data() as UserDirectoryEntry;
      const loginEmail = (dirData.authEmail || dakboxEmail).trim().toLowerCase();
      const pendingEmail = (dirData.pendingAuthEmail || '').trim().toLowerCase();

      let signedInUser;
      let promotedPendingAuth = false;

      try {
        const cred = await signInWithEmailAndPassword(
          auth,
          loginEmail,
          loginPassword
        );
        signedInUser = cred.user;
      } catch (primaryErr) {
        if (pendingEmail && pendingEmail !== loginEmail) {
          const pendingCred = await signInWithEmailAndPassword(
            auth,
            pendingEmail,
            loginPassword
          );
          signedInUser = pendingCred.user;
          promotedPendingAuth = true;
        } else {
          throw primaryErr;
        }
      }

      if (promotedPendingAuth && signedInUser) {
        const userRef = doc(db, 'users', signedInUser.uid);
        const [userSnap] = await Promise.all([getDoc(userRef)]);
        await updateDoc(doc(db, 'user_directory', dakboxEmail), {
          authEmail: pendingEmail,
          pendingAuthEmail: deleteField(),
        });
        if (userSnap.exists()) {
          await updateDoc(userRef, {
            recoveryGmail: pendingEmail,
            recoveryGmailVerified: true,
            recoveryGmailVerifiedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(userRef, {
            uid: signedInUser.uid,
            dakboxEmail,
            displayName: (dirData.displayName || dakboxEmail).slice(0, 80),
            recoveryGmail: pendingEmail,
            recoveryGmailVerified: true,
            recoveryGmailVerifiedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          });
        }
      } else if (
        signedInUser &&
        signedInUser.emailVerified &&
        signedInUser.email &&
        !signedInUser.email.toLowerCase().endsWith(DAKBOX_DOMAIN)
      ) {
        try {
          const userRef = doc(db, 'users', signedInUser.uid);
          const userSnap = await getDoc(userRef);
          if (userSnap.exists() && !userSnap.data()?.recoveryGmailVerified) {
            await updateDoc(userRef, {
              recoveryGmailVerified: true,
              recoveryGmailVerifiedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // MailboxHome also syncs emailVerified if needed
        }
      }

      setSavedAccounts(
        upsertSavedAccount({
          dakboxEmail,
          displayName: dirData.displayName || dakboxEmail,
          avatarUrl: dirData.avatarUrl ?? null,
          avatarColor: dirData.avatarColor ?? null,
          avatarEmoji: dirData.avatarEmoji ?? null,
        })
      );

      if (signedInUser) {
        await recordSignInHistoryAndAlert({
          uid: signedInUser.uid,
          dakboxEmail,
          displayName: dirData.displayName || dakboxEmail,
          emailVerified: signedInUser.emailVerified,
          isLegacyAccount: (signedInUser.email || '')
            .toLowerCase()
            .endsWith(DAKBOX_DOMAIN),
        });
      }

      setLoginFailedAttempts(0);
      setLoginLockoutUntil(null);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const isCredentialFailure =
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found' ||
        code === 'auth/too-many-requests';

      if (isCredentialFailure) {
        recordCredentialFailure(mapFirebaseAuthError(err, 'login'));
      } else {
        setErrorMessage(mapFirebaseAuthError(err, 'login'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const currentYear = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col relative overflow-x-hidden transition-colors duration-200">
      {/* Subtle Atmospheric Gradient Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_80%_55%_at_15%_0%,rgba(37,99,235,0.10),transparent),radial-gradient(ellipse_70%_50%_at_85%_15%,rgba(14,165,233,0.10),transparent),radial-gradient(ellipse_60%_45%_at_50%_100%,rgba(59,130,246,0.06),transparent)] dark:bg-[radial-gradient(ellipse_80%_55%_at_15%_0%,rgba(37,99,235,0.18),transparent),radial-gradient(ellipse_70%_50%_at_85%_15%,rgba(14,165,233,0.14),transparent),radial-gradient(ellipse_60%_45%_at_50%_100%,rgba(59,130,246,0.09),transparent)]"
      />

      {/* Sticky Glassmorphic Top Navigation (3-zone contract) */}
      <header className="sticky top-0 z-30 w-full border-b border-slate-200/75 dark:border-slate-800/80 bg-white/75 dark:bg-slate-950/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 py-3.5">
          {/* Zone 1: Brand wordmark */}
          <a
            href="#top"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded-lg"
          >
            <DakBoxLogo size="sm" />
            <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              DakBox
            </span>
          </a>

          {/* Zone 2: Clean text nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <a
              href="#features"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#privacy"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Privacy
            </a>
            <a
              href="#workspace"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Directory
            </a>
          </nav>

          {/* Zone 3: Theme Toggle + Sign In + Create Account CTA */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white/90 dark:bg-slate-900 text-slate-600 dark:text-amber-300 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-amber-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 shrink-0"
            >
              {isDark ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="min-h-[40px] rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white/90 dark:bg-slate-900 px-3.5 sm:px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-all hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('register')}
              className="min-h-[40px] rounded-xl bg-blue-600 px-3.5 sm:px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700 hover:shadow-md hover:shadow-blue-600/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              Create Account
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-10 pb-14 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-7">
              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium text-blue-700 dark:text-blue-400">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>@dakbox.com internal webmail</span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span className="text-slate-600 dark:text-slate-400">Owner-isolated privacy</span>
                </div>

                <h1 className="font-display text-[clamp(2.25rem,4.1vw,3.5rem)] font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.1] [text-wrap:balance]">
                  Private, Fast &amp; Smart Messaging — Built Beyond Gmail
                </h1>

                <p className="max-w-xl text-base sm:text-lg leading-relaxed text-slate-600 dark:text-slate-400">
                  Claim a verified @dakbox.com address in seconds. Exchange crisp
                  text and expressive emoji messages in a closed-loop workspace built
                  for speed, clarity, and zero tracking.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => openAuthModal('register')}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition-all hover:bg-blue-700 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-blue-600/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                >
                  <span>Create Account</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900/90 backdrop-blur-sm px-6 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200 shadow-xs transition-all hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                >
                  <span>Sign In</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
                <span>13+ age-verified accounts</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span>Smart @dakbox.com handle suggestions</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span>No ads or external spam</span>
              </div>
            </div>

            {/* Right Hero Glassmorphic Inbox Preview */}
            <div className="lg:col-span-6 flex items-stretch">
              <div className="w-full rounded-3xl border border-white/80 dark:border-slate-800 bg-white/75 dark:bg-slate-900/85 backdrop-blur-xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 dark:shadow-black/40 ring-1 ring-slate-200/80 dark:ring-slate-800 flex flex-col justify-between gap-6">
                <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 dark:border-slate-800 pb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <DakBoxLogo size="md" />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        DakBox Workspace Inbox
                      </p>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                        rahim@dakbox.com
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                    3 unread
                  </span>
                </div>

                <div className="space-y-3">
                  {/* Preview Thread Row 1 */}
                  <div className="flex items-center gap-3.5 rounded-2xl border border-blue-100 dark:border-blue-900/70 bg-blue-50/55 dark:bg-blue-950/40 p-3.5 transition-colors">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 font-display text-xs font-bold text-white shadow-xs">
                      AF
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          Anika Farhana
                        </p>
                        <span className="font-mono text-[11px] tabular-nums text-blue-700 dark:text-blue-400 font-medium shrink-0">
                          09:42 AM
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        Q4 Release Check-In 🚀
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Build verification passed on staging—ready to ship when you are!
                      </p>
                    </div>
                  </div>

                  {/* Preview Thread Row 2 */}
                  <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-900/90 p-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 font-display text-xs font-bold text-white shadow-xs">
                      TK
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          Tariq Karim
                        </p>
                        <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                          Yesterday
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        Design review notes ✨
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Loved the cleaner typography and circular avatars in the new inbox.
                      </p>
                    </div>
                  </div>

                  {/* Preview Thread Row 3 */}
                  <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-900/90 p-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-orange-600 font-display text-xs font-bold text-white shadow-xs">
                      NS
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-display text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                          Nadia Sultana
                        </p>
                        <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                          Nov 28
                        </span>
                      </div>
                      <p className="text-xs font-normal text-slate-700 dark:text-slate-300 truncate">
                        Welcome to DakBox Directory 📬
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Your handle is verified and ready for instant internal messaging.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-slate-200/70 dark:border-slate-800 pt-3.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <MailCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    2-document ownership isolation
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                    @dakbox.com
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Highlights Grid (1 col mobile, 2 tablet, 3 desktop) */}
        <section
          id="features"
          className="mx-auto max-w-6xl px-4 sm:px-6 py-12 lg:py-20 border-t border-slate-200/70 dark:border-slate-800/80"
        >
          <div className="max-w-2xl space-y-3">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
              Built for focused communication, not inbox noise
            </h2>
            <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Every detail in DakBox is tuned to keep conversations fast, expressive,
              and strictly private between verified directory members.
            </p>
          </div>

          <div className="mt-8 sm:mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURE_HIGHLIGHTS.map((feature) => {
              const Icon = feature.icon;
              return (
                <article
                  key={feature.title}
                  className="rounded-2xl border border-white/90 dark:border-slate-800 bg-gradient-to-br from-white/90 to-slate-50/75 dark:from-slate-900/95 dark:to-slate-900/70 backdrop-blur-md p-6 shadow-xs ring-1 ring-slate-200/70 dark:ring-slate-800 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 dark:hover:border-blue-700/70 hover:shadow-md"
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${feature.iconBg}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      <h3 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {feature.title}
                      </h3>
                      <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        {feature.description}
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Privacy & Architecture Section */}
        <section
          id="privacy"
          className="mx-auto max-w-6xl px-4 sm:px-6 py-12 lg:py-20 border-t border-slate-200/70 dark:border-slate-800/80"
        >
          <div
            id="workspace"
            className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/85 backdrop-blur-xl p-8 sm:p-10 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
          >
            <div className="lg:col-span-7 space-y-4">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
                Your directory identity stays public. Your personal details stay yours.
              </h2>
              <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400">
                When you register, DakBox verifies handle availability without
                exposing private details. Birthday and gender details are stored
                exclusively inside your private user record, readable and writable
                only by you.
              </p>
            </div>

            <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch sm:items-center lg:items-stretch xl:items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
              >
                <span>Create Account</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="min-h-[46px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
              >
                Sign In
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-4 px-6 py-6 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2.5">
            <DakBoxLogo size="sm" />
            <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              DakBox
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span>Closed-loop @dakbox.com webmail</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('register')}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline"
            >
              Create Account
            </button>
          </div>
        </div>
      </footer>

      {/* Glassmorphic Sign In / Multi-step Sign Up Modal */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dakbox-auth-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/45 dark:bg-black/65 backdrop-blur-sm animate-dakbox-fade"
            onClick={() => {
              if (!submitting && !pendingVerification) {
                setAuthModalOpen(false);
              }
            }}
            aria-hidden="true"
          />

          {/* Modal Card */}
          <div
            className={`relative z-10 w-full max-h-[92dvh] overflow-y-auto rounded-3xl border border-white/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-5 sm:p-8 shadow-2xl shadow-slate-900/20 dark:shadow-black/50 ring-1 ring-slate-200/90 dark:ring-slate-800 animate-dakbox-modal transition-[max-width] duration-200 ${
              mode === 'register' &&
              !pendingVerification &&
              !recoveryViewOpen &&
              (step === 3 || step === 4)
                ? 'max-w-3xl'
                : 'max-w-lg'
            }`}
          >
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <DakBoxLogo size="sm" />
                <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  DakBox
                </span>
              </div>
              {!pendingVerification && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setAuthModalOpen(false)}
                  aria-label="Close authentication modal"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-300 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {pendingVerification ? (
              <div className="mt-6 space-y-5 animate-dakbox-slide-up">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400">
                    <MailCheck className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="dakbox-auth-modal-title"
                      className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
                    >
                      Verify Your Recovery Gmail
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      Firebase sent a verification link to{' '}
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 break-all">
                        {pendingVerification.recoveryGmail}
                      </span>
                      . Click that link in your Gmail inbox to activate{' '}
                      <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                        {pendingVerification.dakboxEmail}
                      </span>
                      .
                    </p>
                  </div>
                </div>

                {verificationNotice && !errorMessage && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/50 p-3.5 text-sm text-emerald-800 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="leading-relaxed">{verificationNotice}</span>
                  </div>
                )}

                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-3 rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50/90 dark:bg-red-950/50 p-3.5 text-sm text-red-800 dark:text-red-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span className="leading-relaxed">{errorMessage}</span>
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 p-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300 space-y-1.5">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    Next steps:
                  </p>
                  <p>1. Open your Gmail inbox (check Spam or Promotions if needed).</p>
                  <p>2. Click the Firebase email verification link.</p>
                  <p>3. Come back here and click the Continue button below.</p>
                </div>

                <ShareDakBoxQrCard
                  dakboxEmail={pendingVerification.dakboxEmail}
                  displayName={buildFullDisplayName(firstName, lastName)}
                  compact
                  subtitle="Your new DakBox QR is ready! Share it so others can message you directly."
                />

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={checkingVerification || resendingVerification}
                    onClick={() => void handleCheckVerificationContinue()}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                  >
                    {checkingVerification ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Checking verification...</span>
                      </>
                    ) : (
                      <>
                        <span>I&apos;ve Clicked the Link — Continue</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={
                      checkingVerification ||
                      resendingVerification ||
                      isResendCooling
                    }
                    onClick={() => void handleResendVerificationLink()}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap"
                  >
                    {resendingVerification ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Resending link...</span>
                      </>
                    ) : isResendCooling ? (
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <Clock className="h-4 w-4" />
                        <span>Resend Verification Link ({resendCooldownSeconds}s)</span>
                      </span>
                    ) : (
                      <>
                        <RefreshCw className="h-4 w-4" />
                        <span>Resend Verification Link</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
                  <button
                    type="button"
                    disabled={checkingVerification || resendingVerification}
                    onClick={() => void handleCancelPendingVerification()}
                    className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:underline disabled:opacity-50"
                  >
                    Sign out and use another account
                  </button>
                </div>
              </div>
            ) : recoveryViewOpen ? (
              <PasswordRecoveryView
                initialUsername={loginUsername}
                onBackToSignIn={() => {
                  setErrorMessage(null);
                  setRecoveryViewOpen(false);
                }}
                onFatalError={(err) => setFatalError(err)}
              />
            ) : (
              <>
                {/* Segmented Mode Switcher */}
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    onClick={() => switchMode('login')}
                    className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                      mode === 'login'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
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
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                {mode === 'register' ? (
              <>
                {/* Step Progress Bar */}
                <div className="mt-6 space-y-2.5" aria-label="Registration progress">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                      Step {step} of 5
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {STEP_META[step].label}
                    </span>
                  </div>
                  <div
                    className="grid grid-cols-5 gap-2"
                    role="progressbar"
                    aria-valuemin={1}
                    aria-valuemax={5}
                    aria-valuenow={step}
                  >
                    {([1, 2, 3, 4, 5] as RegisterStep[]).map((stepNum) => {
                      const isDone = stepNum < step;
                      const isCurrent = stepNum === step;
                      return (
                        <div key={stepNum} className="space-y-1">
                          <div
                            className={`h-1.5 rounded-full transition-colors ${
                              isDone || isCurrent ? 'bg-blue-600' : 'bg-slate-200 dark:bg-slate-700'
                            }`}
                          />
                          <span
                            className={`block text-[11px] truncate ${
                              isCurrent
                                ? 'font-semibold text-slate-900 dark:text-slate-100'
                                : isDone
                                ? 'font-medium text-blue-700 dark:text-blue-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {STEP_META[stepNum].label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-5">
                  <h2
                    id="dakbox-auth-modal-title"
                    className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
                  >
                    {STEP_META[step].title}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    {STEP_META[step].subtitle}
                  </p>
                </div>

                {errorMessage && (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50/90 dark:bg-red-950/50 p-3.5 text-sm text-red-800 dark:text-red-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span className="leading-relaxed">{errorMessage}</span>
                  </div>
                )}

                <form
                  onSubmit={handleRegisterFormSubmit}
                  className="mt-6 space-y-5"
                  noValidate
                >
                  {/* STEP 1: Name */}
                  {step === 1 && (
                    <div className="space-y-4">
                      <div>
                        <label
                          htmlFor="dakbox-first-name"
                          className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                        >
                          First Name <span className="text-red-600 dark:text-red-400">*</span>
                        </label>
                        <div className="relative mt-1.5">
                          <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                          <input
                            id="dakbox-first-name"
                            name="firstName"
                            type="text"
                            autoComplete="given-name"
                            required
                            maxLength={FIRST_NAME_MAX_LENGTH}
                            value={firstName}
                            onChange={(e) => {
                              setFirstName(e.target.value);
                              if (errorMessage) setErrorMessage(null);
                            }}
                            placeholder="Rahim"
                            className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="dakbox-last-name"
                          className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                        >
                          Last Name{' '}
                          <span className="font-normal text-slate-400 dark:text-slate-500">
                            (optional)
                          </span>
                        </label>
                        <input
                          id="dakbox-last-name"
                          name="lastName"
                          type="text"
                          autoComplete="family-name"
                          maxLength={LAST_NAME_MAX_LENGTH}
                          value={lastName}
                          onChange={(e) => {
                            setLastName(e.target.value);
                            if (errorMessage) setErrorMessage(null);
                          }}
                          placeholder="Uddin"
                          className="mt-1.5 block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                        />
                      </div>

                      <div className="pt-1 flex justify-end">
                        <button
                          type="submit"
                          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                        >
                          <span>Next</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* STEP 2: Basic Information (Birthday & Gender) */}
                  {step === 2 && (
                    <div className="space-y-4">
                      <div>
                        <span className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                          Birthday
                        </span>
                        <div className="mt-1.5 grid grid-cols-12 gap-2.5">
                          <div className="col-span-6 sm:col-span-5">
                            <label htmlFor="dakbox-dob-month" className="sr-only">
                              Month
                            </label>
                            <select
                              id="dakbox-dob-month"
                              name="birthMonth"
                              value={birthMonth}
                              onChange={(e) => {
                                setBirthMonth(e.target.value);
                                if (errorMessage) setErrorMessage(null);
                              }}
                              className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                            >
                              <option value="">Month</option>
                              {MONTH_OPTIONS.map((m) => (
                                <option key={m.value} value={String(m.value)}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="col-span-3">
                            <label htmlFor="dakbox-dob-day" className="sr-only">
                              Day
                            </label>
                            <input
                              id="dakbox-dob-day"
                              name="birthDay"
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={31}
                              value={birthDay}
                              onChange={(e) => {
                                setBirthDay(e.target.value);
                                if (errorMessage) setErrorMessage(null);
                              }}
                              placeholder="Day"
                              className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                            />
                          </div>

                          <div className="col-span-3 sm:col-span-4">
                            <label htmlFor="dakbox-dob-year" className="sr-only">
                              Year
                            </label>
                            <input
                              id="dakbox-dob-year"
                              name="birthYear"
                              type="number"
                              inputMode="numeric"
                              min={1900}
                              max={currentYear}
                              value={birthYear}
                              onChange={(e) => {
                                setBirthYear(e.target.value);
                                if (errorMessage) setErrorMessage(null);
                              }}
                              placeholder="Year"
                              className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                            />
                          </div>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                          You must be at least 13 years old to create a DakBox account.
                        </p>
                      </div>

                      <div>
                        <label
                          htmlFor="dakbox-gender"
                          className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                        >
                          Gender
                        </label>
                        <select
                          id="dakbox-gender"
                          name="gender"
                          value={gender}
                          onChange={(e) => {
                            setGender(e.target.value);
                            if (errorMessage) setErrorMessage(null);
                          }}
                          className="mt-1.5 block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                        >
                          <option value="">Select gender</option>
                          {GENDER_OPTIONS.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="pt-2 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMessage(null);
                            setStep(1);
                          }}
                          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                        >
                          <ArrowLeft className="h-4 w-4" />
                          <span>Back</span>
                        </button>

                        <button
                          type="submit"
                          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                        >
                          <span>Next</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* STEP 3: Choose your DakBox address + Live DakBox ID Card Preview */}
                  {step === 3 && (
                    <div className="space-y-5">
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                        <div className="lg:col-span-7 space-y-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              Available suggestions for{' '}
                              <span className="text-slate-800 dark:text-slate-200">
                                {buildFullDisplayName(firstName, lastName)}
                              </span>
                            </span>
                            <button
                              type="button"
                              disabled={suggestionsLoading}
                              onClick={() => void loadAddressSuggestions(true)}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${
                                  suggestionsLoading ? 'animate-spin' : ''
                                }`}
                              />
                              <span>Refresh</span>
                            </button>
                          </div>

                          {suggestionsLoading ? (
                            <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-4 py-5 text-sm text-slate-600 dark:text-slate-300">
                              <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                              <span>Finding available @dakbox.com addresses...</span>
                            </div>
                          ) : (
                            <div
                              role="radiogroup"
                              aria-label="DakBox email address options"
                              className="space-y-2.5"
                            >
                              {suggestions.map((suggestion, idx) => {
                                const choiceKey: AddressSelection =
                                  idx === 0 ? 'suggestion0' : 'suggestion1';
                                const isSelected = addressChoice === choiceKey;
                                const emailOption = buildDakBoxEmail(suggestion);
                                return (
                                  <label
                                    key={emailOption}
                                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-colors min-h-[48px] ${
                                      isSelected
                                        ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 text-slate-900 dark:text-slate-100'
                                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50/60 dark:hover:bg-slate-800/60'
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name="dakbox-address-choice"
                                      checked={isSelected}
                                      onChange={() => {
                                        setAddressChoice(choiceKey);
                                        if (errorMessage) setErrorMessage(null);
                                      }}
                                      className="h-4 w-4 accent-blue-600 shrink-0"
                                    />
                                    <span className="font-mono text-sm font-medium truncate">
                                      {emailOption}
                                    </span>
                                  </label>
                                );
                              })}

                              <label
                                className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-colors min-h-[48px] ${
                                  addressChoice === 'custom'
                                    ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 text-slate-900 dark:text-slate-100'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50/60 dark:hover:bg-slate-800/60'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name="dakbox-address-choice"
                                  checked={addressChoice === 'custom'}
                                  onChange={() => {
                                    setAddressChoice('custom');
                                    if (errorMessage) setErrorMessage(null);
                                  }}
                                  className="h-4 w-4 accent-blue-600 shrink-0"
                                />
                                <span className="font-medium">
                                  Create your own DakBox address
                                </span>
                              </label>
                            </div>
                          )}

                          {suggestionsError && (
                            <p className="text-xs text-amber-700 dark:text-amber-300">
                              {suggestionsError}
                            </p>
                          )}

                          {addressChoice === 'custom' && (
                            <div className="pt-1 space-y-2">
                              <label
                                htmlFor="dakbox-custom-username"
                                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                              >
                                Create a DakBox address
                              </label>
                              <div className="flex items-stretch rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 transition-colors focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 overflow-hidden">
                                <input
                                  id="dakbox-custom-username"
                                  name="customUsername"
                                  type="text"
                                  autoComplete="username"
                                  autoCapitalize="none"
                                  autoCorrect="off"
                                  spellCheck={false}
                                  value={customUsername}
                                  onChange={(e) => {
                                    setCustomUsername(e.target.value);
                                    if (errorMessage) setErrorMessage(null);
                                  }}
                                  placeholder="rahim.uddin"
                                  aria-describedby="dakbox-custom-domain"
                                  className="min-w-0 flex-1 min-h-[44px] bg-transparent px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
                                />
                                <span
                                  id="dakbox-custom-domain"
                                  className="flex items-center border-l border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 font-mono text-sm font-medium text-slate-600 dark:text-slate-300 select-none whitespace-nowrap shrink-0"
                                >
                                  {DAKBOX_DOMAIN}
                                </span>
                              </div>

                              {customAvailability === 'checking' && (
                                <p className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                                  <span>{customAvailabilityMsg}</span>
                                </p>
                              )}
                              {customAvailability === 'available' && (
                                <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  <span className="truncate">{customAvailabilityMsg}</span>
                                </p>
                              )}
                              {(customAvailability === 'taken' ||
                                customAvailability === 'invalid' ||
                                customAvailability === 'error') && (
                                <p className="flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-300">
                                  <AlertCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />
                                  <span>{customAvailabilityMsg}</span>
                                </p>
                              )}
                              {customAvailability === 'idle' && (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  You can use lowercase letters, numbers, dots, underscores, and hyphens.
                                </p>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="lg:col-span-5">
                          <DakBoxIdCard
                            firstName={firstName}
                            lastName={lastName}
                            username={selectedUsername}
                            fullEmail={selectedFullEmail}
                            avatarUrl={avatarUrl}
                            avatarColor={avatarColor}
                            avatarEmoji={avatarEmoji}
                          />
                        </div>
                      </div>

                      <div className="pt-2 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMessage(null);
                            setStep(2);
                          }}
                          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                        >
                          <ArrowLeft className="h-4 w-4" />
                          <span>Back</span>
                        </button>

                        <button
                          type="submit"
                          disabled={suggestionsLoading || checkingStep3Next}
                          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                        >
                          {checkingStep3Next ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>Checking...</span>
                            </>
                          ) : (
                            <>
                              <span>Next</span>
                              <ArrowRight className="h-4 w-4" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* STEP 4: Optional Avatar Picker + Live DakBox ID Card */}
                  {step === 4 && (
                    <div className="space-y-5">
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                        <div className="lg:col-span-7">
                          <AvatarPicker
                            avatarUrl={avatarUrl}
                            avatarColor={avatarColor}
                            avatarEmoji={avatarEmoji}
                            onUploadingChange={setAvatarUploading}
                            onChange={(next) => {
                              if (next.avatarColor !== avatarColor) {
                                setAvatarColorTouched(true);
                              }
                              setAvatarUrl(next.avatarUrl);
                              setAvatarColor(next.avatarColor);
                              setAvatarEmoji(next.avatarEmoji);
                            }}
                          />
                        </div>
                        <div className="lg:col-span-5">
                          <DakBoxIdCard
                            firstName={firstName}
                            lastName={lastName}
                            username={selectedUsername}
                            fullEmail={selectedFullEmail}
                            avatarUrl={avatarUrl}
                            avatarColor={avatarColor}
                            avatarEmoji={avatarEmoji}
                            caption="Updated Avatar Preview"
                          />
                        </div>
                      </div>

                      <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                        <button
                          type="button"
                          disabled={avatarUploading}
                          onClick={() => {
                            setErrorMessage(null);
                            setStep(3);
                          }}
                          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                        >
                          <ArrowLeft className="h-4 w-4" />
                          <span>Back</span>
                        </button>

                        <div className="flex items-center gap-2.5 ml-auto">
                          <button
                            type="button"
                            disabled={avatarUploading}
                            onClick={() => {
                              setAvatarUrl(null);
                              setAvatarEmoji(null);
                              setErrorMessage(null);
                              setStep(5);
                            }}
                            className="min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 whitespace-nowrap"
                          >
                            Skip for now
                          </button>
                          <button
                            type="submit"
                            disabled={avatarUploading}
                            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                          >
                            <span>Next</span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* STEP 5: Create a strong password */}
                  {step === 5 && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 py-2.5 text-xs">
                        <span className="text-slate-500 dark:text-slate-400 shrink-0">
                          DakBox address
                        </span>
                        <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                          {selectedFullEmail}
                        </span>
                      </div>

                      <div>
                        <label
                          htmlFor="dakbox-reg-password"
                          className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                        >
                          Password
                        </label>
                        <div className="relative mt-1.5">
                          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                          <input
                            id="dakbox-reg-password"
                            name="password"
                            type={showRegPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            required
                            minLength={8}
                            value={regPassword}
                            onChange={(e) => {
                              setRegPassword(e.target.value);
                              if (errorMessage) setErrorMessage(null);
                            }}
                            onKeyDown={regCapsMonitor.capsLockHandlers.onKeyDown}
                            onKeyUp={regCapsMonitor.capsLockHandlers.onKeyUp}
                            onBlur={regCapsMonitor.capsLockHandlers.onBlur}
                            placeholder="8+ chars, upper, lower & number"
                            className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                          />
                        </div>
                        <CapsLockWarningBadge visible={regCapsMonitor.capsLockOn} />
                      </div>

                      <div>
                        <label
                          htmlFor="dakbox-reg-confirm-password"
                          className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                        >
                          Confirm Password
                        </label>
                        <div className="relative mt-1.5">
                          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                          <input
                            id="dakbox-reg-confirm-password"
                            name="confirmPassword"
                            type={showRegPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            required
                            minLength={8}
                            value={confirmPassword}
                            onChange={(e) => {
                              setConfirmPassword(e.target.value);
                              if (errorMessage) setErrorMessage(null);
                            }}
                            onKeyDown={confirmCapsMonitor.capsLockHandlers.onKeyDown}
                            onKeyUp={confirmCapsMonitor.capsLockHandlers.onKeyUp}
                            onBlur={confirmCapsMonitor.capsLockHandlers.onBlur}
                            placeholder="Re-enter your password"
                            className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                          />
                        </div>
                        <CapsLockWarningBadge
                          visible={confirmCapsMonitor.capsLockOn}
                        />
                      </div>

                      <PasswordRequirementsChecklist
                        password={regPassword}
                        passwordContext={passwordContext}
                        showStrengthBar
                      />

                      <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 select-none">
                        <input
                          type="checkbox"
                          checked={showRegPassword}
                          onChange={(e) => setShowRegPassword(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-blue-600"
                        />
                        <span>Show password</span>
                      </label>

                      <div className="border-t border-slate-200/80 dark:border-slate-800 pt-4">
                        <label
                          htmlFor="dakbox-signup-recovery-gmail"
                          className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                        >
                          Recovery Gmail{' '}
                          <span className="text-red-600 dark:text-red-400">*</span>
                        </label>
                        <div className="relative mt-1.5">
                          <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                          <input
                            id="dakbox-signup-recovery-gmail"
                            name="recoveryGmail"
                            type="email"
                            autoComplete="email"
                            required
                            maxLength={RECOVERY_GMAIL_MAX_LENGTH}
                            disabled={submitting}
                            value={recoveryGmail}
                            onChange={(e) => {
                              setRecoveryGmail(e.target.value);
                              if (errorMessage) setErrorMessage(null);
                            }}
                            placeholder="example@gmail.com"
                            className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
                          />
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          We&apos;ll send a Firebase verification link to this Gmail address to verify ownership and enable password resets.
                        </p>
                      </div>

                      <div className="pt-2 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => {
                            setErrorMessage(null);
                            setStep(4);
                          }}
                          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                        >
                          <ArrowLeft className="h-4 w-4" />
                          <span>Back</span>
                        </button>

                        <button
                          type="submit"
                          disabled={
                            submitting ||
                            !isPasswordPolicyMet ||
                            !recoveryGmail.trim()
                          }
                          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                        >
                          {submitting ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>Creating account...</span>
                            </>
                          ) : (
                            <>
                              <span>Create Account</span>
                              <ArrowRight className="h-4 w-4" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              </>
            ) : (
              <>
                <div className="mt-6">
                  <h2
                    id="dakbox-auth-modal-title"
                    className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
                  >
                    Sign in to DakBox
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                    Enter your DakBox email and password to open your mailbox.
                  </p>
                </div>

                {isLoginLockedOut && (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-3 rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/50 p-3.5 text-sm font-medium text-amber-950 dark:text-amber-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="leading-relaxed">
                      Too many failed sign-in attempts. Please wait{' '}
                      <span className="font-mono font-bold tabular-nums">
                        {loginCooldownSeconds}s
                      </span>{' '}
                      before trying again.
                    </span>
                  </div>
                )}

                {authNotice && !isLoginLockedOut && (
                  <div
                    role="status"
                    className="mt-5 flex items-start justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/50 p-3.5 text-sm text-emerald-900 dark:text-emerald-200"
                  >
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="leading-relaxed">{authNotice}</span>
                    </div>
                    {onDismissAuthNotice && (
                      <button
                        type="button"
                        onClick={onDismissAuthNotice}
                        aria-label="Dismiss notice"
                        className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 dark:hover:text-emerald-100 shrink-0"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}

                {pendingComposeTo && !isLoginLockedOut && (
                  <div
                    role="status"
                    className="mt-5 flex items-start gap-2.5 rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/90 dark:bg-blue-950/50 p-3.5 text-sm text-blue-900 dark:text-blue-200"
                  >
                    <Mail className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span className="leading-relaxed">
                      Sign in to open a pre-filled message to{' '}
                      <span className="font-mono font-semibold">
                        {pendingComposeTo}
                      </span>
                      .
                    </span>
                  </div>
                )}

                {savedAccounts.length > 0 && (
                  <div className="mt-5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Saved accounts on this device
                      </span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500">
                        No passwords stored
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 max-h-48 overflow-y-auto pr-0.5">
                      {savedAccounts.map((acc) => {
                        const isSelected =
                          loginPreviewEmail === acc.dakboxEmail;
                        return (
                          <div
                            key={acc.dakboxEmail}
                            className={`group flex items-center gap-2 rounded-xl border transition-colors ${
                              isSelected
                                ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/45 dark:border-blue-500/70'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-white dark:hover:bg-slate-800'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={submitting || isLoginLockedOut}
                              onClick={() => {
                                setLoginUsername(
                                  normalizeUsernameInput(acc.dakboxEmail)
                                );
                                setErrorMessage(null);
                                window.requestAnimationFrame(() => {
                                  loginPasswordInputRef.current?.focus();
                                });
                              }}
                              className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left disabled:opacity-60"
                            >
                              <UserAvatar
                                displayName={acc.displayName}
                                email={acc.dakboxEmail}
                                avatarUrl={acc.avatarUrl}
                                avatarColor={acc.avatarColor}
                                avatarEmoji={acc.avatarEmoji}
                                size="sm"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {acc.displayName}
                                </p>
                                <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {acc.dakboxEmail}
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSavedAccounts(
                                  removeSavedAccount(acc.dakboxEmail)
                                );
                              }}
                              aria-label={`Remove ${acc.dakboxEmail} from saved accounts`}
                              title="Remove account from this device"
                              className="mr-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-200/80 dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-slate-100 disabled:opacity-50"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {errorMessage && !isLoginLockedOut && (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50/90 dark:bg-red-950/50 p-3.5 text-sm text-red-800 dark:text-red-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span className="leading-relaxed">{errorMessage}</span>
                  </div>
                )}

                <form
                  onSubmit={handleLoginSubmit}
                  className="mt-6 space-y-5"
                  noValidate
                >
                  <div>
                    <label
                      htmlFor="dakbox-username"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      DakBox Email
                    </label>
                    <div className="mt-1.5 flex items-stretch rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 transition-colors focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 overflow-hidden">
                      <input
                        id="dakbox-username"
                        name="username"
                        type="text"
                        autoComplete="username"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        required
                        disabled={submitting || isLoginLockedOut}
                        value={loginUsername}
                        onChange={(e) => {
                          setLoginUsername(e.target.value);
                          if (errorMessage) setErrorMessage(null);
                        }}
                        placeholder="rahim"
                        aria-describedby="dakbox-domain-suffix"
                        className="min-w-0 flex-1 min-h-[44px] bg-transparent px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none disabled:bg-slate-50 dark:disabled:bg-slate-900"
                      />
                      <span
                        id="dakbox-domain-suffix"
                        className="flex items-center border-l border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 font-mono text-sm font-medium text-slate-600 dark:text-slate-300 select-none whitespace-nowrap shrink-0"
                      >
                        {DAKBOX_DOMAIN}
                      </span>
                    </div>
                    {loginPreviewEmail ? (
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <CheckCircle2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span>Address:</span>
                        <span className="font-mono font-medium text-slate-700 dark:text-slate-200 truncate">
                          {loginPreviewEmail}
                        </span>
                      </p>
                    ) : (
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                        Enter your DakBox handle without external domains.
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="dakbox-password"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      Password
                    </label>
                    <div className="relative mt-1.5">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                      <input
                        ref={loginPasswordInputRef}
                        id="dakbox-password"
                        name="password"
                        type={showLoginPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        minLength={6}
                        disabled={submitting || isLoginLockedOut}
                        value={loginPassword}
                        onChange={(e) => {
                          setLoginPassword(e.target.value);
                          if (errorMessage) setErrorMessage(null);
                        }}
                        onKeyDown={loginCapsMonitor.capsLockHandlers.onKeyDown}
                        onKeyUp={loginCapsMonitor.capsLockHandlers.onKeyUp}
                        onBlur={loginCapsMonitor.capsLockHandlers.onBlur}
                        placeholder="Enter your password"
                        className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-11 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        aria-label={
                          showLoginPassword ? 'Hide password' : 'Show password'
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        {showLoginPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <CapsLockWarningBadge visible={loginCapsMonitor.capsLockOn} />
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMessage(null);
                          setRecoveryViewOpen(true);
                        }}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
                      >
                        Forgot Password?
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || isLoginLockedOut}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Signing in...</span>
                      </>
                    ) : isLoginLockedOut ? (
                      <span className="font-mono tabular-nums">
                        Locked — Wait {loginCooldownSeconds}s
                      </span>
                    ) : (
                      <>
                        <span>Sign In to DakBox</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>
              </>
            )}

              <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-5 text-center text-sm text-slate-600 dark:text-slate-400">
                {mode === 'register' ? (
                  <span>
                    Already have a DakBox address?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600"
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
                      className="font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      Create an account
                    </button>
                  </span>
                )}
              </div>
            </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
