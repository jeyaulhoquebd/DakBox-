import {
  doc,
  getDoc,
  deleteDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import {
  AvailabilityStatus,
  buildDakBoxEmail,
  DAKBOX_EMAIL_PATTERN,
  DISPLAY_NAME_MAX_LENGTH,
  EMAIL_MAX_LENGTH,
  EMAIL_MIN_LENGTH,
  isReservedDakBoxEmail,
  normalizeAvailabilityStatus,
  normalizeUsernameInput,
  UserDirectoryEntry,
  validateUsername,
} from './dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from './firestoreErrors';

export const CONTACT_NOTE_MAX_LENGTH = 200;
const CLOUDINARY_AVATAR_PATTERN = /^https:\/\/res\.cloudinary\.com\/c30gd0wd\/.+$/;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export interface ContactEntry {
  id: string;
  ownerUid: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
  avatarColor?: string | null;
  avatarEmoji?: string | null;
  availabilityStatus?: AvailabilityStatus;
  note?: string | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export async function hashContactId(rawEmail: string): Promise<string> {
  const normalized = rawEmail.trim().toLowerCase();
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error(
      'Web Crypto API is unavailable in this browser to hash contact IDs.'
    );
  }
  const encoded = new TextEncoder().encode(normalized);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function sanitizeContactAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (
    trimmed.length >= 30 &&
    trimmed.length <= 1000 &&
    CLOUDINARY_AVATAR_PATTERN.test(trimmed)
  ) {
    return trimmed;
  }
  return null;
}

export function sanitizeContactAvatarColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return HEX_COLOR_PATTERN.test(trimmed) ? trimmed : null;
}

export function sanitizeContactAvatarEmoji(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 32);
}

export function mapContactDoc(
  id: string,
  data: Record<string, unknown>
): ContactEntry {
  const toDate = (val: unknown): Date | null => {
    if (!val) return null;
    if (val instanceof Timestamp) return val.toDate();
    if (
      typeof val === 'object' &&
      'toDate' in val &&
      typeof (val as { toDate?: unknown }).toDate === 'function'
    ) {
      return (val as { toDate: () => Date }).toDate();
    }
    if (val instanceof Date) return val;
    return null;
  };

  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const displayName =
    typeof data.displayName === 'string' && data.displayName.trim()
      ? data.displayName.trim()
      : email;

  return {
    id,
    ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : '',
    email,
    displayName,
    avatarUrl: sanitizeContactAvatarUrl(data.avatarUrl),
    avatarColor: sanitizeContactAvatarColor(data.avatarColor),
    avatarEmoji: sanitizeContactAvatarEmoji(data.avatarEmoji),
    availabilityStatus: normalizeAvailabilityStatus(data.availabilityStatus),
    note: typeof data.note === 'string' && data.note.trim() ? data.note.trim() : null,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export function resolveValidContactEmail(rawInput: string): {
  email: string | null;
  error: string | null;
} {
  const trimmed = rawInput.trim().toLowerCase();
  const validationError = validateUsername(trimmed);
  if (validationError) {
    return { email: null, error: validationError };
  }
  const localPart = normalizeUsernameInput(trimmed);
  const fullEmail = trimmed.includes('@') ? trimmed : buildDakBoxEmail(localPart);
  if (
    fullEmail.length < EMAIL_MIN_LENGTH ||
    fullEmail.length > EMAIL_MAX_LENGTH ||
    !DAKBOX_EMAIL_PATTERN.test(fullEmail) ||
    isReservedDakBoxEmail(fullEmail)
  ) {
    return {
      email: null,
      error: 'Enter a valid non-reserved @dakbox.com address.',
    };
  }
  return { email: fullEmail, error: null };
}

export async function saveDakBoxContact(params: {
  ownerUid: string;
  email: string;
  displayName?: string | null;
  directoryEntry?: UserDirectoryEntry | null;
  note?: string | null;
}): Promise<ContactEntry> {
  const { email: cleanEmail, error } = resolveValidContactEmail(params.email);
  if (error || !cleanEmail) {
    throw new Error(error || 'Invalid @dakbox.com contact address.');
  }

  let verifiedDirectoryEntry = params.directoryEntry ?? null;
  if (!verifiedDirectoryEntry) {
    const dirPath = `user_directory/${cleanEmail}`;
    try {
      const dirSnap = await getDoc(doc(db, 'user_directory', cleanEmail));
      if (!dirSnap.exists()) {
        throw new Error(
          'No DakBox user found with this address (or the alias was burned).'
        );
      }
      verifiedDirectoryEntry = dirSnap.data() as UserDirectoryEntry;
    } catch (err) {
      if (isPermissionError(err)) {
        handleFirestoreError(err, OperationType.GET, dirPath);
      }
      throw err;
    }
  }

  const contactId = await hashContactId(cleanEmail);
  const contactPath = `users/${params.ownerUid}/contacts/${contactId}`;
  const contactRef = doc(db, 'users', params.ownerUid, 'contacts', contactId);

  const resolvedDisplayName = (
    verifiedDirectoryEntry?.displayName ||
    params.displayName ||
    cleanEmail
  )
    .trim()
    .slice(0, DISPLAY_NAME_MAX_LENGTH) || cleanEmail;

  const avatarUrl = sanitizeContactAvatarUrl(verifiedDirectoryEntry?.avatarUrl);
  const avatarColor = sanitizeContactAvatarColor(verifiedDirectoryEntry?.avatarColor);
  const avatarEmoji = sanitizeContactAvatarEmoji(verifiedDirectoryEntry?.avatarEmoji);
  const availabilityStatus = normalizeAvailabilityStatus(
    verifiedDirectoryEntry?.availabilityStatus
  );
  const cleanNote =
    typeof params.note === 'string' && params.note.trim()
      ? params.note.trim().slice(0, CONTACT_NOTE_MAX_LENGTH)
      : null;

  try {
    const existingSnap = await getDoc(contactRef);
    if (existingSnap.exists()) {
      await updateDoc(contactRef, {
        displayName: resolvedDisplayName,
        avatarUrl,
        avatarColor,
        avatarEmoji,
        availabilityStatus,
        ...(params.note !== undefined ? { note: cleanNote } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(contactRef, {
        ownerUid: params.ownerUid,
        email: cleanEmail,
        displayName: resolvedDisplayName,
        avatarUrl,
        avatarColor,
        avatarEmoji,
        availabilityStatus,
        note: cleanNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, contactPath);
    }
    throw err;
  }

  return {
    id: contactId,
    ownerUid: params.ownerUid,
    email: cleanEmail,
    displayName: resolvedDisplayName,
    avatarUrl,
    avatarColor,
    avatarEmoji,
    availabilityStatus,
    note: cleanNote,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export async function removeDakBoxContact(
  ownerUid: string,
  contactIdOrEmail: string,
  isEmail = false
): Promise<void> {
  const contactId = isEmail
    ? await hashContactId(contactIdOrEmail)
    : contactIdOrEmail;
  const contactPath = `users/${ownerUid}/contacts/${contactId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerUid, 'contacts', contactId));
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.DELETE, contactPath);
    }
    throw err;
  }
}
