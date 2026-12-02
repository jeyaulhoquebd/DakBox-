import { useEffect, useState } from 'react';
import {
  getAvatarInitials,
  getDeterministicAvatarColor,
  isValidHexColor,
} from '../utils/avatars';

export type UserAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface UserAvatarProps {
  displayName?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  avatarColor?: string | null;
  avatarEmoji?: string | null;
  size?: UserAvatarSize;
  className?: string;
}

const SIZE_CLASSES: Record<
  UserAvatarSize,
  { container: string; initials: string; emoji: string }
> = {
  xs: { container: 'h-7 w-7', initials: 'text-[11px]', emoji: 'text-sm' },
  sm: { container: 'h-9 w-9', initials: 'text-xs', emoji: 'text-base' },
  md: { container: 'h-11 w-11', initials: 'text-sm', emoji: 'text-xl' },
  lg: { container: 'h-14 w-14', initials: 'text-base', emoji: 'text-2xl' },
  xl: { container: 'h-16 w-16', initials: 'text-lg', emoji: 'text-3xl' },
};

export function UserAvatar({
  displayName,
  email,
  avatarUrl,
  avatarColor,
  avatarEmoji,
  size = 'sm',
  className = '',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const sizeMeta = SIZE_CLASSES[size];
  const labelSource = (displayName || email || 'DakBox').trim();
  const seed = (email || displayName || 'dakbox').trim();
  const bgHex = isValidHexColor(avatarColor)
    ? avatarColor
    : getDeterministicAvatarColor(seed);
  const cleanEmoji = (avatarEmoji || '').trim();
  const cleanUrl = (avatarUrl || '').trim();

  if (cleanUrl && !imgFailed) {
    return (
      <div
        className={`${sizeMeta.container} relative shrink-0 overflow-hidden rounded-full border border-slate-200/80 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-800 shadow-2xs ${className}`}
      >
        <img
          src={cleanUrl}
          alt={`${labelSource} avatar`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      style={{
        backgroundColor: bgHex,
        backgroundImage:
          'linear-gradient(135deg, rgba(255,255,255,0.16) 0%, rgba(0,0,0,0.16) 100%)',
      }}
      className={`${sizeMeta.container} flex shrink-0 items-center justify-center rounded-full font-display font-bold text-white shadow-2xs select-none ${className}`}
    >
      {cleanEmoji ? (
        <span className={`${sizeMeta.emoji} leading-none`}>{cleanEmoji}</span>
      ) : (
        <span className={sizeMeta.initials}>
          {getAvatarInitials(labelSource)}
        </span>
      )}
    </div>
  );
}
