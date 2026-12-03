import { Timestamp } from 'firebase/firestore';

export const DAKBOX_DOMAIN = '@dakbox.com';
export const SYSTEM_VERIFY_EMAIL = 'verify@dakbox.com';
export const SYSTEM_SECURITY_EMAIL = 'security@dakbox.com';
export const SYSTEM_TEAM_EMAIL = 'team@dakbox.com';
export const RESERVED_LOCAL_PARTS = ['verify', 'security', 'team'] as const;
export const DISPLAY_NAME_MAX_LENGTH = 80;
export const FIRST_NAME_MAX_LENGTH = 40;
export const LAST_NAME_MAX_LENGTH = 40;
export const EMAIL_MIN_LENGTH = 12;
export const EMAIL_MAX_LENGTH = 128;
export const RECOVERY_GMAIL_MAX_LENGTH = 254;
export const BRUTE_FORCE_MAX_ATTEMPTS = 5;
export const BRUTE_FORCE_COOLDOWN_MS = 60 * 1000;

// Mirrors firebase-blueprint.json & firestore.rules validation pattern
export const USERNAME_PATTERN = /^[a-z0-9._-]+$/;
export const DAKBOX_EMAIL_PATTERN = /^[a-z0-9._-]+@dakbox\.com$/;
export const RECOVERY_GMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const RECOVERY_KEY_PATTERN = /^DAK-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
export const RECOVERY_KEY_HASH_PATTERN = /^[a-f0-9]{64}$/;

export const GENDER_OPTIONS = [
  'Male (পুরুষ)',
  'Female (মহিলা)',
  'Hijra (হিজড়া)',
] as const;

export type GenderOption = (typeof GENDER_OPTIONS)[number];

export const MONTH_OPTIONS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
] as const;

export type AvailabilityStatus = 'available' | 'busy' | 'sleeping' | 'vacation';

export interface AvailabilityStatusOption {
  value: AvailabilityStatus;
  emoji: string;
  label: string;
  menuLabel: string;
}

export const AVAILABILITY_STATUS_OPTIONS: readonly AvailabilityStatusOption[] = [
  {
    value: 'available',
    emoji: '🟢',
    label: 'Available',
    menuLabel: 'Available 🟢',
  },
  {
    value: 'busy',
    emoji: '📚',
    label: 'Busy / Studying',
    menuLabel: 'Busy / Studying 📚',
  },
  {
    value: 'sleeping',
    emoji: '😴',
    label: 'Sleeping',
    menuLabel: 'Sleeping 😴',
  },
  {
    value: 'vacation',
    emoji: '🏖️',
    label: 'On Vacation',
    menuLabel: 'On Vacation 🏖️',
  },
] as const;

export function normalizeAvailabilityStatus(raw: unknown): AvailabilityStatus {
  if (
    raw === 'available' ||
    raw === 'busy' ||
    raw === 'sleeping' ||
    raw === 'vacation'
  ) {
    return raw;
  }
  return 'available';
}

export function getAvailabilityStatusOption(
  raw: unknown
): AvailabilityStatusOption {
  const status = normalizeAvailabilityStatus(raw);
  return (
    AVAILABILITY_STATUS_OPTIONS.find((opt) => opt.value === status) ??
    AVAILABILITY_STATUS_OPTIONS[0]
  );
}

export function buildTypingPairId(
  uidA: string,
  uidB: string
): { pairId: string; participants: [string, string] } {
  const sorted = [uidA, uidB].sort();
  return {
    pairId: sorted.join('_'),
    participants: [sorted[0], sorted[1]],
  };
}

export interface UserDirectoryEntry {
  uid: string;
  email: string;
  displayName: string;
  authEmail?: string;
  pendingAuthEmail?: string;
  isAlias?: boolean;
  availabilityStatus?: AvailabilityStatus;
  avatarUrl?: string | null;
  avatarColor?: string | null;
  avatarEmoji?: string | null;
  createdAt?: Timestamp | null;
}

export type AppLockTimeoutMinutes = 0 | 2 | 5 | 15;

export interface AppLockTimeoutOption {
  value: AppLockTimeoutMinutes;
  label: string;
}

export const APP_LOCK_TIMEOUT_OPTIONS: readonly AppLockTimeoutOption[] = [
  { value: 0, label: 'Off' },
  { value: 2, label: '2 Minutes' },
  { value: 5, label: '5 Minutes' },
  { value: 15, label: '15 Minutes' },
] as const;

export function normalizeAppLockTimeout(raw: unknown): AppLockTimeoutMinutes {
  if (raw === 0 || raw === 2 || raw === 5 || raw === 15) {
    return raw;
  }
  return 0;
}

export interface UserProfile {
  uid: string;
  dakboxEmail?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  displayName: string;
  dob?: string;
  gender?: GenderOption;
  aliases?: string[];
  vaultPin?: string;
  vaultPinHash?: string;
  recoveryGmail?: string;
  recoveryGmailVerified?: boolean;
  recoveryGmailVerifiedAt?: Timestamp | null;
  recoveryKeyHash?: string;
  availabilityStatus?: AvailabilityStatus;
  avatarUrl?: string | null;
  avatarColor?: string | null;
  avatarEmoji?: string | null;
  appLockPinHash?: string | null;
  appLockTimeoutMinutes?: AppLockTimeoutMinutes;
  hasCompletedTour?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export function resolveUserDakBoxEmail(
  userProfile: UserProfile | null | undefined,
  directoryProfile: UserDirectoryEntry | null | undefined,
  authEmailFallback: string | null | undefined
): string {
  const fromProfile = (userProfile?.dakboxEmail || userProfile?.email || '')
    .toLowerCase()
    .trim();
  if (fromProfile) return fromProfile;

  const fromDirectory = (directoryProfile?.email || '').toLowerCase().trim();
  if (fromDirectory) return fromDirectory;

  return (authEmailFallback || '').toLowerCase().trim();
}

export function maskEmailAddress(rawEmail: string): string {
  const clean = rawEmail.trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return clean;
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx);
  if (local.length <= 2) {
    return `${local[0]}***${domain}`;
  }
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(6, local.length - 2))}${domain}`;
}

export function normalizeUsernameInput(raw: string): string {
  const trimmed = raw.toLowerCase().trim();
  if (trimmed.endsWith(DAKBOX_DOMAIN)) {
    return trimmed.slice(0, -DAKBOX_DOMAIN.length);
  }
  return trimmed;
}

export function buildDakBoxEmail(username: string): string {
  return `${username.toLowerCase().trim()}${DAKBOX_DOMAIN}`;
}

export function isReservedDakBoxEmail(rawEmailOrLocal: string): boolean {
  const localPart = normalizeUsernameInput(rawEmailOrLocal);
  return (RESERVED_LOCAL_PARTS as readonly string[]).includes(localPart);
}

export function isVerifiedSystemMail(email: {
  type?: string;
  senderEmail?: string;
}): boolean {
  const sender = (email.senderEmail || '').trim().toLowerCase();
  return (
    (email.type === 'system_verify' &&
      (sender === SYSTEM_VERIFY_EMAIL || sender === SYSTEM_SECURITY_EMAIL)) ||
    sender === SYSTEM_TEAM_EMAIL
  );
}

export function containsExternalLinks(text: string): boolean {
  if (!text) return false;
  return /https?:\/\/[^\s<>"'`)\]]+/i.test(text);
}

export function validateUsername(rawUsername: string): string | null {
  const cleaned = rawUsername.toLowerCase().trim();
  if (!cleaned) {
    return 'Please enter a username.';
  }
  if (cleaned.includes('@') && !cleaned.endsWith(DAKBOX_DOMAIN)) {
    return 'External domains are not allowed. Enter your DakBox username only.';
  }
  const localPart = normalizeUsernameInput(cleaned);
  if (!localPart) {
    return 'Please enter a username before @dakbox.com.';
  }
  if (isReservedDakBoxEmail(localPart)) {
    return `${buildDakBoxEmail(localPart)} is a reserved DakBox system address.`;
  }
  if (!USERNAME_PATTERN.test(localPart)) {
    return 'Use only lowercase letters, numbers, dots (.), underscores (_), or hyphens (-).';
  }
  const fullEmail = buildDakBoxEmail(localPart);
  if (
    fullEmail.length < EMAIL_MIN_LENGTH ||
    fullEmail.length > EMAIL_MAX_LENGTH ||
    !DAKBOX_EMAIL_PATTERN.test(fullEmail)
  ) {
    return `Username must be between 1 and ${EMAIL_MAX_LENGTH - DAKBOX_DOMAIN.length} characters.`;
  }
  return null;
}

export function validateDisplayName(rawName: string): string | null {
  const trimmed = rawName.trim();
  if (!trimmed) {
    return 'Please enter your display name.';
  }
  if (trimmed.length > DISPLAY_NAME_MAX_LENGTH) {
    return `Display name must be ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

export function validateFirstName(rawFirstName: string): string | null {
  const trimmed = rawFirstName.trim();
  if (!trimmed) {
    return 'Enter your first name.';
  }
  if (trimmed.length > FIRST_NAME_MAX_LENGTH) {
    return `First name must be ${FIRST_NAME_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

export function validateLastName(rawLastName: string): string | null {
  const trimmed = rawLastName.trim();
  if (trimmed.length > LAST_NAME_MAX_LENGTH) {
    return `Last name must be ${LAST_NAME_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

export function buildFullDisplayName(firstName: string, lastName: string): string {
  const cleanFirst = firstName.trim();
  const cleanLast = lastName.trim();
  return cleanLast ? `${cleanFirst} ${cleanLast}` : cleanFirst;
}

export function validateDobAndAge(
  monthRaw: string,
  dayRaw: string,
  yearRaw: string
): { error: string | null; dob?: string } {
  if (!monthRaw || !dayRaw.trim() || !yearRaw.trim()) {
    return { error: 'Please fill in a complete date of birth (month, day, and year).' };
  }

  const month = Number(monthRaw);
  const day = Number(dayRaw);
  const year = Number(yearRaw);
  const currentYear = new Date().getFullYear();

  if (
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    year < 1900 ||
    year > currentYear
  ) {
    return { error: 'Please enter a valid date of birth.' };
  }

  const candidateDate = new Date(year, month - 1, day);
  const isRealDate =
    candidateDate.getFullYear() === year &&
    candidateDate.getMonth() === month - 1 &&
    candidateDate.getDate() === day;

  if (!isRealDate) {
    return { error: 'That calendar date does not exist. Please check the month and day.' };
  }

  const today = new Date();
  if (candidateDate > today) {
    return { error: 'Birthday cannot be in the future.' };
  }

  let age = today.getFullYear() - year;
  const monthDiff = today.getMonth() - (month - 1);
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
    age -= 1;
  }

  if (age < 13) {
    return {
      error: 'You must be at least 13 years old to create a DakBox account.',
    };
  }

  const formattedDob = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { error: null, dob: formattedDob };
}

export function validateGender(gender: string): string | null {
  if (!GENDER_OPTIONS.includes(gender as GenderOption)) {
    return 'Please select your gender.';
  }
  return null;
}

function sanitizeNamePart(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function generateUsernameCandidates(
  firstName: string,
  lastName: string,
  birthYearRaw?: string
): string[] {
  const first = sanitizeNamePart(firstName) || 'dakbox';
  const last = sanitizeNamePart(lastName);
  const yearDigits =
    birthYearRaw && /^\d{4}$/.test(birthYearRaw.trim())
      ? birthYearRaw.trim().slice(-2)
      : '';

  const rawPool: string[] = [];

  if (last) {
    rawPool.push(
      `${first}.${last}`,
      `${first}${last}`,
      `${first}_${last}`,
      `${first}.${last[0]}`,
      `${first[0]}.${last}`,
      `${last}.${first}`
    );
    if (yearDigits) {
      rawPool.push(`${first}.${last}${yearDigits}`, `${first}${last}${yearDigits}`);
    }
    for (let i = 1; i <= 12; i += 1) {
      rawPool.push(`${first}.${last}${i}`);
      rawPool.push(`${first}${last}${i * 7 + 10}`);
    }
  } else {
    rawPool.push(first);
    if (yearDigits) {
      rawPool.push(`${first}${yearDigits}`, `${first}.${yearDigits}`);
    }
    rawPool.push(`${first}.mail`, `${first}_box`, `${first}-dak`);
    for (let i = 10; i <= 99; i += 9) {
      rawPool.push(`${first}${i}`, `${first}.${i}`);
    }
  }

  const maxLocalLength = EMAIL_MAX_LENGTH - DAKBOX_DOMAIN.length;
  const seen = new Set<string>();
  const uniqueValid: string[] = [];

  for (const item of rawPool) {
    const trimmed = item.slice(0, maxLocalLength);
    if (!seen.has(trimmed) && validateUsername(trimmed) === null) {
      seen.add(trimmed);
      uniqueValid.push(trimmed);
    }
  }

  return uniqueValid;
}

export interface PasswordContext {
  firstName?: string;
  lastName?: string;
  username?: string;
}

const COMMON_WEAK_PASSWORDS = new Set<string>([
  '12345678',
  '123456789',
  '1234567890',
  '00000000',
  '11111111',
  '22222222',
  '87654321',
  'password',
  'password1',
  'password12',
  'password123',
  'password1234',
  'passw0rd',
  'p@ssword',
  'p@ssw0rd',
  'qwerty123',
  'qwerty1234',
  'qwertyuiop',
  '1q2w3e4r',
  '1qaz2wsx',
  'zaq12wsx',
  'admin123',
  'admin1234',
  'letmein1',
  'letmein123',
  'welcome1',
  'welcome123',
  'iloveyou',
  'iloveyou1',
  'abc12345',
  'abcd1234',
  'dakbox123',
  'dakbox1234',
  'monkey123',
  'dragon123',
  'baseball1',
  'football1',
  'sunshine1',
  'princess1',
  'superman1',
  'batman123',
  'trustno1',
  'test1234',
  'changeme',
  'changeme1',
  'pass1234',
]);

const WEAK_BASE_WORDS = new Set<string>([
  'password',
  'passw0rd',
  'qwerty',
  'qwertyuiop',
  'admin',
  'welcome',
  'letmein',
  'iloveyou',
  'dakbox',
  'changeme',
  'trustno',
  'football',
  'baseball',
  'princess',
  'sunshine',
  'monkey',
  'dragon',
  'superman',
  'batman',
  'abcdef',
  'abcd',
  'test',
  'pass',
]);

export function getSmartWeakPasswordError(
  password: string,
  context?: PasswordContext
): string | null {
  if (!password) return null;
  const lower = password.toLowerCase();

  if (COMMON_WEAK_PASSWORDS.has(lower)) {
    return 'This password is too common and easy to guess (e.g., "password", "12345678", "qwerty123"). Choose a unique password.';
  }

  const alphaPrefixMatch = lower.match(/^([a-z0-9]+?)[0-9!@#$%^&*._-]*$/);
  if (alphaPrefixMatch && WEAK_BASE_WORDS.has(alphaPrefixMatch[1])) {
    return 'This password is based on a very common word and is easy to guess. Choose a more unique password.';
  }

  if (/^(.)\1+$/.test(lower) || /^(0123456789|1234567890|abcdefgh)/i.test(lower)) {
    return 'Simple repeated or sequential passwords are blocked. Choose a more unique password.';
  }

  if (context) {
    const cleanFirst = (context.firstName || '').trim();
    if (cleanFirst.length >= 3 && lower.includes(cleanFirst.toLowerCase())) {
      return `Password cannot contain your first name ("${cleanFirst}").`;
    }

    const cleanLast = (context.lastName || '').trim();
    if (cleanLast.length >= 3 && lower.includes(cleanLast.toLowerCase())) {
      return `Password cannot contain your last name ("${cleanLast}").`;
    }

    const cleanUsername = normalizeUsernameInput(context.username || '');
    if (cleanUsername.length >= 3) {
      if (lower.includes(cleanUsername)) {
        return `Password cannot contain your DakBox username ("${cleanUsername}").`;
      }
      const usernameParts = cleanUsername
        .split(/[._-]+/)
        .filter((part) => part.length >= 3);
      for (const part of usernameParts) {
        if (lower.includes(part)) {
          return `Password cannot contain part of your DakBox username ("${part}").`;
        }
      }
    }
  }

  return null;
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3;
  label: 'Weak' | 'Medium' | 'Strong';
  weakReason: string | null;
  checks: {
    minLength: boolean;
    hasUppercase: boolean;
    hasLowercase: boolean;
    hasCaseMix: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
    notCommonOrPersonal: boolean;
  };
}

export function evaluatePasswordStrength(
  password: string,
  context?: PasswordContext
): PasswordStrengthResult {
  const minLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasCaseMix = hasUppercase && hasLowercase;
  const hasNumber = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);
  const weakReason = getSmartWeakPasswordError(password, context);
  const notCommonOrPersonal = password.length > 0 && weakReason === null;

  if (!password) {
    return {
      score: 0,
      label: 'Weak',
      weakReason: null,
      checks: {
        minLength,
        hasUppercase,
        hasLowercase,
        hasCaseMix,
        hasNumber,
        hasSymbol,
        notCommonOrPersonal: false,
      },
    };
  }

  const meetsPolicy =
    minLength && hasUppercase && hasLowercase && hasNumber && notCommonOrPersonal;
  const criteriaCount = [hasCaseMix, hasNumber, hasSymbol, password.length >= 12].filter(
    Boolean
  ).length;

  if (!meetsPolicy) {
    return {
      score: 1,
      label: 'Weak',
      weakReason,
      checks: {
        minLength,
        hasUppercase,
        hasLowercase,
        hasCaseMix,
        hasNumber,
        hasSymbol,
        notCommonOrPersonal,
      },
    };
  }

  if (criteriaCount <= 2 && password.length < 12) {
    return {
      score: 2,
      label: 'Medium',
      weakReason: null,
      checks: {
        minLength,
        hasUppercase,
        hasLowercase,
        hasCaseMix,
        hasNumber,
        hasSymbol,
        notCommonOrPersonal,
      },
    };
  }

  return {
    score: 3,
    label: 'Strong',
    weakReason: null,
    checks: {
      minLength,
      hasUppercase,
      hasLowercase,
      hasCaseMix,
      hasNumber,
      hasSymbol,
      notCommonOrPersonal,
    },
  };
}

export function isStrongPasswordValid(
  password: string,
  context?: PasswordContext
): boolean {
  const { checks } = evaluatePasswordStrength(password, context);
  return (
    checks.minLength &&
    checks.hasUppercase &&
    checks.hasLowercase &&
    checks.hasNumber &&
    checks.notCommonOrPersonal
  );
}

export function validateStrongPassword(
  password: string,
  context?: PasswordContext
): string | null {
  const smartError = getSmartWeakPasswordError(password, context);
  if (smartError) {
    return smartError;
  }
  const { checks } = evaluatePasswordStrength(password, context);
  if (!checks.minLength) {
    return 'Password must be at least 8 characters long.';
  }
  if (!checks.hasUppercase) {
    return 'Password must include at least 1 uppercase letter (A-Z).';
  }
  if (!checks.hasLowercase) {
    return 'Password must include at least 1 lowercase letter (a-z).';
  }
  if (!checks.hasNumber) {
    return 'Password must include at least 1 number (0-9).';
  }
  return null;
}

export function mapFirebaseAuthError(
  error: unknown,
  mode: 'login' | 'register'
): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return mode === 'register'
        ? 'This Recovery Gmail is already linked to another DakBox account.'
        : 'This email address is already linked to another DakBox account.';
    case 'auth/invalid-email':
      return mode === 'register'
        ? 'Enter a valid Recovery Gmail address (e.g., example@gmail.com).'
        : 'Invalid DakBox email or password.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid DakBox email or password.';
    case 'auth/user-disabled':
      return 'This DakBox account has been disabled.';
    case 'auth/requires-recent-login':
      return 'For your security, please verify your current password to continue.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/network-request-failed':
      return 'Network error while reaching authentication. Check your connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in the Firebase Console yet. Enable Authentication -> Sign-in method -> Email/Password for this project.';
    default:
      return mode === 'register'
        ? 'Could not create your DakBox account. Please verify your details and try again.'
        : 'Could not sign in to DakBox. Please check your credentials and try again.';
  }
}

export function generateRandomAliasLocalPart(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `ghost_${num}`;
}

export async function hashVaultPin(uid: string, pin: string): Promise<string> {
  const input = `${uid}:${pin}`;
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error(
      'Web Crypto API is unavailable in this browser to hash your Secret Vault PIN.'
    );
  }
  const encoded = new TextEncoder().encode(input);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashAppLockPin(
  uid: string,
  pin: string
): Promise<string> {
  const input = `${uid}:applock:${pin}`;
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error(
      'Web Crypto API is unavailable in this browser to hash your Screen Lock PIN.'
    );
  }
  const encoded = new TextEncoder().encode(input);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function normalizeRecoveryGmail(rawEmail: string): string {
  return rawEmail.trim().toLowerCase();
}

export function validateRecoveryGmail(rawEmail: string): string | null {
  const cleaned = normalizeRecoveryGmail(rawEmail);
  if (!cleaned) {
    return 'Please enter a Recovery Gmail address (e.g., example@gmail.com).';
  }
  if (
    cleaned.length < 5 ||
    cleaned.length > RECOVERY_GMAIL_MAX_LENGTH ||
    !RECOVERY_GMAIL_PATTERN.test(cleaned)
  ) {
    return 'Enter a valid recovery email address (e.g., example@gmail.com).';
  }
  if (cleaned.endsWith(DAKBOX_DOMAIN)) {
    return 'Use an external recovery email (e.g., example@gmail.com), not a @dakbox.com address.';
  }
  return null;
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRecoveryGroup(length: number): string {
  const chars: string[] = [];
  const maxValid = Math.floor(256 / RECOVERY_ALPHABET.length) * RECOVERY_ALPHABET.length;
  const buf = new Uint8Array(length * 2);

  while (chars.length < length) {
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(buf);
      for (let i = 0; i < buf.length && chars.length < length; i += 1) {
        if (buf[i] < maxValid) {
          chars.push(RECOVERY_ALPHABET[buf[i] % RECOVERY_ALPHABET.length]);
        }
      }
    } else {
      chars.push(
        RECOVERY_ALPHABET[Math.floor(Math.random() * RECOVERY_ALPHABET.length)]
      );
    }
  }

  return chars.join('');
}

export function generateBackupRecoveryKey(): string {
  return `DAK-${generateRecoveryGroup(4)}-${generateRecoveryGroup(4)}-${generateRecoveryGroup(4)}`;
}

export async function hashRecoveryKey(recoveryKey: string): Promise<string> {
  const normalized = recoveryKey.trim().toUpperCase();
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error(
      'Web Crypto API is unavailable in this browser to hash your recovery key.'
    );
  }
  const encoded = new TextEncoder().encode(normalized);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function buildRecoveryBackupContent(
  dakboxEmail: string,
  recoveryKey: string,
  recoveryGmail?: string
): string {
  const lines = [
    'DAKBOX ACCOUNT RECOVERY BACKUP',
    '==============================',
    '',
    `DakBox Address : ${dakboxEmail}`,
    `Recovery Key   : ${recoveryKey}`,
  ];
  if (recoveryGmail) {
    lines.push(`Recovery Email : ${recoveryGmail}`);
  }
  lines.push(
    `Generated On   : ${new Date().toISOString()}`,
    '',
    'IMPORTANT:',
    '- Keep this key in a safe, offline location (password manager or printed copy).',
    '- DakBox stores only a SHA-256 cryptographic hash of this key.',
    '- Anyone with this Recovery Key can verify ownership of your DakBox account.',
    ''
  );
  return lines.join('\n');
}

export function downloadRecoveryBackupFile(
  dakboxEmail: string,
  recoveryKey: string,
  recoveryGmail?: string
): void {
  const content = buildRecoveryBackupContent(
    dakboxEmail,
    recoveryKey,
    recoveryGmail
  );
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const localPart = normalizeUsernameInput(dakboxEmail) || 'account';
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `dakbox-recovery-key-${localPart}.txt`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function validateFullDakBoxEmail(rawEmail: string): string | null {
  const cleaned = rawEmail.trim().toLowerCase();
  if (!cleaned) {
    return 'Please enter your DakBox email address.';
  }
  if (!cleaned.includes('@')) {
    return 'Enter your full DakBox email address (e.g., rahim@dakbox.com).';
  }
  if (
    cleaned.length < EMAIL_MIN_LENGTH ||
    cleaned.length > EMAIL_MAX_LENGTH ||
    !DAKBOX_EMAIL_PATTERN.test(cleaned)
  ) {
    return 'Enter a valid @dakbox.com email address (e.g., rahim@dakbox.com).';
  }
  return null;
}

export function normalizeRecoveryKeyInput(rawKey: string): string {
  return rawKey.trim().toUpperCase();
}

export function validateRecoveryKey(rawKey: string): string | null {
  const normalized = normalizeRecoveryKeyInput(rawKey);
  if (!normalized) {
    return 'Please enter your Backup Recovery Key (e.g., DAK-XXXX-XXXX-XXXX).';
  }
  if (!RECOVERY_KEY_PATTERN.test(normalized)) {
    return 'Enter a valid Recovery Key in DAK-XXXX-XXXX-XXXX format.';
  }
  return null;
}

export async function generateEmailProof(params: {
  senderEmail: string;
  recipientEmail: string;
  subject: string;
  body: string;
  sentAt?: number;
  attachments?: Array<{ name: string; url: string }>;
  encryptedPayload?: { ciphertext: string; iv: string; salt: string };
  voiceNoteUrl?: string;
}): Promise<{
  proofHash: string;
  originalSnapshot: {
    subject: string;
    body: string;
    sentAt: number;
    attachments?: Array<{ name: string; url: string }>;
    encryptedPayload?: { ciphertext: string; iv: string; salt: string };
    voiceNote?: { url: string };
  };
  editHistory: [];
}> {
  const sentAt = params.sentAt ?? Date.now();
  const snapshotAttachments =
    params.attachments && params.attachments.length > 0
      ? params.attachments.map((att) => ({
          name: att.name,
          url: att.url,
        }))
      : undefined;
  const snapshotEncryptedPayload = params.encryptedPayload
    ? {
        ciphertext: params.encryptedPayload.ciphertext,
        iv: params.encryptedPayload.iv,
        salt: params.encryptedPayload.salt,
      }
    : undefined;
  const snapshotVoiceNote =
    params.voiceNoteUrl && params.voiceNoteUrl.trim()
      ? { url: params.voiceNoteUrl.trim() }
      : undefined;
  const attachmentSignature = snapshotAttachments
    ? JSON.stringify(snapshotAttachments)
    : '';
  const encryptedSignature = snapshotEncryptedPayload
    ? JSON.stringify(snapshotEncryptedPayload)
    : '';
  const voiceNoteSignature = snapshotVoiceNote ? snapshotVoiceNote.url : '';
  const payload = `${params.senderEmail}${params.recipientEmail}${params.subject}${params.body}${sentAt}${attachmentSignature}${encryptedSignature}${voiceNoteSignature}`;
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error(
      'Web Crypto API is unavailable in this browser to generate a tamper-proof message signature.'
    );
  }
  const encoded = new TextEncoder().encode(payload);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  const hex16 = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16)
    .toUpperCase();

  return {
    proofHash: `DAK-PROOF-${hex16}`,
    originalSnapshot: {
      subject: params.subject,
      body: params.body,
      sentAt,
      ...(snapshotAttachments ? { attachments: snapshotAttachments } : {}),
      ...(snapshotEncryptedPayload
        ? { encryptedPayload: snapshotEncryptedPayload }
        : {}),
      ...(snapshotVoiceNote ? { voiceNote: snapshotVoiceNote } : {}),
    },
    editHistory: [],
  };
}
