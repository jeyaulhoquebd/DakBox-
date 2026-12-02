import { DAKBOX_EMAIL_PATTERN } from './dakboxAuth';

export const SAVED_ACCOUNTS_STORAGE_KEY = 'dakbox_saved_accounts';
export const PREFILL_LOGIN_STORAGE_KEY = 'dakbox_prefill_login_email';

/**
 * Strictly public display metadata stored in localStorage for the Gmail-style
 * Saved Accounts switcher. Passwords, credentials, and recovery PII are NEVER stored.
 */
export interface SavedAccountMetadata {
  dakboxEmail: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string | null;
  avatarEmoji: string | null;
}

function sanitizeSavedAccount(raw: unknown): SavedAccountMetadata | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const dakboxEmail =
    typeof record.dakboxEmail === 'string'
      ? record.dakboxEmail.trim().toLowerCase()
      : '';
  if (!dakboxEmail || !DAKBOX_EMAIL_PATTERN.test(dakboxEmail)) {
    return null;
  }

  const displayNameRaw =
    typeof record.displayName === 'string' ? record.displayName.trim() : '';
  const displayName = (displayNameRaw || dakboxEmail).slice(0, 80);

  const avatarUrl =
    typeof record.avatarUrl === 'string' &&
    record.avatarUrl.startsWith('https://res.cloudinary.com/c30gd0wd/')
      ? record.avatarUrl.slice(0, 1000)
      : null;

  const avatarColor =
    typeof record.avatarColor === 'string' &&
    /^#[0-9a-fA-F]{6}$/.test(record.avatarColor)
      ? record.avatarColor
      : null;

  const avatarEmoji =
    typeof record.avatarEmoji === 'string' && record.avatarEmoji.trim()
      ? record.avatarEmoji.trim().slice(0, 32)
      : null;

  return {
    dakboxEmail,
    displayName,
    avatarUrl,
    avatarColor,
    avatarEmoji,
  };
}

export function getSavedAccounts(): SavedAccountMetadata[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: SavedAccountMetadata[] = [];
    for (const item of parsed) {
      const clean = sanitizeSavedAccount(item);
      if (clean && !seen.has(clean.dakboxEmail)) {
        seen.add(clean.dakboxEmail);
        result.push(clean);
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function upsertSavedAccount(
  account: SavedAccountMetadata
): SavedAccountMetadata[] {
  const clean = sanitizeSavedAccount(account);
  if (!clean || typeof window === 'undefined') {
    return getSavedAccounts();
  }
  const existing = getSavedAccounts().filter(
    (item) => item.dakboxEmail !== clean.dakboxEmail
  );
  const next = [clean, ...existing].slice(0, 10);
  try {
    window.localStorage.setItem(
      SAVED_ACCOUNTS_STORAGE_KEY,
      JSON.stringify(next)
    );
  } catch {
    // Ignore storage quota or privacy mode errors
  }
  return next;
}

export function removeSavedAccount(
  dakboxEmail: string
): SavedAccountMetadata[] {
  const target = dakboxEmail.trim().toLowerCase();
  const next = getSavedAccounts().filter(
    (item) => item.dakboxEmail !== target
  );
  if (typeof window !== 'undefined') {
    try {
      if (next.length === 0) {
        window.localStorage.removeItem(SAVED_ACCOUNTS_STORAGE_KEY);
      } else {
        window.localStorage.setItem(
          SAVED_ACCOUNTS_STORAGE_KEY,
          JSON.stringify(next)
        );
      }
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

export function setPendingPrefillLoginEmail(dakboxEmail: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = (dakboxEmail || '').trim().toLowerCase();
    if (!clean) {
      window.sessionStorage.removeItem(PREFILL_LOGIN_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(PREFILL_LOGIN_STORAGE_KEY, clean);
    }
  } catch {
    // Ignore sessionStorage errors
  }
}

export function consumePendingPrefillLoginEmail(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PREFILL_LOGIN_STORAGE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(PREFILL_LOGIN_STORAGE_KEY);
    const clean = raw.trim().toLowerCase();
    return DAKBOX_EMAIL_PATTERN.test(clean) ? clean : null;
  } catch {
    return null;
  }
}
