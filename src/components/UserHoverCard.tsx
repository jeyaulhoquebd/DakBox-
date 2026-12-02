import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mail, ShieldCheck } from 'lucide-react';
import {
  getAvailabilityStatusOption,
  isReservedDakBoxEmail,
  normalizeAvailabilityStatus,
  UserDirectoryEntry,
} from '../utils/dakboxAuth';
import { UserAvatar } from './UserAvatar';

interface UserHoverCardProps {
  email: string;
  displayName?: string | null;
  directoryEntry?: UserDirectoryEntry | null;
  isSystemVerified?: boolean;
  disabled?: boolean;
  onSendMail?: (recipientEmail: string) => void;
  children: React.ReactNode;
}

export function UserHoverCard({
  email,
  displayName,
  directoryEntry,
  isSystemVerified = false,
  disabled = false,
  onSendMail,
  children,
}: UserHoverCardProps) {
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    placement: 'bottom' | 'top';
  }>({ top: 0, left: 0, placement: 'bottom' });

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

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cardWidth = 288;
    const cardHeight = 180;
    const margin = 12;

    const spaceBelow = window.innerHeight - rect.bottom;
    const placement: 'bottom' | 'top' =
      spaceBelow < cardHeight + margin && rect.top > cardHeight + margin
        ? 'top'
        : 'bottom';

    const top =
      placement === 'bottom' ? rect.bottom + 8 : rect.top - 8;
    const clampedLeft = Math.min(
      Math.max(margin, rect.left),
      Math.max(margin, window.innerWidth - cardWidth - margin)
    );

    setCoords({ top, left: clampedLeft, placement });
  }, []);

  const scheduleOpen = () => {
    if (disabled) return;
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

  const cleanEmail = email.trim().toLowerCase();
  const resolvedName = (
    directoryEntry?.displayName ||
    displayName ||
    cleanEmail
  ).trim();
  const isReserved = isReservedDakBoxEmail(cleanEmail) || isSystemVerified;
  const statusOption = getAvailabilityStatusOption(
    normalizeAvailabilityStatus(directoryEntry?.availabilityStatus)
  );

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
            className="z-50 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-xl shadow-slate-900/15 dark:shadow-black/50 ring-1 ring-slate-900/5 dark:ring-white/5 animate-dakbox-fade"
          >
            <div className="flex items-start gap-3">
              <UserAvatar
                displayName={resolvedName}
                email={cleanEmail}
                avatarUrl={directoryEntry?.avatarUrl}
                avatarColor={directoryEntry?.avatarColor}
                avatarEmoji={directoryEntry?.avatarEmoji}
                size="lg"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {resolvedName}
                </p>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                  {cleanEmail}
                </p>
                {isReserved ? (
                  <p className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>Verified DakBox System</span>
                  </p>
                ) : (
                  <p className="inline-flex items-center gap-1.5 pt-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    <span aria-hidden="true">{statusOption.emoji}</span>
                    <span>{statusOption.label}</span>
                  </p>
                )}
              </div>
            </div>

            {onSendMail && !isReserved && (
              <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpen(false);
                    onSendMail(cleanEmail);
                  }}
                  className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700"
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>Send Mail</span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
