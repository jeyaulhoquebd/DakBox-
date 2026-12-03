import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CornerDownLeft,
  Eye,
  EyeOff,
  Inbox,
  Lock,
  LockOpen,
  Mail,
  Moon,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { DakBoxEmail, MailboxNavFolder } from '../types/email';
import { ContactEntry } from '../utils/contacts';
import {
  DAKBOX_DOMAIN,
  getAvailabilityStatusOption,
  isReservedDakBoxEmail,
  isVerifiedSystemMail,
  normalizeAvailabilityStatus,
  UserDirectoryEntry,
} from '../utils/dakboxAuth';
import { stripMarkdownForPreview } from '../utils/markdown';
import { UserAvatar } from './UserAvatar';

export interface CommandPaletteModalProps {
  isOpen: boolean;
  isDark: boolean;
  privacyMode: boolean;
  vaultUnlocked: boolean;
  hasAppLockEnabled: boolean;
  unreadInboxCount: number;
  emails: DakBoxEmail[];
  contacts: ContactEntry[];
  directoryCache: Record<string, UserDirectoryEntry | null>;
  currentUserUid: string;
  currentUserEmail: string;
  onClose: () => void;
  onCompose: (recipientEmail?: string | null) => void;
  onNavigateFolder: (folder: MailboxNavFolder) => void;
  onToggleTheme: () => void;
  onTogglePrivacyMode: () => void;
  onLockScreen: () => void;
  onOpenSecurityCenter: () => void;
  onOpenContacts: () => void;
  onSelectEmail: (email: DakBoxEmail) => void;
}

type PaletteGroup = 'actions' | 'navigation' | 'contacts' | 'emails';

interface PaletteItem {
  id: string;
  group: PaletteGroup;
  title: string;
  subtitle?: string;
  badge?: string;
  shortcut?: string;
  keywords: string;
  icon: React.ReactNode;
  scoreBoost?: number;
  onExecute: () => void;
}

const GROUP_LABELS: Record<PaletteGroup, string> = {
  actions: 'Quick Actions',
  navigation: 'Folders',
  contacts: 'Contacts & People',
  emails: 'Matching Emails',
};

const GROUP_ORDER: PaletteGroup[] = [
  'actions',
  'navigation',
  'contacts',
  'emails',
];

function computeMatchScore(
  queryLower: string,
  title: string,
  subtitle: string | undefined,
  keywords: string
): number {
  if (!queryLower) return 1;
  const t = title.toLowerCase();
  const s = (subtitle || '').toLowerCase();
  const k = keywords.toLowerCase();

  if (t === queryLower) return 120;
  if (t.startsWith(queryLower)) return 95;
  if (t.includes(queryLower)) return 75;
  if (s.startsWith(queryLower)) return 65;
  if (s.includes(queryLower)) return 50;

  const tokens = queryLower.split(/\s+/).filter(Boolean);
  const haystack = `${t} ${s} ${k}`;
  if (tokens.every((token) => haystack.includes(token))) {
    return 40;
  }

  return 0;
}

export function CommandPaletteModal({
  isOpen,
  isDark,
  privacyMode,
  vaultUnlocked,
  hasAppLockEnabled,
  unreadInboxCount,
  emails,
  contacts,
  directoryCache,
  currentUserUid,
  currentUserEmail,
  onClose,
  onCompose,
  onNavigateFolder,
  onToggleTheme,
  onTogglePrivacyMode,
  onLockScreen,
  onOpenSecurityCenter,
  onOpenContacts,
  onSelectEmail,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen]);

  const allItems = useMemo(() => {
    const queryLower = query.trim().toLowerCase();
    const cleanSelfEmail = currentUserEmail.trim().toLowerCase();

    const baseActions: PaletteItem[] = [
      {
        id: 'action-compose',
        group: 'actions',
        title: 'Compose New Email',
        subtitle: 'Write and send an encrypted or styled @dakbox.com message',
        shortcut: 'C',
        keywords: 'new mail write message send draft compose',
        icon: <Plus className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
        onExecute: () => onCompose(null),
      },
      {
        id: 'action-theme',
        group: 'actions',
        title: 'Toggle Dark Mode',
        subtitle: isDark
          ? 'Currently Dark — switch to Light appearance'
          : 'Currently Light — switch to Dark appearance',
        badge: isDark ? 'Dark' : 'Light',
        keywords: 'theme dark light appearance mode night sun moon',
        icon: isDark ? (
          <Sun className="h-4 w-4 text-amber-500" />
        ) : (
          <Moon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
        ),
        onExecute: onToggleTheme,
      },
      {
        id: 'action-privacy',
        group: 'actions',
        title: 'Toggle Privacy Blur',
        subtitle: privacyMode
          ? 'Privacy Mode is ON — turn off blurred previews'
          : 'Blur sensitive senders and previews until hovered',
        shortcut: '⇧P',
        badge: privacyMode ? 'On' : 'Off',
        keywords: 'privacy blur hide peek incognito screen',
        icon: privacyMode ? (
          <Eye className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
        ) : (
          <EyeOff className="h-4 w-4 text-slate-600 dark:text-slate-300" />
        ),
        onExecute: onTogglePrivacyMode,
      },
      {
        id: 'action-lock',
        group: 'actions',
        title: 'Lock Screen',
        subtitle: hasAppLockEnabled
          ? 'Lock DakBox immediately with your App Lock PIN'
          : 'Configure your App Lock PIN in Security Center',
        badge: hasAppLockEnabled ? 'PIN Ready' : 'Setup PIN',
        keywords: 'lock screen pin security away idle',
        icon: <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
        onExecute: onLockScreen,
      },
      {
        id: 'action-security',
        group: 'actions',
        title: 'Open Security Center',
        subtitle: 'Profile, avatar, recovery Gmail, App Lock PIN & password',
        keywords: 'security center settings profile avatar password recovery pin',
        icon: (
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        ),
        onExecute: onOpenSecurityCenter,
      },
      {
        id: 'action-contacts',
        group: 'actions',
        title: 'Open Contacts',
        subtitle: `${contacts.length} saved ${
          contacts.length === 1 ? 'contact' : 'contacts'
        }`,
        keywords: 'contacts people directory address book friends teammates',
        icon: <Users className="h-4 w-4 text-sky-600 dark:text-sky-400" />,
        onExecute: onOpenContacts,
      },
    ];

    const navigationItems: PaletteItem[] = [
      {
        id: 'nav-inbox',
        group: 'navigation',
        title: 'Go to Inbox',
        subtitle:
          unreadInboxCount > 0
            ? `${unreadInboxCount} unread message${
                unreadInboxCount === 1 ? '' : 's'
              }`
            : 'All incoming messages',
        badge: unreadInboxCount > 0 ? `${unreadInboxCount} unread` : undefined,
        keywords: 'folder inbox mail received',
        icon: <Inbox className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
        onExecute: () => onNavigateFolder('inbox'),
      },
      {
        id: 'nav-starred',
        group: 'navigation',
        title: 'Go to Starred',
        subtitle: 'Important & starred messages',
        keywords: 'folder starred favorites pinned',
        icon: <Star className="h-4 w-4 text-amber-500" />,
        onExecute: () => onNavigateFolder('starred'),
      },
      {
        id: 'nav-sent',
        group: 'navigation',
        title: 'Go to Sent',
        subtitle: 'Messages you sent to @dakbox.com users',
        keywords: 'folder sent outbox delivered',
        icon: <Send className="h-4 w-4 text-slate-600 dark:text-slate-300" />,
        onExecute: () => onNavigateFolder('sent'),
      },
      {
        id: 'nav-vault',
        group: 'navigation',
        title: 'Go to Vault',
        subtitle: vaultUnlocked
          ? 'Secret Vault is unlocked'
          : 'Enter your 4-digit PIN to access Secret Vault',
        badge: vaultUnlocked ? 'Unlocked' : 'PIN Locked',
        keywords: 'folder secret vault hidden private lock pin',
        icon: vaultUnlocked ? (
          <LockOpen className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Lock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        ),
        onExecute: () => onNavigateFolder('vault'),
      },
      {
        id: 'nav-trash',
        group: 'navigation',
        title: 'Go to Trash',
        subtitle: 'Deleted messages',
        keywords: 'folder trash bin deleted',
        icon: <Trash2 className="h-4 w-4 text-rose-600 dark:text-rose-400" />,
        onExecute: () => onNavigateFolder('trash'),
      },
    ];

    // Build deduplicated contacts list (saved Contacts first, then known directory entries)
    const peopleMap = new Map<
      string,
      {
        email: string;
        displayName: string;
        avatarUrl?: string | null;
        avatarColor?: string | null;
        avatarEmoji?: string | null;
        availabilityStatus?: string;
        note?: string;
        saved: boolean;
      }
    >();

    for (const c of contacts) {
      const clean = c.email.trim().toLowerCase();
      if (!clean || isReservedDakBoxEmail(clean)) continue;
      const dir = directoryCache[clean];
      peopleMap.set(clean, {
        email: clean,
        displayName: (dir?.displayName || c.displayName || clean).trim(),
        avatarUrl: dir?.avatarUrl ?? c.avatarUrl,
        avatarColor: dir?.avatarColor ?? c.avatarColor,
        avatarEmoji: dir?.avatarEmoji ?? c.avatarEmoji,
        availabilityStatus: dir?.availabilityStatus ?? c.availabilityStatus,
        note: c.note ?? undefined,
        saved: true,
      });
    }

    for (const [rawEmail, dir] of Object.entries(directoryCache)) {
      const clean = rawEmail.trim().toLowerCase();
      if (
        !dir ||
        !clean ||
        clean === cleanSelfEmail ||
        !clean.endsWith(DAKBOX_DOMAIN) ||
        isReservedDakBoxEmail(clean) ||
        peopleMap.has(clean)
      ) {
        continue;
      }
      peopleMap.set(clean, {
        email: clean,
        displayName: (dir.displayName || clean).trim(),
        avatarUrl: dir.avatarUrl,
        avatarColor: dir.avatarColor,
        avatarEmoji: dir.avatarEmoji,
        availabilityStatus: dir.availabilityStatus,
        saved: false,
      });
    }

    const contactItems: PaletteItem[] = Array.from(peopleMap.values()).map(
      (person) => {
        const statusOpt = getAvailabilityStatusOption(
          normalizeAvailabilityStatus(person.availabilityStatus)
        );
        return {
          id: `contact-${person.email}`,
          group: 'contacts',
          title: person.displayName,
          subtitle: person.note
            ? `${person.email} · ${person.note}`
            : person.email,
          badge: `${statusOpt.emoji} ${statusOpt.label}`,
          keywords: `contact mail compose ${person.displayName} ${person.email} ${
            person.note || ''
          } ${person.saved ? 'saved' : ''}`,
          icon: (
            <UserAvatar
              displayName={person.displayName}
              email={person.email}
              avatarUrl={person.avatarUrl}
              avatarColor={person.avatarColor}
              avatarEmoji={person.avatarEmoji}
              size="xs"
            />
          ),
          scoreBoost: person.saved ? 5 : 0,
          onExecute: () => onCompose(person.email),
        };
      }
    );

    // Accessible emails (respect Secret Vault lock!)
    const accessibleEmails = emails.filter(
      (item) => item.folder !== 'vault' || vaultUnlocked
    );

    const emailItems: PaletteItem[] = accessibleEmails.map((emailItem) => {
      const isSentSide =
        emailItem.senderUid === currentUserUid &&
        (emailItem.folder === 'sent' ||
          (emailItem.folder === 'trash' && emailItem.previousFolder === 'sent'));
      const counterpartyName = isSentSide
        ? emailItem.recipientName || emailItem.recipientEmail
        : emailItem.senderName || emailItem.senderEmail;
      const counterpartyEmail = isSentSide
        ? emailItem.recipientEmail
        : emailItem.senderEmail;

      const bodySearchable =
        emailItem.isEncrypted || emailItem.antiCapture
          ? ''
          : stripMarkdownForPreview(emailItem.body).slice(0, 260);

      const folderLabel =
        emailItem.folder === 'vault'
          ? 'Vault'
          : emailItem.folder === 'sent'
            ? 'Sent'
            : emailItem.folder === 'trash'
              ? 'Trash'
              : 'Inbox';

      return {
        id: `email-${emailItem.id}`,
        group: 'emails',
        title: emailItem.subject || '(No subject)',
        subtitle: `${isSentSide ? 'To' : 'From'} ${counterpartyName}${
          bodySearchable ? ` — ${bodySearchable.slice(0, 72)}` : ''
        }`,
        badge: isVerifiedSystemMail(emailItem)
          ? 'System ✓'
          : emailItem.isEncrypted
            ? `🔐 ${folderLabel}`
            : folderLabel,
        keywords: `${emailItem.subject} ${counterpartyName} ${counterpartyEmail} ${emailItem.senderEmail} ${emailItem.recipientEmail} ${bodySearchable} ${folderLabel}`,
        icon: <Mail className="h-4 w-4 text-slate-500 dark:text-slate-400" />,
        onExecute: () => onSelectEmail(emailItem),
      };
    });

    if (!queryLower) {
      return [
        ...baseActions,
        ...navigationItems,
        ...contactItems.slice(0, 4),
        ...emailItems.slice(0, 4),
      ];
    }

    const combined = [
      ...baseActions,
      ...navigationItems,
      ...contactItems,
      ...emailItems,
    ];

    const scored = combined
      .map((item) => {
        const baseScore = computeMatchScore(
          queryLower,
          item.title,
          item.subtitle,
          item.keywords
        );
        return {
          item,
          score: baseScore > 0 ? baseScore + (item.scoreBoost || 0) : 0,
        };
      })
      .filter((entry) => entry.score > 0);

    // Limit contacts/emails when filtered so palette stays snappy
    const counts: Record<PaletteGroup, number> = {
      actions: 0,
      navigation: 0,
      contacts: 0,
      emails: 0,
    };
    const limits: Record<PaletteGroup, number> = {
      actions: 8,
      navigation: 6,
      contacts: 6,
      emails: 8,
    };

    scored.sort((a, b) => b.score - a.score);

    const capped: PaletteItem[] = [];
    for (const entry of scored) {
      const grp = entry.item.group;
      if (counts[grp] < limits[grp]) {
        counts[grp] += 1;
        capped.push(entry.item);
      }
    }

    // Re-group cleanly in consistent visual order
    const byGroup: Record<PaletteGroup, PaletteItem[]> = {
      actions: [],
      navigation: [],
      contacts: [],
      emails: [],
    };
    for (const item of capped) {
      byGroup[item.group].push(item);
    }
    return GROUP_ORDER.flatMap((grp) => byGroup[grp]);
  }, [
    query,
    currentUserEmail,
    currentUserUid,
    isDark,
    privacyMode,
    hasAppLockEnabled,
    unreadInboxCount,
    vaultUnlocked,
    contacts,
    directoryCache,
    emails,
    onCompose,
    onToggleTheme,
    onTogglePrivacyMode,
    onLockScreen,
    onOpenSecurityCenter,
    onOpenContacts,
    onNavigateFolder,
    onSelectEmail,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (allItems.length === 0) {
      if (activeIndex !== 0) setActiveIndex(0);
      return;
    }
    if (activeIndex >= allItems.length) {
      setActiveIndex(allItems.length - 1);
    }
  }, [allItems.length, activeIndex]);

  useEffect(() => {
    if (!isOpen || allItems.length === 0) return;
    const current = allItems[activeIndex];
    if (!current) return;
    const el = itemRefs.current[current.id];
    el?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, activeIndex, allItems]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        if (allItems.length === 0) return;
        setActiveIndex((prev) => (prev + 1) % allItems.length);
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        if (allItems.length === 0) return;
        setActiveIndex(
          (prev) => (prev - 1 + allItems.length) % allItems.length
        );
        return;
      }

      if (e.key === 'Enter' && !e.shiftKey) {
        if (allItems.length === 0) return;
        const selected = allItems[activeIndex];
        if (!selected) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
        selected.onExecute();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, allItems, activeIndex, onClose]);

  if (!isOpen) return null;

  const groupedSections = GROUP_ORDER.map((group) => ({
    group,
    label: GROUP_LABELS[group],
    items: allItems.filter((item) => item.group === group),
  })).filter((section) => section.items.length > 0);

  let runningIndex = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 dark:bg-slate-950/75 px-3 sm:px-6 pt-[8vh] sm:pt-[12vh] backdrop-blur-[3px] animate-dakbox-fade"
      role="dialog"
      aria-modal="true"
      aria-label="DakBox Command Palette"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-2xl shadow-slate-900/20 dark:shadow-black/70 ring-1 ring-slate-900/5 dark:ring-white/10 animate-dakbox-modal"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 px-4 py-3.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400">
            <Zap className="h-4 w-4" />
          </div>
          <div className="relative flex-1 min-w-0 flex items-center">
            <Search className="pointer-events-none mr-2.5 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type a command, folder, email, or contact..."
              aria-label="Command palette search"
              aria-activedescendant={
                allItems[activeIndex]
                  ? `palette-item-${allItems[activeIndex].id}`
                  : undefined
              }
              className="w-full bg-transparent text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
            />
          </div>
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear command search"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            Esc
          </button>
        </div>

        {/* Results List */}
        <div
          role="listbox"
          aria-label="Command palette results"
          className="max-h-[58dvh] overflow-y-auto px-2 py-2 space-y-3"
        >
          {groupedSections.length === 0 ? (
            <div className="px-4 py-10 text-center space-y-1.5">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No matching commands, emails, or contacts
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Try typing &ldquo;compose&rdquo;, &ldquo;vault&rdquo;,
                &ldquo;dark&rdquo;, or a teammate&apos;s name.
              </p>
            </div>
          ) : (
            groupedSections.map((section) => (
              <div key={section.group} className="space-y-1">
                <div className="px-3 pt-1 pb-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {section.label}
                </div>
                {section.items.map((item) => {
                  runningIndex += 1;
                  const itemIndex = runningIndex;
                  const isActive = itemIndex === activeIndex;

                  return (
                    <button
                      key={item.id}
                      id={`palette-item-${item.id}`}
                      ref={(el) => {
                        itemRefs.current[item.id] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseMove={() => {
                        if (activeIndex !== itemIndex) {
                          setActiveIndex(itemIndex);
                        }
                      }}
                      onClick={() => {
                        onClose();
                        item.onExecute();
                      }}
                      className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-50 dark:bg-blue-500/20 text-blue-950 dark:text-white ring-1 ring-blue-600/20 dark:ring-blue-400/30'
                          : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                            isActive
                              ? 'border-blue-200 dark:border-blue-500/40 bg-white dark:bg-slate-900'
                              : 'border-slate-200/80 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/90'
                          }`}
                        >
                          {item.icon}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`truncate text-sm font-semibold ${
                              isActive
                                ? 'text-blue-950 dark:text-white'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {item.title}
                          </p>
                          {item.subtitle && (
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {item.subtitle}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {item.badge && (
                          <span className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {item.badge}
                          </span>
                        )}
                        {item.shortcut ? (
                          <kbd className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {item.shortcut}
                          </kbd>
                        ) : isActive ? (
                          <CornerDownLeft className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Keyboard Navigation Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/60 px-4 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">
                ↑↓
              </kbd>
              <span>Navigate</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">
                ↵
              </kbd>
              <span>Execute</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">
                Esc
              </kbd>
              <span>Close</span>
            </span>
          </div>
          {!vaultUnlocked && (
            <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
              Vault messages stay hidden until PIN-unlocked
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
