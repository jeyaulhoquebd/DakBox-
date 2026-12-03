import React, { useEffect, useRef, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import EmojiPicker, { EmojiClickData, Theme } from 'emoji-picker-react';
import { AlertCircle, ChevronDown, Eye, EyeOff, Hourglass, Loader2, Lock, Send, Shield, Smile, Trash2, X } from 'lucide-react';
import { db } from '../firebase.js';
import { useDakBoxTheme } from '../contexts/ThemeContext';
import {
  DESTRUCT_TIMER_OPTIONS,
  DestructDurationSeconds,
  EMAIL_VIBE_OPTIONS,
  EmailAttachment,
  EmailVibe,
  EmailVoiceNote,
} from '../types/email';
import {
  isSupportedImageFile,
  MAX_ATTACHMENTS_PER_EMAIL,
  PendingAttachment,
  pendingFromCompletedAttachment,
  processAndUploadAttachment,
} from '../utils/attachments';
import { AttachFileButton, AttachmentChipsList } from './AttachmentCards';
import {
  AvailabilityStatus,
  buildDakBoxEmail,
  DAKBOX_DOMAIN,
  generateEmailProof,
  getAvailabilityStatusOption,
  isReservedDakBoxEmail,
  normalizeAvailabilityStatus,
  normalizeUsernameInput,
  SYSTEM_VERIFY_EMAIL,
  UserDirectoryEntry,
  validateUsername,
} from '../utils/dakboxAuth';
import {
  ENCRYPTED_PLACEHOLDER_BODY,
  encryptEmailBody,
} from '../utils/emailCrypto';
import { uploadVoiceNoteToCloudinary } from '../utils/voiceNotes';
import {
  useVoiceRecorder,
  VoiceNoteComposerPanel,
  VoiceNoteTriggerButton,
} from './VoiceNoteControls';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from '../utils/firestoreErrors';
import {
  CapsLockWarningBadge,
  useCapsLockMonitor,
} from './CapsLockWarning';
import { MarkdownToolbar } from './MarkdownToolbar';
import { applyMarkdownFormat, MarkdownFormatAction } from '../utils/markdown';

export interface SentEmailPayload {
  sentId: string;
  inboxId: string;
  recipientUid: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  body: string;
  destructDurationSeconds: DestructDurationSeconds | null;
  vibe: EmailVibe;
}

interface ComposeModalProps {
  isOpen: boolean;
  currentUser: FirebaseUser;
  primaryDakBoxEmail: string;
  senderDisplayName: string;
  aliases?: string[];
  initialRecipient?: string | null;
  onClose: () => void;
  onEmailSent: (payload: SentEmailPayload) => void;
  onDraftChange?: (hasDraft: boolean) => void;
}

interface ComposeDraft {
  fromEmail: string;
  recipientInput: string;
  subject: string;
  body: string;
  destructDurationSeconds: DestructDurationSeconds | null;
  vibe?: EmailVibe;
  isEncrypted?: boolean;
  passwordHint?: string;
  antiCapture?: boolean;
  attachments?: EmailAttachment[];
  updatedAt: number;
}

const SUBJECT_MAX_LENGTH = 200;
const BODY_MAX_LENGTH = 10000;
const PASSWORD_HINT_MAX_LENGTH = 120;

function getDraftStorageKey(uid: string): string {
  return `dakbox_compose_draft_${uid}`;
}

function isValidDestructDuration(
  value: unknown
): value is DestructDurationSeconds {
  return value === 60 || value === 600 || value === 3600 || value === 86400;
}

function isValidEmailVibe(value: unknown): value is EmailVibe {
  return value === 'normal' || value === 'celebration' || value === 'urgent';
}

function isValidDraftAttachment(item: unknown): item is EmailAttachment {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const obj = item as Record<string, unknown>;
  return (
    typeof obj.name === 'string' &&
    typeof obj.url === 'string' &&
    typeof obj.publicId === 'string' &&
    typeof obj.resourceType === 'string' &&
    typeof obj.size === 'number' &&
    typeof obj.format === 'string' &&
    typeof obj.isImage === 'boolean'
  );
}

function readStoredDraft(uid: string): ComposeDraft | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(getDraftStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ComposeDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    const parsedAttachments = Array.isArray(parsed.attachments)
      ? parsed.attachments.filter(isValidDraftAttachment).slice(0, MAX_ATTACHMENTS_PER_EMAIL)
      : [];
    return {
      fromEmail: typeof parsed.fromEmail === 'string' ? parsed.fromEmail : '',
      recipientInput:
        typeof parsed.recipientInput === 'string' ? parsed.recipientInput : '',
      subject: typeof parsed.subject === 'string' ? parsed.subject : '',
      body: typeof parsed.body === 'string' ? parsed.body : '',
      destructDurationSeconds: isValidDestructDuration(
        parsed.destructDurationSeconds
      )
        ? parsed.destructDurationSeconds
        : null,
      vibe: isValidEmailVibe(parsed.vibe) ? parsed.vibe : 'normal',
      isEncrypted: Boolean(parsed.isEncrypted),
      passwordHint:
        typeof parsed.passwordHint === 'string'
          ? parsed.passwordHint.slice(0, PASSWORD_HINT_MAX_LENGTH)
          : '',
      antiCapture: Boolean(parsed.antiCapture),
      attachments: parsedAttachments,
      updatedAt:
        typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function hasStoredComposeDraft(uid: string): boolean {
  const draft = readStoredDraft(uid);
  if (!draft) return false;
  return Boolean(
    draft.recipientInput.trim() ||
      draft.subject.trim() ||
      draft.body.trim() ||
      (draft.attachments && draft.attachments.length > 0)
  );
}

function removeStoredDraft(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.removeItem(getDraftStorageKey(uid));
  } catch {
    // Ignore storage removal errors
  }
}

export function ComposeModal({
  isOpen,
  currentUser,
  primaryDakBoxEmail,
  senderDisplayName,
  aliases = [],
  initialRecipient,
  onClose,
  onEmailSent,
  onDraftChange,
}: ComposeModalProps) {
  const { isDark } = useDakBoxTheme();
  const primaryEmail = (
    primaryDakBoxEmail ||
    currentUser.email ||
    ''
  )
    .toLowerCase()
    .trim();
  const safeAliases = aliases.filter((alias) => !isReservedDakBoxEmail(alias));
  const [fromEmail, setFromEmail] = useState(primaryEmail);
  const [recipientInput, setRecipientInput] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [destructDurationSeconds, setDestructDurationSeconds] =
    useState<DestructDurationSeconds | null>(null);
  const [vibe, setVibe] = useState<EmailVibe>('normal');
  const [isEncrypted, setIsEncrypted] = useState(false);
  const [secretPassword, setSecretPassword] = useState('');
  const [showSecretPassword, setShowSecretPassword] = useState(false);
  const secretCapsMonitor = useCapsLockMonitor();
  const [passwordHint, setPasswordHint] = useState('');
  const [antiCapture, setAntiCapture] = useState(false);
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const voiceRecorder = useVoiceRecorder();
  const [voiceUploadProgress, setVoiceUploadProgress] = useState<number | null>(
    null
  );
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [recipientAvailability, setRecipientAvailability] = useState<{
    email: string;
    displayName: string;
    status: AvailabilityStatus;
  } | null>(null);

  const hydratedUidRef = useRef<string | null>(null);
  const recipientInputRef = useRef<HTMLInputElement | null>(null);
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

  // Hydrate saved draft from localStorage when user changes
  useEffect(() => {
    hydratedUidRef.current = null;
    const saved = readStoredDraft(currentUser.uid);
    if (saved) {
      setFromEmail(saved.fromEmail || primaryEmail);
      setRecipientInput(saved.recipientInput);
      setSubject(saved.subject);
      setBody(saved.body);
      setDestructDurationSeconds(saved.destructDurationSeconds);
      setVibe(saved.vibe ?? 'normal');
      setIsEncrypted(Boolean(saved.isEncrypted));
      setSecretPassword('');
      setShowSecretPassword(false);
      setPasswordHint(saved.passwordHint ?? '');
      setAntiCapture(Boolean(saved.antiCapture));
      const savedPending = (saved.attachments ?? []).map(
        pendingFromCompletedAttachment
      );
      setAttachments(savedPending);
      onDraftChange?.(
        Boolean(
          saved.recipientInput.trim() ||
            saved.subject.trim() ||
            saved.body.trim() ||
            savedPending.length > 0
        )
      );
    } else {
      setFromEmail(primaryEmail);
      setRecipientInput('');
      setSubject('');
      setBody('');
      setDestructDurationSeconds(null);
      setVibe('normal');
      setIsEncrypted(false);
      setSecretPassword('');
      setShowSecretPassword(false);
      setPasswordHint('');
      setAntiCapture(false);
      setAttachments([]);
      onDraftChange?.(false);
    }
    setError(null);
    setShowEmojiPicker(false);
    hydratedUidRef.current = currentUser.uid;
  }, [currentUser.uid, primaryEmail, onDraftChange]);

  // Auto-save unsent draft to localStorage
  useEffect(() => {
    if (hydratedUidRef.current !== currentUser.uid) return;
    const completedAttachments = attachments
      .filter((item) => item.status === 'done' && item.attachment)
      .map((item) => item.attachment!);
    const hasContent = Boolean(
      recipientInput.trim() ||
        subject.trim() ||
        body.trim() ||
        completedAttachments.length > 0
    );
    if (!hasContent) {
      removeStoredDraft(currentUser.uid);
      onDraftChange?.(false);
      return;
    }
    try {
      const payload: ComposeDraft = {
        fromEmail,
        recipientInput,
        subject,
        body,
        destructDurationSeconds,
        vibe,
        isEncrypted,
        passwordHint: passwordHint.slice(0, PASSWORD_HINT_MAX_LENGTH),
        antiCapture,
        attachments: completedAttachments,
        updatedAt: Date.now(),
      };
      window.localStorage.setItem(
        getDraftStorageKey(currentUser.uid),
        JSON.stringify(payload)
      );
      onDraftChange?.(true);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [
    currentUser.uid,
    fromEmail,
    recipientInput,
    subject,
    body,
    destructDurationSeconds,
    vibe,
    isEncrypted,
    passwordHint,
    antiCapture,
    attachments,
    onDraftChange,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    if (initialRecipient && initialRecipient.trim()) {
      setRecipientInput(initialRecipient.trim().toLowerCase());
    }
    const id = window.requestAnimationFrame(() => {
      if (!recipientInput.trim() && !(initialRecipient && initialRecipient.trim())) {
        recipientInputRef.current?.focus();
      } else {
        textareaRef.current?.focus();
      }
    });
    return () => window.cancelAnimationFrame(id);
    // Focus only when opening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialRecipient]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showEmojiPicker) {
          setShowEmojiPicker(false);
        } else if (!sending) {
          setError(null);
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

  useEffect(() => {
    if (!isOpen) return;
    if (fromEmail !== primaryEmail && !safeAliases.includes(fromEmail)) {
      setFromEmail(primaryEmail);
    }
  }, [isOpen, fromEmail, primaryEmail, safeAliases]);

  useEffect(() => {
    if (!isOpen) {
      setRecipientAvailability(null);
      return;
    }

    const trimmed = recipientInput.trim().toLowerCase();
    if (
      !trimmed ||
      (trimmed.includes('@') && !trimmed.endsWith(DAKBOX_DOMAIN)) ||
      validateUsername(trimmed) !== null
    ) {
      setRecipientAvailability(null);
      return;
    }

    const cleanLocal = normalizeUsernameInput(trimmed);
    const lookupEmail = trimmed.includes('@')
      ? trimmed
      : buildDakBoxEmail(cleanLocal);

    if (!lookupEmail || isReservedDakBoxEmail(lookupEmail)) {
      setRecipientAvailability(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const snap = await getDoc(doc(db, 'user_directory', lookupEmail));
        if (cancelled) return;
        if (!snap.exists()) {
          setRecipientAvailability(null);
          return;
        }
        const data = snap.data() as UserDirectoryEntry;
        const status = normalizeAvailabilityStatus(data.availabilityStatus);
        if (status === 'available') {
          setRecipientAvailability(null);
          return;
        }
        setRecipientAvailability({
          email: lookupEmail,
          displayName: (data.displayName || lookupEmail).trim(),
          status,
        });
      } catch {
        if (!cancelled) {
          setRecipientAvailability(null);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, recipientInput]);

  if (!isOpen) return null;

  const hasDraftContent = Boolean(
    recipientInput.trim() ||
      subject.trim() ||
      body.trim() ||
      attachments.some((a) => a.status === 'done')
  );

  const isUploadingAttachments = attachments.some(
    (item) => item.status === 'compressing' || item.status === 'uploading'
  );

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

  const handleApplyMarkdown = (action: MarkdownFormatAction) => {
    const el = textareaRef.current;
    const rawStart = el ? el.selectionStart : selectionRef.current.start;
    const rawEnd = el ? el.selectionEnd : selectionRef.current.end;

    const result = applyMarkdownFormat({
      value: body,
      selectionStart: rawStart ?? body.length,
      selectionEnd: rawEnd ?? rawStart ?? body.length,
      action,
      maxLength: BODY_MAX_LENGTH,
    });

    if (result.truncated) {
      setError(`Message body cannot exceed ${BODY_MAX_LENGTH.toLocaleString()} characters.`);
      return;
    }

    selectionRef.current = {
      start: result.nextSelectionStart,
      end: result.nextSelectionEnd,
    };
    setBody(result.nextValue);
    if (error) setError(null);

    requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (target) {
        target.focus();
        target.setSelectionRange(
          result.nextSelectionStart,
          result.nextSelectionEnd
        );
      }
    });
  };

  const handleClosePreserveDraft = () => {
    if (sending) return;
    if (voiceRecorder.status === 'recording') {
      voiceRecorder.stopRecording();
    }
    setError(null);
    setShowEmojiPicker(false);
    onClose();
  };

  const handleFilesSelected = (fileList: FileList) => {
    const incomingFiles = Array.from(fileList);
    if (incomingFiles.length === 0) return;
    setError(null);

    const remainingSlots = MAX_ATTACHMENTS_PER_EMAIL - attachments.length;
    if (remainingSlots <= 0) {
      setError(`You can attach up to ${MAX_ATTACHMENTS_PER_EMAIL} files per email.`);
      return;
    }

    const acceptedFiles = incomingFiles.slice(0, remainingSlots);
    if (incomingFiles.length > remainingSlots) {
      setError(
        `Only ${MAX_ATTACHMENTS_PER_EMAIL} attachments are allowed per email. Extra files were skipped.`
      );
    }

    acceptedFiles.forEach((file) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const isImage = isSupportedImageFile(file);
      const previewUrl = isImage ? URL.createObjectURL(file) : undefined;

      const initialItem: PendingAttachment = {
        id,
        name: file.name,
        isImage,
        originalSize: file.size,
        status: isImage ? 'compressing' : 'uploading',
        progress: 0,
        previewUrl,
      };

      setAttachments((prev) => [...prev, initialItem]);

      void processAndUploadAttachment(file, {
        onStage: (stage) => {
          setAttachments((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, status: stage } : item
            )
          );
        },
        onCompressed: ({ originalSize, compressedSize }) => {
          setAttachments((prev) =>
            prev.map((item) =>
              item.id === id
                ? { ...item, originalSize, compressedSize }
                : item
            )
          );
        },
        onProgress: (progress) => {
          setAttachments((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, progress } : item
            )
          );
        },
      })
        .then(({ attachment, compressedSize }) => {
          setAttachments((prev) =>
            prev.map((item) =>
              item.id === id
                ? {
                    ...item,
                    status: 'done',
                    progress: 100,
                    compressedSize,
                    attachment,
                  }
                : item
            )
          );
        })
        .catch((err) => {
          const message =
            err instanceof Error ? err.message : 'Failed to upload attachment.';
          setAttachments((prev) =>
            prev.map((item) =>
              item.id === id
                ? { ...item, status: 'error', error: message }
                : item
            )
          );
        });
    });
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl && target.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
    if (error) setError(null);
  };

  const handleDiscard = () => {
    if (sending) return;
    setError(null);
    setShowEmojiPicker(false);
    setRecipientInput('');
    setSubject('');
    setBody('');
    setFromEmail(primaryEmail);
    setDestructDurationSeconds(null);
    setVibe('normal');
    setIsEncrypted(false);
    setSecretPassword('');
    setShowSecretPassword(false);
    setPasswordHint('');
    setAntiCapture(false);
    attachments.forEach((item) => {
      if (item.previewUrl && item.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(item.previewUrl);
      }
    });
    setAttachments([]);
    voiceRecorder.clearVoiceNote();
    setVoiceUploadProgress(null);
    setRecipientAvailability(null);
    removeStoredDraft(currentUser.uid);
    onDraftChange?.(false);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError(null);

    if (voiceRecorder.status === 'recording') {
      setError('Please stop your voice recording before sending.');
      return;
    }

    if (isUploadingAttachments) {
      setError('Please wait for your attachments to finish uploading before sending.');
      return;
    }

    if (attachments.some((item) => item.status === 'error')) {
      setError('Please remove failed attachments before sending.');
      return;
    }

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

    const hasVoiceNote = Boolean(voiceRecorder.recordedNote);
    if (!body.trim() && !hasVoiceNote) {
      setError('Please write a message or record a voice note before sending.');
      return;
    }

    if (isEncrypted && !secretPassword) {
      setError('Please enter a Secret Password to lock this email.');
      return;
    }

    const cleanLocal = normalizeUsernameInput(trimmedRecipient);
    const recipientEmail = trimmedRecipient.includes('@')
      ? trimmedRecipient
      : buildDakBoxEmail(cleanLocal);

    const cleanSubject = subject.trim().slice(0, SUBJECT_MAX_LENGTH);
    const cleanBody = (body.trim() ? body : '🎙️ Voice Note').slice(
      0,
      BODY_MAX_LENGTH
    );
    const cleanPasswordHint = passwordHint
      .trim()
      .slice(0, PASSWORD_HINT_MAX_LENGTH);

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

    const chosenFrom =
      fromEmail &&
      !isReservedDakBoxEmail(fromEmail) &&
      (fromEmail === primaryEmail || safeAliases.includes(fromEmail))
        ? fromEmail
        : primaryEmail;
    if (chosenFrom === SYSTEM_VERIFY_EMAIL || isReservedDakBoxEmail(chosenFrom)) {
      setError('System verification addresses cannot be used to send messages.');
      setSending(false);
      return;
    }
    const isUsingAlias = chosenFrom !== primaryEmail;
    const senderEmail = chosenFrom;
    const effectiveSenderName = isUsingAlias
      ? 'Anonymous Alias'
      : (
          senderDisplayName ||
          currentUser.displayName ||
          primaryEmail ||
          'DakBox User'
        )
          .trim()
          .slice(0, 80);
    const effectiveRecipientName = (
      recipientData.displayName || recipientEmail
    )
      .trim()
      .slice(0, 80);

    const completedAttachments = attachments
      .filter((item) => item.status === 'done' && item.attachment)
      .map((item) => item.attachment!);

    let bodyForStorage = cleanBody;
    let encryptedFields: {
      isEncrypted: boolean;
      encryptedPayload?: { ciphertext: string; iv: string; salt: string };
      passwordHint?: string;
    } = {
      isEncrypted: false,
    };

    if (isEncrypted) {
      try {
        const encryptedPayload = await encryptEmailBody(
          cleanBody,
          secretPassword
        );
        bodyForStorage = ENCRYPTED_PLACEHOLDER_BODY;
        encryptedFields = {
          isEncrypted: true,
          encryptedPayload,
          ...(cleanPasswordHint ? { passwordHint: cleanPasswordHint } : {}),
        };
      } catch {
        setError(
          'Unable to encrypt this message in your browser. Please verify Web Crypto support and try again.'
        );
        setSending(false);
        return;
      }
    }

    let uploadedVoiceNote: EmailVoiceNote | null = null;
    if (voiceRecorder.recordedNote) {
      try {
        setVoiceUploadProgress(0);
        uploadedVoiceNote = await uploadVoiceNoteToCloudinary(
          voiceRecorder.recordedNote.blob,
          voiceRecorder.recordedNote.extension,
          voiceRecorder.recordedNote.durationSeconds,
          (percent) => setVoiceUploadProgress(percent)
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to upload voice note to Cloudinary. Please try again.'
        );
        setVoiceUploadProgress(null);
        setSending(false);
        return;
      }
    }

    let proof;
    try {
      proof = await generateEmailProof({
        senderEmail,
        recipientEmail,
        subject: cleanSubject,
        body: bodyForStorage,
        attachments: completedAttachments,
        ...(encryptedFields.encryptedPayload
          ? { encryptedPayload: encryptedFields.encryptedPayload }
          : {}),
        ...(uploadedVoiceNote ? { voiceNoteUrl: uploadedVoiceNote.url } : {}),
      });
    } catch {
      setError('Unable to generate cryptographic proof for this message.');
      setVoiceUploadProgress(null);
      setSending(false);
      return;
    }

    const senderDocRef = doc(collection(db, 'emails'));
    const recipientDocRef = doc(collection(db, 'emails'));
    const attachmentFields =
      completedAttachments.length > 0
        ? { attachments: completedAttachments }
        : {};
    const voiceNoteFields = uploadedVoiceNote
      ? { voiceNote: uploadedVoiceNote }
      : {};

    const batch = writeBatch(db);
    batch.set(senderDocRef, {
      ownerUid: currentUser.uid,
      folder: 'sent',
      linkedDocId: recipientDocRef.id,
      senderUid: currentUser.uid,
      senderEmail,
      senderName: effectiveSenderName,
      recipientUid: recipientData.uid,
      recipientEmail,
      recipientName: effectiveRecipientName,
      subject: cleanSubject,
      body: bodyForStorage,
      ...attachmentFields,
      ...voiceNoteFields,
      isRead: false,
      isStarred: false,
      type: 'user_mail',
      proofHash: proof.proofHash,
      originalSnapshot: proof.originalSnapshot,
      editHistory: proof.editHistory,
      destructDurationSeconds,
      vibe,
      antiCapture,
      ...encryptedFields,
      createdAt: serverTimestamp(),
    });

    batch.set(recipientDocRef, {
      ownerUid: recipientData.uid,
      folder: 'inbox',
      linkedDocId: senderDocRef.id,
      senderUid: currentUser.uid,
      senderEmail,
      senderName: effectiveSenderName,
      recipientUid: recipientData.uid,
      recipientEmail,
      recipientName: effectiveRecipientName,
      subject: cleanSubject,
      body: bodyForStorage,
      ...attachmentFields,
      ...voiceNoteFields,
      isRead: false,
      isStarred: false,
      type: 'user_mail',
      proofHash: proof.proofHash,
      originalSnapshot: proof.originalSnapshot,
      editHistory: proof.editHistory,
      destructDurationSeconds,
      vibe,
      antiCapture,
      ...encryptedFields,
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
      setVoiceUploadProgress(null);
      setSending(false);
      return;
    }

    onEmailSent({
      sentId: senderDocRef.id,
      inboxId: recipientDocRef.id,
      recipientUid: recipientData.uid,
      recipientEmail,
      recipientName: effectiveRecipientName,
      subject: cleanSubject,
      body: bodyForStorage,
      destructDurationSeconds,
      vibe,
    });

    removeStoredDraft(currentUser.uid);
    onDraftChange?.(false);
    setRecipientInput('');
    setSubject('');
    setBody('');
    setFromEmail(primaryEmail);
    setDestructDurationSeconds(null);
    setVibe('normal');
    setIsEncrypted(false);
    setSecretPassword('');
    setShowSecretPassword(false);
    setPasswordHint('');
    setAntiCapture(false);
    attachments.forEach((item) => {
      if (item.previewUrl && item.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(item.previewUrl);
      }
    });
    setAttachments([]);
    voiceRecorder.clearVoiceNote();
    setVoiceUploadProgress(null);
    setRecipientAvailability(null);
    setShowEmojiPicker(false);
    setError(null);
    setSending(false);
    onClose();
  };

  const hasAtSymbol = recipientInput.includes('@');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 dark:bg-black/65 p-0 sm:p-6 backdrop-blur-[2px] animate-dakbox-fade"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compose-modal-title"
    >
      <div className="relative flex w-full max-w-2xl flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl dark:shadow-black/50 max-h-[92dvh] animate-dakbox-modal">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2
              id="compose-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              New Message
            </h2>
            {hasDraftContent && (
              <span className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Draft saved
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleClosePreserveDraft}
            disabled={sending}
            aria-label="Close compose dialog and save draft"
            title="Close (draft saved automatically)"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-50"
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
          <div className="flex-1 overflow-y-auto space-y-4 px-4 sm:px-6 py-4 sm:py-5">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-800 dark:text-red-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="compose-from"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                From
              </label>
              <div className="relative mt-1.5">
                <select
                  id="compose-from"
                  aria-label="From address"
                  disabled={sending}
                  value={fromEmail}
                  onChange={(e) => setFromEmail(e.target.value)}
                  className={`block w-full min-h-[42px] appearance-none rounded-xl border px-3.5 pr-9 py-2 text-sm font-medium focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900 cursor-pointer ${
                    fromEmail !== primaryEmail
                      ? 'border-violet-300 dark:border-violet-700/70 bg-violet-50/70 dark:bg-violet-950/50 text-violet-950 dark:text-violet-200'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <option
                    value={primaryEmail}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {(senderDisplayName || currentUser.displayName || primaryEmail).trim()} &lt;{primaryEmail}&gt;
                  </option>
                  {safeAliases.map((aliasEmail) => (
                    <option
                      key={aliasEmail}
                      value={aliasEmail}
                      className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      🎭 Anonymous Alias &lt;{aliasEmail}&gt;
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              </div>
            </div>

            <div>
              <label
                htmlFor="compose-to"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                To
              </label>
              <div className="mt-1.5 flex items-stretch rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 overflow-hidden">
                <input
                  ref={recipientInputRef}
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
                  className="min-w-0 flex-1 min-h-[42px] bg-transparent px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none disabled:bg-slate-50 dark:disabled:bg-slate-900"
                />
                {!hasAtSymbol && (
                  <span className="flex items-center border-l border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                    {DAKBOX_DOMAIN}
                  </span>
                )}
              </div>

              {recipientAvailability &&
                recipientAvailability.status !== 'available' &&
                (() => {
                  const statusOpt = getAvailabilityStatusOption(
                    recipientAvailability.status
                  );
                  return (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mt-2 flex items-start gap-2 rounded-xl border border-amber-200/90 dark:border-amber-500/35 bg-amber-50/90 dark:bg-amber-950/35 px-3.5 py-2 text-xs font-medium text-amber-900 dark:text-amber-200 animate-dakbox-slide-up"
                    >
                      <span aria-hidden="true" className="shrink-0 leading-4">
                        {statusOpt.emoji}
                      </span>
                      <span>
                        Note: {recipientAvailability.displayName} is currently{' '}
                        {statusOpt.label} — replies may be delayed.
                      </span>
                    </div>
                  );
                })()}
            </div>

            <div>
              <label
                htmlFor="compose-subject"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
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
                className="mt-1.5 block w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Vibe / Effect
              </span>
              <div
                role="radiogroup"
                aria-label="Vibe / Effect"
                className="mt-1.5 grid grid-cols-3 gap-2"
              >
                {EMAIL_VIBE_OPTIONS.map((option) => {
                  const active = vibe === option.value;
                  const activeClasses =
                    option.value === 'celebration'
                      ? 'border-amber-300 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 ring-2 ring-amber-400/20'
                      : option.value === 'urgent'
                        ? 'border-red-300 dark:border-red-500/50 bg-red-50 dark:bg-red-500/15 text-red-800 dark:text-red-200 ring-2 ring-red-500/20'
                        : 'border-blue-300 dark:border-blue-500/50 bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-blue-200 ring-2 ring-blue-500/20';
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={sending}
                      onClick={() => setVibe(option.value)}
                      className={`min-h-[38px] rounded-xl border px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        active
                          ? activeClasses
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      } disabled:opacity-50`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="compose-body"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Message
                </label>
                <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                  {body.length.toLocaleString()} / {BODY_MAX_LENGTH.toLocaleString()}
                </span>
              </div>

              <div className="mt-1.5">
                <MarkdownToolbar
                  disabled={sending}
                  onFormat={handleApplyMarkdown}
                />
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
                  placeholder="Write your message here... Supports **bold**, *italic*, `code`, - lists, and > quotes."
                  className="block w-full resize-y min-h-[180px] rounded-b-xl rounded-t-none border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-3 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
                />
              </div>
            </div>

            <AttachmentChipsList
              items={attachments}
              disabled={sending}
              onRemove={handleRemoveAttachment}
            />

            <VoiceNoteComposerPanel
              status={voiceRecorder.status}
              elapsedSeconds={voiceRecorder.elapsedSeconds}
              recordedNote={voiceRecorder.recordedNote}
              recorderError={voiceRecorder.recorderError}
              uploadProgress={voiceUploadProgress}
              disabled={sending}
              onStop={voiceRecorder.stopRecording}
              onCancel={() => {
                voiceRecorder.cancelRecording();
                setVoiceUploadProgress(null);
              }}
              onDismissError={voiceRecorder.dismissRecorderError}
            />

            {/* Advanced Privacy & Encryption Controls */}
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={isEncrypted}
                  disabled={sending}
                  onClick={() => {
                    setIsEncrypted((prev) => {
                      const next = !prev;
                      if (!next) {
                        setSecretPassword('');
                        setShowSecretPassword(false);
                      }
                      return next;
                    });
                    if (error) setError(null);
                  }}
                  className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    isEncrypted
                      ? 'border-emerald-300 dark:border-emerald-500/50 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  } disabled:opacity-50`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Lock className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-semibold truncate">
                      🔒 Lock this email with a Password
                    </span>
                  </span>
                  <span
                    className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      isEncrypted
                        ? 'bg-emerald-600 justify-end'
                        : 'bg-slate-300 dark:bg-slate-700 justify-start'
                    }`}
                  >
                    <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={antiCapture}
                  disabled={sending}
                  onClick={() => setAntiCapture((prev) => !prev)}
                  className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    antiCapture
                      ? 'border-indigo-300 dark:border-indigo-500/50 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-900 dark:text-indigo-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  } disabled:opacity-50`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Shield className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-xs font-semibold truncate">
                      🛡️ Anti-Capture Spotlight Mode
                    </span>
                  </span>
                  <span
                    className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      antiCapture
                        ? 'bg-indigo-600 justify-end'
                        : 'bg-slate-300 dark:bg-slate-700 justify-start'
                    }`}
                  >
                    <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              </div>

              {isEncrypted && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-200/80 dark:border-slate-800">
                  <div>
                    <label
                      htmlFor="compose-secret-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Secret Password <span className="text-red-500">*</span>
                    </label>
                    <div className="relative mt-1">
                      <input
                        id="compose-secret-password"
                        type={showSecretPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        disabled={sending}
                        value={secretPassword}
                        onChange={(e) => {
                          setSecretPassword(e.target.value);
                          if (error) setError(null);
                        }}
                        onKeyDown={secretCapsMonitor.capsLockHandlers.onKeyDown}
                        onKeyUp={secretCapsMonitor.capsLockHandlers.onKeyUp}
                        onBlur={secretCapsMonitor.capsLockHandlers.onBlur}
                        placeholder="Enter unlock password"
                        className="block w-full min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-3 pr-9 py-1.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecretPassword((prev) => !prev)}
                        aria-label={
                          showSecretPassword
                            ? 'Hide secret password'
                            : 'Show secret password'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showSecretPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <CapsLockWarningBadge
                      visible={secretCapsMonitor.capsLockOn}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="compose-password-hint"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Password Hint (optional)
                    </label>
                    <input
                      id="compose-password-hint"
                      type="text"
                      maxLength={PASSWORD_HINT_MAX_LENGTH}
                      disabled={sending}
                      value={passwordHint}
                      onChange={(e) => setPasswordHint(e.target.value)}
                      placeholder="e.g., Our project codename"
                      className="mt-1 block w-full min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                    />
                  </div>
                  <p className="sm:col-span-2 text-[11px] leading-relaxed text-emerald-800 dark:text-emerald-300">
                    Encrypted locally in your browser with AES-256-GCM (PBKDF2) before sending. Only someone with the password can decrypt the message body.
                  </p>
                </div>
              )}

              {antiCapture && (
                <p className="text-[11px] leading-relaxed text-indigo-800 dark:text-indigo-300">
                  Anti-Capture Spotlight disables text selection & right-click, stamps a live viewer watermark, and requires pressing &amp; holding to reveal the message.
                </p>
              )}
            </div>
          </div>

          {/* Emoji Picker Popover */}
          {showEmojiPicker && (
            <div
              ref={pickerContainerRef}
              className="absolute bottom-[74px] inset-x-3 sm:inset-x-auto sm:left-6 z-30 sm:w-[340px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden animate-dakbox-slide-up"
            >
              <EmojiPicker
                onEmojiClick={handleEmojiClick}
                theme={isDark ? Theme.DARK : Theme.LIGHT}
                width="100%"
                height={280}
                lazyLoadEmojis
              />
            </div>
          )}

          {/* Modal Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-4 sm:px-6 py-3.5 rounded-b-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <button
                ref={emojiToggleBtnRef}
                type="button"
                disabled={sending}
                onClick={() => setShowEmojiPicker((prev) => !prev)}
                aria-label="Toggle emoji picker"
                aria-expanded={showEmojiPicker}
                className={`min-h-[40px] inline-flex items-center gap-1.5 sm:gap-2 rounded-xl border px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  showEmojiPicker
                    ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                } disabled:opacity-50`}
              >
                <Smile className="h-4 w-4 text-orange-500" />
                <span>Emoji</span>
              </button>

              <AttachFileButton
                currentCount={attachments.length}
                disabled={sending}
                onFilesSelected={handleFilesSelected}
              />

              <VoiceNoteTriggerButton
                status={voiceRecorder.status}
                elapsedSeconds={voiceRecorder.elapsedSeconds}
                disabled={sending}
                onStart={() => void voiceRecorder.startRecording()}
                onStop={voiceRecorder.stopRecording}
              />

              <div
                className={`relative inline-flex min-h-[40px] items-center rounded-xl border transition-colors ${
                  destructDurationSeconds !== null
                    ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Hourglass
                  className={`pointer-events-none ml-2.5 sm:ml-3 h-4 w-4 shrink-0 ${
                    destructDurationSeconds !== null
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <select
                  aria-label="Self-destruct timer"
                  disabled={sending}
                  value={
                    destructDurationSeconds === null
                      ? ''
                      : String(destructDurationSeconds)
                  }
                  onChange={(e) => {
                    const raw = e.target.value;
                    setDestructDurationSeconds(
                      raw
                        ? (Number(raw) as DestructDurationSeconds)
                        : null
                    );
                  }}
                  className="min-h-[38px] appearance-none bg-transparent pl-1.5 sm:pl-2 pr-7 sm:pr-8 py-1.5 text-xs sm:text-sm font-medium focus:outline-none disabled:opacity-50 cursor-pointer"
                >
                  {DESTRUCT_TIMER_OPTIONS.map((option) => (
                    <option
                      key={option.label}
                      value={option.value === null ? '' : String(option.value)}
                      className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 sm:right-2.5 h-3.5 w-3.5 opacity-60" />
              </div>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={handleDiscard}
                disabled={sending}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                <span>Discard</span>
              </button>
              <button
                type="submit"
                disabled={
                  sending ||
                  isUploadingAttachments ||
                  voiceRecorder.status === 'recording'
                }
                className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
              >
                {sending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : isUploadingAttachments ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Uploading...</span>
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
