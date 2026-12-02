import { EmailVoiceNote } from '../types/email';
import {
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_UPLOAD_ENDPOINT,
  CLOUDINARY_UPLOAD_PRESET,
} from './attachments';

export const MAX_VOICE_DURATION_SECONDS = 60;
export const CLOUDINARY_VOICE_ASSET_FOLDER = 'dakbox_voice_notes';

export interface RecordedVoiceNote {
  blob: Blob;
  previewUrl: string;
  mimeType: string;
  extension: string;
  durationSeconds: number;
}

interface CloudinaryVoiceResponse {
  secure_url?: string;
  duration?: number;
  error?: { message?: string };
}

export function pickSupportedAudioMimeType(): {
  mimeType: string;
  extension: string;
} {
  if (
    typeof window === 'undefined' ||
    typeof MediaRecorder === 'undefined' ||
    typeof MediaRecorder.isTypeSupported !== 'function'
  ) {
    return { mimeType: '', extension: 'webm' };
  }

  const candidates: Array<{ mimeType: string; extension: string }> = [
    { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
    { mimeType: 'audio/webm', extension: 'webm' },
    { mimeType: 'audio/mp4', extension: 'mp4' },
  ];

  for (const candidate of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return candidate;
      }
    } catch {
      // Try next supported MIME type
    }
  }

  return { mimeType: '', extension: 'webm' };
}

export function formatVoiceDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return '0:00';
  }
  const rounded = Math.floor(totalSeconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function mapVoiceRecorderError(error: unknown): string {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name)
      : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone permission was denied. Please allow microphone access in your browser settings.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found on this device.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your microphone is currently in use by another application.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Unable to access the microphone to record a voice note.';
}

export function uploadVoiceNoteToCloudinary(
  blob: Blob,
  extension: string,
  durationSeconds: number,
  onProgress?: (percent: number) => void
): Promise<EmailVoiceNote> {
  return new Promise((resolve, reject) => {
    const cleanExt = extension === 'mp4' ? 'mp4' : 'webm';
    const fileName = `dakbox_voice_${Date.now()}.${cleanExt}`;
    const formData = new FormData();
    formData.append('file', blob, fileName);
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
    formData.append('asset_folder', CLOUDINARY_VOICE_ASSET_FOLDER);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', CLOUDINARY_UPLOAD_ENDPOINT);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const percent = Math.min(
          99,
          Math.max(1, Math.round((event.loaded / event.total) * 100))
        );
        onProgress?.(percent);
      }
    };

    xhr.onload = () => {
      let parsed: CloudinaryVoiceResponse | null = null;
      try {
        parsed = JSON.parse(xhr.responseText) as CloudinaryVoiceResponse;
      } catch {
        parsed = null;
      }

      const secureUrl = (parsed?.secure_url || '').trim();
      if (
        xhr.status >= 200 &&
        xhr.status < 300 &&
        secureUrl.startsWith(
          `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/`
        )
      ) {
        onProgress?.(100);
        const reportedDuration =
          typeof parsed?.duration === 'number' &&
          Number.isFinite(parsed.duration) &&
          parsed.duration > 0
            ? parsed.duration
            : durationSeconds;
        const clampedDuration = Math.max(
          1,
          Math.min(MAX_VOICE_DURATION_SECONDS, Math.round(reportedDuration))
        );
        resolve({
          url: secureUrl,
          durationSeconds: clampedDuration,
        });
        return;
      }

      const errorMessage =
        parsed?.error?.message ||
        `Voice note upload failed (HTTP ${xhr.status}).`;
      reject(new Error(errorMessage));
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network error while uploading voice note to Cloudinary. Check your connection and try again.'
        )
      );
    };

    xhr.onabort = () => {
      reject(new Error('Voice note upload was cancelled.'));
    };

    xhr.send(formData);
  });
}
