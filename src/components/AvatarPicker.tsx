import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Loader2,
  Trash2,
} from 'lucide-react';
import {
  AVATAR_COLOR_SWATCHES,
  AVATAR_EMOJI_OPTIONS,
  compressAndUploadAvatar,
  isValidHexColor,
} from '../utils/avatars';

interface AvatarPickerProps {
  avatarUrl: string | null;
  avatarColor: string;
  avatarEmoji: string | null;
  disabled?: boolean;
  onChange: (next: {
    avatarUrl: string | null;
    avatarColor: string;
    avatarEmoji: string | null;
  }) => void;
  onUploadingChange?: (uploading: boolean) => void;
}

export function AvatarPicker({
  avatarUrl,
  avatarColor,
  avatarEmoji,
  disabled = false,
  onChange,
  onUploadingChange,
}: AvatarPickerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadStage, setUploadStage] = useState<
    'idle' | 'compressing' | 'uploading'
  >('idle');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const isUploading = uploadStage !== 'idle';
  const activeColor = isValidHexColor(avatarColor)
    ? avatarColor
    : AVATAR_COLOR_SWATCHES[0].hex;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || disabled || isUploading) return;

    setUploadError(null);
    setUploadProgress(0);
    setUploadStage('compressing');
    onUploadingChange?.(true);

    try {
      const uploadedUrl = await compressAndUploadAvatar(file, {
        onStage: (stage) => setUploadStage(stage),
        onProgress: (pct) => setUploadProgress(pct),
      });
      onChange({
        avatarUrl: uploadedUrl,
        avatarColor: activeColor,
        avatarEmoji,
      });
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Could not upload avatar photo. Please try again.'
      );
    } finally {
      setUploadStage('idle');
      setUploadProgress(0);
      onUploadingChange?.(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Photo Upload Controls */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Profile Photo (optional)
          </span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            Auto-resized to 256×256 WebP
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          disabled={disabled || isUploading}
          onChange={(e) => void handleFileChange(e)}
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled || isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 shadow-2xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
                <span>
                  {uploadStage === 'compressing'
                    ? 'Compressing photo...'
                    : `Uploading ${uploadProgress}%...`}
                </span>
              </>
            ) : (
              <>
                <Camera className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>{avatarUrl ? 'Replace Photo' : 'Upload Photo'}</span>
              </>
            )}
          </button>

          {avatarUrl && !isUploading && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setUploadError(null);
                onChange({
                  avatarUrl: null,
                  avatarColor: activeColor,
                  avatarEmoji,
                });
              }}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/40 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 transition-colors hover:bg-rose-100/80 dark:hover:bg-rose-950/70 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove Photo</span>
            </button>
          )}
        </div>

        {isUploading && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-200"
              style={{
                width: `${uploadStage === 'compressing' ? 25 : Math.max(25, uploadProgress)}%`,
              }}
            />
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-800 dark:text-red-200"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
            <span>{uploadError}</span>
          </div>
        )}
      </div>

      {/* Background Color Swatches */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Avatar Color
          </span>
          {avatarUrl && (
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              Shown as fallback if photo is removed
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {AVATAR_COLOR_SWATCHES.map((swatch) => {
            const isSelected =
              activeColor.toLowerCase() === swatch.hex.toLowerCase();
            return (
              <button
                key={swatch.hex}
                type="button"
                disabled={disabled || isUploading}
                onClick={() =>
                  onChange({
                    avatarUrl,
                    avatarColor: swatch.hex,
                    avatarEmoji,
                  })
                }
                aria-label={`Choose ${swatch.label} avatar color`}
                aria-pressed={isSelected}
                title={swatch.label}
                style={{ backgroundColor: swatch.hex }}
                className={`flex h-8 w-8 items-center justify-center rounded-full text-white transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50 ${
                  isSelected
                    ? 'ring-2 ring-blue-600 ring-offset-2 dark:ring-offset-slate-900 scale-105'
                    : 'ring-1 ring-black/10 dark:ring-white/15'
                }`}
              >
                {isSelected && <Check className="h-3.5 w-3.5 drop-shadow-xs" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Emoji / Initials Picker */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Avatar Emoji
          </span>
          {avatarEmoji && (
            <button
              type="button"
              disabled={disabled || isUploading}
              onClick={() =>
                onChange({
                  avatarUrl: null,
                  avatarColor: activeColor,
                  avatarEmoji: null,
                })
              }
              className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
            >
              Use initials instead
            </button>
          )}
        </div>
        <div className="grid grid-cols-8 gap-1.5">
          {AVATAR_EMOJI_OPTIONS.map((emoji) => {
            const isSelected = !avatarUrl && avatarEmoji === emoji;
            return (
              <button
                key={emoji}
                type="button"
                disabled={disabled || isUploading}
                onClick={() =>
                  onChange({
                    avatarUrl: null,
                    avatarColor: activeColor,
                    avatarEmoji: isSelected ? null : emoji,
                  })
                }
                aria-label={`Choose ${emoji} avatar emoji`}
                aria-pressed={isSelected}
                className={`flex h-9 items-center justify-center rounded-xl border text-base transition-all hover:scale-105 disabled:opacity-50 ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 ring-2 ring-blue-600/20'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {emoji}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
