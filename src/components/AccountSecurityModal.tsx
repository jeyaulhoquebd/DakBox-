import React, { useEffect, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { db } from '../firebase.js';
import {
  DISPLAY_NAME_MAX_LENGTH,
  downloadRecoveryBackupFile,
  generateBackupRecoveryKey,
  hashRecoveryKey,
  normalizeRecoveryGmail,
  UserProfile,
} from '../utils/dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from '../utils/firestoreErrors';
import { RecoveryGmailOtpVerifier } from './RecoveryGmailOtpVerifier';

interface AccountSecurityModalProps {
  isOpen: boolean;
  firebaseUser: FirebaseUser;
  emailAddress: string;
  effectiveDisplayName: string;
  userProfile: UserProfile | null;
  userProfileLoading: boolean;
  onClose: () => void;
  onNotify: (message: string) => void;
  onFatalError: (error: Error) => void;
}

export function AccountSecurityModal({
  isOpen,
  firebaseUser,
  emailAddress,
  effectiveDisplayName,
  userProfile,
  userProfileLoading,
  onClose,
  onNotify,
  onFatalError,
}: AccountSecurityModalProps) {
  const [recoveryGmailInput, setRecoveryGmailInput] = useState('');
  const [savingGmail, setSavingGmail] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [gmailSavedSuccess, setGmailSavedSuccess] = useState(false);

  const [generatingKey, setGeneratingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [newPlainRecoveryKey, setNewPlainRecoveryKey] = useState<string | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState(false);
  const [downloadedBackup, setDownloadedBackup] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setRecoveryGmailInput(userProfile?.recoveryGmail ?? '');
    setGmailError(null);
    setGmailSavedSuccess(false);
    setKeyError(null);
    setNewPlainRecoveryKey(null);
    setCopiedKey(false);
    setDownloadedBackup(false);
  }, [isOpen, userProfile?.recoveryGmail]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingGmail && !generatingKey) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, savingGmail, generatingKey, onClose]);

  if (!isOpen) return null;

  const isBusy = savingGmail || generatingKey;
  const savedGmail = userProfile?.recoveryGmail ?? '';
  const isSavedGmailVerified = Boolean(userProfile?.recoveryGmailVerified);
  const normalizedInputGmail = normalizeRecoveryGmail(recoveryGmailInput);
  const verifiedProp =
    savedGmail && isSavedGmailVerified && normalizedInputGmail === savedGmail
      ? savedGmail
      : null;
  const hasExistingRecoveryKey = Boolean(userProfile?.recoveryKeyHash);

  const handleSaveVerifiedRecoveryGmail = async (cleanGmail: string) => {
    if (isBusy) return;

    setGmailError(null);
    setGmailSavedSuccess(false);
    setSavingGmail(true);
    const userDocPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);
    let isUpdateOp = true;

    try {
      const userSnap = await getDoc(userRef);
      isUpdateOp = userSnap.exists();
      if (isUpdateOp) {
        await updateDoc(userRef, {
          recoveryGmail: cleanGmail,
          recoveryGmailVerified: true,
          recoveryGmailVerifiedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(userRef, {
          uid: firebaseUser.uid,
          email: emailAddress,
          displayName: (effectiveDisplayName || emailAddress)
            .trim()
            .slice(0, DISPLAY_NAME_MAX_LENGTH),
          recoveryGmail: cleanGmail,
          recoveryGmailVerified: true,
          recoveryGmailVerifiedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
      }
      setRecoveryGmailInput(cleanGmail);
      setGmailSavedSuccess(true);
      onNotify('Recovery Gmail verified and updated.');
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
      setGmailError('Could not update Recovery Gmail. Please try again.');
      throw error;
    } finally {
      setSavingGmail(false);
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
          email: emailAddress,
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

      <div className="relative z-10 flex w-full max-w-lg flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl max-h-[92dvh] overflow-hidden animate-dakbox-modal">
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
                Account &amp; Security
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
            aria-label="Close account security modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-6">
          {userProfileLoading ? (
            <div className="flex items-center gap-2.5 py-6 text-sm text-slate-600 dark:text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
              <span>Loading security settings...</span>
            </div>
          ) : (
            <>
              {/* Recovery Gmail Section */}
              <section className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Recovery Gmail
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      Used only for account recovery. Changing it requires 6-digit OTP verification.
                    </p>
                  </div>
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

                {gmailSavedSuccess && !gmailError && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>Verified Recovery Gmail saved to your private profile.</span>
                  </div>
                )}

                <RecoveryGmailOtpVerifier
                  idPrefix="security-modal"
                  emailValue={recoveryGmailInput}
                  onEmailChange={(val) => {
                    setRecoveryGmailInput(val);
                    if (gmailError) setGmailError(null);
                    if (gmailSavedSuccess) setGmailSavedSuccess(false);
                  }}
                  verifiedEmail={verifiedProp}
                  onVerified={handleSaveVerifiedRecoveryGmail}
                  disabled={isBusy}
                  label="Recovery Email Address"
                  helperText={
                    savedGmail
                      ? `Current saved email: ${savedGmail}${
                          isSavedGmailVerified ? ' (Verified)' : ' (Unverified)'
                        }`
                      : 'Stored privately in your user record and never exposed in the public directory.'
                  }
                  submitButtonLabel="Verify & Save"
                  verifyingLabel="Saving..."
                />
              </section>

              <div className="border-t border-slate-200/80 dark:border-slate-800" />

              {/* Backup Recovery Key Section */}
              <section className="space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Backup Recovery Key
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      DakBox stores only a SHA-256 hash of your 16-character key. Generate a new key anytime to replace your old one.
                    </p>
                  </div>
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
                            <span className="text-emerald-700 dark:text-emerald-300">Copied Key</span>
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
                        <span>Generate New Recovery Key</span>
                      </>
                    )}
                  </button>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
