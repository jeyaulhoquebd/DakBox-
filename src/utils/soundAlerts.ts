type AudioContextConstructor = typeof AudioContext;

let sharedAudioContext: AudioContext | null = null;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new Ctor();
  }
  return sharedAudioContext;
}

export async function unlockAudioContext(): Promise<void> {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  } catch {
    // Ignore autoplay unlock errors when triggered outside user gesture
  }
}

/**
 * Generates a soft, pleasant two-tone crystal chime using the Web Audio API
 * with zero external audio assets.
 */
export async function playNewEmailChime(): Promise<void> {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const notes: ReadonlyArray<{
      freq: number;
      startOffset: number;
      duration: number;
      peakGain: number;
    }> = [
      { freq: 659.25, startOffset: 0, duration: 0.38, peakGain: 0.09 }, // E5
      { freq: 987.77, startOffset: 0.095, duration: 0.48, peakGain: 0.08 }, // B5
      { freq: 1318.51, startOffset: 0.16, duration: 0.42, peakGain: 0.035 }, // E6 subtle shimmer
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + note.startOffset;
      const end = start + note.duration;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(note.peakGain, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(end + 0.02);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    }
  } catch {
    // Gracefully ignore audio playback errors
  }
}

export type BrowserNotificationPermissionState =
  | NotificationPermission
  | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const permission = await window.Notification.requestPermission();
    return permission;
  } catch {
    return getBrowserNotificationPermission();
  }
}

interface NewEmailNotificationOptions {
  senderName: string;
  subject: string;
  emailId: string;
  onSelect?: () => void;
}

export function showNewEmailBrowserNotification({
  senderName,
  subject,
  emailId,
  onSelect,
}: NewEmailNotificationOptions): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;
  if (typeof document !== 'undefined' && !document.hidden) return;

  try {
    const cleanSender = senderName.trim() || 'Someone';
    const cleanSubject = subject.trim() || '(No subject)';
    const notification = new window.Notification(
      `New email from ${cleanSender}`,
      {
        body: cleanSubject,
        icon: '/assets/aistudio/Glossy_DakBox_Mailbox_Icon_2a703ed0.png',
        tag: `dakbox-email-${emailId}`,
      }
    );

    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors
      }
      onSelect?.();
      notification.close();
    };
  } catch {
    // Mobile browsers without direct Notification constructor support
  }
}
