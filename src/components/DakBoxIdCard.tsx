import { Sparkles } from 'lucide-react';
import { buildDakBoxEmail } from '../utils/dakboxAuth';
import { UserAvatar } from './UserAvatar';

interface DakBoxIdCardProps {
  firstName?: string;
  lastName?: string;
  displayName?: string;
  username?: string;
  fullEmail?: string;
  avatarUrl?: string | null;
  avatarColor?: string | null;
  avatarEmoji?: string | null;
  caption?: string;
}

export function DakBoxIdCard({
  firstName = '',
  lastName = '',
  displayName,
  username = '',
  fullEmail,
  avatarUrl,
  avatarColor,
  avatarEmoji,
  caption = 'Live Outgoing Identity Preview',
}: DakBoxIdCardProps) {
  const combinedName =
    displayName?.trim() ||
    [firstName.trim(), lastName.trim()].filter(Boolean).join(' ') ||
    'Your Name';

  const resolvedEmail =
    fullEmail?.trim() ||
    (username.trim()
      ? buildDakBoxEmail(username.trim())
      : 'username@dakbox.com');

  const isEmailPlaceholder = !fullEmail?.trim() && !username.trim();

  return (
    <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-gradient-to-br from-slate-50 via-white to-blue-50/70 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/35 p-4 sm:p-5 shadow-sm ring-1 ring-slate-900/5 dark:ring-white/5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span>{caption}</span>
        </div>
        <span className="font-mono text-[11px] font-medium text-slate-400 dark:text-slate-500">
          DakBox ID
        </span>
      </div>

      {/* Main Identity Badge */}
      <div className="flex items-center gap-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-950/80 p-3.5 shadow-2xs">
        <UserAvatar
          displayName={combinedName}
          email={resolvedEmail}
          avatarUrl={avatarUrl}
          avatarColor={avatarColor}
          avatarEmoji={avatarEmoji}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold text-slate-900 dark:text-slate-100 truncate">
            {combinedName}
          </p>
          <p
            className={`mt-0.5 font-mono text-xs truncate ${
              isEmailPlaceholder
                ? 'text-slate-400 dark:text-slate-500 italic'
                : 'text-blue-700 dark:text-blue-400 font-medium'
            }`}
          >
            {resolvedEmail}
          </p>
        </div>
      </div>

      {/* Outgoing Email Header Preview */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-950/70 p-3 space-y-2">
        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          How your outgoing emails appear:
        </p>
        <div className="rounded-lg bg-slate-100/90 dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-200 break-all leading-relaxed border border-slate-200/70 dark:border-slate-800">
          <span className="text-slate-500 dark:text-slate-400">From: </span>
          <span className="font-semibold text-slate-900 dark:text-white">
            {combinedName}
          </span>{' '}
          <span className="text-blue-700 dark:text-blue-400">
            &lt;{resolvedEmail}&gt;
          </span>
        </div>

        {/* Mini Inbox Row Preview */}
        <div className="flex items-center gap-2.5 pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <UserAvatar
            displayName={combinedName}
            email={resolvedEmail}
            avatarUrl={avatarUrl}
            avatarColor={avatarColor}
            avatarEmoji={avatarEmoji}
            size="xs"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {combinedName}
              </span>
              <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400 shrink-0">
                Just now
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Hello from DakBox — end-to-end private webmail
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
