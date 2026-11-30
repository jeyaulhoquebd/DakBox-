import React, { useEffect, useRef, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import EmojiPicker, { EmojiClickData } from 'emoji-picker-react';
import { AlertCircle, Loader2, Send, Smile, X } from 'lucide-react';
import { db } from '../firebase.js';
import {
  buildDakBoxEmail,
  DAKBOX_DOMAIN,
  normalizeUsernameInput,
  UserDirectoryEntry,
  validateUsername,
} from '../utils/dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from '../utils/firestoreErrors';

export interface SentEmailPayload {
  sentId: string;
  inboxId: string;
  recipientUid: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  body: string;
}

interface ComposeModalProps {
  isOpen: boolean;
  currentUser: FirebaseUser;
  senderDisplayName: string;
  onClose: () => void;
  onEmailSent: (payload: SentEmailPayload) => void;
}

const SUBJECT_MAX_LENGTH = 200;
const BODY_MAX_LENGTH = 10000;

export function ComposeModal({
  isOpen,
  currentUser,
  senderDisplayName,
  onClose,
  onEmailSent,
}: ComposeModalProps) {
  const [recipientInput, setRecipientInput] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const selectionRef = useRef<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });
  const pickerContainerRef = useRef<HTMLDivElement | null>(null);
  const emojiToggleBtnRef = useRef<HTMLButtonElement | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showEmojiPicker) {
          setShowEmojiPicker(false);
        } else if (!sending) {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showEmojiPicker, sending, onClose]);

  useEffect(() => {
    if (!showEmojiPicker) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        pickerContainerRef.current &&
        !pickerContainerRef.current.contains(target) &&
        emojiToggleBtnRef.current &&
        !emojiToggleBtnRef.current.contains(target)
      ) {
        setShowEmojiPicker(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [showEmojiPicker]);

  if (!isOpen) return null;

  const syncCursorPosition = () => {
    const el = textareaRef.current;
    if (!el) return;
    selectionRef.current = {
      start: el.selectionStart ?? body.length,
      end: el.selectionEnd ?? body.length,
    };
  };

  const handleEmojiClick = (emojiData: EmojiClickData) => {
    const el = textareaRef.current;
    const emoji = emojiData.emoji;

    const rawStart = el ? el.selectionStart : selectionRef.current.start;
    const rawEnd = el ? el.selectionEnd : selectionRef.current.end;
    const safeStart = Math.max(0, Math.min(rawStart ?? body.length, body.length));
    const safeEnd = Math.max(
      safeStart,
      Math.min(rawEnd ?? safeStart, body.length)
    );

    const nextBody = body.slice(0, safeStart) + emoji + body.slice(safeEnd);
    if (nextBody.length > BODY_MAX_LENGTH) {
      setError(`Message body cannot exceed ${BODY_MAX_LENGTH.toLocaleString()} characters.`);
      return;
    }

    const nextCursor = safeStart + emoji.length;
    selectionRef.current = { start: nextCursor, end: nextCursor };
    setBody(nextBody);
    if (error) setError(null);

    requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (target) {
        target.focus();
        target.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleDiscard = () => {
    if (sending) return;
    setError(null);
    setShowEmojiPicker(false);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError(null);

    const trimmedRecipient = recipientInput.trim().toLowerCase();
    if (!trimmedRecipient) {
      setError('Please enter a recipient username or @dakbox.com address.');
      return;
    }

    if (
      trimmedRecipient.includes('@') &&
      !trimmedRecipient.endsWith(DAKBOX_DOMAIN)
    ) {
      setError(
        'External domains are not allowed. Enter a @dakbox.com address or username.'
      );
      return;
    }

    const recipientError = validateUsername(trimmedRecipient);
    if (recipientError) {
      setError(recipientError);
      return;
    }

    if (!body.trim()) {
      setError('Please write a message before sending.');
      return;
    }

    const cleanLocal = normalizeUsernameInput(trimmedRecipient);
    const recipientEmail = trimmedRecipient.includes('@')
      ? trimmedRecipient
      : buildDakBoxEmail(cleanLocal);

    const cleanSubject = subject.trim().slice(0, SUBJECT_MAX_LENGTH);
    const cleanBody = body.slice(0, BODY_MAX_LENGTH);

    setSending(true);
    setShowEmojiPicker(false);

    const directoryPath = `user_directory/${recipientEmail}`;
    let recipientData: UserDirectoryEntry;

    try {
      const recipientSnap = await getDoc(doc(db, 'user_directory', recipientEmail));
      if (!recipientSnap.exists()) {
        setError('No DakBox user found with this address.');
        setSending(false);
        return;
      }
      recipientData = recipientSnap.data() as UserDirectoryEntry;
      if (!recipientData?.uid) {
        setError('No DakBox user found with this address.');
        setSending(false);
        return;
      }
    } catch (err) {
      if (isPermissionError(err)) {
        try {
          handleFirestoreError(err, OperationType.GET, directoryPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setError('Unable to verify recipient address. Please try again.');
      setSending(false);
      return;
    }

    const senderEmail = (currentUser.email || '').toLowerCase().trim();
    const effectiveSenderName = (
      senderDisplayName ||
      currentUser.displayName ||
      senderEmail ||
      'DakBox User'
    )
      .trim()
      .slice(0, 80);
    const effectiveRecipientName = (
      recipientData.displayName || recipientEmail
    )
      .trim()
      .slice(0, 80);

    const senderCopyRef = doc(collection(db, 'emails'));
    const recipientCopyRef = doc(collection(db, 'emails'));

    const batch = writeBatch(db);
    batch.set(senderCopyRef, {
      ownerUid: currentUser.uid,
      folder: 'sent',
      senderUid: currentUser.uid,
      senderEmail,
      senderName: effectiveSenderName,
      recipientUid: recipientData.uid,
      recipientEmail,
      recipientName: effectiveRecipientName,
      subject: cleanSubject,
      body: cleanBody,
      isRead: true,
      isStarred: false,
      type: 'user_mail',
      createdAt: serverTimestamp(),
    });

    batch.set(recipientCopyRef, {
      ownerUid: recipientData.uid,
      folder: 'inbox',
      senderUid: currentUser.uid,
      senderEmail,
      senderName: effectiveSenderName,
      recipientUid: recipientData.uid,
      recipientEmail,
      recipientName: effectiveRecipientName,
      subject: cleanSubject,
      body: cleanBody,
      isRead: false,
      isStarred: false,
      type: 'user_mail',
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      if (isPermissionError(err)) {
        try {
          handleFirestoreError(err, OperationType.WRITE, 'emails');
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setError('Could not send your message. Please try again.');
      setSending(false);
      return;
    }

    onEmailSent({
      sentId: senderCopyRef.id,
      inboxId: recipientCopyRef.id,
      recipientUid: recipientData.uid,
      recipientEmail,
      recipientName: effectiveRecipientName,
      subject: cleanSubject,
      body: cleanBody,
    });

    setRecipientInput('');
    setSubject('');
    setBody('');
    setShowEmojiPicker(false);
    setError(null);
    setSending(false);
    onClose();
  };

  const hasAtSymbol = recipientInput.includes('@');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-0 sm:p-6 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compose-modal-title"
    >
      <div className="relative flex w-full max-w-2xl flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white shadow-xl max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <h2
            id="compose-modal-title"
            className="font-display text-base font-semibold text-slate-900"
          >
            New Message
          </h2>
          <button
            type="button"
            onClick={handleDiscard}
            disabled={sending}
            aria-label="Close compose dialog"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Compose Form */}
        <form
          onSubmit={handleSubmit}
          className="relative flex flex-1 flex-col overflow-hidden"
          noValidate
        >
          <div className="flex-1 overflow-y-auto space-y-4 px-6 py-5">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="compose-to"
                className="block text-xs font-medium text-slate-600"
              >
                To
              </label>
              <div className="mt-1.5 flex items-stretch rounded-xl border border-slate-300 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 overflow-hidden">
                <input
                  id="compose-to"
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  disabled={sending}
                  value={recipientInput}
                  onChange={(e) => {
                    setRecipientInput(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="username or colleague@dakbox.com"
                  className="min-w-0 flex-1 min-h-[42px] px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:bg-slate-50"
                />
                {!hasAtSymbol && (
                  <span className="flex items-center border-l border-slate-200 bg-slate-50 px-3 font-mono text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
                    {DAKBOX_DOMAIN}
                  </span>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="compose-subject"
                className="block text-xs font-medium text-slate-600"
              >
                Subject
              </label>
              <input
                id="compose-subject"
                type="text"
                maxLength={SUBJECT_MAX_LENGTH}
                disabled={sending}
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Write a subject..."
                className="mt-1.5 block w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="compose-body"
                  className="block text-xs font-medium text-slate-600"
                >
                  Message
                </label>
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  {body.length.toLocaleString()} / {BODY_MAX_LENGTH.toLocaleString()}
                </span>
              </div>

              <textarea
                ref={textareaRef}
                id="compose-body"
                rows={8}
                maxLength={BODY_MAX_LENGTH}
                disabled={sending}
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  syncCursorPosition();
                  if (error) setError(null);
                }}
                onClick={syncCursorPosition}
                onKeyUp={syncCursorPosition}
                onSelect={syncCursorPosition}
                onBlur={syncCursorPosition}
                placeholder="Write your message here... Use the emoji button below to insert emojis."
                className="mt-1.5 block w-full resize-y min-h-[180px] rounded-xl border border-slate-300 px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50"
              />
            </div>
          </div>

          {/* Emoji Picker Popover */}
          {showEmojiPicker && (
            <div
              ref={pickerContainerRef}
              className="absolute bottom-[74px] left-4 sm:left-6 z-30 w-[340px] max-w-[calc(100%-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden"
            >
              <EmojiPicker
                onEmojiClick={handleEmojiClick}
                width="100%"
                height={320}
                lazyLoadEmojis
              />
            </div>
          )}

          {/* Modal Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
            <div className="flex items-center gap-2">
              <button
                ref={emojiToggleBtnRef}
                type="button"
                disabled={sending}
                onClick={() => setShowEmojiPicker((prev) => !prev)}
                aria-label="Toggle emoji picker"
                aria-expanded={showEmojiPicker}
                className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  showEmojiPicker
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                } disabled:opacity-50`}
              >
                <Smile className="h-4 w-4 text-orange-500" />
                <span>Emoji</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDiscard}
                disabled={sending}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Discard
              </button>
              <button
                type="submit"
                disabled={sending}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
              >
                {sending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    <span>Send</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
