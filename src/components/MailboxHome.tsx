import React, { useEffect, useMemo, useState } from 'react';
import { signOut, updateProfile, User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Inbox,
  Loader2,
  LogOut,
  Menu,
  Pencil,
  Plus,
  Search,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { auth, db } from '../firebase.js';
import { DakBoxEmail, MailboxNavFolder } from '../types/email';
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
import { ComposeModal, SentEmailPayload } from './ComposeModal';
import { DakBoxLogo } from './DakBoxLogo';

interface MailboxHomeProps {
  firebaseUser: FirebaseUser;
  directoryProfile: UserDirectoryEntry | null;
  profileLoading: boolean;
  onProfileUpdated: (profile: UserDirectoryEntry) => void;
}

function formatEmailTimestamp(date: Date | null): string {
  if (!date) return 'Just now';
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isToday) {
    return date.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function formatFullTimestamp(date: Date | null): string {
  if (!date) return 'Just now';
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function toDateOrNull(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  if (value instanceof Date) return value;
  return null;
}

export function MailboxHome({
  firebaseUser,
  directoryProfile,
  profileLoading,
  onProfileUpdated,
}: MailboxHomeProps) {
  const [emails, setEmails] = useState<DakBoxEmail[]>([]);
  const [emailsLoading, setEmailsLoading] = useState(true);
  const [emailsError, setEmailsError] = useState<string | null>(null);
  const [activeFolder, setActiveFolder] = useState<MailboxNavFolder>('inbox');
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);

  // Profile display name editing state
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(
    directoryProfile?.displayName || firebaseUser.displayName || ''
  );
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => {
      setToastMessage(null);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!firebaseUser?.uid) {
      setEmails([]);
      setEmailsLoading(false);
      return;
    }

    setEmailsLoading(true);
    setEmailsError(null);

    const emailsQuery = query(
      collection(db, 'emails'),
      where('ownerUid', '==', firebaseUser.uid)
    );

    const unsubscribe = onSnapshot(
      emailsQuery,
      (snapshot) => {
        const mapped: DakBoxEmail[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            ownerUid: String(data.ownerUid ?? ''),
            senderUid: String(data.senderUid ?? ''),
            senderEmail: String(data.senderEmail ?? ''),
            senderName: String(data.senderName ?? data.senderEmail ?? ''),
            recipientUid:
              typeof data.recipientUid === 'string'
                ? data.recipientUid
                : undefined,
            recipientEmail: String(data.recipientEmail ?? ''),
            recipientName:
              typeof data.recipientName === 'string'
                ? data.recipientName
                : undefined,
            subject: String(data.subject ?? ''),
            body: String(data.body ?? ''),
            folder:
              data.folder === 'sent' || data.folder === 'trash'
                ? data.folder
                : 'inbox',
            isRead: Boolean(data.isRead),
            isStarred: Boolean(data.isStarred),
            type: data.type === 'user_mail' ? 'user_mail' : undefined,
            createdAt: toDateOrNull(data.createdAt),
          };
        });

        // Sort client-side by createdAt descending; null pending timestamps appear first
        mapped.sort((a, b) => {
          if (!a.createdAt && !b.createdAt) return 0;
          if (!a.createdAt) return -1;
          if (!b.createdAt) return 1;
          return b.createdAt.getTime() - a.createdAt.getTime();
        });

        setEmails(mapped);
        setEmailsLoading(false);
        setEmailsError(null);
      },
      (error) => {
        setEmailsLoading(false);
        if (isPermissionError(error)) {
          try {
            handleFirestoreError(error, OperationType.LIST, 'emails');
          } catch (wrapped) {
            setFatalError(wrapped as Error);
            return;
          }
        }
        setEmailsError('Unable to load your mailbox right now. Please refresh.');
      }
    );

    return () => unsubscribe();
  }, [firebaseUser.uid]);

  if (fatalError) {
    throw fatalError;
  }

  const emailAddress = (firebaseUser.email || '').toLowerCase();
  const effectiveDisplayName =
    directoryProfile?.displayName || firebaseUser.displayName || emailAddress;

  const unreadInboxCount = useMemo(
    () => emails.filter((item) => item.folder === 'inbox' && !item.isRead).length,
    [emails]
  );

  const visibleEmails = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();

    return emails
      .filter((item) => {
        if (activeFolder === 'starred') return item.isStarred;
        return item.folder === activeFolder;
      })
      .filter((item) => {
        if (!queryLower) return true;
        return (
          item.subject.toLowerCase().includes(queryLower) ||
          item.body.toLowerCase().includes(queryLower) ||
          item.senderName.toLowerCase().includes(queryLower) ||
          item.senderEmail.toLowerCase().includes(queryLower) ||
          item.recipientEmail.toLowerCase().includes(queryLower) ||
          (item.recipientName || '').toLowerCase().includes(queryLower)
        );
      });
  }, [emails, activeFolder, searchQuery]);

  const selectedEmail = useMemo(
    () => emails.find((item) => item.id === selectedEmailId) || null,
    [emails, selectedEmailId]
  );

  const handleSelectFolder = (folder: MailboxNavFolder) => {
    setActiveFolder(folder);
    setSelectedEmailId(null);
    setMobileSidebarOpen(false);
  };

  const handleOpenEmail = async (emailItem: DakBoxEmail) => {
    setSelectedEmailId(emailItem.id);
    if (!emailItem.isRead) {
      setEmails((prev) =>
        prev.map((item) =>
          item.id === emailItem.id ? { ...item, isRead: true } : item
        )
      );

      const emailPath = `emails/${emailItem.id}`;
      try {
        await updateDoc(doc(db, 'emails', emailItem.id), {
          isRead: true,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        if (isPermissionError(error)) {
          try {
            handleFirestoreError(error, OperationType.UPDATE, emailPath);
          } catch (wrapped) {
            setFatalError(wrapped as Error);
            return;
          }
        }
      }
    }
  };

  const handleToggleStar = async (
    e: React.MouseEvent,
    emailItem: DakBoxEmail
  ) => {
    e.stopPropagation();
    const nextStarred = !emailItem.isStarred;

    setEmails((prev) =>
      prev.map((item) =>
        item.id === emailItem.id ? { ...item, isStarred: nextStarred } : item
      )
    );

    const emailPath = `emails/${emailItem.id}`;
    try {
      await updateDoc(doc(db, 'emails', emailItem.id), {
        isStarred: nextStarred,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      setEmails((prev) =>
        prev.map((item) =>
          item.id === emailItem.id
            ? { ...item, isStarred: emailItem.isStarred }
            : item
        )
      );
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, emailPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
    }
  };

  const handleDeleteEmail = async (emailId: string) => {
    if (deletingId === emailId) return;
    setDeletingId(emailId);

    const emailPath = `emails/${emailId}`;
    try {
      await deleteDoc(doc(db, 'emails', emailId));
      setSelectedEmailId(null);
      setToastMessage('Message deleted.');
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.DELETE, emailPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleEmailSent = (_payload: SentEmailPayload) => {
    setToastMessage('Message sent!');
  };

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
    if (!emailAddress) return;

    const cleanName = draftName.trim();
    setSavingName(true);
    setNameError(null);

    const docPath = `user_directory/${emailAddress}`;
    try {
      await updateProfile(firebaseUser, { displayName: cleanName });

      if (directoryProfile) {
        await updateDoc(doc(db, 'user_directory', emailAddress), {
          displayName: cleanName,
        });
        onProfileUpdated({
          ...directoryProfile,
          displayName: cleanName,
        });
      } else {
        await setDoc(doc(db, 'user_directory', emailAddress), {
          uid: firebaseUser.uid,
          email: emailAddress,
          displayName: cleanName,
          createdAt: serverTimestamp(),
        });
        onProfileUpdated({
          uid: firebaseUser.uid,
          email: emailAddress,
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

  const folderLabel =
    activeFolder === 'inbox'
      ? 'Inbox'
      : activeFolder === 'starred'
        ? 'Starred'
        : 'Sent';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 w-full border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 py-3">
          {/* Left: Mobile Menu Button + DakBox Logo */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileSidebarOpen}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => handleSelectFolder('inbox')}
              className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded-lg"
            >
              <DakBoxLogo size="sm" />
              <span className="font-display text-xl font-bold tracking-tight text-slate-900">
                DakBox
              </span>
            </button>
          </div>

          {/* Middle: Search Bar */}
          <div className="hidden md:flex flex-1 max-w-xl">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search emails..."
                aria-label="Search emails"
                className="block w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right: Display Name, @dakbox.com badge, Logout */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2.5 min-w-0">
              <span className="max-w-[140px] truncate text-sm font-medium text-slate-900">
                {profileLoading ? 'Loading...' : effectiveDisplayName}
              </span>
              <span className="max-w-[185px] truncate rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-700">
                {emailAddress}
              </span>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              {signingOut ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* Mobile Search Bar Row */}
        <div className="border-t border-slate-100 px-4 py-2.5 md:hidden">
          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search emails..."
              aria-label="Search emails"
              className="block w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 relative">
        {/* Mobile Sidebar Backdrop */}
        {mobileSidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-900/35 lg:hidden"
            onClick={() => setMobileSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Left Sidebar */}
        <aside
          aria-label="Mailbox folders"
          className={`fixed inset-y-0 left-0 z-50 w-64 shrink-0 border-r border-slate-200 bg-white p-4 transition-transform duration-150 lg:static lg:z-auto lg:translate-x-0 lg:bg-slate-50/70 ${
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between pb-4 lg:hidden">
            <div className="flex items-center gap-2.5">
              <DakBoxLogo size="sm" />
              <span className="font-display text-lg font-bold text-slate-900">
                DakBox
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMobileSidebarOpen(false);
              setComposeOpen(true);
            }}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Compose</span>
          </button>

          <nav className="mt-5 space-y-1">
            <button
              type="button"
              onClick={() => handleSelectFolder('inbox')}
              className={`w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm transition-colors whitespace-nowrap ${
                activeFolder === 'inbox'
                  ? 'bg-blue-50 text-blue-700 font-semibold'
                  : 'text-slate-700 hover:bg-slate-200/60 font-medium'
              }`}
            >
              <span className="flex items-center gap-3">
                <Inbox className="h-4 w-4 shrink-0" />
                <span>Inbox</span>
              </span>
              {unreadInboxCount > 0 && (
                <span className="rounded-md bg-blue-600 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-white">
                  {unreadInboxCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSelectFolder('starred')}
              className={`w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm transition-colors whitespace-nowrap ${
                activeFolder === 'starred'
                  ? 'bg-blue-50 text-blue-700 font-semibold'
                  : 'text-slate-700 hover:bg-slate-200/60 font-medium'
              }`}
            >
              <span className="flex items-center gap-3">
                <Star className="h-4 w-4 shrink-0" />
                <span>Starred</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectFolder('sent')}
              className={`w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm transition-colors whitespace-nowrap ${
                activeFolder === 'sent'
                  ? 'bg-blue-50 text-blue-700 font-semibold'
                  : 'text-slate-700 hover:bg-slate-200/60 font-medium'
              }`}
            >
              <span className="flex items-center gap-3">
                <Send className="h-4 w-4 shrink-0" />
                <span>Sent</span>
              </span>
            </button>
          </nav>

          {/* Compact Account Footer inside Sidebar */}
          <div className="mt-8 border-t border-slate-200 pt-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">Account</p>
                <p className="mt-0.5 text-sm font-medium text-slate-900 truncate">
                  {effectiveDisplayName}
                </p>
                <p className="mt-0.5 font-mono text-xs text-slate-500 truncate">
                  {emailAddress}
                </p>
              </div>
              <button
                type="button"
                onClick={handleStartEdit}
                aria-label="Edit display name"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-800"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>

            {editingName && (
              <form onSubmit={handleSaveName} className="mt-3 space-y-2.5">
                <input
                  type="text"
                  aria-label="Display Name"
                  maxLength={DISPLAY_NAME_MAX_LENGTH}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="block w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                {nameError && (
                  <p className="text-xs text-red-600">{nameError}</p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingName}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {savingName ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingName(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <span>Cancel</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="min-w-0 flex-1 p-4 sm:p-6">
          <div className="h-full rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden flex flex-col">
            {selectedEmail ? (
              /* Email Detail View */
              <div className="flex flex-1 flex-col">
                <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
                  <button
                    type="button"
                    onClick={() => setSelectedEmailId(null)}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back</span>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => handleToggleStar(e, selectedEmail)}
                      aria-label={
                        selectedEmail.isStarred
                          ? 'Remove star'
                          : 'Star email'
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-50"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          selectedEmail.isStarred
                            ? 'fill-amber-400 text-amber-500'
                            : 'text-slate-400'
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      disabled={deletingId === selectedEmail.id}
                      onClick={() => handleDeleteEmail(selectedEmail.id)}
                      className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-1.5 text-sm font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      {deletingId === selectedEmail.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                      <span>
                        {deletingId === selectedEmail.id
                          ? 'Deleting...'
                          : 'Delete'}
                      </span>
                    </button>
                  </div>
                </div>

                <article className="flex-1 p-6 sm:p-8 space-y-6">
                  <h1 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 [text-wrap:balance]">
                    {selectedEmail.subject || '(No subject)'}
                  </h1>

                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 font-display text-sm font-semibold text-white">
                        {(selectedEmail.senderName || selectedEmail.senderEmail || 'D')
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                          <span className="font-semibold text-slate-900">
                            {selectedEmail.senderName || selectedEmail.senderEmail}
                          </span>
                          <span className="font-mono text-xs text-slate-500">
                            &lt;{selectedEmail.senderEmail}&gt;
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          To:{' '}
                          <span className="font-mono text-slate-700">
                            {selectedEmail.recipientName
                              ? `${selectedEmail.recipientName} <${selectedEmail.recipientEmail}>`
                              : selectedEmail.recipientEmail}
                          </span>
                        </p>
                      </div>
                    </div>

                    <time className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                      {formatFullTimestamp(selectedEmail.createdAt)}
                    </time>
                  </div>

                  <div className="text-[15px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                    {selectedEmail.body}
                  </div>
                </article>
              </div>
            ) : (
              /* Email List View */
              <div className="flex flex-1 flex-col">
                <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <h1 className="font-display text-base font-semibold text-slate-900">
                      {folderLabel}
                    </h1>
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {visibleEmails.length}{' '}
                      {visibleEmails.length === 1 ? 'message' : 'messages'}
                    </span>
                  </div>
                </div>

                {emailsLoading ? (
                  <div className="divide-y divide-slate-200/80" aria-busy="true" aria-label="Loading emails">
                    {[0, 1, 2, 3, 4].map((row) => (
                      <div
                        key={row}
                        className="flex items-center gap-4 px-5 py-4 animate-pulse"
                      >
                        <div className="h-5 w-5 rounded bg-slate-200/80 shrink-0" />
                        <div className="h-4 w-28 rounded bg-slate-200/80 shrink-0" />
                        <div className="h-4 flex-1 rounded bg-slate-200/60" />
                        <div className="h-3.5 w-14 rounded bg-slate-200/80 shrink-0" />
                      </div>
                    ))}
                  </div>
                ) : emailsError ? (
                  <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
                    <p className="text-sm font-medium text-red-700">
                      {emailsError}
                    </p>
                  </div>
                ) : visibleEmails.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                      {searchQuery ? (
                        <Search className="h-5 w-5" />
                      ) : activeFolder === 'starred' ? (
                        <Star className="h-5 w-5" />
                      ) : activeFolder === 'sent' ? (
                        <Send className="h-5 w-5" />
                      ) : (
                        <Inbox className="h-5 w-5" />
                      )}
                    </div>

                    <h2 className="mt-4 font-display text-lg font-semibold text-slate-900">
                      {searchQuery
                        ? 'No matching emails'
                        : activeFolder === 'inbox'
                          ? 'Your Inbox is empty'
                          : activeFolder === 'starred'
                            ? 'No starred emails'
                            : 'No sent emails yet'}
                    </h2>

                    <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-600">
                      {searchQuery
                        ? `No messages in ${folderLabel} matched "${searchQuery}".`
                        : activeFolder === 'inbox'
                          ? 'Messages sent to your @dakbox.com address will appear here.'
                          : activeFolder === 'starred'
                            ? 'Star important conversations to find them quickly here.'
                            : 'Messages you send to other DakBox users will appear in Sent.'}
                    </p>

                    <div className="mt-6">
                      {searchQuery ? (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Clear search
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setComposeOpen(true)}
                          className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                        >
                          <Plus className="h-4 w-4" />
                          <span>Compose Message</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <ul
                    role="list"
                    className="divide-y divide-slate-200/80"
                  >
                    {visibleEmails.map((emailItem) => {
                      const isUnread = !emailItem.isRead;
                      const primaryParty =
                        emailItem.folder === 'sent'
                          ? `To: ${emailItem.recipientName || emailItem.recipientEmail}`
                          : emailItem.senderName || emailItem.senderEmail;

                      return (
                        <li key={emailItem.id}>
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => handleOpenEmail(emailItem)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleOpenEmail(emailItem);
                              }
                            }}
                            className={`group flex items-center gap-3 sm:gap-4 px-4 sm:px-5 py-3.5 cursor-pointer transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-600 ${
                              isUnread ? 'bg-white' : 'bg-slate-50/40'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => handleToggleStar(e, emailItem)}
                              aria-label={
                                emailItem.isStarred
                                  ? 'Remove star'
                                  : 'Star email'
                              }
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200/60"
                            >
                              <Star
                                className={`h-4 w-4 ${
                                  emailItem.isStarred
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-slate-300 group-hover:text-slate-400'
                                }`}
                              />
                            </button>

                            <div className="min-w-0 flex-1 grid grid-cols-1 md:grid-cols-12 md:items-center gap-1 md:gap-4">
                              <div className="md:col-span-3 min-w-0">
                                <p
                                  className={`truncate text-sm ${
                                    isUnread
                                      ? 'font-semibold text-slate-900'
                                      : 'font-normal text-slate-700'
                                  }`}
                                >
                                  {primaryParty}
                                </p>
                              </div>

                              <div className="md:col-span-7 min-w-0 flex items-baseline gap-2">
                                <span
                                  className={`truncate text-sm ${
                                    isUnread
                                      ? 'font-semibold text-slate-900'
                                      : 'font-normal text-slate-800'
                                  }`}
                                >
                                  {emailItem.subject || '(No subject)'}
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="hidden sm:inline text-slate-300 shrink-0"
                                >
                                  —
                                </span>
                                <span className="hidden sm:inline truncate text-sm font-normal text-slate-500">
                                  {emailItem.body.replace(/\s+/g, ' ').trim()}
                                </span>
                              </div>

                              <div className="md:col-span-2 flex justify-start md:justify-end">
                                <span
                                  className={`font-mono text-xs tabular-nums whitespace-nowrap ${
                                    isUnread
                                      ? 'font-semibold text-slate-900'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {formatEmailTimestamp(emailItem.createdAt)}
                                </span>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        </main>
      </div>

      <ComposeModal
        isOpen={composeOpen}
        currentUser={firebaseUser}
        senderDisplayName={effectiveDisplayName}
        onClose={() => setComposeOpen(false)}
        onEmailSent={handleEmailSent}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss notification"
            className="ml-1 flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
