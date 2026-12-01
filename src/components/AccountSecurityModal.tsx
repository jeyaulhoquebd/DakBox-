import React, { useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  reload,
  updateProfile,
  User as FirebaseUser,
  verifyBeforeUpdateEmail,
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
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { auth, db } from '../firebase.js';
import {
  BRUTE_FORCE_COOLDOWN_MS,
  BRUTE_FORCE_MAX_ATTEMPTS,
  DAKBOX_DOMAIN,
  DISPLAY_NAME_MAX_LENGTH,
  downloadRecoveryBackupFile,
  generateBackupRecoveryKey,
  hashRecoveryKey,
  hashVaultPin,
  mapFirebaseAuthError,
  normalizeRecoveryGmail,
  UserProfile,
  validateDisplayName,
  validateRecoveryGmail,
} from '../utils/dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from '../utils/firestoreErrors';

interface AccountSecurityModalProps {
  isOpen: boolean;
  firebaseUser: FirebaseUser;
  emailAddress: string;
  effectiveDisplayName: string;
  userProfile: UserProfile | null;
  userProfileLoading: boolean;
  onDisplayNameUpdated?: (newDisplayName: string) => void;
  onClose: () => void;
  onNotify: (message: string) => void;
  onFatalError: (error: Error) => void;
}

type VaultResetMethod = 'current_pin' | 'account_password';

export function AccountSecurityModal({
  isOpen,
  firebaseUser,
  emailAddress,
  effectiveDisplayName,
  userProfile,
  userProfileLoading,
  onDisplayNameUpdated,
  onClose,
  onNotify,
  onFatalError,
}: AccountSecurityModalProps) {
  // Display Name state
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSavedSuccess, setNameSavedSuccess] = useState(false);

  // Recovery Gmail (native Firebase Email Link) state
  const [recoveryGmailInput, setRecoveryGmailInput] = useState('');
  const [gmailPasswordInput, setGmailPasswordInput] = useState('');
  const [gmailNeedsReauth, setGmailNeedsReauth] = useState(false);
  const [sendingGmailLink, setSendingGmailLink] = useState(false);
  const [checkingGmailStatus, setCheckingGmailStatus] = useState(false);
  const [pendingGmailLinkTarget, setPendingGmailLinkTarget] = useState<
    string | null
  >(null);
  const [gmailResendUntil, setGmailResendUntil] = useState<number | null>(null);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [gmailNotice, setGmailNotice] = useState<string | null>(null);
  const [gmailSavedSuccess, setGmailSavedSuccess] = useState(false);

  // Backup Recovery Key state
  const [generatingKey, setGeneratingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [newPlainRecoveryKey, setNewPlainRecoveryKey] = useState<string | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState(false);
  const [downloadedBackup, setDownloadedBackup] = useState(false);

  // Secret Vault PIN Reset state
  const [vaultResetOpen, setVaultResetOpen] = useState(false);
  const [vaultResetMethod, setVaultResetMethod] =
    useState<VaultResetMethod>('current_pin');
  const [vaultVerifiedToReset, setVaultVerifiedToReset] = useState(false);
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [verifyingCurrentPin, setVerifyingCurrentPin] = useState(false);
  const [currentPinAttempts, setCurrentPinAttempts] = useState(0);
  const [currentPinLockoutUntil, setCurrentPinLockoutUntil] = useState<
    number | null
  >(null);

  const [vaultPasswordInput, setVaultPasswordInput] = useState('');
  const [verifyingVaultPassword, setVerifyingVaultPassword] = useState(false);

  const [newVaultPin, setNewVaultPin] = useState('');
  const [confirmVaultPin, setConfirmVaultPin] = useState('');
  const [savingVaultPin, setSavingVaultPin] = useState(false);
  const [vaultResetError, setVaultResetError] = useState<string | null>(null);
  const [vaultResetNotice, setVaultResetNotice] = useState<string | null>(null);
  const [vaultResetSuccess, setVaultResetSuccess] = useState(false);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const isLegacyAuthUser = Boolean(
    firebaseUser.email &&
      firebaseUser.email.toLowerCase().endsWith(DAKBOX_DOMAIN)
  );
  const initialRecoveryGmail =
    userProfile?.recoveryGmail ||
    (!isLegacyAuthUser && firebaseUser.email
      ? firebaseUser.email.toLowerCase()
      : '');

  useEffect(() => {
    if (!isOpen) return;
    setDisplayNameInput(effectiveDisplayName);
    setNameError(null);
    setNameSavedSuccess(false);

    setRecoveryGmailInput(initialRecoveryGmail);
    setGmailPasswordInput('');
    setGmailNeedsReauth(false);
    setPendingGmailLinkTarget(
      userProfile?.recoveryGmail && !userProfile?.recoveryGmailVerified
        ? userProfile.recoveryGmail
        : null
    );
    setGmailError(null);
    setGmailNotice(null);
    setGmailSavedSuccess(false);

    setKeyError(null);
    setNewPlainRecoveryKey(null);
    setCopiedKey(false);
    setDownloadedBackup(false);

    setVaultResetOpen(false);
    setVaultResetMethod('current_pin');
    setVaultVerifiedToReset(false);
    setCurrentPinInput('');
    setCurrentPinAttempts(0);
    setCurrentPinLockoutUntil(null);
    setVaultPasswordInput('');
    setNewVaultPin('');
    setConfirmVaultPin('');
    setVaultResetError(null);
    setVaultResetNotice(null);
    setVaultResetSuccess(false);
  }, [
    isOpen,
    effectiveDisplayName,
    initialRecoveryGmail,
    userProfile?.recoveryGmail,
    userProfile?.recoveryGmailVerified,
  ]);

  useEffect(() => {
    if (!isOpen || (!gmailResendUntil && !currentPinLockoutUntil)) {
      return;
    }
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (gmailResendUntil && current >= gmailResendUntil) {
        setGmailResendUntil(null);
      }
      if (currentPinLockoutUntil && current >= currentPinLockoutUntil) {
        setCurrentPinLockoutUntil(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, gmailResendUntil, currentPinLockoutUntil]);

  const isBusy =
    savingName ||
    sendingGmailLink ||
    checkingGmailStatus ||
    generatingKey ||
    savingVaultPin ||
    verifyingCurrentPin ||
    verifyingVaultPassword;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isBusy, onClose]);

  if (!isOpen) return null;

  const savedGmail = initialRecoveryGmail;
  const isSavedGmailVerified = Boolean(
    (userProfile?.recoveryGmailVerified && savedGmail) ||
      (!isLegacyAuthUser &&
        firebaseUser.emailVerified &&
        firebaseUser.email &&
        (!savedGmail ||
          firebaseUser.email.toLowerCase() === savedGmail.toLowerCase()))
  );
  const normalizedInputGmail = normalizeRecoveryGmail(recoveryGmailInput);
  const isGmailUnchangedAndVerified = Boolean(
    isSavedGmailVerified &&
      savedGmail &&
      normalizedInputGmail === savedGmail.toLowerCase()
  );
  const hasExistingRecoveryKey = Boolean(userProfile?.recoveryKeyHash);
  const hasVaultPin = Boolean(
    userProfile?.vaultPinHash || userProfile?.vaultPin
  );

  // Account Security Score calculation (+40% Verified Gmail, +30% Recovery Key, +30% Vault PIN)
  const scoreGmail = isSavedGmailVerified ? 40 : 0;
  const scoreKey = hasExistingRecoveryKey ? 30 : 0;
  const scoreVault = hasVaultPin ? 30 : 0;
  const securityScore = scoreGmail + scoreKey + scoreVault;

  const securityStatusLabel =
    securityScore === 100
      ? 'Maximum Protection'
      : securityScore >= 70
        ? 'Strong — Finish Remaining Setup'
        : 'Needs Setup';

  const isGmailResendCooling = Boolean(
    gmailResendUntil && nowMs < gmailResendUntil
  );
  const gmailResendSeconds = gmailResendUntil
    ? Math.max(0, Math.ceil((gmailResendUntil - nowMs) / 1000))
    : 0;

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setNameError(null);
    setNameSavedSuccess(false);

    const validationErr = validateDisplayName(displayNameInput);
    if (validationErr) {
      setNameError(validationErr);
      return;
    }
    const cleanName = displayNameInput.trim().slice(0, DISPLAY_NAME_MAX_LENGTH);
    if (cleanName === effectiveDisplayName) {
      setNameSavedSuccess(true);
      return;
    }

    setSavingName(true);
    const dirRef = doc(db, 'user_directory', emailAddress);
    const userRef = doc(db, 'users', firebaseUser.uid);

    try {
      await updateProfile(firebaseUser, { displayName: cleanName });

      const [dirSnap, userSnap] = await Promise.all([
        getDoc(dirRef),
        getDoc(userRef),
      ]);

      const batch = writeBatch(db);
      if (dirSnap.exists()) {
        batch.update(dirRef, { displayName: cleanName });
      } else {
        const externalAuthEmail =
          !isLegacyAuthUser && firebaseUser.email
            ? firebaseUser.email.toLowerCase()
            : undefined;
        batch.set(dirRef, {
          uid: firebaseUser.uid,
          email: emailAddress,
          displayName: cleanName,
          ...(externalAuthEmail ? { authEmail: externalAuthEmail } : {}),
          createdAt: serverTimestamp(),
        });
      }

      if (userSnap.exists()) {
        batch.update(userRef, {
          displayName: cleanName,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(userRef, {
          uid: firebaseUser.uid,
          dakboxEmail: emailAddress,
          displayName: cleanName,
          ...(savedGmail
            ? {
                recoveryGmail: savedGmail,
                recoveryGmailVerified: isSavedGmailVerified,
              }
            : {}),
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setDisplayNameInput(cleanName);
      setNameSavedSuccess(true);
      onDisplayNameUpdated?.(cleanName);
      onNotify('Display name updated.');
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(
            error,
            OperationType.WRITE,
            `user_directory/${emailAddress}`
          );
        } catch (wrapped) {
          onFatalError(wrapped as Error);
          return;
        }
      }
      setNameError('Could not update your display name. Please try again.');
    } finally {
      setSavingName(false);
    }
  };

  const handleSendRecoveryGmailLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy || isGmailResendCooling) return;
    setGmailError(null);
    setGmailNotice(null);
    setGmailSavedSuccess(false);

    const validationErr = validateRecoveryGmail(recoveryGmailInput);
    if (validationErr) {
      setGmailError(validationErr);
      return;
    }
    const cleanGmail = normalizeRecoveryGmail(recoveryGmailInput);

    if (isGmailUnchangedAndVerified) {
      setGmailSavedSuccess(true);
      return;
    }

    setSendingGmailLink(true);
    try {
      if (gmailNeedsReauth) {
        if (!gmailPasswordInput || !firebaseUser.email) {
          setGmailError('Please enter your current password to continue.');
          setSendingGmailLink(false);
          return;
        }
        const credential = EmailAuthProvider.credential(
          firebaseUser.email,
          gmailPasswordInput
        );
        await reauthenticateWithCredential(firebaseUser, credential);
        setGmailNeedsReauth(false);
        setGmailPasswordInput('');
      }

      await verifyBeforeUpdateEmail(firebaseUser, cleanGmail);

      const batch = writeBatch(db);
      if (emailAddress && emailAddress.endsWith(DAKBOX_DOMAIN)) {
        const dirRef = doc(db, 'user_directory', emailAddress);
        const dirSnap = await getDoc(dirRef);
        if (dirSnap.exists()) {
          batch.update(dirRef, { pendingAuthEmail: cleanGmail });
        }
      }

      const userRef = doc(db, 'users', firebaseUser.uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        batch.update(userRef, {
          recoveryGmail: cleanGmail,
          recoveryGmailVerified: false,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(userRef, {
          uid: firebaseUser.uid,
          dakboxEmail: emailAddress,
          displayName: (effectiveDisplayName || emailAddress)
            .trim()
            .slice(0, DISPLAY_NAME_MAX_LENGTH),
          recoveryGmail: cleanGmail,
          recoveryGmailVerified: false,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();

      setPendingGmailLinkTarget(cleanGmail);
      setGmailResendUntil(Date.now() + 60 * 1000);
      setGmailNotice(
        `Firebase sent a verification link to ${cleanGmail}. Click the link in your Gmail inbox (or Spam folder), then click "I've Clicked the Link — Check Status".`
      );
      onNotify(`Verification link sent to ${cleanGmail}.`);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/requires-recent-login') {
        setGmailNeedsReauth(true);
        setGmailError(
          'For your security, enter your current password below to send the verification link.'
        );
      } else if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setGmailError('Incorrect password. Please try again.');
      } else if (isPermissionError(error)) {
        try {
          handleFirestoreError(
            error,
            OperationType.WRITE,
            `users/${firebaseUser.uid}`
          );
        } catch (wrapped) {
          onFatalError(wrapped as Error);
          return;
        }
      } else {
        setGmailError(mapFirebaseAuthError(error, 'register'));
      }
    } finally {
      setSendingGmailLink(false);
    }
  };

  const handleCheckRecoveryGmailVerification = async () => {
    if (isBusy) return;
    setGmailError(null);
    setGmailNotice(null);
    setGmailSavedSuccess(false);
    setCheckingGmailStatus(true);

    const targetGmail = (
      pendingGmailLinkTarget ||
      normalizedInputGmail ||
      savedGmail ||
      ''
    ).toLowerCase();

    try {
      await reload(firebaseUser);
      const refreshed = auth.currentUser;
      const refreshedEmail = (refreshed?.email || '').toLowerCase();

      if (
        !refreshed?.emailVerified ||
        !refreshedEmail ||
        refreshedEmail.endsWith(DAKBOX_DOMAIN) ||
        (targetGmail && refreshedEmail !== targetGmail)
      ) {
        setGmailError(
          `Your Recovery Gmail (${targetGmail || refreshedEmail || 'linked Gmail'}) is not verified yet. Open the Firebase verification link in your Gmail inbox (or sign back in with your DakBox email and password after clicking it).`
        );
        return;
      }

      const batch = writeBatch(db);
      if (emailAddress && emailAddress.endsWith(DAKBOX_DOMAIN)) {
        const dirRef = doc(db, 'user_directory', emailAddress);
        const dirSnap = await getDoc(dirRef);
        if (dirSnap.exists()) {
          batch.update(dirRef, {
            authEmail: refreshedEmail,
            pendingAuthEmail: deleteField(),
          });
        }
      }

      const userRef = doc(db, 'users', firebaseUser.uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        batch.update(userRef, {
          recoveryGmail: refreshedEmail,
          recoveryGmailVerified: true,
          recoveryGmailVerifiedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(userRef, {
          uid: firebaseUser.uid,
          dakboxEmail: emailAddress,
          displayName: (effectiveDisplayName || emailAddress)
            .trim()
            .slice(0, DISPLAY_NAME_MAX_LENGTH),
          recoveryGmail: refreshedEmail,
          recoveryGmailVerified: true,
          recoveryGmailVerifiedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();

      setPendingGmailLinkTarget(null);
      setRecoveryGmailInput(refreshedEmail);
      setGmailSavedSuccess(true);
      onNotify('Recovery Gmail verified and updated.');
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/user-token-expired') {
        setGmailError(
          'Your email update succeeded and requires signing in again. Sign out and log back in with your DakBox email and password.'
        );
      } else if (isPermissionError(error)) {
        try {
          handleFirestoreError(
            error,
            OperationType.WRITE,
            `users/${firebaseUser.uid}`
          );
        } catch (wrapped) {
          onFatalError(wrapped as Error);
          return;
        }
      } else {
        setGmailError(
          'Could not check verification status right now. Please try again.'
        );
      }
    } finally {
      setCheckingGmailStatus(false);
    }
  };

  const handleGenerateNewRecoveryKey = async () => {
    if (isBusy) return;

    setKeyError(null);
    setCopiedKey(false);
    setDownloadedBackup(false);
    setGeneratingKey(true);

    const userDocPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);
    let isUpdateOp = true;

    try {
      const plainKey = generateBackupRecoveryKey();
      const recoveryKeyHash = await hashRecoveryKey(plainKey);

      const userSnap = await getDoc(userRef);
      isUpdateOp = userSnap.exists();
      if (isUpdateOp) {
        await updateDoc(userRef, {
          recoveryKeyHash,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(userRef, {
          uid: firebaseUser.uid,
          dakboxEmail: emailAddress,
          displayName: (effectiveDisplayName || emailAddress)
            .trim()
            .slice(0, DISPLAY_NAME_MAX_LENGTH),
          recoveryKeyHash,
          createdAt: serverTimestamp(),
        });
      }

      setNewPlainRecoveryKey(plainKey);
      onNotify('New Backup Recovery Key generated.');
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(
            error,
            isUpdateOp ? OperationType.UPDATE : OperationType.CREATE,
            userDocPath
          );
        } catch (wrapped) {
          onFatalError(wrapped as Error);
          return;
        }
      }
      setKeyError(
        'Could not generate a new Recovery Key right now. Please try again.'
      );
    } finally {
      setGeneratingKey(false);
    }
  };

  const handleCopyKey = async () => {
    if (!newPlainRecoveryKey) return;
    try {
      await navigator.clipboard.writeText(newPlainRecoveryKey);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      onNotify(`Recovery Key: ${newPlainRecoveryKey}`);
    }
  };

  const handleDownloadKey = () => {
    if (!newPlainRecoveryKey) return;
    downloadRecoveryBackupFile(
      emailAddress,
      newPlainRecoveryKey,
      savedGmail || normalizedInputGmail || undefined
    );
    setDownloadedBackup(true);
  };

  // Secret Vault PIN Reset handlers
  const isCurrentPinLockedOut = Boolean(
    currentPinLockoutUntil && nowMs < currentPinLockoutUntil
  );
  const currentPinLockoutSeconds = currentPinLockoutUntil
    ? Math.max(0, Math.ceil((currentPinLockoutUntil - nowMs) / 1000))
    : 0;

  const handleOpenVaultReset = () => {
    setVaultResetOpen(true);
    setVaultResetError(null);
    setVaultResetNotice(null);
    setVaultResetSuccess(false);
    setCurrentPinInput('');
    setVaultPasswordInput('');
    setNewVaultPin('');
    setConfirmVaultPin('');
    if (!hasVaultPin) {
      setVaultVerifiedToReset(true);
    } else {
      setVaultVerifiedToReset(false);
      setVaultResetMethod('current_pin');
    }
  };

  const handleVerifyCurrentVaultPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy || isCurrentPinLockedOut) return;
    setVaultResetError(null);

    const cleanPin = currentPinInput.trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      setVaultResetError('Enter your current 4-digit Vault PIN.');
      return;
    }

    setVerifyingCurrentPin(true);
    try {
      const hashed = await hashVaultPin(firebaseUser.uid, cleanPin);
      const storedHash = userProfile?.vaultPinHash || '';
      const legacyPin = userProfile?.vaultPin || '';

      let isMatch = false;
      if (storedHash) {
        isMatch = hashed === storedHash;
      } else if (legacyPin) {
        isMatch = hashed === legacyPin || cleanPin === legacyPin;
      }

      if (!isMatch) {
        const nextAttempts = currentPinAttempts + 1;
        setCurrentPinInput('');
        if (nextAttempts >= BRUTE_FORCE_MAX_ATTEMPTS) {
          setCurrentPinAttempts(0);
          setCurrentPinLockoutUntil(Date.now() + BRUTE_FORCE_COOLDOWN_MS);
          setNowMs(Date.now());
          setVaultResetError(
            'Too many wrong PIN attempts (5/5). Locked for 60s before trying again.'
          );
        } else {
          setCurrentPinAttempts(nextAttempts);
          const remaining = BRUTE_FORCE_MAX_ATTEMPTS - nextAttempts;
          setVaultResetError(
            `Incorrect current PIN. ${remaining} ${
              remaining === 1 ? 'attempt' : 'attempts'
            } remaining.`
          );
        }
        return;
      }

      setCurrentPinAttempts(0);
      setCurrentPinLockoutUntil(null);
      setCurrentPinInput('');
      setVaultVerifiedToReset(true);
      setVaultResetNotice(
        'Current Vault PIN verified. Choose your new 4-digit PIN.'
      );
    } finally {
      setVerifyingCurrentPin(false);
    }
  };

  const handleVerifyAccountPasswordForVaultReset = async (
    e: React.FormEvent
  ) => {
    e.preventDefault();
    if (isBusy) return;
    setVaultResetError(null);

    if (!vaultPasswordInput) {
      setVaultResetError('Enter your DakBox account password.');
      return;
    }
    if (!firebaseUser.email) {
      setVaultResetError('Unable to verify password for this session.');
      return;
    }

    setVerifyingVaultPassword(true);
    try {
      const credential = EmailAuthProvider.credential(
        firebaseUser.email,
        vaultPasswordInput
      );
      await reauthenticateWithCredential(firebaseUser, credential);
      setVaultPasswordInput('');
      setVaultVerifiedToReset(true);
      setVaultResetNotice(
        'Account password verified. Choose your new 4-digit Secret Vault PIN.'
      );
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (
        code === 'auth/wrong-password' ||
        code === 'auth/invalid-credential'
      ) {
        setVaultResetError('Incorrect account password. Please try again.');
      } else {
        setVaultResetError(mapFirebaseAuthError(error, 'login'));
      }
    } finally {
      setVerifyingVaultPassword(false);
    }
  };

  const handleSaveNewVaultPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy || !vaultVerifiedToReset) return;
    setVaultResetError(null);

    const cleanNew = newVaultPin.trim();
    if (!/^\d{4}$/.test(cleanNew)) {
      setVaultResetError('Enter a valid 4-digit numeric PIN (0000–9999).');
      return;
    }
    if (cleanNew !== confirmVaultPin.trim()) {
      setVaultResetError('New PINs do not match. Please confirm.');
      return;
    }

    setSavingVaultPin(true);
    const userDocPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);
    let isUpdateOp = true;

    try {
      const hashed = await hashVaultPin(firebaseUser.uid, cleanNew);
      const userSnap = await getDoc(userRef);
      isUpdateOp = userSnap.exists();
      if (isUpdateOp) {
        await updateDoc(userRef, {
          vaultPinHash: hashed,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(userRef, {
          uid: firebaseUser.uid,
          dakboxEmail: emailAddress,
          displayName: (effectiveDisplayName || emailAddress)
            .trim()
            .slice(0, DISPLAY_NAME_MAX_LENGTH),
          vaultPinHash: hashed,
          createdAt: serverTimestamp(),
        });
      }

      setVaultResetOpen(false);
      setVaultVerifiedToReset(false);
      setNewVaultPin('');
      setConfirmVaultPin('');
      setVaultResetNotice(null);
      setVaultResetSuccess(true);
      onNotify(
        hasVaultPin
          ? 'Secret Vault PIN reset successfully.'
          : 'Secret Vault PIN enabled.'
      );
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(
            error,
            isUpdateOp ? OperationType.UPDATE : OperationType.CREATE,
            userDocPath
          );
        } catch (wrapped) {
          onFatalError(wrapped as Error);
          return;
        }
      }
      setVaultResetError('Could not save your new Vault PIN. Please try again.');
    } finally {
      setSavingVaultPin(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 p-0 sm:p-6 backdrop-blur-[2px] animate-dakbox-fade"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-security-modal-title"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!isBusy) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 flex w-full max-w-xl flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl max-h-[92dvh] overflow-hidden animate-dakbox-modal">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 border border-blue-200/80 dark:border-blue-800/70">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="account-security-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                Security Center
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                {effectiveDisplayName} · {emailAddress}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Close Security Center"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-6">
          {userProfileLoading ? (
            <div className="flex items-center gap-2.5 py-6 text-sm text-slate-600 dark:text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
              <span>Loading Security Center...</span>
            </div>
          ) : (
            <>
              {/* Account Security Score Progress Bar */}
              <section
                aria-label="Account Security Score"
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-950/60 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Account Security Score
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {securityStatusLabel}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-mono text-xl font-bold tabular-nums ${
                        securityScore === 100
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : securityScore >= 70
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {securityScore}%
                    </span>
                  </div>
                </div>

                <div
                  role="progressbar"
                  aria-valuenow={securityScore}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Account Security Score percentage"
                  className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      securityScore === 100
                        ? 'bg-emerald-500'
                        : securityScore >= 70
                          ? 'bg-blue-600'
                          : 'bg-amber-500'
                    }`}
                    style={{ width: `${securityScore}%` }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs">
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    {isSavedGmailVerified ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    )}
                    <span className="truncate">
                      <span className="font-mono font-semibold tabular-nums">
                        +40%
                      </span>{' '}
                      Recovery Gmail
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    {hasExistingRecoveryKey ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    )}
                    <span className="truncate">
                      <span className="font-mono font-semibold tabular-nums">
                        +30%
                      </span>{' '}
                      Recovery Key
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    {hasVaultPin ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    )}
                    <span className="truncate">
                      <span className="font-mono font-semibold tabular-nums">
                        +30%
                      </span>{' '}
                      Secret Vault PIN
                    </span>
                  </div>
                </div>
              </section>

              {/* Display Name Section */}
              <section className="space-y-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Display Name
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Shown alongside your{' '}
                    <span className="font-mono">{emailAddress}</span> address when sending mail.
                  </p>
                </div>

                {nameError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span>{nameError}</span>
                  </div>
                )}

                {nameSavedSuccess && !nameError && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>Display name updated across your DakBox profile.</span>
                  </div>
                )}

                <form
                  onSubmit={handleSaveDisplayName}
                  className="flex flex-col sm:flex-row items-stretch gap-2"
                  noValidate
                >
                  <div className="relative flex-1 min-w-0">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                    <input
                      id="security-center-display-name"
                      type="text"
                      maxLength={DISPLAY_NAME_MAX_LENGTH}
                      disabled={isBusy}
                      value={displayNameInput}
                      onChange={(e) => {
                        setDisplayNameInput(e.target.value);
                        if (nameError) setNameError(null);
                        if (nameSavedSuccess) setNameSavedSuccess(false);
                      }}
                      placeholder="Your display name"
                      aria-label="Display Name"
                      className="block w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={
                      isBusy ||
                      !displayNameInput.trim() ||
                      displayNameInput.trim() === effectiveDisplayName
                    }
                    className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap shrink-0"
                  >
                    {savingName ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Save Name</span>
                      </>
                    )}
                  </button>
                </form>
              </section>

              <div className="border-t border-slate-200/80 dark:border-slate-800" />

              {/* Recovery Gmail Section (Native Firebase Email Link) */}
              <section className="space-y-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Recovery Gmail
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Used for Firebase email verification and password reset links. Changing it sends a Firebase verification link to your new Gmail.
                  </p>
                </div>

                {gmailError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span>{gmailError}</span>
                  </div>
                )}

                {gmailNotice && !gmailError && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/50 px-3.5 py-2.5 text-xs text-blue-900 dark:text-blue-200 leading-relaxed"
                  >
                    <Mail className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span>{gmailNotice}</span>
                  </div>
                )}

                {gmailSavedSuccess && !gmailError && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>Verified Recovery Gmail saved to your private profile.</span>
                  </div>
                )}

                <form
                  onSubmit={handleSendRecoveryGmailLink}
                  className="space-y-3"
                  noValidate
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="security-modal-recovery-gmail"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Recovery Gmail Address
                      </label>
                      {isGmailUnchangedAndVerified && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Verified</span>
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-col sm:flex-row items-stretch gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                        <input
                          id="security-modal-recovery-gmail"
                          type="email"
                          autoComplete="email"
                          disabled={isBusy}
                          value={recoveryGmailInput}
                          onChange={(e) => {
                            setRecoveryGmailInput(e.target.value);
                            if (gmailError) setGmailError(null);
                            if (gmailNotice) setGmailNotice(null);
                            if (gmailSavedSuccess) setGmailSavedSuccess(false);
                          }}
                          placeholder="yourname@gmail.com"
                          className="block w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={
                          isBusy ||
                          isGmailResendCooling ||
                          isGmailUnchangedAndVerified ||
                          !recoveryGmailInput.trim()
                        }
                        className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap shrink-0"
                      >
                        {sendingGmailLink ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Sending Link...</span>
                          </>
                        ) : isGmailResendCooling ? (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="h-3.5 w-3.5" />
                            <span>Resend ({gmailResendSeconds}s)</span>
                          </span>
                        ) : (
                          <>
                            <Send className="h-3.5 w-3.5" />
                            <span>Send Verification Link</span>
                          </>
                        )}
                      </button>
                    </div>

                    <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {savedGmail
                        ? `Current saved Gmail: ${savedGmail}${
                            isSavedGmailVerified
                              ? ' (Verified via Firebase link)'
                              : ' (Pending verification)'
                          }`
                        : 'Stored privately in your user record and linked to Firebase Authentication.'}
                    </p>
                  </div>

                  {gmailNeedsReauth && (
                    <div>
                      <label
                        htmlFor="security-modal-gmail-reauth-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Current Account Password (Required to Change Recovery Gmail)
                      </label>
                      <div className="relative mt-1.5">
                        <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                        <input
                          id="security-modal-gmail-reauth-password"
                          type="password"
                          autoComplete="current-password"
                          disabled={isBusy}
                          value={gmailPasswordInput}
                          onChange={(e) => {
                            setGmailPasswordInput(e.target.value);
                            if (gmailError) setGmailError(null);
                          }}
                          placeholder="Enter current password"
                          className="block w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                        />
                      </div>
                    </div>
                  )}

                  {(pendingGmailLinkTarget ||
                    (savedGmail && !isSavedGmailVerified)) && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-3.5 py-2.5">
                      <span className="text-xs text-slate-600 dark:text-slate-300">
                        Clicked the link in{' '}
                        <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                          {pendingGmailLinkTarget || savedGmail}
                        </span>
                        ?
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCheckRecoveryGmailVerification()}
                        className="min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap shrink-0"
                      >
                        {checkingGmailStatus ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Checking...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>I've Clicked the Link — Check Status</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </form>
              </section>

              <div className="border-t border-slate-200/80 dark:border-slate-800" />

              {/* Backup Recovery Key Section */}
              <section className="space-y-3.5">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Backup Recovery Key
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    DakBox stores only a SHA-256 hash of your 16-character key. Regenerate a new key anytime to replace your old one.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-2.5 text-xs">
                  <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200 font-medium">
                    <KeyRound className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>
                      {hasExistingRecoveryKey
                        ? 'Recovery Key hash active (SHA-256)'
                        : 'No Recovery Key generated yet'}
                    </span>
                  </span>
                  {hasExistingRecoveryKey && (
                    <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                      Protected
                    </span>
                  )}
                </div>

                {keyError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span>{keyError}</span>
                  </div>
                )}

                {newPlainRecoveryKey && (
                  <div className="space-y-3 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/50 dark:bg-blue-950/40 p-4">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        Your New Backup Recovery Key
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        Shown once — save it now
                      </span>
                    </div>

                    <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-3 text-center">
                      <code className="font-mono text-base sm:text-lg font-bold tracking-wider text-slate-900 dark:text-slate-100 select-all">
                        {newPlainRecoveryKey}
                      </code>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyKey()}
                        className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
                      >
                        {copiedKey ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span className="text-emerald-700 dark:text-emerald-300">
                              Copied Key
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy Key</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadKey}
                        className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
                      >
                        {downloadedBackup ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span className="text-emerald-700 dark:text-emerald-300">
                              Downloaded (.txt)
                            </span>
                          </>
                        ) : (
                          <>
                            <Download className="h-3.5 w-3.5" />
                            <span>Download Backup (.txt)</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleGenerateNewRecoveryKey()}
                    className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-2xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
                  >
                    {generatingKey ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                        <span>Generating key...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        <span>
                          {hasExistingRecoveryKey
                            ? 'Regenerate Backup Recovery Key'
                            : 'Generate Backup Recovery Key'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </section>

              <div className="border-t border-slate-200/80 dark:border-slate-800" />

              {/* Secret Vault PIN Reset Section */}
              <section className="space-y-3.5">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Secret Vault PIN
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Protect private Vault emails with a 4-digit PIN. Reset anytime by verifying your current PIN or your DakBox account password.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-2.5 text-xs">
                  <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200 font-medium">
                    <Lock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>
                      {hasVaultPin
                        ? '4-digit Secret Vault PIN active (SHA-256)'
                        : 'No Secret Vault PIN set yet'}
                    </span>
                  </span>
                  {hasVaultPin && (
                    <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                      Active
                    </span>
                  )}
                </div>

                {vaultResetSuccess && !vaultResetOpen && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>Secret Vault PIN updated and secured with SHA-256.</span>
                  </div>
                )}

                {!vaultResetOpen ? (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleOpenVaultReset}
                      className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-2xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
                    >
                      <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        {hasVaultPin
                          ? 'Reset Secret Vault PIN'
                          : 'Set Secret Vault PIN'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {hasVaultPin
                          ? 'Reset Secret Vault PIN'
                          : 'Create 4-Digit Secret Vault PIN'}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setVaultResetOpen(false);
                          setVaultResetError(null);
                          setVaultResetNotice(null);
                        }}
                        className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        Cancel
                      </button>
                    </div>

                    {vaultResetError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                        <span>{vaultResetError}</span>
                      </div>
                    )}

                    {vaultResetNotice && !vaultResetError && (
                      <div
                        role="status"
                        className="flex items-start gap-2 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/50 px-3.5 py-2.5 text-xs text-blue-900 dark:text-blue-200"
                      >
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                        <span>{vaultResetNotice}</span>
                      </div>
                    )}

                    {!vaultVerifiedToReset && hasVaultPin ? (
                      <div className="space-y-4">
                        <div
                          role="tablist"
                          aria-label="Choose verification method for Vault PIN reset"
                          className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 p-1"
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={vaultResetMethod === 'current_pin'}
                            onClick={() => {
                              setVaultResetMethod('current_pin');
                              setVaultResetError(null);
                              setVaultResetNotice(null);
                            }}
                            className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                              vaultResetMethod === 'current_pin'
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            Current PIN
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={
                              vaultResetMethod === 'account_password'
                            }
                            onClick={() => {
                              setVaultResetMethod('account_password');
                              setVaultResetError(null);
                              setVaultResetNotice(null);
                            }}
                            className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                              vaultResetMethod === 'account_password'
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            Account Password
                          </button>
                        </div>

                        {vaultResetMethod === 'current_pin' ? (
                          <form
                            onSubmit={handleVerifyCurrentVaultPin}
                            className="space-y-3"
                            noValidate
                          >
                            <div>
                              <label
                                htmlFor="security-current-vault-pin"
                                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                              >
                                Current 4-Digit Vault PIN
                              </label>
                              <input
                                id="security-current-vault-pin"
                                type="password"
                                inputMode="numeric"
                                maxLength={4}
                                disabled={isBusy || isCurrentPinLockedOut}
                                value={currentPinInput}
                                onChange={(e) => {
                                  setCurrentPinInput(
                                    e.target.value.replace(/\D/g, '').slice(0, 4)
                                  );
                                  if (vaultResetError) setVaultResetError(null);
                                }}
                                placeholder="••••"
                                className="mt-1.5 block w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-center font-mono text-base tracking-[0.5em] text-slate-900 dark:text-slate-100 placeholder:tracking-normal focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:opacity-60"
                              />
                            </div>
                            <div className="flex justify-end">
                              <button
                                type="submit"
                                disabled={
                                  isBusy ||
                                  isCurrentPinLockedOut ||
                                  currentPinInput.length !== 4
                                }
                                className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {verifyingCurrentPin ? (
                                  <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    <span>Verifying...</span>
                                  </>
                                ) : isCurrentPinLockedOut ? (
                                  <span className="font-mono tabular-nums">
                                    Wait {currentPinLockoutSeconds}s
                                  </span>
                                ) : (
                                  <span>Verify Current PIN</span>
                                )}
                              </button>
                            </div>
                          </form>
                        ) : (
                          <form
                            onSubmit={handleVerifyAccountPasswordForVaultReset}
                            className="space-y-3"
                            noValidate
                          >
                            <div>
                              <label
                                htmlFor="security-vault-account-password"
                                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                              >
                                DakBox Account Password
                              </label>
                              <div className="relative mt-1.5">
                                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                                <input
                                  id="security-vault-account-password"
                                  type="password"
                                  autoComplete="current-password"
                                  disabled={isBusy}
                                  value={vaultPasswordInput}
                                  onChange={(e) => {
                                    setVaultPasswordInput(e.target.value);
                                    if (vaultResetError) setVaultResetError(null);
                                  }}
                                  placeholder="Enter your account password"
                                  className="block w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:opacity-60"
                                />
                              </div>
                            </div>
                            <div className="flex justify-end">
                              <button
                                type="submit"
                                disabled={isBusy || !vaultPasswordInput}
                                className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {verifyingVaultPassword ? (
                                  <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    <span>Verifying...</span>
                                  </>
                                ) : (
                                  <span>Verify Password</span>
                                )}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    ) : (
                      <form
                        onSubmit={handleSaveNewVaultPin}
                        className="space-y-3"
                        noValidate
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="security-new-vault-pin"
                              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                            >
                              New 4-Digit PIN
                            </label>
                            <input
                              id="security-new-vault-pin"
                              type="password"
                              inputMode="numeric"
                              maxLength={4}
                              disabled={savingVaultPin}
                              value={newVaultPin}
                              onChange={(e) => {
                                setNewVaultPin(
                                  e.target.value.replace(/\D/g, '').slice(0, 4)
                                );
                                if (vaultResetError) setVaultResetError(null);
                              }}
                              placeholder="••••"
                              className="mt-1.5 block w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-center font-mono text-base tracking-[0.5em] text-slate-900 dark:text-slate-100 placeholder:tracking-normal focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="security-confirm-vault-pin"
                              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                            >
                              Confirm 4-Digit PIN
                            </label>
                            <input
                              id="security-confirm-vault-pin"
                              type="password"
                              inputMode="numeric"
                              maxLength={4}
                              disabled={savingVaultPin}
                              value={confirmVaultPin}
                              onChange={(e) => {
                                setConfirmVaultPin(
                                  e.target.value.replace(/\D/g, '').slice(0, 4)
                                );
                                if (vaultResetError) setVaultResetError(null);
                              }}
                              placeholder="••••"
                              className="mt-1.5 block w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-center font-mono text-base tracking-[0.5em] text-slate-900 dark:text-slate-100 placeholder:tracking-normal focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={
                              savingVaultPin ||
                              newVaultPin.length !== 4 ||
                              confirmVaultPin.length !== 4
                            }
                            className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {savingVaultPin ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Saving PIN...</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Save New Vault PIN</span>
                              </>
                            )}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
