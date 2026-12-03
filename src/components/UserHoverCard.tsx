import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { doc, getDoc } from 'firebase/firestore';
import {
  Check,
  Loader2,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { db } from '../firebase.js';
import {
  AvailabilityStatus,
  getAvailabilityStatusOption,
  isReservedDakBoxEmail,
  normalizeAvailabilityStatus,
  UserDirectoryEntry,
} from '../utils/dakboxAuth';
import { UserAvatar } from './UserAvatar';

export interface HoverSaveContactPayload {
  email: string;
  displayName: string;
  directoryEntry: UserDirectoryEntry | null;
}

interface UserHoverCardProps {
  email: string;
  displayName?: string | null;
  directoryEntry?: UserDirectoryEntry | null;
  isSystemVerified?: boolean;
  isContactSaved?: boolean;
  disabled?: boolean;
  onSendMail?: (recipientEmail: string) => void;
  onSaveContact?: (payload: HoverSaveContactPayload) => Promise<void> | void;
  onOpenContacts?: () => void;
  onDirectoryFetched?: (
    email: string,
    entry: UserDirectoryEntry | null
  ) => void;
  children: React.ReactNode;
}

function getStatusBadgeClasses(status: AvailabilityStatus): string {
  switch (status) {
    case 'busy':
      return 'border-amber-200 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200';
    case 'sleeping':
      return 'border-indigo-200 dark:border-indigo-500/35 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-200';
    case 'vacation':
      return 'border-sky-200 dark:border-sky-500/35 bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-200';
    case 'available':
    default:
      return 'border-emerald-200 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200';
  }
}

function isDesktopHoverCapable(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth < 768) return false;
  if (window.matchMedia) {
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  }
  return true;
}

export function UserHoverCard({
  email,
  displayName,
  directoryEntry,
  isSystemVerified = false,
  isContactSaved = false,
  disabled = false,
  onSendMail,
  onSaveContact,
  onOpenContacts,
  onDirectoryFetched,
  children,
}: UserHoverCardProps) {
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const lastFetchedEmailRef = useRef<string | null>(null);

  const [open, setOpen] = useState(false);
  const [liveDirectoryEntry, setLiveDirectoryEntry] =
    useState<UserDirectoryEntry | null>(directoryEntry ?? null);
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    placement: 'bottom' | 'top';
  }>({ top: 0, left: 0, placement: 'bottom' });

  useEffect(() => {
    setLiveDirectoryEntry(directoryEntry ?? null);
  }, [directoryEntry]);

  useEffect(() => {
    setJustSaved(false);
  }, [email]);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  const cleanEmail = email.trim().toLowerCase();
  const isReserved = isReservedDakBoxEmail(cleanEmail) || isSystemVerified;

  useEffect(() => {
    if (!open || !cleanEmail || isReserved) return;
    if (lastFetchedEmailRef.current === cleanEmail && liveDirectoryEntry) {
      return;
    }

    let cancelled = false;
    setLoadingDirectory(true);
    lastFetchedEmailRef.current = cleanEmail;

    void getDoc(doc(db, 'user_directory', cleanEmail))
      .then((snap) => {
        if (cancelled) return;
        const entry = snap.exists()
          ? (snap.data() as UserDirectoryEntry)
          : null;
        if (entry) {
          setLiveDirectoryEntry(entry);
        }
        onDirectoryFetched?.(cleanEmail, entry);
      })
      .catch(() => {
        // Non-blocking fallback to cached props
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingDirectory(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, cleanEmail, isReserved, liveDirectoryEntry, onDirectoryFetched]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cardWidth = 304;
    const cardHeight = 196;
    const margin = 12;

    const spaceBelow = window.innerHeight - rect.bottom;
    const placement: 'bottom' | 'top' =
      spaceBelow < cardHeight + margin && rect.top > cardHeight + margin
        ? 'top'
        : 'bottom';

    const top = placement === 'bottom' ? rect.bottom + 8 : rect.top - 8;
    const clampedLeft = Math.min(
      Math.max(margin, rect.left),
      Math.max(margin, window.innerWidth - cardWidth - margin)
    );

    setCoords({ top, left: clampedLeft, placement });
  }, []);

  const scheduleOpen = () => {
    if (disabled || !isDesktopHoverCapable()) return;
    clearTimers();
    openTimerRef.current = window.setTimeout(() => {
      updatePosition();
      setOpen(true);
    }, 180);
  };

  const scheduleClose = () => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 150);
  };

  if (disabled || !email.trim()) {
    return <>{children}</>;
  }

  const resolvedEntry = liveDirectoryEntry ?? directoryEntry ?? null;
  const resolvedName = (
    resolvedEntry?.displayName ||
    displayName ||
    cleanEmail
  ).trim();
  const normalizedStatus = normalizeAvailabilityStatus(
    resolvedEntry?.availabilityStatus
  );
  const statusOption = getAvailabilityStatusOption(normalizedStatus);
  const effectiveSaved = isContactSaved || justSaved;

  const handleSaveClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (savingContact) return;
    if (effectiveSaved) {
      setOpen(false);
      onOpenContacts?.();
      return;
    }
    if (!onSaveContact) return;
    setSavingContact(true);
    try {
      await onSaveContact({
        email: cleanEmail,
        displayName: resolvedName,
        directoryEntry: resolvedEntry,
      });
      setJustSaved(true);
    } finally {
      setSavingContact(false);
    }
  };

  return (
    <div
      ref={triggerRef}
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
      className="inline-flex items-center min-w-0"
    >
      {children}

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            onMouseEnter={clearTimers}
            onMouseLeave={scheduleClose}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              transform:
                coords.placement === 'top' ? 'translateY(-100%)' : undefined,
            }}
            className="z-50 w-[304px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-xl shadow-slate-900/15 dark:shadow-black/55 ring-1 ring-slate-900/5 dark:ring-white/5 animate-dakbox-fade"
          >
            <div className="flex items-start gap-3">
              <UserAvatar
                displayName={resolvedName}
                email={cleanEmail}
                avatarUrl={resolvedEntry?.avatarUrl}
                avatarColor={resolvedEntry?.avatarColor}
                avatarEmoji={resolvedEntry?.avatarEmoji}
                size="lg"
              />
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {resolvedName}
                </p>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                  {cleanEmail}
                </p>
                {isReserved ? (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>Verified DakBox System</span>
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClasses(
                      normalizedStatus
                    )}`}
                  >
                    <span aria-hidden="true">{statusOption.emoji}</span>
                    <span>{statusOption.label}</span>
                    {loadingDirectory && (
                      <Loader2 className="h-3 w-3 animate-spin opacity-70" />
                    )}
                  </span>
                )}
              </div>
            </div>

            {!isReserved && (onSendMail || onSaveContact) && (
              <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                {onSaveContact && (
                  <button
                    type="button"
                    disabled={savingContact}
                    onClick={(e) => void handleSaveClick(e)}
                    title={
                      effectiveSaved
                        ? 'Saved in Contacts — click to view Contacts'
                        : 'Save to Contacts'
                    }
                    className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                      effectiveSaved
                        ? 'border-emerald-200 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {savingContact ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : effectiveSaved ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Saved Contact</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>Save Contact</span>
                      </>
                    )}
                  </button>
                )}

                {onSendMail && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpen(false);
                      onSendMail(cleanEmail);
                    }}
                    className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>Send Mail</span>
                  </button>
                )}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
