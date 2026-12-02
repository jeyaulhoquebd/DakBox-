import {
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_UPLOAD_ENDPOINT,
  CLOUDINARY_UPLOAD_PRESET,
  isSupportedImageFile,
} from './attachments';

export const AVATAR_ASSET_FOLDER = 'dakbox_avatars';
export const AVATAR_MAX_DIMENSION = 256;
export const AVATAR_COMPRESSION_QUALITY = 0.82;
export const AVATAR_MAX_RAW_BYTES = 20 * 1024 * 1024;
export const AVATAR_MAX_UPLOADED_BYTES = 2 * 1024 * 1024;

export interface AvatarColorSwatch {
  hex: string;
  label: string;
}

export const AVATAR_COLOR_SWATCHES: readonly AvatarColorSwatch[] = [
  { hex: '#2563EB', label: 'Royal Blue' },
  { hex: '#059669', label: 'Emerald' },
  { hex: '#0891B2', label: 'Ocean Cyan' },
  { hex: '#4F46E5', label: 'Indigo' },
  { hex: '#7C3AED', label: 'Violet' },
  { hex: '#D97706', label: 'Amber' },
  { hex: '#E11D48', label: 'Crimson Rose' },
  { hex: '#0F172A', label: 'Midnight Slate' },
] as const;

export const AVATAR_EMOJI_OPTIONS = [
  '🚀',
  '📬',
  '🛡️',
  '⚡',
  '🌟',
  '🦊',
  '🐱',
  '🦉',
  '🐼',
  '🌊',
  '🔥',
  '💎',
  '🎯',
  '🎨',
  '🎧',
  '🌿',
] as const;

export interface AvatarConfig {
  avatarUrl: string | null;
  avatarColor: string;
  avatarEmoji: string | null;
}

export function isValidHexColor(raw: unknown): raw is string {
  return typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw);
}

export function getDeterministicAvatarColor(seed: string): string {
  const clean = seed.trim().toLowerCase() || 'dakbox';
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLOR_SWATCHES[hash % AVATAR_COLOR_SWATCHES.length].hex;
}

export function getAvatarInitials(nameOrEmail: string): string {
  const cleaned = nameOrEmail.trim();
  if (!cleaned) return 'D';
  const local = cleaned.includes('@') ? cleaned.split('@')[0] : cleaned;
  const parts = local.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase();
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function compressAvatarImage(file: File): Promise<{
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
  format: 'webp' | 'jpg';
}> {
  if (!isSupportedImageFile(file)) {
    throw new Error('Please choose a JPG, PNG, or WebP image.');
  }
  if (file.size <= 0) {
    throw new Error('The selected image file is empty.');
  }
  if (file.size > AVATAR_MAX_RAW_BYTES) {
    throw new Error('Image exceeds the 20MB pre-compression limit.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(new Error('Unable to read the selected image file.'));
      img.src = objectUrl;
    });

    const naturalWidth = image.naturalWidth || image.width;
    const naturalHeight = image.naturalHeight || image.height;
    if (!naturalWidth || !naturalHeight) {
      throw new Error('Selected image has invalid dimensions.');
    }

    // Center-crop square and clamp to max 256x256px for crisp circular avatars
    const cropSize = Math.min(naturalWidth, naturalHeight);
    const sx = Math.floor((naturalWidth - cropSize) / 2);
    const sy = Math.floor((naturalHeight - cropSize) / 2);
    const targetSize = Math.min(AVATAR_MAX_DIMENSION, cropSize);

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image compression.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      image,
      sx,
      sy,
      cropSize,
      cropSize,
      0,
      0,
      targetSize,
      targetSize
    );

    let blob = await canvasToBlob(canvas, 'image/webp', AVATAR_COMPRESSION_QUALITY);
    let format: 'webp' | 'jpg' = 'webp';

    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', AVATAR_COMPRESSION_QUALITY);
      format = 'jpg';
    }

    if (!blob) {
      throw new Error('Failed to compress profile photo.');
    }

    if (blob.size > AVATAR_MAX_UPLOADED_BYTES) {
      throw new Error('Compressed avatar photo is too large.');
    }

    return {
      blob,
      fileName: `dakbox-avatar-${Date.now()}.${format}`,
      width: targetSize,
      height: targetSize,
      format,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface CloudinaryAvatarResponse {
  secure_url?: string;
  error?: { message?: string };
}

export function uploadAvatarBlobToCloudinary(
  blob: Blob,
  fileName: string,
  onProgress?: (percent: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', blob, fileName);
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
    formData.append('asset_folder', AVATAR_ASSET_FOLDER);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', CLOUDINARY_UPLOAD_ENDPOINT);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(
          99,
          Math.max(1, Math.round((event.loaded / event.total) * 100))
        );
        onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      let parsed: CloudinaryAvatarResponse | null = null;
      try {
        parsed = JSON.parse(xhr.responseText) as CloudinaryAvatarResponse;
      } catch {
        parsed = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && parsed?.secure_url) {
        const cleanUrl = parsed.secure_url.trim();
        if (
          !cleanUrl.startsWith(
            `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/`
          )
        ) {
          reject(new Error('Unexpected Cloudinary avatar URL returned.'));
          return;
        }
        onProgress?.(100);
        resolve(cleanUrl);
        return;
      }

      reject(
        new Error(
          parsed?.error?.message ||
            `Avatar upload failed (HTTP ${xhr.status}).`
        )
      );
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network error while uploading avatar. Check your connection and try again.'
        )
      );
    };

    xhr.onabort = () => {
      reject(new Error('Avatar upload was cancelled.'));
    };

    xhr.send(formData);
  });
}

export async function compressAndUploadAvatar(
  file: File,
  callbacks?: {
    onStage?: (stage: 'compressing' | 'uploading') => void;
    onProgress?: (percent: number) => void;
  }
): Promise<string> {
  callbacks?.onStage?.('compressing');
  const compressed = await compressAvatarImage(file);
  callbacks?.onStage?.('uploading');
  return uploadAvatarBlobToCloudinary(
    compressed.blob,
    compressed.fileName,
    callbacks?.onProgress
  );
}
