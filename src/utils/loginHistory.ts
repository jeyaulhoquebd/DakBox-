import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import {
  generateEmailProof,
  SYSTEM_SECURITY_EMAIL,
} from './dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from './firestoreErrors';

export const DEVICE_ID_STORAGE_KEY = 'dakbox_device_id';
export const MAX_LOGIN_HISTORY_ENTRIES = 10;

const VALID_DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

export interface LoginHistoryRecord {
  id: string;
  deviceLabel: string;
  deviceId: string;
  loggedInAt: Date | null;
}

export function parseDeviceLabel(userAgentInput?: string): string {
  const ua =
    userAgentInput ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '');

  let browser = 'Web Browser';
  if (/Edg\//i.test(ua) || /Edge\//i.test(ua)) {
    browser = 'Edge';
  } else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/SamsungBrowser/i.test(ua)) {
    browser = 'Samsung Internet';
  } else if (/Firefox\/|FxiOS\//i.test(ua)) {
    browser = 'Firefox';
  } else if (/Chrome\/|CriOS\//i.test(ua)) {
    browser = 'Chrome';
  } else if (/Safari\//i.test(ua)) {
    browser = 'Safari';
  }

  let os = 'Unknown Device';
  if (/iPhone/i.test(ua)) {
    os = 'iPhone';
  } else if (/iPad/i.test(ua)) {
    os = 'iPad';
  } else if (/Android/i.test(ua)) {
    os = 'Android';
  } else if (/Windows/i.test(ua)) {
    os = 'Windows';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    os = 'Mac';
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }

  return `${browser} on ${os}`.slice(0, 120);
}

function generateDeviceId(): string {
  if (
    typeof window !== 'undefined' &&
    typeof window.crypto?.randomUUID === 'function'
  ) {
    return `dev_${window.crypto.randomUUID()}`.slice(0, 128);
  }
  const randomPart = Math.random().toString(36).slice(2, 12);
  const timePart = Date.now().toString(36);
  return `dev_${timePart}_${randomPart}`.slice(0, 128);
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') {
    return generateDeviceId();
  }
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && VALID_DEVICE_ID_REGEX.test(existing)) {
      return existing;
    }
    const created = generateDeviceId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return generateDeviceId();
  }
}

export function getExistingDeviceId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    return existing && VALID_DEVICE_ID_REGEX.test(existing) ? existing : null;
  } catch {
    return null;
  }
}

function toDateOrNull(value: unknown): Date | null {
  if (value instanceof Timestamp) {
    return value.toDate();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      return (value as { toDate: () => Date }).toDate();
    } catch {
      return null;
    }
  }
  return null;
}

export async function recordInitialSignUpDevice(uid: string): Promise<void> {
  if (!uid) return;
  const deviceId = getOrCreateDeviceId();
  const deviceLabel = parseDeviceLabel();
  const historyPath = `users/${uid}/login_history`;

  try {
    await addDoc(collection(db, 'users', uid, 'login_history'), {
      deviceLabel,
      deviceId,
      loggedInAt: serverTimestamp(),
    });
  } catch (error) {
    if (isPermissionError(error)) {
      handleFirestoreError(error, OperationType.CREATE, historyPath);
    }
  }
}

export async function recordSignInHistoryAndAlert(params: {
  uid: string;
  dakboxEmail: string;
  displayName: string;
  emailVerified?: boolean;
  isLegacyAccount?: boolean;
}): Promise<void> {
  const { uid, dakboxEmail, displayName, emailVerified, isLegacyAccount } =
    params;
  if (!uid || !dakboxEmail) return;

  const deviceId = getOrCreateDeviceId();
  const deviceLabel = parseDeviceLabel();
  const historyCollection = collection(db, 'users', uid, 'login_history');
  const historyPath = `users/${uid}/login_history`;

  let existingDocs: Array<{ id: string; deviceId: string }> = [];
  try {
    const snap = await getDocs(
      query(historyCollection, orderBy('loggedInAt', 'desc'), limit(25))
    );
    existingDocs = snap.docs.map((docSnap) => ({
      id: docSnap.id,
      deviceId: String(docSnap.data().deviceId ?? ''),
    }));
  } catch (error) {
    if (isPermissionError(error)) {
      handleFirestoreError(error, OperationType.LIST, historyPath);
    }
    return;
  }

  const hasSeenDevice = existingDocs.some(
    (entry) => entry.deviceId === deviceId
  );
  const hasCompletedInitialSignUp = Boolean(
    isLegacyAccount || emailVerified || existingDocs.length > 0
  );

  try {
    await addDoc(historyCollection, {
      deviceLabel,
      deviceId,
      loggedInAt: serverTimestamp(),
    });
  } catch (error) {
    if (isPermissionError(error)) {
      handleFirestoreError(error, OperationType.CREATE, historyPath);
    }
    return;
  }

  // Keep only the latest 10 login_history entries (9 previous + 1 newly added)
  const staleEntries = existingDocs.slice(MAX_LOGIN_HISTORY_ENTRIES - 1);
  if (staleEntries.length > 0) {
    await Promise.allSettled(
      staleEntries.map((stale) =>
        deleteDoc(doc(db, 'users', uid, 'login_history', stale.id))
      )
    );
  }

  if (!hasSeenDevice && hasCompletedInitialSignUp) {
    const cleanEmail = dakboxEmail.trim().toLowerCase();
    const cleanName = (displayName || cleanEmail).trim().slice(0, 80);
    const subject = 'New Login Alert 🛡️';
    const timeFormatted = new Date().toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    const body =
      `A new sign-in was detected from ${deviceLabel} on ${timeFormatted}.\n\n` +
      `Account: ${cleanEmail}\n` +
      `Device ID: ${deviceId}\n\n` +
      `If this was you, no action is needed. If you do not recognize this sign-in, open Profile & Security Center to review Recent Login History and update your account credentials.`;

    try {
      const proof = await generateEmailProof({
        senderEmail: SYSTEM_SECURITY_EMAIL,
        recipientEmail: cleanEmail,
        subject,
        body,
      });

      await addDoc(collection(db, 'emails'), {
        ownerUid: uid,
        senderUid: uid,
        senderEmail: SYSTEM_SECURITY_EMAIL,
        senderName: 'DakBox Security',
        recipientUid: uid,
        recipientEmail: cleanEmail,
        recipientName: cleanName,
        folder: 'inbox',
        isRead: false,
        isStarred: false,
        type: 'system_verify',
        subject,
        body,
        proofHash: proof.proofHash,
        originalSnapshot: proof.originalSnapshot,
        editHistory: proof.editHistory,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      if (isPermissionError(error)) {
        handleFirestoreError(error, OperationType.CREATE, 'emails');
      }
    }
  }
}

export async function fetchRecentLoginHistory(
  uid: string
): Promise<LoginHistoryRecord[]> {
  if (!uid) return [];
  const historyPath = `users/${uid}/login_history`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'login_history'),
        orderBy('loggedInAt', 'desc'),
        limit(MAX_LOGIN_HISTORY_ENTRIES)
      )
    );
    return snap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        deviceLabel: String(data.deviceLabel ?? 'Unknown Device'),
        deviceId: String(data.deviceId ?? ''),
        loggedInAt: toDateOrNull(data.loggedInAt),
      };
    });
  } catch (error) {
    if (isPermissionError(error)) {
      handleFirestoreError(error, OperationType.LIST, historyPath);
    }
    throw error;
  }
}
