import { EmailAttachment } from '../types/email';

export const CLOUDINARY_CLOUD_NAME = 'c30gd0wd';
export const CLOUDINARY_UPLOAD_PRESET = 'DakBox';
export const CLOUDINARY_ASSET_FOLDER = 'dakbox_attachments';
export const CLOUDINARY_UPLOAD_ENDPOINT = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/auto/upload`;

export const MAX_ATTACHMENTS_PER_EMAIL = 3;
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_RAW_IMAGE_BYTES = 30 * 1024 * 1024; // 30 MB safety limit before browser compression
export const IMAGE_MAX_DIMENSION = 1280;
export const IMAGE_COMPRESSION_QUALITY = 0.72;

export const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;
export const ALLOWED_DOCUMENT_EXTENSIONS = ['.pdf', '.txt', '.docx'] as const;

export const ATTACHMENT_ACCEPT_ATTRIBUTE =
  '.jpg,.jpeg,.png,.webp,.pdf,.txt,.docx,image/jpeg,image/png,image/webp,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface PendingAttachment {
  id: string;
  name: string;
  isImage: boolean;
  originalSize: number;
  compressedSize?: number;
  status: 'compressing' | 'uploading' | 'done' | 'error';
  progress: number;
  previewUrl?: string;
  attachment?: EmailAttachment;
  error?: string;
}

interface CloudinaryUploadResponse {
  secure_url?: string;
  public_id?: string;
  resource_type?: string;
  bytes?: number;
  format?: string;
  error?: { message?: string };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0KB';
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export function getFileExtension(filename: string): string {
  const clean = filename.trim().toLowerCase();
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === clean.length - 1) return '';
  return clean.slice(dotIdx);
}

export function isSupportedImageFile(file: File): boolean {
  const ext = getFileExtension(file.name);
  if ((ALLOWED_IMAGE_EXTENSIONS as readonly string[]).includes(ext)) {
    return true;
  }
  return (
    file.type === 'image/jpeg' ||
    file.type === 'image/png' ||
    file.type === 'image/webp'
  );
}

export function isSupportedDocumentFile(file: File): boolean {
  const ext = getFileExtension(file.name);
  if ((ALLOWED_DOCUMENT_EXTENSIONS as readonly string[]).includes(ext)) {
    return true;
  }
  return (
    file.type === 'application/pdf' ||
    file.type === 'text/plain' ||
    file.type ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}

function replaceExtension(filename: string, nextExt: string): string {
  const dotIdx = filename.lastIndexOf('.');
  const base = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
  return `${base}.${nextExt}`;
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

export async function compressImageFile(file: File): Promise<{
  blob: Blob;
  uploadFileName: string;
  originalSize: number;
  compressedSize: number;
  format: string;
}> {
  const objectUrl = URL.createObjectURL(file);

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(new Error(`Unable to decode image "${file.name}".`));
      img.src = objectUrl;
    });

    const naturalWidth = image.naturalWidth || image.width;
    const naturalHeight = image.naturalHeight || image.height;
    if (!naturalWidth || !naturalHeight) {
      throw new Error(`Image "${file.name}" has invalid dimensions.`);
    }

    const scale = Math.min(
      1,
      IMAGE_MAX_DIMENSION / Math.max(naturalWidth, naturalHeight)
    );
    const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas context is unavailable for compression.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, targetWidth, targetHeight);

    let compressedBlob = await canvasToBlob(
      canvas,
      'image/webp',
      IMAGE_COMPRESSION_QUALITY
    );
    let outputFormat = 'webp';

    if (!compressedBlob || compressedBlob.type !== 'image/webp') {
      compressedBlob = await canvasToBlob(
        canvas,
        'image/jpeg',
        IMAGE_COMPRESSION_QUALITY
      );
      outputFormat = 'jpg';
    }

    if (!compressedBlob) {
      throw new Error(`Failed to compress image "${file.name}".`);
    }

    return {
      blob: compressedBlob,
      uploadFileName: replaceExtension(file.name, outputFormat),
      originalSize: file.size,
      compressedSize: compressedBlob.size,
      format: outputFormat,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function uploadToCloudinary(
  fileOrBlob: Blob,
  uploadFileName: string,
  onProgress?: (percent: number) => void
): Promise<CloudinaryUploadResponse> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', fileOrBlob, uploadFileName);
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
    formData.append('asset_folder', CLOUDINARY_ASSET_FOLDER);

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
      let parsed: CloudinaryUploadResponse | null = null;
      try {
        parsed = JSON.parse(xhr.responseText) as CloudinaryUploadResponse;
      } catch {
        parsed = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && parsed?.secure_url) {
        onProgress?.(100);
        resolve(parsed);
        return;
      }

      const errorMessage =
        parsed?.error?.message ||
        `Cloudinary upload failed (HTTP ${xhr.status}).`;
      reject(new Error(errorMessage));
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network error while uploading attachment to Cloudinary. Check your connection and try again.'
        )
      );
    };

    xhr.onabort = () => {
      reject(new Error('Attachment upload was cancelled.'));
    };

    xhr.send(formData);
  });
}

export async function processAndUploadAttachment(
  file: File,
  callbacks?: {
    onStage?: (stage: 'compressing' | 'uploading') => void;
    onCompressed?: (info: {
      originalSize: number;
      compressedSize: number;
    }) => void;
    onProgress?: (percent: number) => void;
  }
): Promise<{
  attachment: EmailAttachment;
  originalSize: number;
  compressedSize: number;
}> {
  const isImage = isSupportedImageFile(file);
  const isDocument = !isImage && isSupportedDocumentFile(file);

  if (!isImage && !isDocument) {
    throw new Error(
      `Unsupported file type for "${file.name}". Allowed: JPG, PNG, WebP, PDF, TXT, DOCX.`
    );
  }

  let uploadBlob: Blob = file;
  let uploadFileName = file.name;
  const originalSize = file.size;
  let compressedSize = file.size;
  const rawExt = getFileExtension(file.name).replace(/^\./, '');
  let fallbackFormat = rawExt || (isImage ? 'webp' : 'file');

  if (isImage) {
    if (file.size > MAX_RAW_IMAGE_BYTES) {
      throw new Error(
        `Image "${file.name}" exceeds the 30MB pre-compression limit.`
      );
    }
    callbacks?.onStage?.('compressing');
    const compressed = await compressImageFile(file);
    uploadBlob = compressed.blob;
    uploadFileName = compressed.uploadFileName;
    compressedSize = compressed.compressedSize;
    fallbackFormat = compressed.format;

    if (compressedSize > MAX_DOCUMENT_BYTES) {
      throw new Error(
        `Compressed image "${file.name}" is still over 5MB (${formatFileSize(
          compressedSize
        )}).`
      );
    }
    callbacks?.onCompressed?.({ originalSize, compressedSize });
  } else {
    if (file.size <= 0) {
      throw new Error(`Document "${file.name}" is empty.`);
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      throw new Error(
        `Document "${file.name}" exceeds the 5MB limit (${formatFileSize(
          file.size
        )}).`
      );
    }
  }

  callbacks?.onStage?.('uploading');
  const uploaded = await uploadToCloudinary(
    uploadBlob,
    uploadFileName,
    callbacks?.onProgress
  );

  const secureUrl = (uploaded.secure_url || '').trim();
  if (!secureUrl.startsWith(`https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/`)) {
    throw new Error('Unexpected Cloudinary attachment URL returned.');
  }

  const finalSize = Math.min(
    MAX_DOCUMENT_BYTES,
    Math.max(1, Math.round(uploaded.bytes || compressedSize || 1))
  );

  const cleanName = file.name.trim().slice(0, 255) || uploadFileName.slice(0, 255);
  const cleanFormat = (uploaded.format || fallbackFormat || 'file')
    .toLowerCase()
    .slice(0, 20);

  const attachment: EmailAttachment = {
    name: cleanName,
    url: secureUrl,
    publicId: (uploaded.public_id || cleanName).slice(0, 255),
    resourceType: (uploaded.resource_type || (isImage ? 'image' : 'raw')).slice(
      0,
      20
    ),
    size: finalSize,
    format: cleanFormat,
    isImage,
  };

  return {
    attachment,
    originalSize,
    compressedSize: finalSize,
  };
}

export async function downloadAttachmentFile(
  attachment: Pick<EmailAttachment, 'name' | 'url'>
): Promise<void> {
  try {
    const response = await fetch(attachment.url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = attachment.name || 'attachment';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    const anchor = document.createElement('a');
    anchor.href = attachment.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.download = attachment.name || 'attachment';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }
}

export function pendingFromCompletedAttachment(
  attachment: EmailAttachment
): PendingAttachment {
  return {
    id: `draft-${attachment.publicId}-${attachment.name}`,
    name: attachment.name,
    isImage: attachment.isImage,
    originalSize: attachment.size,
    compressedSize: attachment.size,
    status: 'done',
    progress: 100,
    previewUrl: attachment.isImage ? attachment.url : undefined,
    attachment,
  };
}
