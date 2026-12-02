import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, QrCode } from 'lucide-react';
import { buildShareComposeLink } from '../utils/composeDeepLink';

interface ShareDakBoxQrCardProps {
  dakboxEmail: string;
  displayName?: string;
  compact?: boolean;
  title?: string;
  subtitle?: string;
}

export function ShareDakBoxQrCard({
  dakboxEmail,
  displayName,
  compact = false,
  title = 'Share My DakBox QR',
  subtitle = 'Anyone scanning this QR or opening your link can compose directly to your DakBox address.',
}: ShareDakBoxQrCardProps) {
  const [copied, setCopied] = useState(false);
  const shareLink = buildShareComposeLink(dakboxEmail);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-950/60 p-4 space-y-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-blue-200/80 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400">
            <QrCode className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </h4>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {subtitle}
            </p>
          </div>
        </div>
      </div>

      <div
        className={`flex ${
          compact ? 'flex-col sm:flex-row' : 'flex-col sm:flex-row'
        } items-center gap-4`}
      >
        <div className="shrink-0 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-3 shadow-xs">
          <QRCodeSVG
            value={shareLink}
            size={compact ? 112 : 128}
            bgColor="#ffffff"
            fgColor="#0f172a"
            level="M"
            includeMargin={false}
          />
        </div>

        <div className="min-w-0 flex-1 w-full space-y-2.5">
          {displayName && (
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
              Direct compose card for{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {displayName}
              </span>
            </p>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Shareable Compose Link
            </p>
            <p className="mt-0.5 font-mono text-xs text-slate-800 dark:text-slate-200 break-all select-all">
              {shareLink}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="min-h-[38px] w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-2xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-700 dark:text-emerald-300">
                  Link Copied
                </span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>Copy Direct Link</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
