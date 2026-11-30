import { Timestamp } from 'firebase/firestore';

export const DAKBOX_DOMAIN = '@dakbox.com';
export const DISPLAY_NAME_MAX_LENGTH = 80;
export const FIRST_NAME_MAX_LENGTH = 40;
export const LAST_NAME_MAX_LENGTH = 40;
export const EMAIL_MIN_LENGTH = 12;
export const EMAIL_MAX_LENGTH = 128;

// Mirrors firebase-blueprint.json & firestore.rules validation pattern
export const USERNAME_PATTERN = /^[a-z0-9._-]+$/;
export const DAKBOX_EMAIL_PATTERN = /^[a-z0-9._-]+@dakbox\.com$/;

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

export interface UserDirectoryEntry {
  uid: string;
  email: string;
  displayName: string;
  isAlias?: boolean;
  createdAt?: Timestamp | null;
}

export interface UserProfile {
  uid: string;
  email: string;
  firstName?: string;
  lastName?: string;
  displayName: string;
  dob?: string;
  gender?: GenderOption;
  aliases?: string[];
  vaultPin?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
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

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3;
  label: 'Weak' | 'Medium' | 'Strong';
  checks: {
    minLength: boolean;
    hasCaseMix: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const minLength = password.length >= 8;
  const hasCaseMix = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);

  if (!password) {
    return {
      score: 0,
      label: 'Weak',
      checks: { minLength, hasCaseMix, hasNumber, hasSymbol },
    };
  }

  const criteriaCount = [hasCaseMix, hasNumber, hasSymbol, password.length >= 12].filter(
    Boolean
  ).length;

  if (!minLength || criteriaCount <= 1) {
    return {
      score: 1,
      label: 'Weak',
      checks: { minLength, hasCaseMix, hasNumber, hasSymbol },
    };
  }

  if (criteriaCount === 2 && password.length < 12) {
    return {
      score: 2,
      label: 'Medium',
      checks: { minLength, hasCaseMix, hasNumber, hasSymbol },
    };
  }

  return {
    score: 3,
    label: 'Strong',
    checks: { minLength, hasCaseMix, hasNumber, hasSymbol },
  };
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
      return 'This @dakbox.com username is already taken. Choose another username or sign in.';
    case 'auth/invalid-email':
      return 'Invalid username format. Use letters, numbers, dots, underscores, or hyphens.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect @dakbox.com username or password. Please try again.';
    case 'auth/user-disabled':
      return 'This DakBox account has been disabled.';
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
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback if SubtleCrypto is unavailable
  let h1 = 0xdeadbeef ^ uid.length;
  let h2 = 0x41c6ce57 ^ pin.length;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}
