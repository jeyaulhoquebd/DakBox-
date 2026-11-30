import React, { useState } from 'react';
import { signOut, updateProfile, User as FirebaseUser } from 'firebase/auth';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Check,
  Inbox,
  Loader2,
  LogOut,
  Pencil,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import { auth, db } from '../firebase.js';
import {
  DISPLAY_NAME_MAX_LENGTH,
  UserDirectoryEntry,
  validateDisplayName,
} from '../utils/dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from '../utils/firestoreErrors';
import { DakBoxLogo } from './DakBoxLogo';

type WorkspaceTab = 'inbox' | 'sent' | 'account';

interface MailboxHomeProps {
  firebaseUser: FirebaseUser;
  directoryProfile: UserDirectoryEntry | null;
  profileLoading: boolean;
  onProfileUpdated: (profile: UserDirectoryEntry) => void;
}

export function MailboxHome({
  firebaseUser,
  directoryProfile,
  profileLoading,
  onProfileUpdated,
}: MailboxHomeProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('inbox');
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(
    directoryProfile?.displayName || firebaseUser.displayName || ''
  );
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const email = (firebaseUser.email || '').toLowerCase();
  const effectiveDisplayName =
    directoryProfile?.displayName || firebaseUser.displayName || email;

  const formattedCreatedAt = directoryProfile?.createdAt
    ? directoryProfile.createdAt.toDate().toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Just registered';

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut(auth);
    } finally {
      setSigningOut(false);
    }
  };

  const handleStartEdit = () => {
    setDraftName(effectiveDisplayName);
    setNameError(null);
    setEditingName(true);
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateDisplayName(draftName);
    if (err) {
      setNameError(err);
      return;
    }
    if (!email) return;

    const cleanName = draftName.trim();
    setSavingName(true);
    setNameError(null);

    const docPath = `user_directory/${email}`;
    try {
      await updateProfile(firebaseUser, { displayName: cleanName });

      if (directoryProfile) {
        await updateDoc(doc(db, 'user_directory', email), {
          displayName: cleanName,
        });
        onProfileUpdated({
          ...directoryProfile,
          displayName: cleanName,
        });
      } else {
        await setDoc(doc(db, 'user_directory', email), {
          uid: firebaseUser.uid,
          email,
          displayName: cleanName,
          createdAt: serverTimestamp(),
        });
        onProfileUpdated({
          uid: firebaseUser.uid,
          email,
          displayName: cleanName,
          createdAt: null,
        });
      }
      setEditingName(false);
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(
            error,
            directoryProfile ? OperationType.UPDATE : OperationType.CREATE,
            docPath
          );
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setNameError('Unable to update your display name right now.');
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar (3-zone contract) */}
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-3.5">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <DakBoxLogo size="sm" />
            <span className="font-display text-xl font-bold tracking-tight text-slate-900">
              DakBox
            </span>
          </div>

          <nav
            aria-label="Mailbox sections"
            className="flex items-center gap-6 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => setActiveTab('inbox')}
              className={`py-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === 'inbox'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Inbox
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sent')}
              className={`py-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === 'sent'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Sent
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className={`py-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === 'account'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Account
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              {signingOut ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Sidebar Summary */}
          <aside className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  Signed in as
                </p>
                <h2 className="mt-1 font-display text-lg font-semibold text-slate-900 truncate">
                  {profileLoading ? 'Loading profile...' : effectiveDisplayName}
                </h2>
                <p className="mt-0.5 font-mono text-xs text-blue-700 truncate">
                  {email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleStartEdit}
                aria-label="Edit display name"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <Pencil className="h-4 w-4" />
              </button>
            </div>

            {editingName && (
              <form
                onSubmit={handleSaveName}
                className="space-y-3 border-t border-slate-100 pt-4"
              >
                <label
                  htmlFor="edit-display-name"
                  className="block text-xs font-medium text-slate-700"
                >
                  Update Display Name
                </label>
                <input
                  id="edit-display-name"
                  type="text"
                  maxLength={DISPLAY_NAME_MAX_LENGTH}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="block w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
                {nameError && (
                  <p className="text-xs text-red-600">{nameError}</p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingName}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {savingName ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingName(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Cancel</span>
                  </button>
                </div>
              </form>
            )}

            <dl className="divide-y divide-slate-100 border-t border-slate-100 text-xs">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-slate-500">Directory Record</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>
                    {profileLoading
                      ? 'Checking...'
                      : directoryProfile
                        ? 'Synced'
                        : 'Pending'}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-slate-500">Registered</dt>
                <dd className="font-mono tabular-nums text-slate-700">
                  {formattedCreatedAt}
                </dd>
              </div>
            </dl>
          </aside>

          {/* Main Mailbox Viewport */}
          <section className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
            {activeTab === 'account' ? (
              <div className="space-y-6">
                <div>
                  <h1 className="font-display text-xl font-semibold text-slate-900">
                    DakBox Directory Profile
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    Stored in Firestore at{' '}
                    <code className="font-mono text-xs text-slate-800">
                      user_directory/{email}
                    </code>
                    .
                  </p>
                </div>

                <dl className="divide-y divide-slate-100 border-y border-slate-100 text-sm">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-3.5">
                    <dt className="font-medium text-slate-500">Display Name</dt>
                    <dd className="sm:col-span-2 text-slate-900">
                      {effectiveDisplayName}
                    </dd>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-3.5">
                    <dt className="font-medium text-slate-500">DakBox Email</dt>
                    <dd className="sm:col-span-2 font-mono text-slate-900">
                      {email}
                    </dd>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-3.5">
                    <dt className="font-medium text-slate-500">Auth UID</dt>
                    <dd className="sm:col-span-2 font-mono text-xs text-slate-600 break-all">
                      {firebaseUser.uid}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                  {activeTab === 'inbox' ? (
                    <Inbox className="h-6 w-6" />
                  ) : (
                    <Send className="h-6 w-6" />
                  )}
                </div>
                <h1 className="mt-4 font-display text-xl font-semibold text-slate-900">
                  {activeTab === 'inbox'
                    ? 'Your DakBox Inbox is ready'
                    : 'No sent messages yet'}
                </h1>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
                  Your <span className="font-mono text-slate-800">{email}</span>{' '}
                  account is registered in Firebase Auth and saved in{' '}
                  <span className="font-mono text-slate-800">user_directory</span>.
                  Compose and closed-loop messaging will connect here in the next step.
                </p>
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => setActiveTab('account')}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                  >
                    View Directory Record
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
