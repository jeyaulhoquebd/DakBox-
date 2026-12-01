import React, { useEffect, useRef } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  ShieldCheck,
  X,
  ZoomIn,
} from 'lucide-react';
import { EmailAttachment } from '../types/email';
import {
  ATTACHMENT_ACCEPT_ATTRIBUTE,
  downloadAttachmentFile,
  formatFileSize,
  MAX_ATTACHMENTS_PER_EMAIL,
  PendingAttachment,
} from '../utils/attachments';

interface AttachFileButtonProps {
  currentCount: number;
  disabled?: boolean;
  compact?: boolean;
  onFilesSelected: (files: FileList) => void;
}

export function AttachFileButton({
  currentCount,
  disabled = false,
  compact = false,
  onFilesSelected,
}: AttachFileButtonProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const atLimit = currentCount >= MAX_ATTACHMENTS_PER_EMAIL;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT_ATTRIBUTE}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onFilesSelected(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <button
        type="button"
        disabled={disabled || atLimit}
        onClick={() => inputRef.current?.click()}
        title={
          atLimit
            ? `Maximum ${MAX_ATTACHMENTS_PER_EMAIL} attachments per email`
            : 'Attach image (.jpg, .png, .webp) or document (.pdf, .txt, .docx up to 5MB)'
        }
        aria-label="Attach file"
        className={`${
          compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[40px] px-3 sm:px-3.5 py-2 text-xs sm:text-sm'
        } inline-flex items-center gap-1.5 sm:gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0`}
      >
        <Paperclip className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
        <span>Attach File 📎</span>
        {currentCount > 0 && (
          <span className="rounded-md bg-blue-50 dark:bg-blue-500/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-blue-700 dark:text-blue-300">
            {currentCount}/{MAX_ATTACHMENTS_PER_EMAIL}
          </span>
        )}
      </button>
    </>
  );
}

interface AttachmentChipsListProps {
  items: PendingAttachment[];
  disabled?: boolean;
  onRemove: (id: string) => void;
}

export function AttachmentChipsList({
  items,
  disabled = false,
  onRemove,
}: AttachmentChipsListProps) {
  if (items.length === 0) return null;

  return (
    <div className="space-y-2" aria-label="Pending attachments">
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span className="font-medium">
          Attachments ({items.length}/{MAX_ATTACHMENTS_PER_EMAIL})
        </span>
        <span className="text-[11px]">
          Images auto-compressed · Docs up to 5MB
        </span>
      </div>

      <div className="flex flex-col gap-2">
        {items.map((item) => {
          const hasCompressionSavings =
            item.isImage &&
            typeof item.compressedSize === 'number' &&
            item.compressedSize < item.originalSize;

          const sizeLabel =
            item.status === 'compressing'
              ? `Compressing ${formatFileSize(item.originalSize)}...`
              : hasCompressionSavings
                ? `Compressed ${formatFileSize(item.originalSize)} → ${formatFileSize(
                    item.compressedSize!
                  )}`
                : item.compressedSize
                  ? formatFileSize(item.compressedSize)
                  : formatFileSize(item.originalSize);

          return (
            <div
              key={item.id}
              className={`relative overflow-hidden rounded-xl border px-3 py-2.5 transition-colors ${
                item.status === 'error'
                  ? 'border-red-200 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/30'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/70'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {item.isImage && item.previewUrl ? (
                    <img
                      src={item.previewUrl}
                      alt={item.name}
                      className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 object-cover bg-white dark:bg-slate-900"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400">
                      {item.isImage ? (
                        <ImageIcon className="h-4 w-4" />
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {item.name}{' '}
                      <span
                        className={`font-normal ${
                          hasCompressionSavings
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        • {sizeLabel}
                      </span>
                    </p>

                    {item.status === 'compressing' && (
                      <p className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>Optimizing image in browser...</span>
                      </p>
                    )}

                    {item.status === 'uploading' && (
                      <p className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span className="font-mono tabular-nums">
                          Uploading {item.progress}%
                        </span>
                      </p>
                    )}

                    {item.status === 'done' && (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Uploaded &amp; ready</span>
                      </p>
                    )}

                    {item.status === 'error' && (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-300">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          {item.error || 'Upload failed'}
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRemove(item.id)}
                  aria-label={`Remove ${item.name}`}
                  title="Remove attachment"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {(item.status === 'compressing' || item.status === 'uploading') && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-150"
                    style={{
                      width: `${
                        item.status === 'compressing'
                          ? 18
                          : Math.max(8, item.progress)
                      }%`,
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface EmailAttachmentsSectionProps {
  attachments: EmailAttachment[];
  hasProofHash?: boolean;
  onImageClick: (attachment: EmailAttachment) => void;
}

export function EmailAttachmentsSection({
  attachments,
  hasProofHash = false,
  onImageClick,
}: EmailAttachmentsSectionProps) {
  if (!attachments || attachments.length === 0) return null;

  const images = attachments.filter((att) => att.isImage);
  const documents = attachments.filter((att) => !att.isImage);

  return (
    <section
      aria-label="Email attachments"
      className="max-w-3xl space-y-3.5 pt-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <Paperclip className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span>
            Attachments ({attachments.length})
          </span>
        </div>

        {hasProofHash && (
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
            <ShieldCheck className="h-3 w-3 shrink-0" />
            <span>Anti-Denial Proof Verified</span>
          </span>
        )}
      </div>

      {images.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {images.map((img, idx) => (
            <div
              key={`${img.publicId}-${idx}`}
              className="group overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/60 shadow-2xs transition-all hover:border-blue-300 dark:hover:border-blue-500/50"
            >
              <button
                type="button"
                onClick={() => onImageClick(img)}
                aria-label={`Zoom image ${img.name}`}
                className="relative block w-full aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 cursor-zoom-in"
              >
                <img
                  src={img.url}
                  alt={img.name}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                />
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/0 opacity-0 transition-all duration-150 group-hover:bg-slate-950/35 group-hover:opacity-100">
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900/85 px-3 py-1.5 text-xs font-semibold text-white shadow-md">
                    <ZoomIn className="h-3.5 w-3.5" />
                    <span>Zoom</span>
                  </span>
                </span>
              </button>

              <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {img.name}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {formatFileSize(img.size)} · {img.format.toUpperCase()}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void downloadAttachmentFile(img)}
                  aria-label={`Download ${img.name}`}
                  title={`Download ${img.name}`}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-blue-50 dark:hover:bg-blue-500/20 hover:border-blue-200 dark:hover:border-blue-500/40 hover:text-blue-700 dark:hover:text-blue-300"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {documents.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {documents.map((docItem, idx) => {
            const extLabel = (docItem.format || 'FILE').toUpperCase();
            return (
              <div
                key={`${docItem.publicId}-${idx}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 shadow-2xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl border border-blue-200/80 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300">
                    <FileText className="h-4 w-4" />
                    <span className="mt-0.5 font-mono text-[9px] font-bold leading-none">
                      {extLabel.slice(0, 4)}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {docItem.name}
                    </p>
                    <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                      {formatFileSize(docItem.size)} · {extLabel}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={docItem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-blue-200 dark:border-blue-500/40 bg-blue-50/90 dark:bg-blue-500/15 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 transition-colors hover:bg-blue-100 dark:hover:bg-blue-500/25 whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>Open / Download</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void downloadAttachmentFile(docItem)}
                    title={`Download ${docItem.name}`}
                    aria-label={`Download ${docItem.name}`}
                    className="flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

interface ImageLightboxModalProps {
  image: EmailAttachment | null;
  onClose: () => void;
}

export function ImageLightboxModal({ image, onClose }: ImageLightboxModalProps) {
  useEffect(() => {
    if (!image) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [image, onClose]);

  if (!image) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Image preview: ${image.name}`}
      onClick={onClose}
      className="fixed inset-0 z-[60] flex flex-col bg-slate-950/90 backdrop-blur-sm p-4 sm:p-6 animate-dakbox-fade"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-3 text-white shadow-xl"
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">
            {image.name}
          </p>
          <p className="font-mono text-xs text-slate-400">
            {formatFileSize(image.size)} · {image.format.toUpperCase()}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void downloadAttachmentFile(image)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image preview"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 transition-colors hover:bg-slate-700 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0 items-center justify-center py-4">
        <img
          src={image.url}
          alt={image.name}
          onClick={(e) => e.stopPropagation()}
          className="max-h-full max-w-full rounded-xl object-contain shadow-2xl select-none"
        />
      </div>
    </div>
  );
}
