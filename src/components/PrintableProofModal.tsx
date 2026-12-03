import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, Paperclip, Printer, ShieldCheck, X } from 'lucide-react';
import { DakBoxEmail } from '../types/email';
import { SafeMarkdownRenderer } from './SafeMarkdownRenderer';

interface PrintableProofModalProps {
  email: DakBoxEmail | null;
  decryptedBody: string | null;
  onClose: () => void;
}

function formatExactTimestamp(date: Date | null): string {
  if (!date) return 'Recorded at creation';
  const local = date.toLocaleString(undefined, {
    dateStyle: 'full',
    timeStyle: 'medium',
  });
  return `${local} (${date.toISOString()})`;
}

export const PrintableProofModal: React.FC<PrintableProofModalProps> = ({
  email,
  decryptedBody,
  onClose,
}) => {
  const [generatedAt] = useState(() => new Date());

  useEffect(() => {
    if (!email) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    const timer = window.setTimeout(() => {
      window.print();
    }, 120);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.clearTimeout(timer);
    };
  }, [email, onClose]);

  if (!email) return null;

  const isLockedEncrypted = Boolean(email.isEncrypted) && decryptedBody === null;
  const activeBody = email.isEncrypted ? decryptedBody ?? '' : email.body;
  const editHistory = Array.isArray(email.editHistory) ? email.editHistory : [];

  const renderProofDocument = (forPrint: boolean) => (
    <article
      className={`bg-white text-slate-900 ${
        forPrint
          ? 'w-full p-0 text-sm'
          : 'rounded-xl border border-slate-200 p-6 sm:p-8 shadow-xs text-sm'
      } space-y-5`}
    >
      {/* DakBox Verified Header */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              DakBox Verified Message Record
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Official Tamper-Proof Closed-Loop Communication Proof Certificate
          </p>
        </div>

        <div className="text-right text-[11px] font-mono text-slate-600 space-y-0.5">
          <p>Exported: {generatedAt.toLocaleString()}</p>
          <p>
            Status:{' '}
            {email.isEdited
              ? `Edited (${editHistory.length || 1} revision${editHistory.length === 1 ? '' : 's'})`
              : 'Original Unedited'}
          </p>
        </div>
      </header>

      {/* Immutable Proof Hash Banner */}
      <section className="rounded-xl border border-emerald-300 bg-emerald-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
            Digital Proof ID (Immutable SHA-256 Origin Hash)
          </p>
          <p className="font-mono text-sm font-bold text-emerald-950 tracking-tight">
            {email.proofHash || 'Legacy message (Proof ID not attached)'}
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
          <span>Cryptographic Record</span>
        </span>
      </section>

      {/* Metadata Table */}
      <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-[130px_1fr] gap-1 sm:gap-3">
          <span className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
            Subject
          </span>
          <span className="font-display text-sm font-bold text-slate-900 break-words">
            {email.subject || '(No subject)'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[130px_1fr] gap-1 sm:gap-3 border-t border-slate-200/80 pt-2">
          <span className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
            From
          </span>
          <span className="font-mono text-slate-900 break-all">
            {email.senderName
              ? `${email.senderName} <${email.senderEmail}>`
              : email.senderEmail}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[130px_1fr] gap-1 sm:gap-3 border-t border-slate-200/80 pt-2">
          <span className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
            To
          </span>
          <span className="font-mono text-slate-900 break-all">
            {email.recipientName
              ? `${email.recipientName} <${email.recipientEmail}>`
              : email.recipientEmail}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[130px_1fr] gap-1 sm:gap-3 border-t border-slate-200/80 pt-2">
          <span className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
            Exact Timestamp
          </span>
          <span className="font-mono text-slate-800">
            {formatExactTimestamp(email.createdAt)}
          </span>
        </div>

        {email.readAt && (
          <div className="grid grid-cols-1 sm:grid-cols-[130px_1fr] gap-1 sm:gap-3 border-t border-slate-200/80 pt-2">
            <span className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
              Recipient Read At
            </span>
            <span className="font-mono text-slate-800">
              {formatExactTimestamp(email.readAt)}
            </span>
          </div>
        )}
      </section>

      {/* Message Body */}
      <section className="space-y-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Message Body
        </h3>
        {isLockedEncrypted ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-start gap-3 text-xs text-emerald-900">
            <Lock className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
            <div>
              <p className="font-semibold">
                Encrypted Message Body Locked (AES-256-GCM)
              </p>
              <p className="mt-0.5 text-emerald-800">
                Decrypt this message in memory before printing if you want the
                plaintext body included in your PDF proof.
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-7 text-slate-800">
            <SafeMarkdownRenderer text={activeBody} />
          </div>
        )}
      </section>

      {/* Attachments & Voice Note */}
      {((email.attachments && email.attachments.length > 0) || email.voiceNote) && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Attachments &amp; Media
          </h3>
          <ul className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5 text-xs text-slate-800">
            {email.attachments?.map((att, idx) => (
              <li
                key={`${att.publicId}-${idx}`}
                className="flex items-center justify-between gap-2"
              >
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Paperclip className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                  <span>{att.name}</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {att.format.toUpperCase()} · {Math.max(1, Math.round(att.size / 1024))} KB
                </span>
              </li>
            ))}
            {email.voiceNote && (
              <li className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span aria-hidden="true">🎙️</span>
                  <span>Verified Voice Note Attachment</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {email.voiceNote.durationSeconds}s
                </span>
              </li>
            )}
          </ul>
        </section>
      )}

      {/* Edit History Summary */}
      {email.isEdited && (
        <section className="space-y-2.5 border-t border-slate-200 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
              Anti-Denial Edit History Summary ({editHistory.length || 1} revision
              {editHistory.length === 1 ? '' : 's'})
            </h3>
            {email.editedAt && (
              <span className="font-mono text-[11px] text-slate-600">
                Last edited: {formatExactTimestamp(email.editedAt)}
              </span>
            )}
          </div>

          {email.originalSnapshot && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-1 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-emerald-900">
                  Original Unedited Snapshot
                </span>
                <span className="font-mono text-[11px] text-emerald-800">
                  {new Date(email.originalSnapshot.sentAt).toLocaleString()}
                </span>
              </div>
              <p className="font-semibold text-slate-900">
                {email.originalSnapshot.subject || '(No subject)'}
              </p>
              <p className="text-slate-700 whitespace-pre-wrap break-words">
                {email.originalSnapshot.body}
              </p>
            </div>
          )}

          {editHistory.length > 0 && (
            <div className="space-y-2">
              {editHistory.map((entry, idx) => (
                <div
                  key={`${entry.editedAt}-${idx}`}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700">
                      Previous Version #{idx + 1}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {new Date(entry.editedAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="font-medium text-slate-900">
                    {entry.subject || '(No subject)'}
                  </p>
                  <p className="text-slate-700 whitespace-pre-wrap break-words">
                    {entry.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Footer Signature */}
      <footer className="border-t border-slate-200 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>DakBox Closed-Loop Internal Mail · Tamper-Proof Record</span>
        <span className="font-mono">{email.id}</span>
      </footer>
    </article>
  );

  return (
    <>
      {/* On-screen Printable Proof Preview Modal (hidden when browser prints) */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dakbox-print-proof-title"
        onClick={onClose}
        className="dakbox-no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 p-0 sm:p-6 backdrop-blur-[2px] animate-dakbox-fade"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative flex w-full max-w-3xl flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 shadow-2xl max-h-[92dvh] animate-dakbox-modal"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-t-2xl px-5 py-3.5">
            <div className="flex items-center gap-2 min-w-0">
              <Printer className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h2
                id="dakbox-print-proof-title"
                className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                Print / Save Proof PDF
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print / Save PDF</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close print preview"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            {renderProofDocument(false)}
          </div>
        </div>
      </div>

      {/* Dedicated White Paper Print Target (only visible during window.print()) */}
      {createPortal(
        <div id="dakbox-print-proof-root" className="dakbox-print-only hidden">
          {renderProofDocument(true)}
        </div>,
        document.body
      )}
    </>
  );
};
