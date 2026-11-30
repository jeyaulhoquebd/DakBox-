import { Timestamp } from 'firebase/firestore';

export const DAKBOX_DOMAIN = '@dakbox.com';
export const DISPLAY_NAME_MAX_LENGTH = 80;
export const EMAIL_MIN_LENGTH = 12;
export const EMAIL_MAX_LENGTH = 128;

// Mirrors firebase-blueprint.json & firestore.rules validation pattern
export const USERNAME_PATTERN = /^[a-z0-9._-]+$/;
export const DAKBOX_EMAIL_PATTERN = /^[a-z0-9._-]+@dakbox\.com$/;

export interface UserDirectoryEntry {
  uid: string;
  email: string;
  displayName: string;
  createdAt?: Timestamp | null;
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
