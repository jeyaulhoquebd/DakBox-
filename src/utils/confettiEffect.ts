import confetti from 'canvas-confetti';

const CELEBRATED_STORAGE_PREFIX = 'dakbox_celebrated_emails_';

export function launchCelebrationConfetti(): void {
  if (typeof window === 'undefined') return;

  try {
    const colors = [
      '#2563eb',
      '#f59e0b',
      '#ec4899',
      '#10b981',
      '#8b5cf6',
      '#ef4444',
    ];

    void confetti({
      particleCount: 85,
      spread: 75,
      origin: { y: 0.6 },
      colors,
      zIndex: 9999,
      disableForReducedMotion: true,
    });

    window.setTimeout(() => {
      void confetti({
        particleCount: 45,
        angle: 60,
        spread: 55,
        origin: { x: 0.1, y: 0.65 },
        colors,
        zIndex: 9999,
        disableForReducedMotion: true,
      });
      void confetti({
        particleCount: 45,
        angle: 120,
        spread: 55,
        origin: { x: 0.9, y: 0.65 },
        colors,
        zIndex: 9999,
        disableForReducedMotion: true,
      });
    }, 180);
  } catch {
    // Ignore canvas errors in unsupported environments
  }
}

export function hasCelebratedEmail(uid: string, emailId: string): boolean {
  if (typeof window === 'undefined' || !uid || !emailId) return false;
  try {
    const raw = window.localStorage.getItem(
      `${CELEBRATED_STORAGE_PREFIX}${uid}`
    );
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.includes(emailId);
  } catch {
    return false;
  }
}

export function markEmailCelebrated(uid: string, emailId: string): void {
  if (typeof window === 'undefined' || !uid || !emailId) return;
  try {
    const key = `${CELEBRATED_STORAGE_PREFIX}${uid}`;
    const raw = window.localStorage.getItem(key);
    const existing: unknown = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(existing)
      ? existing.filter((item): item is string => typeof item === 'string')
      : [];
    if (!safeList.includes(emailId)) {
      const next = [...safeList.slice(-199), emailId];
      window.localStorage.setItem(key, JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors
  }
}
