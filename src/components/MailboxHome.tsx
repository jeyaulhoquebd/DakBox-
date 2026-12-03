import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  signOut,
  updateProfile,
  User as FirebaseUser,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import {
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import EmojiPicker, { EmojiClickData, Theme } from 'emoji-picker-react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Columns2,
  Copy,
  Eye,
  EyeOff,
  Flame,
  History,
  Hourglass,
  Inbox,
  KeyRound,
  LayoutList,
  Loader2,
  Lock,
  LockOpen,
  LogOut,
  Mail,
  MailCheck,
  Menu,
  Moon,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Reply,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Smile,
  SmilePlus,
  Star,
  Sun,
  Trash2,
  Undo2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { auth, db } from '../firebase.js';
import {
  DakBoxEmail,
  DESTRUCT_TIMER_OPTIONS,
  DestructDurationSeconds,
  EMAIL_VIBE_OPTIONS,
  EmailAttachment,
  EmailEditHistoryEntry,
  EmailOriginalSnapshot,
  EmailSnapshotAttachment,
  EmailSnapshotVoiceNote,
  EmailVibe,
  EmailVoiceNote,
  EncryptedPayload,
  MailboxNavFolder,
} from '../types/email';
import {
  AVAILABILITY_STATUS_OPTIONS,
  AvailabilityStatus,
  BRUTE_FORCE_COOLDOWN_MS,
  BRUTE_FORCE_MAX_ATTEMPTS,
  buildDakBoxEmail,
  buildTypingPairId,
  containsExternalLinks,
  DAKBOX_DOMAIN,
  DISPLAY_NAME_MAX_LENGTH,
  generateEmailProof,
  generateRandomAliasLocalPart,
  getAvailabilityStatusOption,
  hashVaultPin,
  isReservedDakBoxEmail,
  isVerifiedSystemMail,
  mapFirebaseAuthError,
  normalizeAppLockTimeout,
  normalizeAvailabilityStatus,
  normalizeRecoveryGmail,
  normalizeUsernameInput,
  RECOVERY_GMAIL_MAX_LENGTH,
  resolveUserDakBoxEmail,
  SYSTEM_TEAM_EMAIL,
  SYSTEM_VERIFY_EMAIL,
  UserDirectoryEntry,
  UserProfile,
  validateDisplayName,
  validateRecoveryGmail,
  validateUsername,
} from '../utils/dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from '../utils/firestoreErrors';
import {
  ComposeModal,
  hasStoredComposeDraft,
  SentEmailPayload,
} from './ComposeModal';
import { AccountSecurityModal } from './AccountSecurityModal';
import { ScreenLockOverlay } from './ScreenLockOverlay';
import { DakBoxLogo } from './DakBoxLogo';
import { useDakBoxTheme } from '../contexts/ThemeContext';
import {
  BrowserNotificationPermissionState,
  getBrowserNotificationPermission,
  playNewEmailChime,
  requestBrowserNotificationPermission,
  showNewEmailBrowserNotification,
  unlockAudioContext,
} from '../utils/soundAlerts';
import {
  isSupportedImageFile,
  MAX_ATTACHMENTS_PER_EMAIL,
  PendingAttachment,
  processAndUploadAttachment,
} from '../utils/attachments';
import {
  AttachFileButton,
  AttachmentChipsList,
  EmailAttachmentsSection,
  ImageLightboxModal,
} from './AttachmentCards';
import {
  hasCelebratedEmail,
  launchCelebrationConfetti,
  markEmailCelebrated,
} from '../utils/confettiEffect';
import {
  decryptEmailBody,
  ENCRYPTED_PLACEHOLDER_BODY,
} from '../utils/emailCrypto';
import { uploadVoiceNoteToCloudinary } from '../utils/voiceNotes';
import {
  useVoiceRecorder,
  VoiceNoteComposerPanel,
  VoiceNotePlayer,
  VoiceNoteTriggerButton,
} from './VoiceNoteControls';
import { UserAvatar } from './UserAvatar';
import { HoverSaveContactPayload, UserHoverCard } from './UserHoverCard';
import { ContactsModal } from './ContactsModal';
import { CommandPaletteModal } from './CommandPaletteModal';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import { MarkdownToolbar } from './MarkdownToolbar';
import { PrintableProofModal } from './PrintableProofModal';
import { SafeMarkdownRenderer } from './SafeMarkdownRenderer';
import { SwipeableEmailRow } from './SwipeableEmailRow';
import { WelcomeTourModal } from './WelcomeTourModal';
import {
  applyMarkdownFormat,
  MarkdownFormatAction,
  stripMarkdownForPreview,
} from '../utils/markdown';
import {
  ContactEntry,
  mapContactDoc,
  removeDakBoxContact,
  saveDakBoxContact,
} from '../utils/contacts';
import {
  CapsLockWarningBadge,
  useCapsLockMonitor,
} from './CapsLockWarning';
import {
  clearUrlToParam,
  consumePendingComposeTo,
} from '../utils/composeDeepLink';
import {
  getSavedAccounts,
  removeSavedAccount,
  SavedAccountMetadata,
  upsertSavedAccount,
} from '../utils/savedAccounts';

interface MailboxHomeProps {
  firebaseUser: FirebaseUser;
  directoryProfile: UserDirectoryEntry | null;
  profileLoading: boolean;
  pendingComposeTo?: string | null;
  onPendingComposeHandled?: () => void;
  onProfileUpdated: (profile: UserDirectoryEntry) => void;
  onSignedOutWithNotice?: (message: string, prefillEmail?: string | null) => void;
}

function formatEmailTimestamp(date: Date | null): string {
  if (!date) return 'Just now';
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isToday) {
    return date.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function formatFullTimestamp(date: Date | null): string {
  if (!date) return 'Just now';
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function toDateOrNull(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  if (value instanceof Date) return value;
  return null;
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '🎉'] as const;
const SUBJECT_MAX_LENGTH = 200;
const BODY_MAX_LENGTH = 10000;

function normalizeReactions(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, string[]> = {};
  for (const [emoji, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!emoji || !Array.isArray(value)) continue;
    const cleanUids = Array.from(
      new Set(
        value.filter((v): v is string => typeof v === 'string' && v.length > 0)
      )
    );
    if (cleanUids.length > 0) {
      result[emoji] = cleanUids;
    }
  }
  return result;
}

function normalizeSnapshotAttachments(
  raw: unknown
): EmailSnapshotAttachment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    )
    .filter(
      (item) => typeof item.name === 'string' && typeof item.url === 'string'
    )
    .map((item) => ({
      name: item.name as string,
      url: item.url as string,
    }));
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeAttachments(raw: unknown): EmailAttachment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    )
    .filter(
      (item) =>
        typeof item.name === 'string' &&
        typeof item.url === 'string' &&
        typeof item.publicId === 'string' &&
        typeof item.resourceType === 'string' &&
        typeof item.size === 'number' &&
        typeof item.format === 'string' &&
        typeof item.isImage === 'boolean'
    )
    .map((item) => ({
      name: item.name as string,
      url: item.url as string,
      publicId: item.publicId as string,
      resourceType: item.resourceType as string,
      size: item.size as number,
      format: item.format as string,
      isImage: item.isImage as boolean,
    }));
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeEncryptedPayload(raw: unknown): EncryptedPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.ciphertext !== 'string' ||
    typeof obj.iv !== 'string' ||
    typeof obj.salt !== 'string' ||
    !obj.ciphertext ||
    !obj.iv ||
    !obj.salt
  ) {
    return null;
  }
  return {
    ciphertext: obj.ciphertext,
    iv: obj.iv,
    salt: obj.salt,
  };
}

function normalizeVoiceNote(raw: unknown): EmailVoiceNote | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.url !== 'string' ||
    !obj.url.trim() ||
    typeof obj.durationSeconds !== 'number' ||
    !Number.isFinite(obj.durationSeconds)
  ) {
    return null;
  }
  return {
    url: obj.url,
    durationSeconds: Math.max(1, Math.min(60, Math.round(obj.durationSeconds))),
  };
}

function normalizeSnapshotVoiceNote(raw: unknown): EmailSnapshotVoiceNote | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.url !== 'string' || !obj.url.trim()) return null;
  return { url: obj.url };
}

function normalizeOriginalSnapshot(
  raw: unknown
): EmailOriginalSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.subject !== 'string' ||
    typeof obj.body !== 'string' ||
    typeof obj.sentAt !== 'number'
  ) {
    return null;
  }
  const snapshotAttachments = normalizeSnapshotAttachments(obj.attachments);
  const encryptedPayload = normalizeEncryptedPayload(obj.encryptedPayload);
  const voiceNote = normalizeSnapshotVoiceNote(obj.voiceNote);
  return {
    subject: obj.subject,
    body: obj.body,
    sentAt: obj.sentAt,
    ...(snapshotAttachments ? { attachments: snapshotAttachments } : {}),
    ...(encryptedPayload ? { encryptedPayload } : {}),
    ...(voiceNote ? { voiceNote } : {}),
  };
}

function normalizeEditHistory(raw: unknown): EmailEditHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    )
    .filter(
      (item) =>
        typeof item.subject === 'string' &&
        typeof item.body === 'string' &&
        typeof item.editedAt === 'number'
    )
    .map((item) => ({
      subject: item.subject as string,
      body: item.body as string,
      editedAt: item.editedAt as number,
    }));
}

function formatCountdown(expiresAt: Date, nowMs: number): string {
  const remainingSeconds = Math.max(
    0,
    Math.ceil((expiresAt.getTime() - nowMs) / 1000)
  );
  const hours = Math.floor(remainingSeconds / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const seconds = remainingSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    const hh = String(hours).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function getDestructDurationLabel(
  seconds: DestructDurationSeconds | null | undefined
): string | null {
  if (!seconds) return null;
  return (
    DESTRUCT_TIMER_OPTIONS.find((opt) => opt.value === seconds)?.label || null
  );
}

export function MailboxHome({
  firebaseUser,
  directoryProfile,
  profileLoading,
  pendingComposeTo,
  onPendingComposeHandled,
  onProfileUpdated,
  onSignedOutWithNotice,
}: MailboxHomeProps) {
  const { isDark, toggleTheme } = useDakBoxTheme();
  const [desktopSplitView, setDesktopSplitView] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('dakbox_split_view') !== 'false';
    } catch {
      return true;
    }
  });
  const [doNotDisturb, setDoNotDisturb] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('dakbox_dnd') === 'true';
    } catch {
      return false;
    }
  });
  const doNotDisturbRef = useRef<boolean>(doNotDisturb);
  doNotDisturbRef.current = doNotDisturb;

  const [privacyMode, setPrivacyMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('dakbox_privacy_mode') === 'true';
    } catch {
      return false;
    }
  });

  const [notifPermission, setNotifPermission] =
    useState<BrowserNotificationPermissionState>(() =>
      getBrowserNotificationPermission()
    );
  const [notifBannerDismissed, setNotifBannerDismissed] = useState<boolean>(
    () => {
      try {
        return (
          window.localStorage.getItem('dakbox_notif_banner_dismissed') ===
          'true'
        );
      } catch {
        return false;
      }
    }
  );
  const [emails, setEmails] = useState<DakBoxEmail[]>([]);
  const [emailsLoading, setEmailsLoading] = useState(true);
  const [emailsError, setEmailsError] = useState<string | null>(null);
  const [activeFolder, setActiveFolder] = useState<MailboxNavFolder>('inbox');
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeInitialRecipient, setComposeInitialRecipient] = useState<
    string | null
  >(null);
  const [hasComposeDraft, setHasComposeDraft] = useState<boolean>(() =>
    hasStoredComposeDraft(firebaseUser.uid)
  );

  // Profile display name & directory avatar cache state
  const [directoryCache, setDirectoryCache] = useState<
    Record<string, UserDirectoryEntry | null>
  >({});
  const fetchedDirectoryEmailsRef = useRef<Set<string>>(new Set());
  const gateCapsMonitor = useCapsLockMonitor();
  const unlockCapsMonitor = useCapsLockMonitor();
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(
    directoryProfile?.displayName || firebaseUser.displayName || ''
  );
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [confirmEmptyTrashOpen, setConfirmEmptyTrashOpen] = useState(false);
  const [emptyingTrash, setEmptyingTrash] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [undoTrashToast, setUndoTrashToast] = useState<{
    email: DakBoxEmail;
    message: string;
    key: number;
  } | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const desktopSearchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);

  // Private user profile state (aliases, Secret Vault PIN, recovery settings)
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [userProfileLoading, setUserProfileLoading] = useState(true);
  const [savingStatus, setSavingStatus] = useState(false);

  // Real-time typing indicator state & debounce refs
  const [remoteTypingIndicator, setRemoteTypingIndicator] = useState<{
    typingUid: string;
    typingName: string;
    emailSubject: string;
  } | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const lastTypingWriteAtRef = useRef<number>(0);
  const activeTypingTargetRef = useRef<{
    pairId: string;
    participants: [string, string];
    emailSubject: string;
  } | null>(null);

  // Mandatory Recovery Gmail verification gate state
  const [gateGmailInput, setGateGmailInput] = useState('');
  const [gatePasswordInput, setGatePasswordInput] = useState('');
  const [gateChecking, setGateChecking] = useState(false);
  const [gateResending, setGateResending] = useState(false);
  const [gateNotice, setGateNotice] = useState<string | null>(null);
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateLegacyLinkSentTo, setGateLegacyLinkSentTo] = useState<string | null>(null);
  const [authEmailVerifiedSynced, setAuthEmailVerifiedSynced] = useState(false);
  const [gateResendUntil, setGateResendUntil] = useState<number | null>(null);
  const [gateNowMs, setGateNowMs] = useState<number>(() => Date.now());
  const gateInitializedRef = useRef(false);

  // Top-right user menu, Account & Security modal, Contacts, Command Palette, and App Screen Lock state
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [contacts, setContacts] = useState<ContactEntry[]>([]);
  const [contactsLoading, setContactsLoading] = useState(true);
  const [contactsModalOpen, setContactsModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountMetadata[]>(
    () => getSavedAccounts()
  );
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  // Burner Aliases modal state
  const [aliasesModalOpen, setAliasesModalOpen] = useState(false);
  const [aliasPrefixInput, setAliasPrefixInput] = useState('');
  const [savingAlias, setSavingAlias] = useState(false);
  const [burningAlias, setBurningAlias] = useState<string | null>(null);
  const [aliasError, setAliasError] = useState<string | null>(null);
  const [copiedAlias, setCopiedAlias] = useState<string | null>(null);

  // Secret Vault PIN state
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [vaultModalMode, setVaultModalMode] = useState<'create' | 'unlock' | null>(
    null
  );
  const [vaultPinInput, setVaultPinInput] = useState('');
  const [vaultPinConfirm, setVaultPinConfirm] = useState('');
  const [vaultPinError, setVaultPinError] = useState<string | null>(null);
  const [vaultPinSaving, setVaultPinSaving] = useState(false);
  const [vaultFailedAttempts, setVaultFailedAttempts] = useState(0);
  const [vaultLockoutUntil, setVaultLockoutUntil] = useState<number | null>(null);
  const [vaultNowMs, setVaultNowMs] = useState<number>(() => Date.now());
  const [movingFolderId, setMovingFolderId] = useState<string | null>(null);

  // Inline Reply state
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyFromEmail, setReplyFromEmail] = useState('');
  const [replyDestructDurationSeconds, setReplyDestructDurationSeconds] =
    useState<DestructDurationSeconds | null>(null);
  const [replyVibe, setReplyVibe] = useState<EmailVibe>('normal');
  const [replyAttachments, setReplyAttachments] = useState<PendingAttachment[]>([]);
  const replyVoiceRecorder = useVoiceRecorder();
  const clearReplyVoiceNote = replyVoiceRecorder.clearVoiceNote;
  const [replyVoiceUploadProgress, setReplyVoiceUploadProgress] = useState<
    number | null
  >(null);
  const [replySending, setReplySending] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [showReplyQuotedPreview, setShowReplyQuotedPreview] = useState(false);
  const [showDetailQuotedText, setShowDetailQuotedText] = useState(false);
  const [showReplyEmojiPicker, setShowReplyEmojiPicker] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<EmailAttachment | null>(
    null
  );

  // Self-destruct live clock and tracking refs
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const emailsRef = useRef<DakBoxEmail[]>([]);
  emailsRef.current = emails;
  const selectedEmailIdRef = useRef<string | null>(null);
  selectedEmailIdRef.current = selectedEmailId;
  const expiringIdsRef = useRef<Set<string>>(new Set());

  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const replySelectionRef = useRef<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });
  const replyPickerRef = useRef<HTMLDivElement | null>(null);
  const replyEmojiBtnRef = useRef<HTMLButtonElement | null>(null);
  const replySectionRef = useRef<HTMLDivElement | null>(null);

  // Reaction picker state
  const [showReactionEmojiPicker, setShowReactionEmojiPicker] = useState(false);
  const reactionPickerRef = useRef<HTMLDivElement | null>(null);
  const reactionAddBtnRef = useRef<HTMLButtonElement | null>(null);

  // Edit sent email modal state
  const [editingEmail, setEditingEmail] = useState<DakBoxEmail | null>(null);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [showEditEmojiPicker, setShowEditEmojiPicker] = useState(false);
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editSelectionRef = useRef<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });
  const editPickerRef = useRef<HTMLDivElement | null>(null);
  const editEmojiBtnRef = useRef<HTMLButtonElement | null>(null);

  // Unsend confirmation state
  const [unsendTarget, setUnsendTarget] = useState<DakBoxEmail | null>(null);
  const [unsendingId, setUnsendingId] = useState<string | null>(null);

  // Tamper-Proof Original & Edit History modal state
  const [historyModalEmailId, setHistoryModalEmailId] = useState<string | null>(
    null
  );
  const [copiedProofId, setCopiedProofId] = useState<string | null>(null);

  // Password-Locked Email decryption state (React memory ONLY — never persisted)
  const [decryptedBody, setDecryptedBody] = useState<string | null>(null);
  const [unlockPasswordInput, setUnlockPasswordInput] = useState('');
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [decrypting, setDecrypting] = useState(false);

  // Anti-Capture Spotlight Hold-to-Read & Watermark state
  const [antiCaptureRevealed, setAntiCaptureRevealed] = useState(false);
  const [antiCaptureWatermarkTime, setAntiCaptureWatermarkTime] =
    useState<string>(() => new Date().toLocaleString());

  // Print / Save Proof PDF modal state
  const [printProofPayload, setPrintProofPayload] = useState<{
    email: DakBoxEmail;
    decryptedBody: string | null;
  } | null>(null);

  // First-time Welcome Tour & Auto Welcome Email state
  const [welcomeTourOpen, setWelcomeTourOpen] = useState(false);
  const [welcomeTourSaving, setWelcomeTourSaving] = useState(false);
  const welcomeInitAttemptedUidRef = useRef<string | null>(null);

  useEffect(() => {
    setHasComposeDraft(hasStoredComposeDraft(firebaseUser.uid));
  }, [firebaseUser.uid]);

  useEffect(() => {
    try {
      window.localStorage.setItem('dakbox_split_view', String(desktopSplitView));
    } catch {
      // Ignore storage errors
    }
  }, [desktopSplitView]);

  useEffect(() => {
    try {
      window.localStorage.setItem('dakbox_dnd', String(doNotDisturb));
    } catch {
      // Ignore storage errors
    }
  }, [doNotDisturb]);

  useEffect(() => {
    try {
      window.localStorage.setItem('dakbox_privacy_mode', String(privacyMode));
    } catch {
      // Ignore storage errors
    }
  }, [privacyMode]);

  useEffect(() => {
    if (doNotDisturb) return;

    const handleFirstGesture = () => {
      void unlockAudioContext();
    };

    window.addEventListener('pointerdown', handleFirstGesture, {
      once: true,
      passive: true,
    });
    window.addEventListener('keydown', handleFirstGesture, {
      once: true,
      passive: true,
    });

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, [doNotDisturb]);

  useEffect(() => {
    const syncPermission = () => {
      setNotifPermission(getBrowserNotificationPermission());
    };
    document.addEventListener('visibilitychange', syncPermission);
    return () => {
      document.removeEventListener('visibilitychange', syncPermission);
    };
  }, []);

  useEffect(() => {
    const candidates = new Set<string>();
    for (const item of emails) {
      const sender = (item.senderEmail || '').trim().toLowerCase();
      const recipient = (item.recipientEmail || '').trim().toLowerCase();
      if (sender && sender.endsWith(DAKBOX_DOMAIN) && !isReservedDakBoxEmail(sender)) {
        candidates.add(sender);
      }
      if (
        recipient &&
        recipient.endsWith(DAKBOX_DOMAIN) &&
        !isReservedDakBoxEmail(recipient)
      ) {
        candidates.add(recipient);
      }
    }

    const toFetch = Array.from(candidates).filter(
      (addr) => !fetchedDirectoryEmailsRef.current.has(addr)
    );
    if (toFetch.length === 0) return;

    toFetch.forEach((addr) => fetchedDirectoryEmailsRef.current.add(addr));
    let cancelled = false;

    void Promise.all(
      toFetch.map(async (addr) => {
        try {
          const snap = await getDoc(doc(db, 'user_directory', addr));
          return {
            addr,
            entry: snap.exists() ? (snap.data() as UserDirectoryEntry) : null,
          };
        } catch {
          return { addr, entry: null };
        }
      })
    ).then((results) => {
      if (cancelled) return;
      setDirectoryCache((prev) => {
        const next = { ...prev };
        for (const { addr, entry } of results) {
          next[addr] = entry;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [emails]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => {
      setToastMessage(null);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!undoTrashToast) return;
    const timer = window.setTimeout(() => {
      setUndoTrashToast(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [undoTrashToast]);

  useEffect(() => {
    if (!vaultLockoutUntil) return;
    setVaultNowMs(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setVaultNowMs(current);
      if (current >= vaultLockoutUntil) {
        setVaultLockoutUntil(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [vaultLockoutUntil]);

  useEffect(() => {
    if (!userMenuOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (
        userMenuRef.current &&
        !userMenuRef.current.contains(e.target as Node)
      ) {
        setUserMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [userMenuOpen]);

  useEffect(() => {
    if (!showReplyEmojiPicker) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        replyPickerRef.current &&
        !replyPickerRef.current.contains(target) &&
        replyEmojiBtnRef.current &&
        !replyEmojiBtnRef.current.contains(target)
      ) {
        setShowReplyEmojiPicker(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowReplyEmojiPicker(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showReplyEmojiPicker]);

  useEffect(() => {
    if (!showReactionEmojiPicker) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        reactionPickerRef.current &&
        !reactionPickerRef.current.contains(target) &&
        reactionAddBtnRef.current &&
        !reactionAddBtnRef.current.contains(target)
      ) {
        setShowReactionEmojiPicker(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowReactionEmojiPicker(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showReactionEmojiPicker]);

  useEffect(() => {
    if (!showEditEmojiPicker) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        editPickerRef.current &&
        !editPickerRef.current.contains(target) &&
        editEmojiBtnRef.current &&
        !editEmojiBtnRef.current.contains(target)
      ) {
        setShowEditEmojiPicker(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowEditEmojiPicker(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showEditEmojiPicker]);

  useEffect(() => {
    setReplyOpen(false);
    setReplyBody('');
    setReplyFromEmail('');
    setReplyDestructDurationSeconds(null);
    setReplyVibe('normal');
    setReplyAttachments((prev) => {
      prev.forEach((item) => {
        if (item.previewUrl && item.previewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(item.previewUrl);
        }
      });
      return [];
    });
    clearReplyVoiceNote();
    setReplyVoiceUploadProgress(null);
    setReplyError(null);
    setShowReplyQuotedPreview(false);
    setShowDetailQuotedText(false);
    setShowReplyEmojiPicker(false);
    setShowReactionEmojiPicker(false);
    setHistoryModalEmailId(null);
    setCopiedProofId(null);
    setLightboxImage(null);
    setDecryptedBody(null);
    setUnlockPasswordInput('');
    setShowUnlockPassword(false);
    setDecryptError(null);
    setDecrypting(false);
    setAntiCaptureRevealed(false);
    setAntiCaptureWatermarkTime(new Date().toLocaleString());
  }, [selectedEmailId, clearReplyVoiceNote]);

  useEffect(() => {
    if (!antiCaptureRevealed) return;
    const hideImmediately = () => {
      setAntiCaptureRevealed(false);
    };
    const handleVisibilityChange = () => {
      if (document.hidden) {
        setAntiCaptureRevealed(false);
      }
    };
    window.addEventListener('mouseup', hideImmediately);
    window.addEventListener('touchend', hideImmediately);
    window.addEventListener('touchcancel', hideImmediately);
    window.addEventListener('blur', hideImmediately);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('mouseup', hideImmediately);
      window.removeEventListener('touchend', hideImmediately);
      window.removeEventListener('touchcancel', hideImmediately);
      window.removeEventListener('blur', hideImmediately);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [antiCaptureRevealed]);

  useEffect(() => {
    gateInitializedRef.current = false;
    setAuthEmailVerifiedSynced(false);
    setGateLegacyLinkSentTo(null);
    setGatePasswordInput('');
    setIsScreenLocked(false);

    if (!firebaseUser?.uid) {
      setUserProfile(null);
      setUserProfileLoading(false);
      return;
    }

    setUserProfileLoading(true);
    const userDocPath = `users/${firebaseUser.uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setUserProfile({
            ...data,
            aliases: Array.isArray(data.aliases)
              ? data.aliases.filter((item): item is string => typeof item === 'string')
              : [],
            vaultPin: typeof data.vaultPin === 'string' ? data.vaultPin : undefined,
            vaultPinHash:
              typeof data.vaultPinHash === 'string'
                ? data.vaultPinHash
                : undefined,
            recoveryGmail:
              typeof data.recoveryGmail === 'string'
                ? data.recoveryGmail
                : undefined,
            recoveryGmailVerified: Boolean(data.recoveryGmailVerified),
            recoveryGmailVerifiedAt: data.recoveryGmailVerifiedAt ?? null,
            recoveryKeyHash:
              typeof data.recoveryKeyHash === 'string'
                ? data.recoveryKeyHash
                : undefined,
            availabilityStatus: normalizeAvailabilityStatus(
              data.availabilityStatus
            ),
            appLockPinHash:
              typeof data.appLockPinHash === 'string' &&
              /^[a-f0-9]{64}$/.test(data.appLockPinHash)
                ? data.appLockPinHash
                : null,
            appLockTimeoutMinutes: normalizeAppLockTimeout(
              data.appLockTimeoutMinutes
            ),
            hasCompletedTour: data.hasCompletedTour === true,
          });
        } else {
          setUserProfile(null);
        }
        setUserProfileLoading(false);
      },
      (error) => {
        setUserProfileLoading(false);
        if (isPermissionError(error)) {
          try {
            handleFirestoreError(error, OperationType.GET, userDocPath);
          } catch (wrapped) {
            setFatalError(wrapped as Error);
          }
        }
      }
    );

    return () => unsubscribe();
  }, [firebaseUser.uid]);

  useEffect(() => {
    if (userProfileLoading || gateInitializedRef.current) return;
    gateInitializedRef.current = true;
    setGateGmailInput(userProfile?.recoveryGmail ?? '');
    setGateError(null);
    setGateNotice(null);
  }, [userProfileLoading, userProfile?.recoveryGmail]);

  useEffect(() => {
    if (!gateResendUntil) return;
    setGateNowMs(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setGateNowMs(current);
      if (current >= gateResendUntil) {
        setGateResendUntil(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [gateResendUntil]);

  const currentAuthEmail = (
    auth.currentUser?.email ||
    firebaseUser.email ||
    ''
  )
    .trim()
    .toLowerCase();
  const isLegacyDakboxAuthUser = Boolean(
    !currentAuthEmail || currentAuthEmail.endsWith(DAKBOX_DOMAIN)
  );
  const isAuthEmailVerified = Boolean(
    auth.currentUser?.emailVerified ||
      firebaseUser.emailVerified ||
      authEmailVerifiedSynced
  );

  useEffect(() => {
    if (
      userProfileLoading ||
      !userProfile ||
      userProfile.recoveryGmailVerified ||
      isLegacyDakboxAuthUser ||
      !isAuthEmailVerified ||
      !currentAuthEmail
    ) {
      return;
    }

    void updateDoc(doc(db, 'users', firebaseUser.uid), {
      recoveryGmail: currentAuthEmail,
      recoveryGmailVerified: true,
      recoveryGmailVerifiedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => {
      // Gate allows manual retry if auto-sync fails
    });
  }, [
    userProfileLoading,
    userProfile,
    firebaseUser.uid,
    isLegacyDakboxAuthUser,
    isAuthEmailVerified,
    currentAuthEmail,
  ]);

  const isRecoveryGmailVerified = Boolean(
    !isLegacyDakboxAuthUser && isAuthEmailVerified
  );

  useEffect(() => {
    if (!firebaseUser?.uid || !isRecoveryGmailVerified) {
      setContacts([]);
      setContactsLoading(false);
      return;
    }

    setContactsLoading(true);
    const contactsPath = `users/${firebaseUser.uid}/contacts`;
    const contactsQuery = query(
      collection(db, 'users', firebaseUser.uid, 'contacts'),
      where('ownerUid', '==', firebaseUser.uid)
    );

    const unsubscribe = onSnapshot(
      contactsQuery,
      (snapshot) => {
        const mapped = snapshot.docs
          .map((docSnap) =>
            mapContactDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
          )
          .sort((a, b) =>
            (a.displayName || a.email).localeCompare(
              b.displayName || b.email,
              undefined,
              { sensitivity: 'base' }
            )
          );
        setContacts(mapped);
        setContactsLoading(false);
      },
      (error) => {
        setContactsLoading(false);
        if (isPermissionError(error)) {
          try {
            handleFirestoreError(error, OperationType.LIST, contactsPath);
          } catch (wrapped) {
            setFatalError(wrapped as Error);
          }
        }
      }
    );

    return () => unsubscribe();
  }, [firebaseUser?.uid, isRecoveryGmailVerified]);

  useEffect(() => {
    if (!firebaseUser?.uid || !isRecoveryGmailVerified) {
      setEmails([]);
      setEmailsLoading(false);
      return;
    }

    setEmailsLoading(true);
    setEmailsError(null);

    const emailsQuery = query(
      collection(db, 'emails'),
      where('ownerUid', '==', firebaseUser.uid)
    );

    let isInitialSnapshot = true;
    const seenEmailIds = new Set<string>();

    const unsubscribe = onSnapshot(
      emailsQuery,
      (snapshot) => {
        const mapped: DakBoxEmail[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            ownerUid: String(data.ownerUid ?? ''),
            senderUid: String(data.senderUid ?? ''),
            senderEmail: String(data.senderEmail ?? ''),
            senderName: String(data.senderName ?? data.senderEmail ?? ''),
            recipientUid:
              typeof data.recipientUid === 'string'
                ? data.recipientUid
                : undefined,
            recipientEmail: String(data.recipientEmail ?? ''),
            recipientName:
              typeof data.recipientName === 'string'
                ? data.recipientName
                : undefined,
            subject: String(data.subject ?? ''),
            body: String(data.body ?? ''),
            folder:
              data.folder === 'sent' ||
              data.folder === 'trash' ||
              data.folder === 'vault'
                ? data.folder
                : 'inbox',
            previousFolder:
              data.previousFolder === 'inbox' ||
              data.previousFolder === 'sent' ||
              data.previousFolder === 'vault'
                ? data.previousFolder
                : null,
            isRead: Boolean(data.isRead),
            isStarred: Boolean(data.isStarred),
            type:
              data.type === 'system_verify'
                ? 'system_verify'
                : data.type === 'user_mail'
                  ? 'user_mail'
                  : undefined,
            linkedDocId:
              typeof data.linkedDocId === 'string'
                ? data.linkedDocId
                : undefined,
            replyToId:
              typeof data.replyToId === 'string' ? data.replyToId : undefined,
            quotedText:
              typeof data.quotedText === 'string' ? data.quotedText : undefined,
            readAt: toDateOrNull(data.readAt),
            reactions: normalizeReactions(data.reactions),
            isEdited: Boolean(data.isEdited),
            editedAt: toDateOrNull(data.editedAt),
            proofHash:
              typeof data.proofHash === 'string' ? data.proofHash : undefined,
            originalSnapshot: normalizeOriginalSnapshot(data.originalSnapshot),
            attachments: normalizeAttachments(data.attachments),
            voiceNote: normalizeVoiceNote(data.voiceNote),
            editHistory: normalizeEditHistory(data.editHistory),
            destructDurationSeconds:
              data.destructDurationSeconds === 60 ||
              data.destructDurationSeconds === 600 ||
              data.destructDurationSeconds === 3600 ||
              data.destructDurationSeconds === 86400
                ? data.destructDurationSeconds
                : null,
            expiresAt: toDateOrNull(data.expiresAt),
            vibe:
              data.vibe === 'celebration' || data.vibe === 'urgent'
                ? data.vibe
                : 'normal',
            isEncrypted: Boolean(data.isEncrypted),
            encryptedPayload: normalizeEncryptedPayload(data.encryptedPayload),
            passwordHint:
              typeof data.passwordHint === 'string' && data.passwordHint.trim()
                ? data.passwordHint
                : null,
            antiCapture: Boolean(data.antiCapture),
            createdAt: toDateOrNull(data.createdAt),
          };
        });

        // Sort client-side by createdAt descending; null pending timestamps appear first
        mapped.sort((a, b) => {
          if (!a.createdAt && !b.createdAt) return 0;
          if (!a.createdAt) return -1;
          if (!b.createdAt) return 1;
          return b.createdAt.getTime() - a.createdAt.getTime();
        });

        const mappedById = new Map<string, DakBoxEmail>();
        for (const item of mapped) {
          mappedById.set(item.id, item);
        }

        if (isInitialSnapshot) {
          for (const item of mapped) {
            seenEmailIds.add(item.id);
          }
          isInitialSnapshot = false;
        } else {
          const newlyArrivedInboxUnread: DakBoxEmail[] = [];
          for (const change of snapshot.docChanges()) {
            if (change.type === 'removed') {
              seenEmailIds.delete(change.doc.id);
            } else if (
              change.type === 'added' &&
              !seenEmailIds.has(change.doc.id)
            ) {
              seenEmailIds.add(change.doc.id);
              const addedEmail = mappedById.get(change.doc.id);
              if (
                addedEmail &&
                addedEmail.folder === 'inbox' &&
                !addedEmail.isRead
              ) {
                newlyArrivedInboxUnread.push(addedEmail);
              }
            }
          }

          if (newlyArrivedInboxUnread.length > 0 && !doNotDisturbRef.current) {
            void playNewEmailChime();
            for (const newEmail of newlyArrivedInboxUnread.slice(0, 3)) {
              showNewEmailBrowserNotification({
                senderName: newEmail.senderName || newEmail.senderEmail,
                subject: newEmail.subject,
                emailId: newEmail.id,
                onSelect: () => {
                  setVaultUnlocked(false);
                  setActiveFolder('inbox');
                  setSelectedEmailId(newEmail.id);
                },
              });
            }
          }
        }

        const currentOpenId = selectedEmailIdRef.current;
        if (currentOpenId) {
          const previousOpen = emailsRef.current.find(
            (item) => item.id === currentOpenId
          );
          const stillPresent = mapped.some((item) => item.id === currentOpenId);
          if (
            previousOpen?.expiresAt &&
            !stillPresent &&
            !expiringIdsRef.current.has(currentOpenId)
          ) {
            setSelectedEmailId(null);
            setToastMessage('Self-destructed email vanished! 💨');
          }
        }

        setEmails(mapped);
        setEmailsLoading(false);
        setEmailsError(null);
      },
      (error) => {
        setEmailsLoading(false);
        if (isPermissionError(error)) {
          try {
            handleFirestoreError(error, OperationType.LIST, 'emails');
          } catch (wrapped) {
            setFatalError(wrapped as Error);
            return;
          }
        }
        setEmailsError('Unable to load your mailbox right now. Please refresh.');
      }
    );

    return () => unsubscribe();
  }, [firebaseUser.uid, isRecoveryGmailVerified]);

  const hasExpiringEmails = useMemo(
    () => emails.some((item) => Boolean(item.expiresAt)),
    [emails]
  );

  useEffect(() => {
    if (!hasExpiringEmails) return;

    const checkExpiredEmails = async () => {
      const currentNow = Date.now();
      setNowMs(currentNow);

      const expiredList = emailsRef.current.filter(
        (item) =>
          item.expiresAt &&
          currentNow >= item.expiresAt.getTime() &&
          !expiringIdsRef.current.has(item.id)
      );

      if (expiredList.length === 0) return;

      for (const expired of expiredList) {
        expiringIdsRef.current.add(expired.id);
        const wasOpen = selectedEmailIdRef.current === expired.id;
        if (wasOpen) {
          setSelectedEmailId(null);
        }

        const emailPath = `emails/${expired.id}`;
        try {
          await deleteDoc(doc(db, 'emails', expired.id));
        } catch (error) {
          expiringIdsRef.current.delete(expired.id);
          if (isPermissionError(error)) {
            try {
              handleFirestoreError(error, OperationType.DELETE, emailPath);
            } catch (wrapped) {
              setFatalError(wrapped as Error);
              return;
            }
          }
          continue;
        }

        if (expired.linkedDocId) {
          try {
            await deleteDoc(doc(db, 'emails', expired.linkedDocId));
          } catch (linkedError) {
            // Other party may have already deleted their copy
            console.warn(
              'Unable to delete linkedDocId on self-destruct:',
              linkedError
            );
          }
        }

        setEmails((prev) => prev.filter((item) => item.id !== expired.id));
        setToastMessage('Self-destructed email vanished! 💨');
      }
    };

    void checkExpiredEmails();
    const intervalId = window.setInterval(() => {
      void checkExpiredEmails();
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [hasExpiringEmails]);

  useEffect(() => {
    if (profileLoading || userProfileLoading) return;
    const resolvedEmail = resolveUserDakBoxEmail(
      userProfile,
      directoryProfile,
      firebaseUser.email
    );
    if (!resolvedEmail || !resolvedEmail.endsWith(DAKBOX_DOMAIN)) return;
    const resolvedName =
      userProfile?.displayName ||
      directoryProfile?.displayName ||
      firebaseUser.displayName ||
      resolvedEmail;
    const resolvedAvatarUrl =
      userProfile?.avatarUrl ??
      directoryProfile?.avatarUrl ??
      firebaseUser.photoURL ??
      null;
    const resolvedAvatarColor =
      userProfile?.avatarColor ?? directoryProfile?.avatarColor ?? null;
    const resolvedAvatarEmoji =
      userProfile?.avatarEmoji ?? directoryProfile?.avatarEmoji ?? null;

    setSavedAccounts(
      upsertSavedAccount({
        dakboxEmail: resolvedEmail,
        displayName: resolvedName,
        avatarUrl: resolvedAvatarUrl,
        avatarColor: resolvedAvatarColor,
        avatarEmoji: resolvedAvatarEmoji,
      })
    );
  }, [
    profileLoading,
    userProfileLoading,
    userProfile,
    directoryProfile,
    firebaseUser.email,
    firebaseUser.displayName,
    firebaseUser.photoURL,
  ]);

  if (fatalError) {
    throw fatalError;
  }

  const emailAddress = resolveUserDakBoxEmail(
    userProfile,
    directoryProfile,
    firebaseUser.email
  );
  const effectiveDisplayName =
    userProfile?.displayName ||
    directoryProfile?.displayName ||
    firebaseUser.displayName ||
    emailAddress;
  const effectiveAvatarUrl =
    userProfile?.avatarUrl ??
    directoryProfile?.avatarUrl ??
    firebaseUser.photoURL ??
    null;
  const effectiveAvatarColor =
    userProfile?.avatarColor ?? directoryProfile?.avatarColor ?? null;
  const effectiveAvatarEmoji =
    userProfile?.avatarEmoji ?? directoryProfile?.avatarEmoji ?? null;
  const userAliases = useMemo(
    () => userProfile?.aliases ?? [],
    [userProfile?.aliases]
  );
  const currentAvailabilityStatus: AvailabilityStatus =
    normalizeAvailabilityStatus(
      userProfile?.availabilityStatus ?? directoryProfile?.availabilityStatus
    );
  const activeStatusOption = getAvailabilityStatusOption(
    currentAvailabilityStatus
  );

  // First-time user onboarding: auto-insert Welcome email & open 3-step Welcome Tour
  useEffect(() => {
    if (
      userProfileLoading ||
      emailsLoading ||
      !isRecoveryGmailVerified ||
      isScreenLocked ||
      !userProfile ||
      userProfile.hasCompletedTour === true ||
      !emailAddress ||
      !emailAddress.endsWith(DAKBOX_DOMAIN)
    ) {
      return;
    }

    if (welcomeInitAttemptedUidRef.current === firebaseUser.uid) return;
    welcomeInitAttemptedUidRef.current = firebaseUser.uid;

    setWelcomeTourOpen(true);

    const ensureWelcomeEmail = async () => {
      const welcomeDocId = `welcome_${firebaseUser.uid}`;
      const welcomeRef = doc(db, 'emails', welcomeDocId);
      try {
        const existingSnap = await getDoc(welcomeRef);
        if (existingSnap.exists()) return;

        const welcomeSubject = 'Welcome to DakBox! 🎉';
        const recipientNameClean = (effectiveDisplayName || emailAddress)
          .trim()
          .slice(0, 80);
        const welcomeBody = [
          `**Welcome to DakBox, ${recipientNameClean}!**`,
          '',
          `Your private \`${emailAddress}\` mailbox is active and protected end-to-end inside our closed-loop DakBox network.`,
          '',
          'Here are a few DakBox powers to try right away:',
          '- **Anti-Denial Edit Lock & Digital Proof IDs** — Every email carries an immutable `DAK-PROOF-...` signature and edit audit trail. Open any email and click **Print / Save PDF** to export an official proof record.',
          '- **Password-Locked & Hold-to-Read Emails** — Lock sensitive emails with AES-256-GCM encryption or turn on **Anti-Capture Spotlight** for blurred hold-to-reveal reading.',
          '- **Voice Notes, Burner Aliases & Secret Vault** — Send 60-second voice notes, manage disposable `@dakbox.com` aliases, and move private threads into your 4-digit PIN **Secret Vault**.',
          '',
          '> Tip: Press **Ctrl+K / Cmd+K** anytime to open the Superfast Command Palette!',
        ].join('\n');

        const sentAtMs = Date.now();
        const proof = await generateEmailProof({
          senderEmail: SYSTEM_TEAM_EMAIL,
          recipientEmail: emailAddress,
          subject: welcomeSubject,
          body: welcomeBody,
          sentAt: sentAtMs,
        });

        await setDoc(welcomeRef, {
          ownerUid: firebaseUser.uid,
          senderUid: firebaseUser.uid,
          senderEmail: SYSTEM_TEAM_EMAIL,
          senderName: 'DakBox Team',
          recipientUid: firebaseUser.uid,
          recipientEmail: emailAddress,
          recipientName: recipientNameClean || 'DakBox User',
          subject: welcomeSubject,
          body: welcomeBody,
          folder: 'inbox',
          isRead: false,
          isStarred: false,
          type: 'user_mail',
          vibe: 'celebration',
          proofHash: proof.proofHash,
          originalSnapshot: proof.originalSnapshot,
          editHistory: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        if (isPermissionError(error)) {
          try {
            handleFirestoreError(
              error,
              OperationType.CREATE,
              `emails/${welcomeDocId}`
            );
          } catch (wrapped) {
            setFatalError(wrapped as Error);
          }
        }
      }
    };

    void ensureWelcomeEmail();
  }, [
    userProfileLoading,
    emailsLoading,
    isRecoveryGmailVerified,
    isScreenLocked,
    userProfile,
    emailAddress,
    effectiveDisplayName,
    firebaseUser.uid,
  ]);

  const handleFinishWelcomeTour = async () => {
    if (welcomeTourSaving) return;
    setWelcomeTourSaving(true);
    setWelcomeTourOpen(false);
    setUserProfile((prev) =>
      prev ? { ...prev, hasCompletedTour: true } : prev
    );

    const userDocPath = `users/${firebaseUser.uid}`;
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        hasCompletedTour: true,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, userDocPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    } finally {
      setWelcomeTourSaving(false);
    }
  };

  const resolveDirectoryEntryForEmail = (
    rawEmail: string | null | undefined
  ): UserDirectoryEntry | null => {
    const clean = (rawEmail || '').trim().toLowerCase();
    if (!clean) return null;
    if (emailAddress && clean === emailAddress.trim().toLowerCase()) {
      return {
        uid: firebaseUser.uid,
        email: emailAddress,
        displayName: effectiveDisplayName,
        availabilityStatus: currentAvailabilityStatus,
        avatarUrl: effectiveAvatarUrl,
        avatarColor: effectiveAvatarColor,
        avatarEmoji: effectiveAvatarEmoji,
      };
    }
    return directoryCache[clean] ?? null;
  };

  const savedContactEmailSet = useMemo(
    () =>
      new Set(contacts.map((contact) => contact.email.trim().toLowerCase())),
    [contacts]
  );

  const handleDirectoryFetched = useCallback(
    (fetchedEmail: string, entry: UserDirectoryEntry | null) => {
      const clean = fetchedEmail.trim().toLowerCase();
      if (!clean) return;
      fetchedDirectoryEmailsRef.current.add(clean);
      setDirectoryCache((prev) => {
        if (prev[clean] === entry) return prev;
        return {
          ...prev,
          [clean]: entry,
        };
      });
    },
    []
  );

  const handleSaveContactFromHover = async (
    payload: HoverSaveContactPayload
  ) => {
    try {
      const saved = await saveDakBoxContact({
        ownerUid: firebaseUser.uid,
        email: payload.email,
        directoryEntry: payload.directoryEntry,
        displayName: payload.displayName,
      });
      setToastMessage(`Saved ${saved.displayName} to Contacts`);
    } catch (err) {
      if (isPermissionError(err)) {
        setFatalError(err as Error);
        return;
      }
      setToastMessage(
        err instanceof Error ? err.message : 'Unable to save contact.'
      );
    }
  };

  const handleAddContact = async (emailInput: string, note?: string) => {
    try {
      const saved = await saveDakBoxContact({
        ownerUid: firebaseUser.uid,
        email: emailInput,
        note,
      });
      setToastMessage(`Saved ${saved.displayName} to Contacts`);
    } catch (err) {
      if (isPermissionError(err)) {
        setFatalError(err as Error);
      }
      throw err;
    }
  };

  const handleDeleteContact = async (contact: ContactEntry) => {
    try {
      await removeDakBoxContact(firebaseUser.uid, contact.id);
      setToastMessage(
        `Removed ${contact.displayName || contact.email} from Contacts`
      );
    } catch (err) {
      if (isPermissionError(err)) {
        setFatalError(err as Error);
      }
      throw err;
    }
  };

  const handleOpenComposeWithRecipient = (recipient?: string | null) => {
    setComposeInitialRecipient(recipient ? recipient.trim().toLowerCase() : null);
    setComposeOpen(true);
  };

  // Auto-open Compose pre-filled when visiting with ?to=someone@dakbox.com (or right after login)
  useEffect(() => {
    if (userProfileLoading || !isRecoveryGmailVerified) return;
    const fromSession = consumePendingComposeTo();
    const targetRecipient = pendingComposeTo || fromSession;
    if (!targetRecipient) return;

    clearUrlToParam();
    onPendingComposeHandled?.();
    setComposeInitialRecipient(targetRecipient.trim().toLowerCase());
    setComposeOpen(true);
  }, [
    userProfileLoading,
    isRecoveryGmailVerified,
    pendingComposeTo,
    onPendingComposeHandled,
  ]);

  const unreadInboxCount = useMemo(
    () => emails.filter((item) => item.folder === 'inbox' && !item.isRead).length,
    [emails]
  );

  const vaultEmailCount = useMemo(
    () => emails.filter((item) => item.folder === 'vault').length,
    [emails]
  );

  const trashEmailCount = useMemo(
    () => emails.filter((item) => item.folder === 'trash').length,
    [emails]
  );

  useEffect(() => {
    if (userProfileLoading || !isRecoveryGmailVerified) {
      document.title = 'DakBox';
      return () => {
        document.title = 'DakBox';
      };
    }

    const tabFolderTitle =
      activeFolder === 'inbox'
        ? 'Inbox'
        : activeFolder === 'starred'
          ? 'Starred'
          : activeFolder === 'sent'
            ? 'Sent'
            : activeFolder === 'vault'
              ? 'Secret Vault'
              : 'Trash';

    document.title =
      unreadInboxCount > 0
        ? `(${unreadInboxCount}) DakBox - ${tabFolderTitle}`
        : 'DakBox';

    return () => {
      document.title = 'DakBox';
    };
  }, [unreadInboxCount, activeFolder, isRecoveryGmailVerified, userProfileLoading]);

  useEffect(() => {
    if (userProfileLoading || !isRecoveryGmailVerified || isScreenLocked) return;

    const handleGlobalShortcut = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        e.key.toLowerCase() === 'k'
      ) {
        e.preventDefault();
        e.stopPropagation();
        setUserMenuOpen(false);
        setMobileSidebarOpen(false);
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isSearchFocused = Boolean(
        target &&
          (target === desktopSearchInputRef.current ||
            target === mobileSearchInputRef.current)
      );
      const isTypingTarget = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );

      const hasBlockingModal =
        commandPaletteOpen ||
        contactsModalOpen ||
        composeOpen ||
        securityModalOpen ||
        aliasesModalOpen ||
        welcomeTourOpen ||
        Boolean(printProofPayload) ||
        Boolean(vaultModalMode) ||
        Boolean(editingEmail) ||
        Boolean(unsendTarget) ||
        Boolean(historyModalEmailId) ||
        Boolean(lightboxImage) ||
        confirmEmptyTrashOpen;

      if (e.key === 'Escape') {
        if (isSearchFocused && target) {
          target.blur();
          return;
        }
        // CommandPaletteModal, ComposeModal, ContactsModal, AccountSecurityModal, PrintableProofModal, and WelcomeTourModal manage their own Escape handlers
        if (
          commandPaletteOpen ||
          contactsModalOpen ||
          composeOpen ||
          securityModalOpen ||
          welcomeTourOpen ||
          Boolean(printProofPayload)
        ) {
          return;
        }

        if (confirmEmptyTrashOpen) {
          if (!emptyingTrash) setConfirmEmptyTrashOpen(false);
          return;
        }
        if (historyModalEmailId) {
          setHistoryModalEmailId(null);
          return;
        }
        if (unsendTarget) {
          if (unsendingId !== unsendTarget.id) setUnsendTarget(null);
          return;
        }
        if (editingEmail) {
          if (showEditEmojiPicker) {
            setShowEditEmojiPicker(false);
          } else if (!editSaving) {
            setEditingEmail(null);
          }
          return;
        }
        if (vaultModalMode) {
          if (!vaultPinSaving) {
            setVaultModalMode(null);
            setVaultPinError(null);
          }
          return;
        }
        if (aliasesModalOpen) {
          if (!savingAlias && !burningAlias) setAliasesModalOpen(false);
          return;
        }
        if (showReactionEmojiPicker) {
          setShowReactionEmojiPicker(false);
          return;
        }
        if (showReplyEmojiPicker) {
          setShowReplyEmojiPicker(false);
          return;
        }
        if (userMenuOpen) {
          setUserMenuOpen(false);
          return;
        }
        if (mobileSidebarOpen) {
          setMobileSidebarOpen(false);
          return;
        }
        if (replyOpen) {
          clearReplyVoiceNote();
          setReplyVoiceUploadProgress(null);
          setReplyOpen(false);
          return;
        }
        if (selectedEmailIdRef.current) {
          setSelectedEmailId(null);
        }
        return;
      }

      if (isTypingTarget || hasBlockingModal) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPrivacyMode((prev) => {
          const next = !prev;
          setToastMessage(
            next
              ? 'Privacy Mode ON 👀 — Hover any row to peek'
              : 'Privacy Mode OFF'
          );
          return next;
        });
      } else if (!e.shiftKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        setMobileSidebarOpen(false);
        setComposeOpen(true);
      } else if (e.key === '/') {
        e.preventDefault();
        const desktopEl = desktopSearchInputRef.current;
        if (desktopEl && desktopEl.offsetParent !== null) {
          desktopEl.focus();
          desktopEl.select();
        } else {
          mobileSearchInputRef.current?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalShortcut);
    return () => window.removeEventListener('keydown', handleGlobalShortcut);
  }, [
    userProfileLoading,
    isRecoveryGmailVerified,
    isScreenLocked,
    commandPaletteOpen,
    contactsModalOpen,
    composeOpen,
    securityModalOpen,
    aliasesModalOpen,
    welcomeTourOpen,
    printProofPayload,
    savingAlias,
    burningAlias,
    vaultModalMode,
    vaultPinSaving,
    editingEmail,
    editSaving,
    showEditEmojiPicker,
    unsendTarget,
    unsendingId,
    historyModalEmailId,
    lightboxImage,
    confirmEmptyTrashOpen,
    emptyingTrash,
    showReactionEmojiPicker,
    showReplyEmojiPicker,
    userMenuOpen,
    mobileSidebarOpen,
    replyOpen,
    clearReplyVoiceNote,
  ]);

  const visibleEmails = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();

    return emails
      .filter((item) => {
        if (item.folder === 'trash') {
          return activeFolder === 'trash';
        }
        if (activeFolder === 'trash') return false;

        if (item.folder === 'vault') {
          if (!vaultUnlocked) return false;
          if (activeFolder === 'vault') return true;
          if (activeFolder === 'starred') return item.isStarred;
          return false;
        }
        if (activeFolder === 'vault') return false;
        if (activeFolder === 'starred') return item.isStarred;
        return item.folder === activeFolder;
      })
      .filter((item) => {
        if (!queryLower) return true;
        return (
          item.subject.toLowerCase().includes(queryLower) ||
          item.body.toLowerCase().includes(queryLower) ||
          item.senderName.toLowerCase().includes(queryLower) ||
          item.senderEmail.toLowerCase().includes(queryLower) ||
          item.recipientEmail.toLowerCase().includes(queryLower) ||
          (item.recipientName || '').toLowerCase().includes(queryLower) ||
          (item.attachments ?? []).some((att) =>
            att.name.toLowerCase().includes(queryLower)
          )
        );
      });
  }, [emails, activeFolder, searchQuery, vaultUnlocked]);

  const selectedEmail = useMemo(() => {
    const found = emails.find((item) => item.id === selectedEmailId) || null;
    if (found && found.folder === 'vault' && !vaultUnlocked) return null;
    return found;
  }, [emails, selectedEmailId, vaultUnlocked]);

  const clearTypingIndicator = useCallback(() => {
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    lastTypingWriteAtRef.current = 0;
    const target = activeTypingTargetRef.current;
    activeTypingTargetRef.current = null;
    if (!target || !firebaseUser?.uid) return;

    void setDoc(doc(db, 'typing_indicators', target.pairId), {
      typingUid: '',
      typingName:
        effectiveDisplayName.trim().slice(0, 80) ||
        emailAddress ||
        'DakBox User',
      emailSubject: (target.emailSubject || '').slice(0, 200),
      participants: target.participants,
      updatedAt: serverTimestamp(),
    }).catch(() => {
      // Ignore cleanup errors on sign-out or transient network drops
    });
  }, [firebaseUser.uid, effectiveDisplayName, emailAddress]);

  const clearTypingIndicatorRef = useRef(clearTypingIndicator);
  clearTypingIndicatorRef.current = clearTypingIndicator;
  useEffect(() => {
    return () => {
      clearTypingIndicatorRef.current();
    };
  }, []);

  const appLockPinHash = userProfile?.appLockPinHash || null;
  const hasAppLockEnabled = Boolean(appLockPinHash);
  const appLockTimeoutMinutes = normalizeAppLockTimeout(
    userProfile?.appLockTimeoutMinutes
  );

  const triggerScreenLock = useCallback(() => {
    if (!hasAppLockEnabled) return;
    setUserMenuOpen(false);
    setShowReplyEmojiPicker(false);
    setShowReactionEmojiPicker(false);
    setShowEditEmojiPicker(false);
    setAntiCaptureRevealed(false);
    clearTypingIndicatorRef.current();
    setIsScreenLocked(true);
  }, [hasAppLockEnabled]);

  useEffect(() => {
    if (!hasAppLockEnabled) {
      setIsScreenLocked(false);
      return;
    }
    if (
      userProfileLoading ||
      !isRecoveryGmailVerified ||
      isScreenLocked ||
      appLockTimeoutMinutes <= 0
    ) {
      return;
    }

    const timeoutMs = appLockTimeoutMinutes * 60 * 1000;
    let idleTimerId: number | null = null;
    let lastResetAt = Date.now();

    const scheduleAutoLock = () => {
      if (idleTimerId !== null) {
        window.clearTimeout(idleTimerId);
      }
      idleTimerId = window.setTimeout(() => {
        triggerScreenLock();
      }, timeoutMs);
    };

    const handleActivity = () => {
      const now = Date.now();
      if (now - lastResetAt < 1000) return;
      lastResetAt = now;
      scheduleAutoLock();
    };

    scheduleAutoLock();

    window.addEventListener('mousemove', handleActivity, { passive: true });
    window.addEventListener('mousedown', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity, { passive: true });
    window.addEventListener('touchstart', handleActivity, { passive: true });
    window.addEventListener('pointerdown', handleActivity, { passive: true });
    window.addEventListener('scroll', handleActivity, { passive: true });

    return () => {
      if (idleTimerId !== null) {
        window.clearTimeout(idleTimerId);
      }
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('mousedown', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      window.removeEventListener('pointerdown', handleActivity);
      window.removeEventListener('scroll', handleActivity);
    };
  }, [
    hasAppLockEnabled,
    userProfileLoading,
    isRecoveryGmailVerified,
    isScreenLocked,
    appLockTimeoutMinutes,
    triggerScreenLock,
  ]);

  // Debounced (2s) typing_indicators/{pairId} writer for inline reply
  useEffect(() => {
    if (!replyOpen || !selectedEmail || isVerifiedSystemMail(selectedEmail)) {
      clearTypingIndicator();
      return;
    }

    const otherUid =
      selectedEmail.senderUid === firebaseUser.uid
        ? selectedEmail.recipientUid || ''
        : selectedEmail.senderUid;
    if (!otherUid || otherUid === firebaseUser.uid) {
      clearTypingIndicator();
      return;
    }

    const { pairId, participants } = buildTypingPairId(
      firebaseUser.uid,
      otherUid
    );

    if (
      activeTypingTargetRef.current &&
      activeTypingTargetRef.current.pairId !== pairId
    ) {
      clearTypingIndicator();
    }

    if (!replyBody.trim()) {
      clearTypingIndicator();
      return;
    }

    const emailSubject = (selectedEmail.subject || '').slice(0, 200);
    const displayName =
      effectiveDisplayName.trim().slice(0, 80) ||
      emailAddress ||
      'DakBox User';

    const writeTypingHeartbeat = () => {
      lastTypingWriteAtRef.current = Date.now();
      activeTypingTargetRef.current = {
        pairId,
        participants,
        emailSubject,
      };
      void setDoc(doc(db, 'typing_indicators', pairId), {
        typingUid: firebaseUser.uid,
        typingName: displayName,
        emailSubject,
        participants,
        updatedAt: serverTimestamp(),
      }).catch(() => {
        // Ignore transient typing indicator write failures
      });
    };

    const elapsed = Date.now() - lastTypingWriteAtRef.current;
    if (elapsed >= 2000) {
      if (typingTimeoutRef.current !== null) {
        window.clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      writeTypingHeartbeat();
    } else {
      if (typingTimeoutRef.current !== null) {
        window.clearTimeout(typingTimeoutRef.current);
      }
      typingTimeoutRef.current = window.setTimeout(() => {
        typingTimeoutRef.current = null;
        writeTypingHeartbeat();
      }, 2000 - elapsed);
    }
  }, [
    replyOpen,
    replyBody,
    selectedEmail,
    firebaseUser.uid,
    effectiveDisplayName,
    emailAddress,
    clearTypingIndicator,
  ]);

  // Real-time typing_indicators/{pairId} listener inside Email Detail View
  useEffect(() => {
    if (!selectedEmail || isVerifiedSystemMail(selectedEmail)) {
      setRemoteTypingIndicator(null);
      return;
    }

    const otherUid =
      selectedEmail.senderUid === firebaseUser.uid
        ? selectedEmail.recipientUid || ''
        : selectedEmail.senderUid;
    if (!otherUid || otherUid === firebaseUser.uid) {
      setRemoteTypingIndicator(null);
      return;
    }

    const { pairId } = buildTypingPairId(firebaseUser.uid, otherUid);
    const fallbackName =
      (selectedEmail.senderUid === firebaseUser.uid
        ? selectedEmail.recipientName || selectedEmail.recipientEmail
        : selectedEmail.senderName || selectedEmail.senderEmail) || 'Someone';

    let expiryTimer: number | null = null;
    const clearExpiry = () => {
      if (expiryTimer !== null) {
        window.clearTimeout(expiryTimer);
        expiryTimer = null;
      }
    };

    const unsubscribe = onSnapshot(
      doc(db, 'typing_indicators', pairId),
      (snap) => {
        clearExpiry();
        if (!snap.exists()) {
          setRemoteTypingIndicator(null);
          return;
        }
        const data = snap.data() as Record<string, unknown>;
        const typingUid =
          typeof data.typingUid === 'string' ? data.typingUid : '';
        const typingName =
          typeof data.typingName === 'string' && data.typingName.trim()
            ? data.typingName.trim()
            : fallbackName;
        const emailSubject =
          typeof data.emailSubject === 'string' ? data.emailSubject : '';
        const updatedAtDate = toDateOrNull(data.updatedAt);

        if (typingUid !== otherUid || !updatedAtDate) {
          setRemoteTypingIndicator(null);
          return;
        }

        const ageMs = Date.now() - updatedAtDate.getTime();
        if (ageMs > 6000) {
          setRemoteTypingIndicator(null);
          return;
        }

        setRemoteTypingIndicator({
          typingUid,
          typingName,
          emailSubject,
        });

        const remainingMs = Math.max(250, 6000 - Math.max(0, ageMs));
        expiryTimer = window.setTimeout(() => {
          setRemoteTypingIndicator(null);
        }, remainingMs);
      },
      () => {
        clearExpiry();
        setRemoteTypingIndicator(null);
      }
    );

    return () => {
      clearExpiry();
      unsubscribe();
    };
  }, [
    firebaseUser.uid,
    selectedEmail?.id,
    selectedEmail?.senderUid,
    selectedEmail?.recipientUid,
    selectedEmail?.type,
    selectedEmail?.senderEmail,
    selectedEmail?.senderName,
    selectedEmail?.recipientName,
    selectedEmail?.recipientEmail,
  ]);

  const historyModalEmail = useMemo(() => {
    if (!historyModalEmailId) return null;
    const found = emails.find((item) => item.id === historyModalEmailId) || null;
    if (found && found.folder === 'vault' && !vaultUnlocked) return null;
    return found;
  }, [emails, historyModalEmailId, vaultUnlocked]);

  const isVaultLockedOut = Boolean(
    vaultLockoutUntil && vaultNowMs < vaultLockoutUntil
  );
  const vaultCooldownSeconds = vaultLockoutUntil
    ? Math.max(0, Math.ceil((vaultLockoutUntil - vaultNowMs) / 1000))
    : 0;

  const handleSelectFolder = (folder: MailboxNavFolder) => {
    setMobileSidebarOpen(false);
    if (folder === 'vault') {
      if (vaultUnlocked) {
        setActiveFolder('vault');
        setSelectedEmailId(null);
      } else {
        setVaultPinInput('');
        setVaultPinConfirm('');
        setVaultPinError(null);
        setVaultModalMode(
          userProfile?.vaultPinHash || userProfile?.vaultPin
            ? 'unlock'
            : 'create'
        );
      }
      return;
    }
    if (vaultUnlocked) {
      setVaultUnlocked(false);
    }
    setActiveFolder(folder);
    setSelectedEmailId(null);
    setDecryptedBody(null);
    setUnlockPasswordInput('');
    setDecryptError(null);
    setAntiCaptureRevealed(false);
  };

  const handleLockVault = () => {
    setVaultUnlocked(false);
    setSelectedEmailId(null);
    setDecryptedBody(null);
    setUnlockPasswordInput('');
    setDecryptError(null);
    setAntiCaptureRevealed(false);
    if (activeFolder === 'vault') {
      setActiveFolder('inbox');
    }
    setToastMessage('Secret Vault locked. 🔐');
  };

  const handleRequestBrowserNotifications = async () => {
    await unlockAudioContext();
    const result = await requestBrowserNotificationPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      setNotifBannerDismissed(true);
      try {
        window.localStorage.setItem('dakbox_notif_banner_dismissed', 'true');
      } catch {
        // Ignore storage errors
      }
      void playNewEmailChime();
      setToastMessage('Browser notifications enabled 🔔');
    } else if (result === 'denied') {
      setNotifBannerDismissed(true);
      try {
        window.localStorage.setItem('dakbox_notif_banner_dismissed', 'true');
      } catch {
        // Ignore storage errors
      }
      setToastMessage(
        'Browser alerts blocked by browser settings. Sound chimes stay active.'
      );
    }
  };

  const handleDismissNotifBanner = () => {
    setNotifBannerDismissed(true);
    try {
      window.localStorage.setItem('dakbox_notif_banner_dismissed', 'true');
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleDoNotDisturb = async () => {
    const nextDnd = !doNotDisturb;
    setDoNotDisturb(nextDnd);

    if (nextDnd) {
      setToastMessage('Do Not Disturb enabled 🔕');
      return;
    }

    await unlockAudioContext();
    void playNewEmailChime();

    const currentPerm = getBrowserNotificationPermission();
    setNotifPermission(currentPerm);
    if (currentPerm === 'default') {
      const updatedPerm = await requestBrowserNotificationPermission();
      setNotifPermission(updatedPerm);
      if (updatedPerm === 'granted' || updatedPerm === 'denied') {
        setNotifBannerDismissed(true);
        try {
          window.localStorage.setItem('dakbox_notif_banner_dismissed', 'true');
        } catch {
          // Ignore storage errors
        }
      }
    }

    setToastMessage('Notifications On 🔔');
  };

  const handleTogglePrivacyMode = () => {
    setPrivacyMode((prev) => {
      const next = !prev;
      setToastMessage(
        next
          ? 'Privacy Mode ON 👀 — Hover any row to peek'
          : 'Privacy Mode OFF'
      );
      return next;
    });
  };

  const handleCommandLockScreen = () => {
    if (hasAppLockEnabled) {
      triggerScreenLock();
      return;
    }
    setSecurityModalOpen(true);
    setToastMessage('Set an App Lock PIN in Security Center to lock the screen.');
  };

  const handleCommandSelectEmail = (emailItem: DakBoxEmail) => {
    if (emailItem.folder === 'vault' && !vaultUnlocked) {
      handleSelectFolder('vault');
      return;
    }
    setMobileSidebarOpen(false);
    const targetFolder: MailboxNavFolder =
      activeFolder === 'starred' && emailItem.isStarred
        ? 'starred'
        : emailItem.folder === 'sent'
          ? 'sent'
          : emailItem.folder === 'vault'
            ? 'vault'
            : emailItem.folder === 'trash'
              ? 'trash'
              : 'inbox';

    if (targetFolder !== 'vault' && vaultUnlocked) {
      setVaultUnlocked(false);
    }
    setActiveFolder(targetFolder);
    void handleOpenEmail(emailItem);
  };

  const handleChangeAvailabilityStatus = async (
    nextStatus: AvailabilityStatus
  ) => {
    if (savingStatus) return;
    if (nextStatus === currentAvailabilityStatus) {
      setUserMenuOpen(false);
      return;
    }

    setSavingStatus(true);
    const nextOption = getAvailabilityStatusOption(nextStatus);
    const uidPath = `users/${firebaseUser.uid}`;

    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        availabilityStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });

      if (emailAddress) {
        const dirPath = `user_directory/${emailAddress}`;
        try {
          if (directoryProfile) {
            await updateDoc(doc(db, 'user_directory', emailAddress), {
              availabilityStatus: nextStatus,
            });
            onProfileUpdated({
              ...directoryProfile,
              availabilityStatus: nextStatus,
            });
          } else {
            const dirRef = doc(db, 'user_directory', emailAddress);
            const dirSnap = await getDoc(dirRef);
            if (dirSnap.exists()) {
              await updateDoc(dirRef, {
                availabilityStatus: nextStatus,
              });
              const dirData = dirSnap.data() as UserDirectoryEntry;
              onProfileUpdated({
                ...dirData,
                availabilityStatus: nextStatus,
              });
            } else {
              const externalAuthEmail =
                firebaseUser.email &&
                !firebaseUser.email.toLowerCase().endsWith(DAKBOX_DOMAIN)
                  ? firebaseUser.email.toLowerCase()
                  : undefined;
              await setDoc(dirRef, {
                uid: firebaseUser.uid,
                email: emailAddress,
                displayName: effectiveDisplayName.trim().slice(0, 80),
                ...(externalAuthEmail ? { authEmail: externalAuthEmail } : {}),
                availabilityStatus: nextStatus,
                createdAt: serverTimestamp(),
              });
              onProfileUpdated({
                uid: firebaseUser.uid,
                email: emailAddress,
                displayName: effectiveDisplayName.trim().slice(0, 80),
                ...(externalAuthEmail ? { authEmail: externalAuthEmail } : {}),
                availabilityStatus: nextStatus,
                createdAt: null,
              });
            }
          }
        } catch (dirError) {
          if (isPermissionError(dirError)) {
            try {
              handleFirestoreError(
                dirError,
                OperationType.UPDATE,
                dirPath
              );
            } catch (wrapped) {
              setFatalError(wrapped as Error);
              return;
            }
          }
          throw dirError;
        }
      }

      setUserMenuOpen(false);
      setToastMessage(`Status updated: ${nextOption.menuLabel}`);
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, uidPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setToastMessage('Could not update availability status. Please try again.');
    } finally {
      setSavingStatus(false);
    }
  };

  const handleMoveEmailFolder = async (
    emailItem: DakBoxEmail,
    targetFolder: 'vault' | 'inbox'
  ) => {
    if (movingFolderId === emailItem.id) return;
    setMovingFolderId(emailItem.id);

    const prevFolder = emailItem.folder;
    setEmails((prev) =>
      prev.map((item) =>
        item.id === emailItem.id ? { ...item, folder: targetFolder } : item
      )
    );
    setSelectedEmailId(null);

    const emailPath = `emails/${emailItem.id}`;
    try {
      await updateDoc(doc(db, 'emails', emailItem.id), {
        folder: targetFolder,
        updatedAt: serverTimestamp(),
      });
      setToastMessage(
        targetFolder === 'vault'
          ? 'Moved to Secret Vault 🔐'
          : 'Moved to Inbox.'
      );
    } catch (error) {
      setEmails((prev) =>
        prev.map((item) =>
          item.id === emailItem.id ? { ...item, folder: prevFolder } : item
        )
      );
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, emailPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setToastMessage('Could not move email right now. Please try again.');
    } finally {
      setMovingFolderId(null);
    }
  };

  const handleOpenAliasesModal = () => {
    setAliasError(null);
    setAliasPrefixInput('');
    setCopiedAlias(null);
    setMobileSidebarOpen(false);
    setAliasesModalOpen(true);
  };

  const handleGenerateRandomAlias = () => {
    setAliasError(null);
    setAliasPrefixInput(generateRandomAliasLocalPart());
  };

  const handleSaveAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingAlias) return;
    setAliasError(null);

    const raw = aliasPrefixInput.trim().toLowerCase();
    const formatErr = validateUsername(raw);
    if (formatErr) {
      setAliasError(formatErr);
      return;
    }

    const cleanLocal = normalizeUsernameInput(raw);
    if (isReservedDakBoxEmail(cleanLocal)) {
      setAliasError(`${SYSTEM_VERIFY_EMAIL} is a reserved DakBox system address.`);
      return;
    }
    const aliasEmail = buildDakBoxEmail(cleanLocal);

    if (aliasEmail === emailAddress || userAliases.includes(aliasEmail)) {
      setAliasError('You already own this @dakbox.com address.');
      return;
    }

    if (userAliases.length >= 50) {
      setAliasError('Maximum of 50 active burner aliases reached. Burn an old alias first.');
      return;
    }

    setSavingAlias(true);
    const directoryPath = `user_directory/${aliasEmail}`;

    try {
      const existingSnap = await getDoc(doc(db, 'user_directory', aliasEmail));
      if (existingSnap.exists()) {
        setAliasError('That alias address is already taken. Try generating another.');
        setSavingAlias(false);
        return;
      }
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.GET, directoryPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setAliasError('Unable to check alias availability. Please try again.');
      setSavingAlias(false);
      return;
    }

    const nextAliases = [...userAliases, aliasEmail];
    const userRef = doc(db, 'users', firebaseUser.uid);
    try {
      const userSnap = await getDoc(userRef);
      const batch = writeBatch(db);
      batch.set(doc(db, 'user_directory', aliasEmail), {
        uid: firebaseUser.uid,
        email: aliasEmail,
        displayName: 'Anonymous Alias',
        isAlias: true,
        createdAt: serverTimestamp(),
      });
      if (userSnap.exists()) {
        batch.update(userRef, {
          aliases: nextAliases,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(userRef, {
          uid: firebaseUser.uid,
          dakboxEmail: emailAddress,
          displayName: (effectiveDisplayName || emailAddress)
            .trim()
            .slice(0, DISPLAY_NAME_MAX_LENGTH),
          aliases: nextAliases,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setAliasPrefixInput('');
      setToastMessage(`Burner alias ${aliasEmail} is active! 🎭`);
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(
            error,
            OperationType.WRITE,
            `${directoryPath}, users/${firebaseUser.uid}`
          );
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setAliasError('Could not save this burner alias. Please try again.');
    } finally {
      setSavingAlias(false);
    }
  };

  const handleBurnAlias = async (aliasEmail: string) => {
    if (burningAlias) return;
    setBurningAlias(aliasEmail);
    setAliasError(null);

    const nextAliases = userAliases.filter((item) => item !== aliasEmail);
    const directoryPath = `user_directory/${aliasEmail}`;
    const userRef = doc(db, 'users', firebaseUser.uid);

    try {
      const [dirSnap, userSnap] = await Promise.all([
        getDoc(doc(db, 'user_directory', aliasEmail)),
        getDoc(userRef),
      ]);
      const batch = writeBatch(db);
      if (dirSnap.exists()) {
        batch.delete(doc(db, 'user_directory', aliasEmail));
      }
      if (userSnap.exists()) {
        batch.update(userRef, {
          aliases: nextAliases,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(userRef, {
          uid: firebaseUser.uid,
          dakboxEmail: emailAddress,
          displayName: (effectiveDisplayName || emailAddress)
            .trim()
            .slice(0, DISPLAY_NAME_MAX_LENGTH),
          aliases: nextAliases,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setToastMessage(`Alias ${aliasEmail} burned! 🔥`);
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.DELETE, directoryPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setAliasError('Unable to burn this alias right now. Please try again.');
    } finally {
      setBurningAlias(null);
    }
  };

  const handleCopyAlias = async (aliasEmail: string) => {
    try {
      await navigator.clipboard.writeText(aliasEmail);
      setCopiedAlias(aliasEmail);
      window.setTimeout(() => {
        setCopiedAlias((curr) => (curr === aliasEmail ? null : curr));
      }, 2000);
    } catch {
      setToastMessage(`Alias: ${aliasEmail}`);
    }
  };

  const handleVaultPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultModalMode || vaultPinSaving) return;
    setVaultPinError(null);

    if (vaultModalMode === 'unlock') {
      const currentNow = Date.now();
      if (vaultLockoutUntil && currentNow < vaultLockoutUntil) {
        setVaultNowMs(currentNow);
        const waitSec = Math.ceil((vaultLockoutUntil - currentNow) / 1000);
        setVaultPinError(
          `Too many wrong PIN attempts. Please wait ${waitSec}s before trying again.`
        );
        return;
      }
    }

    const cleanPin = vaultPinInput.trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      setVaultPinError('Enter a valid 4-digit numeric PIN (0000–9999).');
      return;
    }

    if (vaultModalMode === 'create') {
      if (cleanPin !== vaultPinConfirm.trim()) {
        setVaultPinError('PINs do not match. Please confirm your 4-digit PIN.');
        return;
      }

      setVaultPinSaving(true);
      const userDocPath = `users/${firebaseUser.uid}`;
      const userRef = doc(db, 'users', firebaseUser.uid);
      let isUpdateOp = true;
      try {
        const hashed = await hashVaultPin(firebaseUser.uid, cleanPin);
        const userSnap = await getDoc(userRef);
        isUpdateOp = userSnap.exists();
        if (isUpdateOp) {
          await updateDoc(userRef, {
            vaultPinHash: hashed,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(userRef, {
            uid: firebaseUser.uid,
            dakboxEmail: emailAddress,
            displayName: (effectiveDisplayName || emailAddress)
              .trim()
              .slice(0, DISPLAY_NAME_MAX_LENGTH),
            vaultPinHash: hashed,
            createdAt: serverTimestamp(),
          });
        }
        setVaultFailedAttempts(0);
        setVaultLockoutUntil(null);
        setVaultUnlocked(true);
        setVaultModalMode(null);
        setVaultPinInput('');
        setVaultPinConfirm('');
        setActiveFolder('vault');
        setSelectedEmailId(null);
        setToastMessage('Secret Vault PIN created & unlocked! 🔐');
      } catch (error) {
        if (isPermissionError(error)) {
          try {
            handleFirestoreError(
              error,
              isUpdateOp ? OperationType.UPDATE : OperationType.CREATE,
              userDocPath
            );
          } catch (wrapped) {
            setFatalError(wrapped as Error);
            return;
          }
        }
        setVaultPinError('Could not save your Vault PIN. Please try again.');
      } finally {
        setVaultPinSaving(false);
      }
      return;
    }

    // Unlock mode (SHA-256 hash comparison + automatic migration for legacy vaultPin accounts)
    setVaultPinSaving(true);
    try {
      const hashed = await hashVaultPin(firebaseUser.uid, cleanPin);
      const storedHash = userProfile?.vaultPinHash || '';
      const legacyPin = userProfile?.vaultPin || '';

      let isMatch = false;
      if (storedHash) {
        isMatch = hashed === storedHash;
      } else if (legacyPin) {
        isMatch = hashed === legacyPin || cleanPin === legacyPin;
      }

      if (!isMatch) {
        const nextAttempts = vaultFailedAttempts + 1;
        setVaultPinInput('');
        if (nextAttempts >= BRUTE_FORCE_MAX_ATTEMPTS) {
          const until = Date.now() + BRUTE_FORCE_COOLDOWN_MS;
          setVaultFailedAttempts(0);
          setVaultLockoutUntil(until);
          setVaultNowMs(Date.now());
          setVaultPinError(
            'Too many wrong PIN attempts (5/5). Locked for 60s before trying again.'
          );
        } else {
          setVaultFailedAttempts(nextAttempts);
          const remaining = BRUTE_FORCE_MAX_ATTEMPTS - nextAttempts;
          setVaultPinError(
            `Incorrect 4-digit PIN. ${remaining} ${
              remaining === 1 ? 'attempt' : 'attempts'
            } remaining before 60s cooldown.`
          );
        }
        return;
      }

      if (!storedHash && legacyPin) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid), {
            vaultPinHash: hashed,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-blocking legacy migration; vault still unlocks
        }
      }

      setVaultFailedAttempts(0);
      setVaultLockoutUntil(null);
      setVaultUnlocked(true);
      setVaultModalMode(null);
      setVaultPinInput('');
      setActiveFolder('vault');
      setSelectedEmailId(null);
    } finally {
      setVaultPinSaving(false);
    }
  };

  const handleOpenEmail = async (emailItem: DakBoxEmail) => {
    setSelectedEmailId(emailItem.id);

    const isSentCopy =
      emailItem.folder === 'sent' ||
      (emailItem.folder === 'trash' && emailItem.previousFolder === 'sent');

    if (
      emailItem.vibe === 'celebration' &&
      !isSentCopy &&
      !emailItem.isRead &&
      !hasCelebratedEmail(firebaseUser.uid, emailItem.id)
    ) {
      markEmailCelebrated(firebaseUser.uid, emailItem.id);
      launchCelebrationConfetti();
    }

    const shouldMarkRead = emailItem.folder === 'inbox' && !emailItem.isRead;
    const shouldStartDestructTimer =
      emailItem.folder === 'inbox' &&
      Boolean(emailItem.recipientUid) &&
      emailItem.ownerUid === emailItem.recipientUid &&
      Boolean(emailItem.destructDurationSeconds) &&
      !emailItem.expiresAt;

    if (shouldMarkRead || shouldStartDestructTimer) {
      const nowMillis = Date.now();
      const expiresAtTimestamp =
        shouldStartDestructTimer && emailItem.destructDurationSeconds
          ? Timestamp.fromMillis(
              nowMillis + emailItem.destructDurationSeconds * 1000
            )
          : null;

      if (expiresAtTimestamp) {
        setNowMs(nowMillis);
      }

      const optimisticUpdates: Partial<DakBoxEmail> = {};
      const firestoreUpdates: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };

      if (shouldMarkRead) {
        optimisticUpdates.isRead = true;
        optimisticUpdates.readAt = new Date(nowMillis);
        firestoreUpdates.isRead = true;
        firestoreUpdates.readAt = serverTimestamp();
      }

      if (expiresAtTimestamp) {
        optimisticUpdates.expiresAt = expiresAtTimestamp.toDate();
        firestoreUpdates.expiresAt = expiresAtTimestamp;
      }

      setEmails((prev) =>
        prev.map((item) =>
          item.id === emailItem.id ? { ...item, ...optimisticUpdates } : item
        )
      );

      const emailPath = `emails/${emailItem.id}`;
      try {
        await updateDoc(doc(db, 'emails', emailItem.id), firestoreUpdates);
      } catch (error) {
        if (isPermissionError(error)) {
          try {
            handleFirestoreError(error, OperationType.UPDATE, emailPath);
          } catch (wrapped) {
            setFatalError(wrapped as Error);
            return;
          }
        }
      }

      if (emailItem.linkedDocId) {
        try {
          await updateDoc(
            doc(db, 'emails', emailItem.linkedDocId),
            firestoreUpdates
          );
        } catch (linkedError) {
          // Sender may have deleted their sent copy
          console.warn(
            'Unable to sync read receipt / timer to linkedDocId:',
            linkedError
          );
        }
      }
    }
  };

  const handleToggleReaction = async (
    e: React.MouseEvent | null,
    emailItem: DakBoxEmail,
    emoji: string
  ) => {
    if (e) e.stopPropagation();
    const uid = firebaseUser.uid;
    if (!uid || !emoji) return;

    const currentReactions = emailItem.reactions ?? {};
    const nextReactions: Record<string, string[]> = {};
    for (const [key, uids] of Object.entries(currentReactions)) {
      if (Array.isArray(uids) && uids.length > 0) {
        nextReactions[key] = [...uids];
      }
    }

    const existingList = nextReactions[emoji] ?? [];
    if (existingList.includes(uid)) {
      const filtered = existingList.filter((id) => id !== uid);
      if (filtered.length === 0) {
        delete nextReactions[emoji];
      } else {
        nextReactions[emoji] = filtered;
      }
    } else {
      if (!nextReactions[emoji] && Object.keys(nextReactions).length >= 50) {
        setToastMessage('Maximum number of unique reactions reached.');
        return;
      }
      nextReactions[emoji] = [...existingList, uid];
    }

    setShowReactionEmojiPicker(false);

    // Optimistic UI update
    setEmails((prev) =>
      prev.map((item) =>
        item.id === emailItem.id ? { ...item, reactions: nextReactions } : item
      )
    );

    const emailPath = `emails/${emailItem.id}`;
    try {
      await updateDoc(doc(db, 'emails', emailItem.id), {
        reactions: nextReactions,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      setEmails((prev) =>
        prev.map((item) =>
          item.id === emailItem.id
            ? { ...item, reactions: currentReactions }
            : item
        )
      );
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, emailPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      return;
    }

    if (emailItem.linkedDocId) {
      try {
        await updateDoc(doc(db, 'emails', emailItem.linkedDocId), {
          reactions: nextReactions,
          updatedAt: serverTimestamp(),
        });
      } catch (linkedError) {
        // Other party may have deleted their copy
        console.warn(
          'Unable to sync reaction to linkedDocId:',
          linkedError
        );
      }
    }
  };

  const handleDecryptSelectedEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmail || decrypting) return;
    const payload =
      selectedEmail.encryptedPayload ||
      selectedEmail.originalSnapshot?.encryptedPayload ||
      null;
    if (!payload) {
      setDecryptError('Encrypted message payload is missing or corrupted.');
      return;
    }
    if (!unlockPasswordInput) {
      setDecryptError('Please enter the password to unlock this message.');
      return;
    }
    setDecrypting(true);
    setDecryptError(null);
    try {
      const plaintext = await decryptEmailBody(payload, unlockPasswordInput);
      setDecryptedBody(plaintext);
      setUnlockPasswordInput('');
      setShowUnlockPassword(false);
    } catch {
      setDecryptError(
        'Incorrect password or corrupted ciphertext. Please try again.'
      );
    } finally {
      setDecrypting(false);
    }
  };

  const handleLockEncryptedEmailAgain = () => {
    setDecryptedBody(null);
    setUnlockPasswordInput('');
    setShowUnlockPassword(false);
    setDecryptError(null);
    setAntiCaptureRevealed(false);
  };

  const handleStartEditEmail = (
    e: React.MouseEvent | null,
    emailItem: DakBoxEmail
  ) => {
    if (e) e.stopPropagation();
    if (emailItem.senderUid !== firebaseUser.uid) {
      setToastMessage('Only the sender can edit this message.');
      return;
    }
    if (emailItem.isEncrypted) {
      setToastMessage('Password-locked encrypted emails cannot be edited.');
      return;
    }
    if (!emailItem.isRead) {
      setToastMessage('Edit locked until recipient reads this email');
      return;
    }
    setEditingEmail(emailItem);
    setEditSubject(emailItem.subject);
    setEditBody(emailItem.body);
    setEditError(null);
    setShowEditEmojiPicker(false);
  };

  const syncEditCursorPosition = () => {
    const el = editTextareaRef.current;
    if (!el) return;
    editSelectionRef.current = {
      start: el.selectionStart ?? editBody.length,
      end: el.selectionEnd ?? editBody.length,
    };
  };

  const handleEditEmojiClick = (emojiData: EmojiClickData) => {
    const el = editTextareaRef.current;
    const emoji = emojiData.emoji;

    const rawStart = el ? el.selectionStart : editSelectionRef.current.start;
    const rawEnd = el ? el.selectionEnd : editSelectionRef.current.end;
    const safeStart = Math.max(
      0,
      Math.min(rawStart ?? editBody.length, editBody.length)
    );
    const safeEnd = Math.max(
      safeStart,
      Math.min(rawEnd ?? safeStart, editBody.length)
    );

    const nextBody =
      editBody.slice(0, safeStart) + emoji + editBody.slice(safeEnd);
    if (nextBody.length > BODY_MAX_LENGTH) {
      setEditError(
        `Message body cannot exceed ${BODY_MAX_LENGTH.toLocaleString()} characters.`
      );
      return;
    }

    const nextCursor = safeStart + emoji.length;
    editSelectionRef.current = { start: nextCursor, end: nextCursor };
    setEditBody(nextBody);
    if (editError) setEditError(null);

    requestAnimationFrame(() => {
      const target = editTextareaRef.current;
      if (target) {
        target.focus();
        target.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleApplyEditMarkdown = (action: MarkdownFormatAction) => {
    const el = editTextareaRef.current;
    const rawStart = el ? el.selectionStart : editSelectionRef.current.start;
    const rawEnd = el ? el.selectionEnd : editSelectionRef.current.end;

    const result = applyMarkdownFormat({
      value: editBody,
      selectionStart: rawStart ?? editBody.length,
      selectionEnd: rawEnd ?? rawStart ?? editBody.length,
      action,
      maxLength: BODY_MAX_LENGTH,
    });

    if (result.truncated) {
      setEditError(
        `Message body cannot exceed ${BODY_MAX_LENGTH.toLocaleString()} characters.`
      );
      return;
    }

    editSelectionRef.current = {
      start: result.nextSelectionStart,
      end: result.nextSelectionEnd,
    };
    setEditBody(result.nextValue);
    if (editError) setEditError(null);

    requestAnimationFrame(() => {
      const target = editTextareaRef.current;
      if (target) {
        target.focus();
        target.setSelectionRange(
          result.nextSelectionStart,
          result.nextSelectionEnd
        );
      }
    });
  };

  const handleCopyProofId = async (proofHash: string) => {
    if (!proofHash) return;
    try {
      await navigator.clipboard.writeText(proofHash);
      setCopiedProofId(proofHash);
      window.setTimeout(() => {
        setCopiedProofId((prev) => (prev === proofHash ? null : prev));
      }, 2000);
    } catch {
      setToastMessage('Unable to copy Proof ID.');
    }
  };

  const handleSaveEditedEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmail || editSaving) return;

    if (editingEmail.senderUid !== firebaseUser.uid) {
      setEditError('Only the sender can edit this message.');
      return;
    }

    if (editingEmail.isEncrypted) {
      setEditError('Password-locked encrypted emails cannot be edited.');
      return;
    }

    if (!editingEmail.isRead) {
      setEditError('Edit locked until recipient reads this email');
      return;
    }

    const cleanSubject = editSubject.trim().slice(0, SUBJECT_MAX_LENGTH);
    const cleanBody = editBody.slice(0, BODY_MAX_LENGTH);

    if (!cleanBody.trim()) {
      setEditError('Message body cannot be empty.');
      return;
    }

    if (
      cleanSubject === editingEmail.subject &&
      cleanBody === editingEmail.body
    ) {
      setEditingEmail(null);
      setShowEditEmojiPicker(false);
      return;
    }

    const existingHistory = editingEmail.editHistory ?? [];
    if (existingHistory.length >= 50) {
      setEditError(
        'Maximum edit history limit (50 revisions) reached for this message.'
      );
      return;
    }

    setEditSaving(true);
    setEditError(null);
    setShowEditEmojiPicker(false);

    const historyEntry: EmailEditHistoryEntry = {
      subject: editingEmail.subject.slice(0, SUBJECT_MAX_LENGTH),
      body: editingEmail.body.slice(0, BODY_MAX_LENGTH),
      editedAt: Date.now(),
    };
    const nextEditHistory = [...existingHistory, historyEntry];

    const emailPath = `emails/${editingEmail.id}`;
    try {
      await updateDoc(doc(db, 'emails', editingEmail.id), {
        subject: cleanSubject,
        body: cleanBody,
        editHistory: nextEditHistory,
        isEdited: true,
        editedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, emailPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setEditError('Unable to save changes right now. Please try again.');
      setEditSaving(false);
      return;
    }

    if (editingEmail.linkedDocId) {
      try {
        await updateDoc(doc(db, 'emails', editingEmail.linkedDocId), {
          subject: cleanSubject,
          body: cleanBody,
          editHistory: arrayUnion(historyEntry),
          isEdited: true,
          editedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (linkedError) {
        // Recipient may have deleted their copy
        console.warn(
          'Unable to sync edited email to linkedDocId:',
          linkedError
        );
      }
    }

    setEditSaving(false);
    setEditingEmail(null);
    setToastMessage('Email updated. Previous version preserved in edit history.');
  };

  const handleRequestUnsend = (
    e: React.MouseEvent | null,
    emailItem: DakBoxEmail
  ) => {
    if (e) e.stopPropagation();
    if (emailItem.isRead) {
      setToastMessage(
        'Cannot unsend after the recipient has viewed this message (Proof locked).'
      );
      return;
    }
    setUnsendTarget(emailItem);
  };

  const handleConfirmUnsend = async () => {
    if (!unsendTarget || unsendingId) return;
    const target = unsendTarget;
    if (target.isRead) {
      setUnsendTarget(null);
      setToastMessage(
        'Cannot unsend after the recipient has viewed this message (Proof locked).'
      );
      return;
    }
    setUnsendingId(target.id);

    const emailPath = `emails/${target.id}`;
    try {
      await deleteDoc(doc(db, 'emails', target.id));
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.DELETE, emailPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setUnsendingId(null);
      setUnsendTarget(null);
      setToastMessage('Could not unsend this email. Please try again.');
      return;
    }

    if (target.linkedDocId) {
      try {
        await deleteDoc(doc(db, 'emails', target.linkedDocId));
      } catch (linkedError) {
        // Recipient may have already deleted their copy or viewed it
        console.warn(
          'Unable to delete linkedDocId during unsend:',
          linkedError
        );
      }
    }

    if (selectedEmailId === target.id) {
      setSelectedEmailId(null);
    }
    setUnsendingId(null);
    setUnsendTarget(null);
    setToastMessage('Email unsent and removed for both you and the recipient.');
  };

  const handleToggleStar = async (
    e: React.MouseEvent,
    emailItem: DakBoxEmail
  ) => {
    e.stopPropagation();
    const nextStarred = !emailItem.isStarred;

    setEmails((prev) =>
      prev.map((item) =>
        item.id === emailItem.id ? { ...item, isStarred: nextStarred } : item
      )
    );

    const emailPath = `emails/${emailItem.id}`;
    try {
      await updateDoc(doc(db, 'emails', emailItem.id), {
        isStarred: nextStarred,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      setEmails((prev) =>
        prev.map((item) =>
          item.id === emailItem.id
            ? { ...item, isStarred: emailItem.isStarred }
            : item
        )
      );
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, emailPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
    }
  };

  const handleToggleRead = async (
    e: React.MouseEvent | null,
    emailItem: DakBoxEmail
  ) => {
    if (e) e.stopPropagation();

    const isSentCopy =
      emailItem.folder === 'sent' ||
      (emailItem.folder === 'trash' && emailItem.previousFolder === 'sent');
    if (isSentCopy) {
      setToastMessage('Sent mail status reflects recipient Seen receipts.');
      return;
    }

    const nextRead = !emailItem.isRead;
    const nowDate = new Date();

    setEmails((prev) =>
      prev.map((item) =>
        item.id === emailItem.id
          ? {
              ...item,
              isRead: nextRead,
              ...(nextRead && !item.readAt ? { readAt: nowDate } : {}),
            }
          : item
      )
    );

    const firestoreUpdates: Record<string, unknown> = {
      isRead: nextRead,
      updatedAt: serverTimestamp(),
    };
    if (nextRead && !emailItem.readAt) {
      firestoreUpdates.readAt = serverTimestamp();
    }

    const emailPath = `emails/${emailItem.id}`;
    try {
      await updateDoc(doc(db, 'emails', emailItem.id), firestoreUpdates);
      if (nextRead && !emailItem.readAt && emailItem.linkedDocId) {
        try {
          await updateDoc(doc(db, 'emails', emailItem.linkedDocId), {
            isRead: true,
            readAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Sender may have deleted their sent copy
        }
      }
      setToastMessage(nextRead ? 'Marked as read' : 'Marked as unread');
    } catch (error) {
      setEmails((prev) =>
        prev.map((item) =>
          item.id === emailItem.id
            ? { ...item, isRead: emailItem.isRead, readAt: emailItem.readAt }
            : item
        )
      );
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, emailPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setToastMessage('Could not update read status. Please try again.');
    }
  };

  const handleMoveToTrash = async (
    e: React.MouseEvent | null,
    emailItem: DakBoxEmail
  ) => {
    if (e) e.stopPropagation();
    if (deletingId === emailItem.id || emailItem.folder === 'trash') return;
    setDeletingId(emailItem.id);

    const prevFolder: 'inbox' | 'sent' | 'vault' =
      emailItem.folder === 'sent' || emailItem.folder === 'vault'
        ? emailItem.folder
        : 'inbox';

    setEmails((prev) =>
      prev.map((item) =>
        item.id === emailItem.id
          ? { ...item, folder: 'trash', previousFolder: prevFolder }
          : item
      )
    );
    if (selectedEmailId === emailItem.id) {
      setSelectedEmailId(null);
    }

    const emailPath = `emails/${emailItem.id}`;
    try {
      await updateDoc(doc(db, 'emails', emailItem.id), {
        folder: 'trash',
        previousFolder: prevFolder,
        updatedAt: serverTimestamp(),
      });
      setToastMessage(null);
      setUndoTrashToast({
        email: { ...emailItem, folder: 'trash', previousFolder: prevFolder },
        message: 'Moved to Trash',
        key: Date.now(),
      });
    } catch (error) {
      setEmails((prev) =>
        prev.map((item) =>
          item.id === emailItem.id
            ? { ...item, folder: prevFolder, previousFolder: emailItem.previousFolder ?? null }
            : item
        )
      );
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, emailPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setToastMessage('Could not move message to Trash. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleRestoreFromTrash = async (
    e: React.MouseEvent | null,
    emailItem: DakBoxEmail
  ) => {
    if (e) e.stopPropagation();
    if (restoringId === emailItem.id) return;
    setRestoringId(emailItem.id);

    const targetFolder: 'inbox' | 'sent' | 'vault' =
      emailItem.previousFolder === 'sent' ||
      emailItem.previousFolder === 'vault' ||
      emailItem.previousFolder === 'inbox'
        ? emailItem.previousFolder
        : 'inbox';

    setEmails((prev) =>
      prev.map((item) =>
        item.id === emailItem.id
          ? { ...item, folder: targetFolder, previousFolder: null }
          : item
      )
    );
    if (selectedEmailId === emailItem.id) {
      setSelectedEmailId(null);
    }

    const emailPath = `emails/${emailItem.id}`;
    try {
      await updateDoc(doc(db, 'emails', emailItem.id), {
        folder: targetFolder,
        previousFolder: null,
        updatedAt: serverTimestamp(),
      });
      setToastMessage(
        targetFolder === 'vault'
          ? 'Restored to Secret Vault 🔐'
          : targetFolder === 'sent'
            ? 'Restored to Sent'
            : 'Restored to Inbox'
      );
    } catch (error) {
      setEmails((prev) =>
        prev.map((item) =>
          item.id === emailItem.id
            ? { ...item, folder: 'trash', previousFolder: emailItem.previousFolder ?? null }
            : item
        )
      );
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, emailPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setToastMessage('Could not restore message. Please try again.');
    } finally {
      setRestoringId(null);
    }
  };

  const handleDeleteForever = async (
    e: React.MouseEvent | null,
    emailId: string
  ) => {
    if (e) e.stopPropagation();
    if (deletingId === emailId) return;
    setDeletingId(emailId);

    const emailPath = `emails/${emailId}`;
    try {
      await deleteDoc(doc(db, 'emails', emailId));
      setEmails((prev) => prev.filter((item) => item.id !== emailId));
      if (selectedEmailId === emailId) {
        setSelectedEmailId(null);
      }
      setToastMessage('Message permanently deleted.');
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.DELETE, emailPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setToastMessage('Could not delete message. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleEmptyTrash = async () => {
    if (emptyingTrash) return;
    const trashItems = emails.filter((item) => item.folder === 'trash');
    if (trashItems.length === 0) {
      setConfirmEmptyTrashOpen(false);
      return;
    }

    setEmptyingTrash(true);
    try {
      for (let i = 0; i < trashItems.length; i += 450) {
        const chunk = trashItems.slice(i, i + 450);
        const batch = writeBatch(db);
        for (const item of chunk) {
          batch.delete(doc(db, 'emails', item.id));
        }
        await batch.commit();
      }
      const trashIdSet = new Set(trashItems.map((item) => item.id));
      setEmails((prev) => prev.filter((item) => !trashIdSet.has(item.id)));
      if (selectedEmailId && trashIdSet.has(selectedEmailId)) {
        setSelectedEmailId(null);
      }
      setConfirmEmptyTrashOpen(false);
      setToastMessage('Trash emptied.');
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.DELETE, 'emails');
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setToastMessage('Could not empty Trash right now. Please try again.');
    } finally {
      setEmptyingTrash(false);
    }
  };

  const handleEmailSent = (_payload: SentEmailPayload) => {
    setToastMessage('Message sent!');
  };

  const getReplyMeta = (emailItem: DakBoxEmail) => {
    const isSentByMe = emailItem.senderUid === firebaseUser.uid;
    const replyToEmail = (
      isSentByMe ? emailItem.recipientEmail : emailItem.senderEmail
    )
      .toLowerCase()
      .trim();
    const replyToName = isSentByMe
      ? emailItem.recipientName || replyToEmail
      : emailItem.senderName || replyToEmail;
    const replyToUid = isSentByMe
      ? emailItem.recipientUid
      : emailItem.senderUid;

    const rawSubject = emailItem.subject.trim();
    const replySubject = /^re:\s*/i.test(rawSubject)
      ? rawSubject.slice(0, 200)
      : `Re: ${rawSubject || '(No subject)'}`.slice(0, 200);

    const senderLabel = emailItem.senderName
      ? `${emailItem.senderName} <${emailItem.senderEmail}>`
      : emailItem.senderEmail;
    const quotedHeader = `On ${formatFullTimestamp(emailItem.createdAt)}, ${senderLabel} wrote:`;
    const quotedBody = emailItem.isEncrypted
      ? ENCRYPTED_PLACEHOLDER_BODY
      : emailItem.antiCapture
        ? '[Protected Anti-Capture Message]'
        : emailItem.body.slice(0, 4500);
    const quotedText = `${quotedHeader}\n${quotedBody}`.slice(0, 5000);

    return {
      replyToEmail,
      replyToName,
      replyToUid,
      replySubject,
      quotedText,
    };
  };

  const handleOpenReply = () => {
    setReplyError(null);
    setReplyOpen(true);
    requestAnimationFrame(() => {
      replySectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
      replyTextareaRef.current?.focus();
    });
  };

  const syncReplyCursorPosition = () => {
    const el = replyTextareaRef.current;
    if (!el) return;
    replySelectionRef.current = {
      start: el.selectionStart ?? replyBody.length,
      end: el.selectionEnd ?? replyBody.length,
    };
  };

  const handleReplyEmojiClick = (emojiData: EmojiClickData) => {
    const el = replyTextareaRef.current;
    const emoji = emojiData.emoji;

    const rawStart = el ? el.selectionStart : replySelectionRef.current.start;
    const rawEnd = el ? el.selectionEnd : replySelectionRef.current.end;
    const safeStart = Math.max(
      0,
      Math.min(rawStart ?? replyBody.length, replyBody.length)
    );
    const safeEnd = Math.max(
      safeStart,
      Math.min(rawEnd ?? safeStart, replyBody.length)
    );

    const nextBody =
      replyBody.slice(0, safeStart) + emoji + replyBody.slice(safeEnd);
    if (nextBody.length > 10000) {
      setReplyError('Reply body cannot exceed 10,000 characters.');
      return;
    }

    const nextCursor = safeStart + emoji.length;
    replySelectionRef.current = { start: nextCursor, end: nextCursor };
    setReplyBody(nextBody);
    if (replyError) setReplyError(null);

    requestAnimationFrame(() => {
      const target = replyTextareaRef.current;
      if (target) {
        target.focus();
        target.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleApplyReplyMarkdown = (action: MarkdownFormatAction) => {
    const el = replyTextareaRef.current;
    const rawStart = el ? el.selectionStart : replySelectionRef.current.start;
    const rawEnd = el ? el.selectionEnd : replySelectionRef.current.end;

    const result = applyMarkdownFormat({
      value: replyBody,
      selectionStart: rawStart ?? replyBody.length,
      selectionEnd: rawEnd ?? rawStart ?? replyBody.length,
      action,
      maxLength: 10000,
    });

    if (result.truncated) {
      setReplyError('Reply body cannot exceed 10,000 characters.');
      return;
    }

    replySelectionRef.current = {
      start: result.nextSelectionStart,
      end: result.nextSelectionEnd,
    };
    setReplyBody(result.nextValue);
    if (replyError) setReplyError(null);

    requestAnimationFrame(() => {
      const target = replyTextareaRef.current;
      if (target) {
        target.focus();
        target.setSelectionRange(
          result.nextSelectionStart,
          result.nextSelectionEnd
        );
      }
    });
  };

  const isReplyUploadingAttachments = replyAttachments.some(
    (item) => item.status === 'compressing' || item.status === 'uploading'
  );

  const handleReplyFilesSelected = (fileList: FileList) => {
    const incomingFiles = Array.from(fileList);
    if (incomingFiles.length === 0) return;
    setReplyError(null);

    const remainingSlots = MAX_ATTACHMENTS_PER_EMAIL - replyAttachments.length;
    if (remainingSlots <= 0) {
      setReplyError(
        `You can attach up to ${MAX_ATTACHMENTS_PER_EMAIL} files per reply.`
      );
      return;
    }

    const acceptedFiles = incomingFiles.slice(0, remainingSlots);
    if (incomingFiles.length > remainingSlots) {
      setReplyError(
        `Only ${MAX_ATTACHMENTS_PER_EMAIL} attachments are allowed per reply. Extra files were skipped.`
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

      setReplyAttachments((prev) => [...prev, initialItem]);

      void processAndUploadAttachment(file, {
        onStage: (stage) => {
          setReplyAttachments((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, status: stage } : item
            )
          );
        },
        onCompressed: ({ originalSize, compressedSize }) => {
          setReplyAttachments((prev) =>
            prev.map((item) =>
              item.id === id
                ? { ...item, originalSize, compressedSize }
                : item
            )
          );
        },
        onProgress: (progress) => {
          setReplyAttachments((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, progress } : item
            )
          );
        },
      })
        .then(({ attachment, compressedSize }) => {
          setReplyAttachments((prev) =>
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
          setReplyAttachments((prev) =>
            prev.map((item) =>
              item.id === id
                ? { ...item, status: 'error', error: message }
                : item
            )
          );
        });
    });
  };

  const handleRemoveReplyAttachment = (id: string) => {
    setReplyAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl && target.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
    if (replyError) setReplyError(null);
  };

  const clearReplyAttachments = () => {
    setReplyAttachments((prev) => {
      prev.forEach((item) => {
        if (item.previewUrl && item.previewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(item.previewUrl);
        }
      });
      return [];
    });
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmail || replySending) return;

    if (isReplyUploadingAttachments) {
      setReplyError(
        'Please wait for your attachments to finish uploading before sending.'
      );
      return;
    }

    if (replyAttachments.some((item) => item.status === 'error')) {
      setReplyError('Please remove failed attachments before sending.');
      return;
    }

    if (replyVoiceRecorder.status === 'recording') {
      setReplyError('Please stop your voice recording before sending.');
      return;
    }

    if (!replyBody.trim() && !replyVoiceRecorder.recordedNote) {
      setReplyError(
        'Please write a reply message or record a voice note before sending.'
      );
      return;
    }

    const { replyToEmail, replyToName, replyToUid, replySubject, quotedText } =
      getReplyMeta(selectedEmail);

    if (!replyToEmail) {
      setReplyError('Cannot determine recipient address for this reply.');
      return;
    }

    setReplyError(null);
    setReplySending(true);
    setShowReplyEmojiPicker(false);

    let resolvedRecipientUid = replyToUid || '';
    let resolvedRecipientName = replyToName;

    const directoryPath = `user_directory/${replyToEmail}`;
    try {
      const directorySnap = await getDoc(doc(db, 'user_directory', replyToEmail));
      if (!directorySnap.exists()) {
        setReplyError('This DakBox recipient no longer exists in the directory.');
        setReplySending(false);
        return;
      }
      const directoryData = directorySnap.data() as UserDirectoryEntry;
      if (!directoryData?.uid) {
        setReplyError('Unable to verify recipient in the DakBox directory.');
        setReplySending(false);
        return;
      }
      resolvedRecipientUid = directoryData.uid;
      resolvedRecipientName = (
        directoryData.displayName ||
        resolvedRecipientName ||
        replyToEmail
      )
        .trim()
        .slice(0, 80);
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.GET, directoryPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setReplyError('Unable to verify recipient address. Please try again.');
      setReplySending(false);
      return;
    }

    const chosenFrom =
      replyFromEmail &&
      !isReservedDakBoxEmail(replyFromEmail) &&
      (replyFromEmail === emailAddress || userAliases.includes(replyFromEmail))
        ? replyFromEmail
        : emailAddress;
    if (chosenFrom === SYSTEM_VERIFY_EMAIL || isReservedDakBoxEmail(chosenFrom)) {
      setReplyError('System verification addresses cannot be used to send messages.');
      setReplySending(false);
      return;
    }
    const isUsingAlias = chosenFrom !== emailAddress;
    const cleanSenderName = isUsingAlias
      ? 'Anonymous Alias'
      : effectiveDisplayName.trim().slice(0, 80);
    const cleanReplyBody = (
      replyBody.trim() ? replyBody : '🎙️ Voice Note'
    ).slice(0, 10000);

    const completedReplyAttachments = replyAttachments
      .filter((item) => item.status === 'done' && item.attachment)
      .map((item) => item.attachment!);

    let uploadedReplyVoiceNote: EmailVoiceNote | null = null;
    if (replyVoiceRecorder.recordedNote) {
      try {
        setReplyVoiceUploadProgress(0);
        uploadedReplyVoiceNote = await uploadVoiceNoteToCloudinary(
          replyVoiceRecorder.recordedNote.blob,
          replyVoiceRecorder.recordedNote.extension,
          replyVoiceRecorder.recordedNote.durationSeconds,
          (percent) => setReplyVoiceUploadProgress(percent)
        );
      } catch (err) {
        setReplyError(
          err instanceof Error
            ? err.message
            : 'Unable to upload voice note to Cloudinary. Please try again.'
        );
        setReplyVoiceUploadProgress(null);
        setReplySending(false);
        return;
      }
    }

    let proof;
    try {
      proof = await generateEmailProof({
        senderEmail: chosenFrom,
        recipientEmail: replyToEmail,
        subject: replySubject,
        body: cleanReplyBody,
        attachments: completedReplyAttachments,
        ...(uploadedReplyVoiceNote
          ? { voiceNoteUrl: uploadedReplyVoiceNote.url }
          : {}),
      });
    } catch {
      setReplyError('Unable to generate cryptographic proof for this reply.');
      setReplyVoiceUploadProgress(null);
      setReplySending(false);
      return;
    }

    const senderDocRef = doc(collection(db, 'emails'));
    const recipientDocRef = doc(collection(db, 'emails'));
    const replyAttachmentFields =
      completedReplyAttachments.length > 0
        ? { attachments: completedReplyAttachments }
        : {};
    const replyVoiceNoteFields = uploadedReplyVoiceNote
      ? { voiceNote: uploadedReplyVoiceNote }
      : {};

    const batch = writeBatch(db);
    batch.set(senderDocRef, {
      ownerUid: firebaseUser.uid,
      folder: 'sent',
      linkedDocId: recipientDocRef.id,
      replyToId: selectedEmail.id,
      quotedText,
      senderUid: firebaseUser.uid,
      senderEmail: chosenFrom,
      senderName: cleanSenderName,
      recipientUid: resolvedRecipientUid,
      recipientEmail: replyToEmail,
      recipientName: resolvedRecipientName,
      subject: replySubject,
      body: cleanReplyBody,
      ...replyAttachmentFields,
      ...replyVoiceNoteFields,
      isRead: false,
      isStarred: false,
      type: 'user_mail',
      proofHash: proof.proofHash,
      originalSnapshot: proof.originalSnapshot,
      editHistory: proof.editHistory,
      destructDurationSeconds: replyDestructDurationSeconds,
      vibe: replyVibe,
      createdAt: serverTimestamp(),
    });

    batch.set(recipientDocRef, {
      ownerUid: resolvedRecipientUid,
      folder: 'inbox',
      linkedDocId: senderDocRef.id,
      replyToId: selectedEmail.id,
      quotedText,
      senderUid: firebaseUser.uid,
      senderEmail: chosenFrom,
      senderName: cleanSenderName,
      recipientUid: resolvedRecipientUid,
      recipientEmail: replyToEmail,
      recipientName: resolvedRecipientName,
      subject: replySubject,
      body: cleanReplyBody,
      ...replyAttachmentFields,
      ...replyVoiceNoteFields,
      isRead: false,
      isStarred: false,
      type: 'user_mail',
      proofHash: proof.proofHash,
      originalSnapshot: proof.originalSnapshot,
      editHistory: proof.editHistory,
      destructDurationSeconds: replyDestructDurationSeconds,
      vibe: replyVibe,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.WRITE, 'emails');
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setReplyError('Could not send your reply. Please try again.');
      setReplyVoiceUploadProgress(null);
      setReplySending(false);
      return;
    }

    setReplyBody('');
    setReplyFromEmail('');
    setReplyDestructDurationSeconds(null);
    setReplyVibe('normal');
    clearReplyAttachments();
    clearReplyVoiceNote();
    clearTypingIndicator();
    setReplyVoiceUploadProgress(null);
    setReplyOpen(false);
    setShowReplyQuotedPreview(false);
    setShowReplyEmojiPicker(false);
    setReplyError(null);
    setReplySending(false);
    setToastMessage('Reply sent!');
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    clearTypingIndicator();
    setIsScreenLocked(false);
    setVaultUnlocked(false);
    setDecryptedBody(null);
    setUnlockPasswordInput('');
    setDecryptError(null);
    setAntiCaptureRevealed(false);
    try {
      await signOut(auth);
    } finally {
      setSigningOut(false);
    }
  };

  const handleSwitchAccount = async (targetEmail?: string | null) => {
    setUserMenuOpen(false);
    setSigningOut(true);
    clearTypingIndicator();
    setIsScreenLocked(false);
    setVaultUnlocked(false);
    setDecryptedBody(null);
    setUnlockPasswordInput('');
    setDecryptError(null);
    setAntiCaptureRevealed(false);
    try {
      await signOut(auth);
      onSignedOutWithNotice?.(
        targetEmail
          ? `Enter your password to sign in as ${targetEmail}.`
          : 'Sign in with another DakBox account.',
        targetEmail ?? null
      );
    } finally {
      setSigningOut(false);
    }
  };

  const handleStartEdit = () => {
    setDraftName(effectiveDisplayName);
    setNameError(null);
    setEditingName(true);
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateDisplayName(draftName);
    if (err) {
      setNameError(err);
      return;
    }
    if (!emailAddress) return;

    const cleanName = draftName.trim();
    setSavingName(true);
    setNameError(null);

    const docPath = `user_directory/${emailAddress}`;
    try {
      await updateProfile(firebaseUser, { displayName: cleanName });

      if (directoryProfile) {
        await updateDoc(doc(db, 'user_directory', emailAddress), {
          displayName: cleanName,
        });
        onProfileUpdated({
          ...directoryProfile,
          displayName: cleanName,
        });
      } else {
        const externalAuthEmail =
          firebaseUser.email &&
          !firebaseUser.email.toLowerCase().endsWith(DAKBOX_DOMAIN)
            ? firebaseUser.email.toLowerCase()
            : undefined;
        await setDoc(doc(db, 'user_directory', emailAddress), {
          uid: firebaseUser.uid,
          email: emailAddress,
          displayName: cleanName,
          ...(externalAuthEmail ? { authEmail: externalAuthEmail } : {}),
          createdAt: serverTimestamp(),
        });
        onProfileUpdated({
          uid: firebaseUser.uid,
          email: emailAddress,
          displayName: cleanName,
          ...(externalAuthEmail ? { authEmail: externalAuthEmail } : {}),
          createdAt: null,
        });
      }
      setEditingName(false);
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(
            error,
            directoryProfile ? OperationType.UPDATE : OperationType.CREATE,
            docPath
          );
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setNameError('Unable to update your display name right now.');
    } finally {
      setSavingName(false);
    }
  };

  const isGateResendCooling = Boolean(
    gateResendUntil && gateNowMs < gateResendUntil
  );
  const gateResendCooldownSeconds = gateResendUntil
    ? Math.max(0, Math.ceil((gateResendUntil - gateNowMs) / 1000))
    : 0;

  const pendingGmailTarget = (
    (!isLegacyDakboxAuthUser ? currentAuthEmail : '') ||
    gateLegacyLinkSentTo ||
    userProfile?.recoveryGmail ||
    ''
  )
    .trim()
    .toLowerCase();

  // Mode B: Auth email is already Gmail, just !emailVerified
  const handleGateCheckContinue = async () => {
    if (gateChecking || gateResending) return;
    setGateError(null);
    setGateNotice(null);
    setGateChecking(true);

    const userDocPath = `users/${firebaseUser.uid}`;
    try {
      await reload(firebaseUser);
      const refreshed = auth.currentUser;
      if (!refreshed?.emailVerified) {
        setGateError(
          `Your Recovery Gmail (${pendingGmailTarget || 'linked Gmail'}) is not verified yet. Open the Firebase link in your Gmail inbox (or Spam folder) and try again.`
        );
        return;
      }

      const userRef = doc(db, 'users', firebaseUser.uid);
      const userSnap = await getDoc(userRef);
      const resolvedRecovery = (
        refreshed.email ||
        pendingGmailTarget ||
        ''
      ).toLowerCase();

      if (userSnap.exists()) {
        const existingData = userSnap.data() as { dakboxEmail?: string };
        await updateDoc(userRef, {
          ...(!existingData.dakboxEmail && emailAddress
            ? { dakboxEmail: emailAddress }
            : {}),
          recoveryGmail: resolvedRecovery,
          recoveryGmailVerified: true,
          recoveryGmailVerifiedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(userRef, {
          uid: firebaseUser.uid,
          dakboxEmail: emailAddress,
          displayName: (effectiveDisplayName || emailAddress)
            .trim()
            .slice(0, DISPLAY_NAME_MAX_LENGTH),
          recoveryGmail: resolvedRecovery,
          recoveryGmailVerified: true,
          recoveryGmailVerifiedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
      }
      setAuthEmailVerifiedSynced(true);
      setToastMessage('Recovery Gmail verified! Your inbox is unlocked.');
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (
        code === 'auth/user-token-expired' ||
        code === 'auth/invalid-user-token' ||
        code === 'auth/token-expired'
      ) {
        const msg =
          'Email verified! Please sign in again with your DakBox email and password.';
        setGateNotice(msg);
        onSignedOutWithNotice?.(msg);
        await signOut(auth).catch(() => undefined);
        return;
      }
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.WRITE, userDocPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setGateError(
        'Could not check your verification status right now. Please try again.'
      );
    } finally {
      setGateChecking(false);
    }
  };

  const handleGateResendVerification = async () => {
    if (gateChecking || gateResending || isGateResendCooling) return;
    setGateError(null);
    setGateNotice(null);
    setGateResending(true);
    try {
      await sendEmailVerification(firebaseUser);
      setGateResendUntil(Date.now() + 60 * 1000);
      setGateNotice(
        `A fresh verification link has been sent to ${pendingGmailTarget || currentAuthEmail}.`
      );
    } catch (err) {
      setGateError(mapFirebaseAuthError(err, 'register'));
    } finally {
      setGateResending(false);
    }
  };

  // Mode A Step 1: Old user with @dakbox.com Auth email submits Recovery Gmail + Current Password
  const handleGateSendLegacyVerificationLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (gateChecking || gateResending) return;
    setGateError(null);
    setGateNotice(null);

    const validationErr = validateRecoveryGmail(gateGmailInput);
    if (validationErr) {
      setGateError(validationErr);
      return;
    }
    if (!gatePasswordInput) {
      setGateError('Please enter your current DakBox password.');
      return;
    }
    const cleanGmail = normalizeRecoveryGmail(gateGmailInput);
    const dakboxEmailForDoc = (
      userProfile?.dakboxEmail ||
      currentAuthEmail ||
      emailAddress
    )
      .trim()
      .toLowerCase();

    if (!currentAuthEmail) {
      setGateError('Unable to determine your current DakBox Auth email.');
      return;
    }

    setGateResending(true);
    const dirRef = doc(db, 'user_directory', dakboxEmailForDoc);
    let wrotePendingAuth = false;

    try {
      const credential = EmailAuthProvider.credential(
        currentAuthEmail,
        gatePasswordInput
      );
      await reauthenticateWithCredential(firebaseUser, credential);

      const userRef = doc(db, 'users', firebaseUser.uid);
      const [dirSnap, userSnap] = await Promise.all([
        getDoc(dirRef),
        getDoc(userRef),
      ]);

      const batch = writeBatch(db);
      if (dakboxEmailForDoc && dakboxEmailForDoc.endsWith(DAKBOX_DOMAIN)) {
        if (dirSnap.exists()) {
          batch.update(dirRef, { pendingAuthEmail: cleanGmail });
        } else {
          batch.set(dirRef, {
            uid: firebaseUser.uid,
            email: dakboxEmailForDoc,
            displayName: (effectiveDisplayName || dakboxEmailForDoc)
              .trim()
              .slice(0, DISPLAY_NAME_MAX_LENGTH),
            pendingAuthEmail: cleanGmail,
            createdAt: serverTimestamp(),
          });
        }
        wrotePendingAuth = true;
      }

      if (userSnap.exists()) {
        const existingData = userSnap.data() as { dakboxEmail?: string };
        batch.update(userRef, {
          ...(!existingData.dakboxEmail && dakboxEmailForDoc
            ? { dakboxEmail: dakboxEmailForDoc }
            : {}),
          recoveryGmail: cleanGmail,
          recoveryGmailVerified: false,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(userRef, {
          uid: firebaseUser.uid,
          dakboxEmail: dakboxEmailForDoc,
          displayName: (effectiveDisplayName || dakboxEmailForDoc)
            .trim()
            .slice(0, DISPLAY_NAME_MAX_LENGTH),
          recoveryGmail: cleanGmail,
          recoveryGmailVerified: false,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      await verifyBeforeUpdateEmail(firebaseUser, cleanGmail);

      setGatePasswordInput('');
      setGateLegacyLinkSentTo(cleanGmail);
      setGateResendUntil(Date.now() + 60 * 1000);
      setGateNotice(
        `Verification link sent to ${cleanGmail}. Click the link in your Gmail inbox, then click "I Have Verified — Sign In / Continue".`
      );
    } catch (err) {
      if (wrotePendingAuth) {
        await updateDoc(dirRef, { pendingAuthEmail: deleteField() }).catch(
          () => undefined
        );
      }
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setGateError('Incorrect current DakBox password. Please try again.');
      } else if (isPermissionError(err)) {
        try {
          handleFirestoreError(
            err,
            OperationType.WRITE,
            `users/${firebaseUser.uid}`
          );
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      } else {
        setGateError(mapFirebaseAuthError(err, 'register'));
      }
    } finally {
      setGateResending(false);
    }
  };

  // Mode A Step 2: Handle clicking "I Have Verified — Sign In / Continue"
  const handleGateLegacyVerifyContinue = async () => {
    if (gateChecking || gateResending || signingOut) return;
    setGateError(null);
    setGateNotice(null);
    setGateChecking(true);

    try {
      await reload(firebaseUser);
      const refreshed = auth.currentUser;
      const refreshedEmail = (refreshed?.email || '').trim().toLowerCase();

      if (
        !refreshed?.emailVerified ||
        !refreshedEmail ||
        refreshedEmail.endsWith(DAKBOX_DOMAIN)
      ) {
        setGateError(
          `Verification not detected yet for ${gateLegacyLinkSentTo || 'your Recovery Gmail'}. Open the link in your Gmail inbox (or Spam folder), then click "I Have Verified — Sign In / Continue".`
        );
        return;
      }

      const dakboxEmailForDoc = (
        userProfile?.dakboxEmail ||
        emailAddress ||
        ''
      )
        .trim()
        .toLowerCase();

      const batch = writeBatch(db);
      if (dakboxEmailForDoc && dakboxEmailForDoc.endsWith(DAKBOX_DOMAIN)) {
        const dirRef = doc(db, 'user_directory', dakboxEmailForDoc);
        const dirSnap = await getDoc(dirRef);
        if (dirSnap.exists()) {
          batch.update(dirRef, {
            authEmail: refreshedEmail,
            pendingAuthEmail: deleteField(),
          });
        }
      }

      const userRef = doc(db, 'users', firebaseUser.uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        const existingData = userSnap.data() as { dakboxEmail?: string };
        batch.update(userRef, {
          ...(!existingData.dakboxEmail && dakboxEmailForDoc
            ? { dakboxEmail: dakboxEmailForDoc }
            : {}),
          recoveryGmail: refreshedEmail,
          recoveryGmailVerified: true,
          recoveryGmailVerifiedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(userRef, {
          uid: firebaseUser.uid,
          dakboxEmail: dakboxEmailForDoc,
          displayName: (effectiveDisplayName || dakboxEmailForDoc)
            .trim()
            .slice(0, DISPLAY_NAME_MAX_LENGTH),
          recoveryGmail: refreshedEmail,
          recoveryGmailVerified: true,
          recoveryGmailVerifiedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();

      setAuthEmailVerifiedSynced(true);
      setToastMessage('Recovery Gmail verified! Your inbox is unlocked.');
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (
        code === 'auth/user-token-expired' ||
        code === 'auth/invalid-user-token' ||
        code === 'auth/token-expired' ||
        code === 'auth/user-disabled'
      ) {
        const verifiedNotice =
          'Email verified! Please sign in again with your DakBox email and password.';
        setGateNotice(verifiedNotice);
        onSignedOutWithNotice?.(verifiedNotice);
        await signOut(auth).catch(() => undefined);
        return;
      }
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(
            error,
            OperationType.WRITE,
            `users/${firebaseUser.uid}`
          );
        } catch (wrapped) {
          setFatalError(wrapped as Error);
          return;
        }
      }
      setGateError(
        'Could not check your verification status right now. Please try again.'
      );
    } finally {
      setGateChecking(false);
    }
  };

  const folderLabel =
    activeFolder === 'inbox'
      ? 'Inbox'
      : activeFolder === 'starred'
        ? 'Starred'
        : activeFolder === 'vault'
          ? 'Secret Vault 🔐'
          : activeFolder === 'trash'
            ? 'Trash 🗑️'
            : 'Sent';

  if (userProfileLoading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 text-slate-900 dark:text-slate-100">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400">
            <DakBoxLogo size="md" />
          </div>
          <div className="flex items-center justify-center gap-2.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
            <span>Checking account security...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!isRecoveryGmailVerified) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mandatory-verification-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-slate-950/85 backdrop-blur-sm p-4 sm:p-6 overflow-y-auto"
      >
        <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-2xl space-y-6 my-auto">
          <div className="flex items-start gap-3.5 border-b border-slate-100 dark:border-slate-800 pb-5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300">
              <MailCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1
                id="mandatory-verification-title"
                className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100"
              >
                Action Required: Verify Your Recovery Gmail
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {isLegacyDakboxAuthUser ? (
                  gateLegacyLinkSentTo ? (
                    <>
                      Check your Gmail inbox and click the verification link sent to{' '}
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 break-all">
                        {gateLegacyLinkSentTo}
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      Link and verify a Recovery Gmail for{' '}
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {emailAddress}
                      </span>{' '}
                      to protect your account and unlock your DakBox Inbox.
                    </>
                  )
                ) : (
                  <>
                    Please click the verification link Firebase sent to{' '}
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 break-all">
                      {currentAuthEmail || pendingGmailTarget}
                    </span>{' '}
                    to unlock{' '}
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {emailAddress}
                    </span>
                    .
                  </>
                )}
              </p>
            </div>
          </div>

          {gateNotice && !gateError && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="leading-relaxed">{gateNotice}</span>
            </div>
          )}

          {gateError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs text-red-800 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span className="leading-relaxed">{gateError}</span>
            </div>
          )}

          {isLegacyDakboxAuthUser ? (
            gateLegacyLinkSentTo ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300 space-y-1">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    Check your Gmail &amp; Click the Verification Link:
                  </p>
                  <p>1. Open Gmail ({gateLegacyLinkSentTo}) and check Spam/Promotions if needed.</p>
                  <p>2. Click the verification link sent by Firebase.</p>
                  <p>3. Click &quot;I Have Verified — Sign In / Continue&quot; below.</p>
                </div>

                <button
                  type="button"
                  disabled={gateChecking || gateResending || signingOut}
                  onClick={() => void handleGateLegacyVerifyContinue()}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {gateChecking ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <span>I Have Verified — Sign In / Continue</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={gateChecking || gateResending || signingOut}
                  onClick={() => {
                    setGateLegacyLinkSentTo(null);
                    setGateError(null);
                    setGateNotice(null);
                  }}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <span>Change Recovery Gmail or Resend</span>
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleGateSendLegacyVerificationLink}
                className="space-y-4"
                noValidate
              >
                <div>
                  <label
                    htmlFor="mandatory-gate-recovery-gmail"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    Recovery Gmail Address{' '}
                    <span className="text-red-600 dark:text-red-400">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                    <input
                      id="mandatory-gate-recovery-gmail"
                      type="email"
                      required
                      maxLength={RECOVERY_GMAIL_MAX_LENGTH}
                      disabled={gateChecking || gateResending || signingOut}
                      value={gateGmailInput}
                      onChange={(e) => {
                        setGateGmailInput(e.target.value);
                        if (gateError) setGateError(null);
                      }}
                      placeholder="example@gmail.com"
                      className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="mandatory-gate-password"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    Current DakBox Password{' '}
                    <span className="text-red-600 dark:text-red-400">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                    <input
                      id="mandatory-gate-password"
                      type="password"
                      autoComplete="current-password"
                      required
                      disabled={gateChecking || gateResending || signingOut}
                      value={gatePasswordInput}
                      onChange={(e) => {
                        setGatePasswordInput(e.target.value);
                        if (gateError) setGateError(null);
                      }}
                      onKeyDown={gateCapsMonitor.capsLockHandlers.onKeyDown}
                      onKeyUp={gateCapsMonitor.capsLockHandlers.onKeyUp}
                      onBlur={gateCapsMonitor.capsLockHandlers.onBlur}
                      placeholder="Enter your current DakBox password"
                      className="block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                  <CapsLockWarningBadge visible={gateCapsMonitor.capsLockOn} />
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Firebase will verify your password and send a real verification link directly to your Recovery Gmail.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={
                    gateChecking ||
                    gateResending ||
                    signingOut ||
                    isGateResendCooling ||
                    !gateGmailInput.trim() ||
                    !gatePasswordInput
                  }
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {gateResending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Sending verification link...</span>
                    </>
                  ) : isGateResendCooling ? (
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <Clock className="h-4 w-4" />
                      <span>Resend Link ({gateResendCooldownSeconds}s)</span>
                    </span>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      <span>Send Verification Link</span>
                    </>
                  )}
                </button>
              </form>
            )
          ) : (
            <div className="space-y-3">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300 space-y-1">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  How to continue:
                </p>
                <p>1. Open your Gmail inbox (check Spam or Promotions if needed).</p>
                <p>2. Click the verification link sent by Firebase.</p>
                <p>3. Click &quot;I&apos;ve Clicked the Link — Continue&quot; below.</p>
              </div>

              <button
                type="button"
                disabled={gateChecking || gateResending || signingOut}
                onClick={() => void handleGateCheckContinue()}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {gateChecking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Checking verification...</span>
                  </>
                ) : (
                  <>
                    <span>I&apos;ve Clicked the Link — Continue</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={
                  gateChecking ||
                  gateResending ||
                  signingOut ||
                  isGateResendCooling
                }
                onClick={() => void handleGateResendVerification()}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {gateResending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Resending link...</span>
                  </>
                ) : isGateResendCooling ? (
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <Clock className="h-4 w-4" />
                    <span>Resend Verification Link ({gateResendCooldownSeconds}s)</span>
                  </span>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4" />
                    <span>Resend Verification Link</span>
                  </>
                )}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-4 border-t border-slate-100 dark:border-slate-800 pt-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verification is mandatory before accessing your mailbox.
            </p>
            <button
              type="button"
              disabled={gateChecking || gateResending || signingOut}
              onClick={() => void handleSignOut()}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 shadow-2xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {signingOut ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div
        aria-hidden={isScreenLocked}
        className={`dakbox-no-print min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-all duration-200 ${
          isScreenLocked
            ? 'pointer-events-none select-none blur-xl opacity-35 scale-[0.995]'
            : ''
        }`}
      >
      {/* Top Header */}
      <header className="sticky top-0 z-30 w-full border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 sm:gap-4 px-4 sm:px-6 py-3">
          {/* Left: Mobile Menu Button + DakBox Logo */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileSidebarOpen}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => handleSelectFolder('inbox')}
              className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded-lg"
            >
              <DakBoxLogo size="sm" />
              <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                DakBox
              </span>
            </button>
          </div>

          {/* Middle: Search Bar + Quick Command Palette Pill */}
          <div className="hidden md:flex flex-1 items-center gap-2 max-w-xl">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                ref={desktopSearchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search emails..."
                aria-label="Search emails"
                className="block w-full min-h-[42px] rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-slate-50/90 dark:bg-slate-950/80 pl-10 pr-14 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-600/10"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-400 dark:text-slate-500"
                >
                  /
                </kbd>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Open Command Palette (Ctrl+K or Cmd+K)"
              title="Open Command Palette (Ctrl+K / Cmd+K)"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs transition-all hover:border-blue-300 dark:hover:border-blue-500/40 hover:bg-blue-50/70 dark:hover:bg-blue-500/15 hover:text-blue-700 dark:hover:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Zap className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="hidden xl:inline">Commands</span>
              <kbd className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                ⌘K
              </kbd>
            </button>
          </div>

          {/* Right: Split View Toggle, Theme Toggle, Aliases, User Menu, Logout */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDesktopSplitView((prev) => !prev)}
              aria-pressed={desktopSplitView}
              aria-label={
                desktopSplitView
                  ? 'Switch to full-width list view'
                  : 'Switch to 3-pane split view'
              }
              title={
                desktopSplitView
                  ? 'Full-width list view'
                  : '3-pane split view'
              }
              className={`hidden lg:inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium shadow-2xs transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                desktopSplitView
                  ? 'border-blue-200 dark:border-blue-500/40 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {desktopSplitView ? (
                <>
                  <Columns2 className="h-4 w-4" />
                  <span className="hidden xl:inline">Split View</span>
                </>
              ) : (
                <>
                  <LayoutList className="h-4 w-4" />
                  <span className="hidden xl:inline">List View</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleToggleDoNotDisturb()}
              aria-pressed={doNotDisturb}
              aria-label={
                doNotDisturb
                  ? 'Do Not Disturb is active. Click to turn notifications on.'
                  : 'Notifications are on. Click to enable Do Not Disturb.'
              }
              title={
                doNotDisturb
                  ? 'Do Not Disturb 🔕 — Click to turn notifications on'
                  : 'Notifications On — Click to enable Do Not Disturb'
              }
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 xl:px-3 py-2 text-xs font-medium shadow-2xs transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                doNotDisturb
                  ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-500/20'
                  : 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-500/20'
              }`}
            >
              {doNotDisturb ? (
                <>
                  <BellOff className="h-4 w-4 shrink-0" />
                  <span className="hidden xl:inline">Do Not Disturb 🔕</span>
                </>
              ) : (
                <>
                  <Bell className="h-4 w-4 shrink-0" />
                  <span className="hidden xl:inline">Notifications On</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleTogglePrivacyMode}
              aria-pressed={privacyMode}
              aria-label={
                privacyMode
                  ? 'Disable Privacy Mode (Shift + P)'
                  : 'Enable Privacy Mode (Shift + P)'
              }
              title={
                privacyMode
                  ? 'Privacy Mode ON (Shift + P) — Hover rows to peek'
                  : 'Privacy Mode (Shift + P)'
              }
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 xl:px-3 py-2 text-xs font-medium shadow-2xs transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                privacyMode
                  ? 'border-indigo-300 dark:border-indigo-500/40 bg-indigo-50/90 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100/80 dark:hover:bg-indigo-500/25 ring-2 ring-indigo-500/15'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {privacyMode ? (
                <EyeOff className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              ) : (
                <Eye className="h-4 w-4 shrink-0" />
              )}
              <span className="hidden xl:inline">Privacy Mode</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 shadow-2xs transition-all hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 shrink-0"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenAliasesModal}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-violet-200 dark:border-violet-500/30 bg-violet-50/80 dark:bg-violet-500/15 px-3 py-2 text-sm font-medium text-violet-900 dark:text-violet-200 shadow-2xs transition-all hover:bg-violet-100 dark:hover:bg-violet-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">Aliases (🎭)</span>
              <span className="sm:hidden">🎭</span>
              {userAliases.length > 0 && (
                <span className="rounded-md bg-violet-600 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-white">
                  {userAliases.length}
                </span>
              )}
            </button>

            {hasAppLockEnabled && (
              <button
                type="button"
                onClick={triggerScreenLock}
                aria-label="Lock Screen"
                title="Lock Screen 🔒"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 xl:px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs transition-all hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-blue-300 dark:hover:border-blue-500/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
              >
                <Lock className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="hidden xl:inline">Lock Screen 🔒</span>
              </button>
            )}

            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      setSavedAccounts(getSavedAccounts());
                    }
                    return next;
                  });
                }}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-label="Open user account menu"
                title={`Status: ${activeStatusOption.menuLabel}`}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  userMenuOpen
                    ? 'border-blue-300 dark:border-blue-500/50 bg-blue-50/60 dark:bg-blue-500/15 shadow-xs'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="relative shrink-0">
                  <UserAvatar
                    displayName={effectiveDisplayName}
                    email={emailAddress}
                    avatarUrl={effectiveAvatarUrl}
                    avatarColor={effectiveAvatarColor}
                    avatarEmoji={effectiveAvatarEmoji}
                    size="xs"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-white dark:bg-slate-900 text-[10px] leading-none shadow-2xs ring-1 ring-slate-200 dark:ring-slate-700"
                  >
                    {activeStatusOption.emoji}
                  </span>
                </div>
                <div className="hidden sm:flex items-center gap-2 min-w-0">
                  <span className="max-w-[130px] truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {profileLoading ? 'Loading...' : effectiveDisplayName}
                  </span>
                  <span className="hidden xl:inline max-w-[175px] truncate rounded-md border border-slate-200/90 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900 px-2 py-0.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                    {emailAddress}
                  </span>
                </div>
                <ChevronDown
                  className={`h-4 w-4 text-slate-500 dark:text-slate-400 transition-transform ${
                    userMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  aria-label="User account menu"
                  className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-xl z-40 animate-dakbox-slide-up max-h-[85dvh] overflow-y-auto"
                >
                  <div className="border-b border-slate-100 dark:border-slate-800 px-3 py-2.5 flex items-center gap-2.5">
                    <UserAvatar
                      displayName={effectiveDisplayName}
                      email={emailAddress}
                      avatarUrl={effectiveAvatarUrl}
                      avatarColor={effectiveAvatarColor}
                      avatarEmoji={effectiveAvatarEmoji}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {effectiveDisplayName}
                        </p>
                        <span className="shrink-0 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {activeStatusOption.emoji} {activeStatusOption.label}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                        {emailAddress}
                      </p>
                    </div>
                  </div>

                  <div className="border-b border-slate-100 dark:border-slate-800 px-2 py-2 space-y-1">
                    <div className="flex items-center justify-between px-1 pb-0.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Live Availability
                      </span>
                      {savingStatus && (
                        <Loader2 className="h-3 w-3 animate-spin text-blue-600 dark:text-blue-400" />
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-1">
                      {AVAILABILITY_STATUS_OPTIONS.map((option) => {
                        const isSelected =
                          currentAvailabilityStatus === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="menuitemradio"
                            aria-checked={isSelected}
                            disabled={savingStatus}
                            onClick={() =>
                              void handleChangeAvailabilityStatus(option.value)
                            }
                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-60 ${
                              isSelected
                                ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-500/35'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <span aria-hidden="true">{option.emoji}</span>
                              <span>{option.label}</span>
                            </span>
                            {isSelected && (
                              <Check className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="py-1 space-y-0.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setSecurityModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
                    >
                      <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>Profile &amp; Security Center</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        handleOpenAliasesModal();
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
                    >
                      <span className="flex items-center gap-2.5">
                        <span aria-hidden="true" className="text-sm leading-none">
                          🎭
                        </span>
                        <span>Burner Aliases</span>
                      </span>
                      {userAliases.length > 0 && (
                        <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {userAliases.length}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        void handleToggleDoNotDisturb();
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
                    >
                      <span className="flex items-center gap-2.5">
                        {doNotDisturb ? (
                          <BellOff className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        ) : (
                          <Bell className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        <span>
                          {doNotDisturb
                            ? 'Do Not Disturb 🔕'
                            : 'Notifications On'}
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        handleTogglePrivacyMode();
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
                    >
                      <span className="flex items-center gap-2.5">
                        {privacyMode ? (
                          <EyeOff className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        ) : (
                          <Eye className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        )}
                        <span>
                          {privacyMode ? 'Privacy Mode ON 👀' : 'Privacy Mode'}
                        </span>
                      </span>
                      <kbd className="rounded border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                        ⇧P
                      </kbd>
                    </button>

                    {hasAppLockEnabled && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={triggerScreenLock}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
                      >
                        <Lock className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span>Lock Screen 🔒</span>
                      </button>
                    )}
                  </div>

                  {/* Saved Accounts Switcher (No passwords stored) */}
                  <div className="border-t border-slate-100 dark:border-slate-800 px-2 py-2 space-y-1.5">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Saved Accounts
                      </span>
                      <button
                        type="button"
                        disabled={signingOut}
                        onClick={() => void handleSwitchAccount(null)}
                        className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
                      >
                        + Add account
                      </button>
                    </div>
                    {savedAccounts.length > 0 && (
                      <div className="space-y-1 max-h-40 overflow-y-auto">
                        {savedAccounts.map((acc) => {
                          const isCurrent =
                            acc.dakboxEmail === emailAddress.trim().toLowerCase();
                          return (
                            <div
                              key={acc.dakboxEmail}
                              className={`flex items-center gap-1.5 rounded-xl border px-1.5 py-1 transition-colors ${
                                isCurrent
                                  ? 'border-blue-200 dark:border-blue-500/35 bg-blue-50/60 dark:bg-blue-500/10'
                                  : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <button
                                type="button"
                                role="menuitem"
                                disabled={signingOut || isCurrent}
                                onClick={() =>
                                  void handleSwitchAccount(acc.dakboxEmail)
                                }
                                className="flex min-w-0 flex-1 items-center gap-2 px-1 py-1 text-left disabled:cursor-default"
                              >
                                <UserAvatar
                                  displayName={acc.displayName}
                                  email={acc.dakboxEmail}
                                  avatarUrl={acc.avatarUrl}
                                  avatarColor={acc.avatarColor}
                                  avatarEmoji={acc.avatarEmoji}
                                  size="xs"
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {acc.displayName}
                                  </p>
                                  <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    {acc.dakboxEmail}
                                  </p>
                                </div>
                                {isCurrent && (
                                  <span className="shrink-0 rounded bg-blue-100 dark:bg-blue-900/60 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                                    Active
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSavedAccounts(
                                    removeSavedAccount(acc.dakboxEmail)
                                  );
                                }}
                                aria-label={`Remove ${acc.dakboxEmail} from saved accounts`}
                                title="Remove from this device"
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-200/80 dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-slate-100"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="border-t border-slate-100 dark:border-slate-800 pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={signingOut}
                      onClick={() => {
                        setUserMenuOpen(false);
                        void handleSignOut();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-red-700 dark:text-red-400 transition-colors hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-60 whitespace-nowrap"
                    >
                      {signingOut ? (
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                      ) : (
                        <LogOut className="h-4 w-4 shrink-0" />
                      )}
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="hidden sm:inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 shadow-2xs transition-all hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              {signingOut ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* Mobile Search Bar & Quick Command Pill Row */}
        <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-2.5 md:hidden flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              ref={mobileSearchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search emails..."
              aria-label="Search emails"
              className="block w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-9 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label="Open Command Palette"
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span className="font-mono">⌘K</span>
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div
        className={`mx-auto flex w-full max-w-[1440px] flex-1 relative ${
          desktopSplitView ? 'lg:h-[calc(100dvh-67px)] lg:overflow-hidden' : ''
        }`}
      >
        {/* Mobile Sidebar Backdrop */}
        {mobileSidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-[1px] md:hidden animate-dakbox-fade"
            onClick={() => setMobileSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Left Sidebar */}
        <aside
          aria-label="Mailbox folders"
          className={`fixed inset-y-0 left-0 z-50 w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col overflow-y-auto transition-transform duration-200 ease-out md:static md:z-auto md:translate-x-0 md:bg-slate-50/70 dark:md:bg-slate-950/60 ${
            mobileSidebarOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between pb-4 md:hidden">
            <div className="flex items-center gap-2.5">
              <DakBoxLogo size="sm" />
              <span className="font-display text-lg font-bold text-slate-900 dark:text-white">
                DakBox
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMobileSidebarOpen(false);
              setComposeOpen(true);
            }}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/25 transition-all hover:bg-blue-700 hover:-translate-y-0.5 hover:shadow-md hover:shadow-blue-600/25 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Compose</span>
            {hasComposeDraft && (
              <span className="ml-0.5 rounded-md bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                Draft
              </span>
            )}
          </button>

          <nav className="mt-5 space-y-1 flex-1">
            <button
              type="button"
              onClick={() => handleSelectFolder('inbox')}
              className={`w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm transition-all whitespace-nowrap ${
                activeFolder === 'inbox'
                  ? 'bg-blue-50/90 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold shadow-2xs ring-1 ring-blue-600/10 dark:ring-blue-500/25'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white font-medium'
              }`}
            >
              <span className="flex items-center gap-3">
                <Inbox className="h-4 w-4 shrink-0" />
                <span>Inbox</span>
              </span>
              {unreadInboxCount > 0 && (
                <span className="rounded-md bg-blue-600 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-white shadow-2xs">
                  {unreadInboxCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSelectFolder('starred')}
              className={`w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm transition-all whitespace-nowrap ${
                activeFolder === 'starred'
                  ? 'bg-blue-50/90 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold shadow-2xs ring-1 ring-blue-600/10 dark:ring-blue-500/25'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white font-medium'
              }`}
            >
              <span className="flex items-center gap-3">
                <Star className="h-4 w-4 shrink-0" />
                <span>Starred</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectFolder('sent')}
              className={`w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm transition-all whitespace-nowrap ${
                activeFolder === 'sent'
                  ? 'bg-blue-50/90 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold shadow-2xs ring-1 ring-blue-600/10 dark:ring-blue-500/25'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white font-medium'
              }`}
            >
              <span className="flex items-center gap-3">
                <Send className="h-4 w-4 shrink-0" />
                <span>Sent</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectFolder('vault')}
              className={`w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm transition-all whitespace-nowrap ${
                activeFolder === 'vault'
                  ? 'bg-emerald-50/95 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-semibold shadow-2xs ring-1 ring-emerald-600/15 dark:ring-emerald-500/30'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white font-medium'
              }`}
            >
              <span className="flex items-center gap-3">
                {vaultUnlocked ? (
                  <LockOpen className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Lock className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                )}
                <span>Secret Vault 🔐</span>
              </span>
              {vaultUnlocked && vaultEmailCount > 0 && (
                <span className="rounded-md bg-emerald-600 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-white shadow-2xs">
                  {vaultEmailCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSelectFolder('trash')}
              className={`w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm transition-all whitespace-nowrap ${
                activeFolder === 'trash'
                  ? 'bg-rose-50/95 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 font-semibold shadow-2xs ring-1 ring-rose-600/15 dark:ring-rose-500/30'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white font-medium'
              }`}
            >
              <span className="flex items-center gap-3">
                <Trash2 className="h-4 w-4 shrink-0" />
                <span>Trash 🗑️</span>
              </span>
              {trashEmailCount > 0 && (
                <span
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${
                    activeFolder === 'trash'
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-200/90 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {trashEmailCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenAliasesModal}
              className="w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 transition-all hover:bg-violet-50/80 dark:hover:bg-violet-500/15 hover:text-violet-900 dark:hover:text-violet-200 whitespace-nowrap"
            >
              <span className="flex items-center gap-3">
                <span aria-hidden="true" className="text-base leading-none">
                  🎭
                </span>
                <span>Aliases (🎭)</span>
              </span>
              {userAliases.length > 0 && (
                <span className="rounded-md bg-violet-100 dark:bg-violet-500/20 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-violet-800 dark:text-violet-200">
                  {userAliases.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileSidebarOpen(false);
                setContactsModalOpen(true);
              }}
              className="w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 transition-all hover:bg-sky-50/80 dark:hover:bg-sky-500/15 hover:text-sky-900 dark:hover:text-sky-200 whitespace-nowrap cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Users className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <span>Contacts</span>
              </span>
              {contacts.length > 0 && (
                <span className="rounded-md bg-sky-100 dark:bg-sky-500/20 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-sky-800 dark:text-sky-200">
                  {contacts.length}
                </span>
              )}
            </button>
          </nav>

          {/* Compact Account Footer inside Sidebar */}
          <div className="mt-6 border-t border-slate-200/80 dark:border-slate-800 pt-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => setSecurityModalOpen(true)}
                title="Open Profile & Avatar Settings"
                className="flex items-center gap-2.5 min-w-0 text-left rounded-xl p-1 -m-1 transition-colors hover:bg-slate-200/60 dark:hover:bg-slate-800/80"
              >
                <UserAvatar
                  displayName={effectiveDisplayName}
                  email={emailAddress}
                  avatarUrl={effectiveAvatarUrl}
                  avatarColor={effectiveAvatarColor}
                  avatarEmoji={effectiveAvatarEmoji}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {effectiveDisplayName}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                    {emailAddress}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={handleStartEdit}
                aria-label="Edit display name"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>

            {editingName && (
              <form onSubmit={handleSaveName} className="space-y-2.5">
                <input
                  type="text"
                  aria-label="Display Name"
                  maxLength={DISPLAY_NAME_MAX_LENGTH}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="block w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
                {nameError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{nameError}</p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingName}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {savingName ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingName(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    <span>Cancel</span>
                  </button>
                </div>
              </form>
            )}

            <div className="hidden lg:flex items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800/80 pt-2.5 text-[11px] text-slate-400 dark:text-slate-500">
              <span>Shortcuts</span>
              <span className="font-mono">C · / · ⇧P · Esc</span>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <main
          className={`min-w-0 flex-1 p-3 sm:p-6 pb-24 md:pb-6 flex flex-col ${
            desktopSplitView ? 'lg:p-4 lg:h-full lg:overflow-hidden' : ''
          }`}
        >
          {!doNotDisturb &&
            notifPermission === 'default' &&
            !notifBannerDismissed &&
            !emailsLoading && (
              <div
                role="region"
                aria-label="Browser notification permission prompt"
                className="mb-3 shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/75 dark:bg-blue-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 shadow-2xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-500/20 text-blue-600 dark:text-blue-300">
                    <Bell className="h-4 w-4" />
                  </div>
                  <p className="font-medium leading-snug">
                    Enable desktop &amp; mobile alerts to get notified when new emails arrive in the background.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <button
                    type="button"
                    onClick={() => void handleRequestBrowserNotifications()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
                  >
                    Enable Alerts
                  </button>
                  <button
                    type="button"
                    onClick={handleDismissNotifBanner}
                    aria-label="Dismiss notification prompt"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 dark:text-slate-400 transition-colors hover:bg-blue-100/70 dark:hover:bg-blue-500/20 hover:text-slate-700 dark:hover:text-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

          <div
            className={`flex-1 min-h-0 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden flex flex-col ${
              desktopSplitView ? 'lg:flex-row' : ''
            }`}
          >
            {(selectedEmail || desktopSplitView) && (
              <section
                aria-label="Reading pane"
                className={`${
                  selectedEmail
                    ? 'fixed inset-0 z-40 flex flex-col bg-white dark:bg-slate-900 overflow-y-auto md:static md:inset-auto md:z-auto md:flex-1 md:overflow-visible animate-dakbox-fade'
                    : 'hidden lg:flex flex-1 flex-col bg-slate-50/40 dark:bg-slate-950/30'
                } ${
                  desktopSplitView
                    ? 'lg:order-2 lg:min-w-0 lg:h-full lg:overflow-y-auto'
                    : ''
                }`}
              >
                {selectedEmail ? (
                  <>
                    <div className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 sm:px-5 py-2.5 sm:py-3.5 md:bg-slate-50/50 dark:md:bg-slate-900/95">
                      <button
                        type="button"
                        onClick={() => setSelectedEmailId(null)}
                        aria-label={
                          desktopSplitView ? 'Close message' : 'Back to list'
                        }
                        className={`inline-flex min-h-[38px] items-center gap-1.5 sm:gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 shadow-2xs transition-all hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 ${
                          desktopSplitView ? 'lg:px-2.5' : ''
                        }`}
                      >
                        {desktopSplitView ? (
                          <>
                            <ArrowLeft className="h-4 w-4 lg:hidden" />
                            <span className="lg:hidden">Back</span>
                            <X className="hidden lg:block h-4 w-4" />
                            <span className="hidden lg:inline">Close</span>
                          </>
                        ) : (
                          <>
                            <ArrowLeft className="h-4 w-4" />
                            <span>Back</span>
                          </>
                        )}
                      </button>

                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setPrintProofPayload({
                              email: selectedEmail,
                              decryptedBody,
                            })
                          }
                          title="Print or Save Official Digital Proof PDF"
                          aria-label="Print / Save PDF"
                          className="hidden md:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 shadow-2xs transition-all hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Printer className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                          <span>Print / Save PDF 📄</span>
                        </button>
                        {selectedEmail.folder === 'trash' ? (
                          <>
                            <button
                              type="button"
                              disabled={restoringId === selectedEmail.id}
                              onClick={() =>
                                void handleRestoreFromTrash(null, selectedEmail)
                              }
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-500/15 px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium text-emerald-800 dark:text-emerald-300 shadow-2xs transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-500/25 disabled:opacity-60 whitespace-nowrap shrink-0"
                            >
                              {restoringId === selectedEmail.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <RotateCcw className="h-4 w-4" />
                              )}
                              <span>
                                {restoringId === selectedEmail.id
                                  ? 'Restoring...'
                                  : 'Restore'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={deletingId === selectedEmail.id}
                              onClick={() =>
                                void handleDeleteForever(null, selectedEmail.id)
                              }
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50/80 dark:bg-red-500/15 px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium text-red-700 dark:text-red-300 transition-colors hover:bg-red-100 dark:hover:bg-red-500/25 disabled:opacity-60 whitespace-nowrap shrink-0"
                            >
                              {deletingId === selectedEmail.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                              <span>
                                {deletingId === selectedEmail.id
                                  ? 'Deleting...'
                                  : 'Delete Forever'}
                              </span>
                            </button>
                          </>
                        ) : (
                          <>
                            {selectedEmail.senderUid === firebaseUser.uid && (
                              <>
                                <span
                                  title={
                                    selectedEmail.isEncrypted
                                      ? 'Encrypted emails cannot be edited'
                                      : selectedEmail.isRead
                                        ? 'Edit sent email'
                                        : 'Edit locked until recipient reads this email'
                                  }
                                  className="hidden md:inline-flex shrink-0"
                                >
                                  <button
                                    type="button"
                                    disabled={
                                      !selectedEmail.isRead ||
                                      Boolean(selectedEmail.isEncrypted)
                                    }
                                    aria-disabled={
                                      !selectedEmail.isRead ||
                                      Boolean(selectedEmail.isEncrypted)
                                    }
                                    title={
                                      selectedEmail.isEncrypted
                                        ? 'Encrypted emails cannot be edited'
                                        : selectedEmail.isRead
                                          ? 'Edit sent email'
                                          : 'Edit locked until recipient reads this email'
                                    }
                                    onClick={(e) =>
                                      handleStartEditEmail(e, selectedEmail)
                                    }
                                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-sm font-medium shadow-2xs transition-all whitespace-nowrap shrink-0 ${
                                      selectedEmail.isRead &&
                                      !selectedEmail.isEncrypted
                                        ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white'
                                        : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-65'
                                    }`}
                                  >
                                    {selectedEmail.isRead &&
                                    !selectedEmail.isEncrypted ? (
                                      <Pencil className="h-3.5 w-3.5" />
                                    ) : (
                                      <Lock className="h-3.5 w-3.5" />
                                    )}
                                    <span>Edit</span>
                                  </button>
                                </span>

                                <span
                                  title={
                                    selectedEmail.isRead
                                      ? 'Cannot unsend after the recipient has viewed this message (Proof locked).'
                                      : 'Unsend email'
                                  }
                                  className="hidden md:inline-flex shrink-0"
                                >
                                  <button
                                    type="button"
                                    disabled={selectedEmail.isRead}
                                    aria-disabled={selectedEmail.isRead}
                                    title={
                                      selectedEmail.isRead
                                        ? 'Cannot unsend after the recipient has viewed this message (Proof locked).'
                                        : 'Unsend email'
                                    }
                                    onClick={(e) =>
                                      handleRequestUnsend(e, selectedEmail)
                                    }
                                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-sm font-medium shadow-2xs transition-all whitespace-nowrap shrink-0 ${
                                      selectedEmail.isRead
                                        ? 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-65'
                                        : 'border-amber-200 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/25'
                                    }`}
                                  >
                                    {selectedEmail.isRead ? (
                                      <Lock className="h-3.5 w-3.5" />
                                    ) : (
                                      <Undo2 className="h-3.5 w-3.5" />
                                    )}
                                    <span>Unsend</span>
                                  </button>
                                </span>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                const defaultFrom =
                                  selectedEmail.folder === 'inbox' &&
                                  userAliases.includes(
                                    selectedEmail.recipientEmail
                                  )
                                    ? selectedEmail.recipientEmail
                                    : emailAddress;
                                setReplyFromEmail(defaultFrom);
                                handleOpenReply();
                              }}
                              className="hidden md:inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/80 dark:bg-blue-500/15 px-3.5 py-1.5 text-sm font-medium text-blue-700 dark:text-blue-300 shadow-2xs transition-all hover:bg-blue-100 dark:hover:bg-blue-500/25 whitespace-nowrap shrink-0"
                            >
                              <Reply className="h-4 w-4" />
                              <span>Reply</span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => handleToggleStar(e, selectedEmail)}
                              aria-label={
                                selectedEmail.isStarred
                                  ? 'Remove star'
                                  : 'Star email'
                              }
                              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 shadow-2xs transition-all hover:bg-slate-50 dark:hover:bg-slate-700 hover:scale-105 shrink-0"
                            >
                              <Star
                                className={`h-4 w-4 ${
                                  selectedEmail.isStarred
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-slate-400 dark:text-slate-500'
                                }`}
                              />
                            </button>

                            <button
                              type="button"
                              disabled={movingFolderId === selectedEmail.id}
                              onClick={() =>
                                void handleMoveEmailFolder(
                                  selectedEmail,
                                  selectedEmail.folder === 'vault'
                                    ? 'inbox'
                                    : 'vault'
                                )
                              }
                              aria-label={
                                selectedEmail.folder === 'vault'
                                  ? 'Move to Inbox'
                                  : 'Move to Vault'
                              }
                              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium shadow-2xs transition-all disabled:opacity-60 whitespace-nowrap shrink-0 ${
                                selectedEmail.folder === 'vault'
                                  ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white'
                                  : 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
                              }`}
                            >
                              {movingFolderId === selectedEmail.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : selectedEmail.folder === 'vault' ? (
                                <Inbox className="h-3.5 w-3.5" />
                              ) : (
                                <Lock className="h-3.5 w-3.5" />
                              )}
                              <span className="sm:hidden">
                                {selectedEmail.folder === 'vault'
                                  ? 'Inbox'
                                  : 'Vault'}
                              </span>
                              <span className="hidden sm:inline">
                                {selectedEmail.folder === 'vault'
                                  ? 'Move to Inbox'
                                  : 'Move to Vault 🔐'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={deletingId === selectedEmail.id}
                              onClick={() =>
                                void handleMoveToTrash(null, selectedEmail)
                              }
                              className="inline-flex min-h-[38px] items-center gap-1.5 sm:gap-2 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50/70 dark:bg-red-500/15 px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium text-red-700 dark:text-red-300 transition-colors hover:bg-red-100 dark:hover:bg-red-500/25 disabled:opacity-60 whitespace-nowrap shrink-0"
                            >
                              {deletingId === selectedEmail.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                              <span>
                                {deletingId === selectedEmail.id
                                  ? 'Moving...'
                                  : 'Delete'}
                              </span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Secondary Mobile Quick Actions (Reply / Edit / Unsend) */}
                    {selectedEmail.folder !== 'trash' && (
                      <div className="flex md:hidden items-center gap-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2 overflow-x-auto">
                        <button
                          type="button"
                          onClick={() => {
                            const defaultFrom =
                              selectedEmail.folder === 'inbox' &&
                              userAliases.includes(selectedEmail.recipientEmail)
                                ? selectedEmail.recipientEmail
                                : emailAddress;
                            setReplyFromEmail(defaultFrom);
                            handleOpenReply();
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/90 dark:bg-blue-500/15 px-3 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 whitespace-nowrap shrink-0"
                        >
                          <Reply className="h-3.5 w-3.5" />
                          <span>Reply</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setPrintProofPayload({
                              email: selectedEmail,
                              decryptedBody,
                            })
                          }
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Printer className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                          <span>Print / Save PDF 📄</span>
                        </button>

                        {selectedEmail.senderUid === firebaseUser.uid && (
                          <>
                            <span
                              title={
                                selectedEmail.isEncrypted
                                  ? 'Encrypted emails cannot be edited'
                                  : selectedEmail.isRead
                                    ? 'Edit sent email'
                                    : 'Edit locked until recipient reads this email'
                              }
                              className="inline-flex shrink-0"
                            >
                              <button
                                type="button"
                                disabled={
                                  !selectedEmail.isRead ||
                                  Boolean(selectedEmail.isEncrypted)
                                }
                                aria-disabled={
                                  !selectedEmail.isRead ||
                                  Boolean(selectedEmail.isEncrypted)
                                }
                                title={
                                  selectedEmail.isEncrypted
                                    ? 'Encrypted emails cannot be edited'
                                    : selectedEmail.isRead
                                      ? 'Edit sent email'
                                      : 'Edit locked until recipient reads this email'
                                }
                                onClick={(e) =>
                                  handleStartEditEmail(e, selectedEmail)
                                }
                                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                                  selectedEmail.isRead &&
                                  !selectedEmail.isEncrypted
                                    ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                                    : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-65'
                                }`}
                              >
                                {selectedEmail.isRead &&
                                !selectedEmail.isEncrypted ? (
                                  <Pencil className="h-3.5 w-3.5" />
                                ) : (
                                  <Lock className="h-3.5 w-3.5" />
                                )}
                                <span>Edit</span>
                              </button>
                            </span>

                            <span
                              title={
                                selectedEmail.isRead
                                  ? 'Cannot unsend after the recipient has viewed this message (Proof locked).'
                                  : 'Unsend email'
                              }
                              className="inline-flex shrink-0"
                            >
                              <button
                                type="button"
                                disabled={selectedEmail.isRead}
                                aria-disabled={selectedEmail.isRead}
                                title={
                                  selectedEmail.isRead
                                    ? 'Cannot unsend after the recipient has viewed this message (Proof locked).'
                                    : 'Unsend email'
                                }
                                onClick={(e) =>
                                  handleRequestUnsend(e, selectedEmail)
                                }
                                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                                  selectedEmail.isRead
                                    ? 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-65'
                                    : 'border-amber-200 dark:border-amber-500/30 bg-amber-50/90 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                }`}
                              >
                                {selectedEmail.isRead ? (
                                  <Lock className="h-3.5 w-3.5" />
                                ) : (
                                  <Undo2 className="h-3.5 w-3.5" />
                                )}
                                <span>Unsend</span>
                              </button>
                            </span>
                          </>
                        )}
                      </div>
                    )}

                    <article
                      className={`group/reading flex-1 p-4 sm:p-8 space-y-5 sm:space-y-6 ${
                        selectedEmail.vibe === 'urgent'
                          ? 'border-l-4 border-l-red-500 dark:border-l-red-500/80'
                          : ''
                      }`}
                    >
                      {privacyMode && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200/80 dark:border-indigo-500/30 bg-indigo-50/75 dark:bg-indigo-500/10 px-3.5 py-2 text-xs font-medium text-indigo-800 dark:text-indigo-200">
                          <span className="flex items-center gap-2">
                            <EyeOff className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                            <span>
                              Privacy Shield active — hover over this reading pane to unblur.
                            </span>
                          </span>
                        </div>
                      )}

                      {selectedEmail.folder === 'trash' && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200/90 dark:border-rose-500/30 bg-rose-50/80 dark:bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-900 dark:text-rose-200">
                          <span className="flex items-center gap-2">
                            <Trash2 className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                            <span>
                              This message is in Trash
                              {selectedEmail.previousFolder
                                ? ` (from ${
                                    selectedEmail.previousFolder === 'vault'
                                      ? 'Secret Vault 🔐'
                                      : selectedEmail.previousFolder === 'sent'
                                        ? 'Sent'
                                        : 'Inbox'
                                  })`
                                : ''}
                              . Restore it or delete it permanently.
                            </span>
                          </span>
                        </div>
                      )}

                      {selectedEmail.expiresAt ? (
                        <div
                          role="status"
                          aria-live="off"
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/90 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-4 py-2.5 text-sm font-medium text-amber-900 dark:text-amber-200 shadow-2xs"
                        >
                          <span className="flex items-center gap-2">
                            <span aria-hidden="true">⏳</span>
                            <span>
                              This message will self-destruct in{' '}
                              <span className="font-mono font-bold tabular-nums text-amber-950 dark:text-amber-100">
                                {formatCountdown(selectedEmail.expiresAt, nowMs)}
                              </span>
                            </span>
                          </span>
                        </div>
                      ) : selectedEmail.destructDurationSeconds ? (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                          <span aria-hidden="true">⏳</span>
                          <span>
                            Self-destruct timer (
                            {getDestructDurationLabel(
                              selectedEmail.destructDurationSeconds
                            )}
                            ) armed — countdown begins when the recipient opens
                            this message.
                          </span>
                        </div>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-2.5">
                        <h1
                          className={`font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance] ${
                            privacyMode
                              ? 'blur-sm transition duration-200 group-hover/reading:blur-none select-none group-hover/reading:select-auto'
                              : 'transition duration-200'
                          }`}
                        >
                          {selectedEmail.subject || '(No subject)'}
                        </h1>
                        {selectedEmail.vibe === 'urgent' && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/15 px-2.5 py-1 text-xs font-bold tracking-wide text-red-700 dark:text-red-300 animate-pulse whitespace-nowrap">
                            🚨 URGENT
                          </span>
                        )}
                        {selectedEmail.isEncrypted && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300/90 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-200 whitespace-nowrap">
                            🔐 Password-Locked
                          </span>
                        )}
                        {selectedEmail.antiCapture && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-indigo-300/90 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-800 dark:text-indigo-200 whitespace-nowrap">
                            🛡️ Anti-Capture
                          </span>
                        )}
                        {selectedEmail.vibe === 'celebration' && (
                          <div className="inline-flex items-center gap-2 rounded-lg border border-amber-300/90 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-200 whitespace-nowrap">
                            <span>🎉 Celebration</span>
                            <button
                              type="button"
                              onClick={() => launchCelebrationConfetti()}
                              className="rounded-md bg-amber-200/80 dark:bg-amber-500/30 px-2 py-0.5 text-[11px] font-bold text-amber-950 dark:text-amber-100 transition-colors hover:bg-amber-300/80 dark:hover:bg-amber-500/45 cursor-pointer"
                            >
                              Replay 🎉
                            </button>
                          </div>
                        )}
                        {selectedEmail.isEdited && (
                          <button
                            type="button"
                            onClick={() =>
                              setHistoryModalEmailId(selectedEmail.id)
                            }
                            title={
                              selectedEmail.editedAt
                                ? `Edited ${formatFullTimestamp(selectedEmail.editedAt)} — Click to view original message and edit history`
                                : 'Edited by sender — Click to view original message and edit history'
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/90 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300 transition-colors hover:bg-amber-100 dark:hover:bg-amber-500/25 cursor-pointer"
                          >
                            <History className="h-3.5 w-3.5 shrink-0" />
                            <span>Edited • View Original &amp; History</span>
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
                        {(() => {
                          const senderDirEntry = resolveDirectoryEntryForEmail(
                            selectedEmail.senderEmail
                          );
                          const senderDisplay =
                            senderDirEntry?.displayName ||
                            selectedEmail.senderName ||
                            selectedEmail.senderEmail;
                          const isSenderSaved = savedContactEmailSet.has(
                            selectedEmail.senderEmail.trim().toLowerCase()
                          );
                          const recipientClean =
                            selectedEmail.recipientEmail.trim().toLowerCase();
                          const recipientDirEntry =
                            resolveDirectoryEntryForEmail(recipientClean);
                          const recipientDisplay =
                            recipientDirEntry?.displayName ||
                            selectedEmail.recipientName ||
                            selectedEmail.recipientEmail;
                          const isRecipientSaved =
                            savedContactEmailSet.has(recipientClean);
                          return (
                            <div className="flex items-start gap-3.5 min-w-0">
                              <UserHoverCard
                                email={selectedEmail.senderEmail}
                                displayName={senderDisplay}
                                directoryEntry={senderDirEntry}
                                isSystemVerified={isVerifiedSystemMail(
                                  selectedEmail
                                )}
                                isContactSaved={isSenderSaved}
                                disabled={privacyMode}
                                onSendMail={handleOpenComposeWithRecipient}
                                onSaveContact={handleSaveContactFromHover}
                                onOpenContacts={() =>
                                  setContactsModalOpen(true)
                                }
                                onDirectoryFetched={handleDirectoryFetched}
                              >
                                <UserAvatar
                                  displayName={senderDisplay}
                                  email={selectedEmail.senderEmail}
                                  avatarUrl={senderDirEntry?.avatarUrl}
                                  avatarColor={senderDirEntry?.avatarColor}
                                  avatarEmoji={senderDirEntry?.avatarEmoji}
                                  size="md"
                                  className="cursor-pointer"
                                />
                              </UserHoverCard>
                              <div
                                className={`min-w-0 space-y-1 ${
                                  privacyMode
                                    ? 'blur-sm transition duration-200 group-hover/reading:blur-none select-none group-hover/reading:select-auto'
                                    : 'transition duration-200'
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                                  <UserHoverCard
                                    email={selectedEmail.senderEmail}
                                    displayName={senderDisplay}
                                    directoryEntry={senderDirEntry}
                                    isSystemVerified={isVerifiedSystemMail(
                                      selectedEmail
                                    )}
                                    isContactSaved={isSenderSaved}
                                    disabled={privacyMode}
                                    onSendMail={handleOpenComposeWithRecipient}
                                    onSaveContact={handleSaveContactFromHover}
                                    onOpenContacts={() =>
                                      setContactsModalOpen(true)
                                    }
                                    onDirectoryFetched={handleDirectoryFetched}
                                  >
                                    <span className="font-semibold text-slate-900 dark:text-slate-100 hover:underline decoration-slate-300 dark:decoration-slate-600 underline-offset-2 cursor-pointer">
                                      {senderDisplay}
                                    </span>
                                  </UserHoverCard>
                                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                                    &lt;{selectedEmail.senderEmail}&gt;
                                  </span>
                                  {isVerifiedSystemMail(selectedEmail) && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                  <span>Verified DakBox System ✓</span>
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1">
                              <span>To:</span>
                              <UserHoverCard
                                email={selectedEmail.recipientEmail}
                                displayName={recipientDisplay}
                                directoryEntry={recipientDirEntry}
                                isSystemVerified={isReservedDakBoxEmail(
                                  recipientClean
                                )}
                                isContactSaved={isRecipientSaved}
                                disabled={privacyMode}
                                onSendMail={handleOpenComposeWithRecipient}
                                onSaveContact={handleSaveContactFromHover}
                                onOpenContacts={() =>
                                  setContactsModalOpen(true)
                                }
                                onDirectoryFetched={handleDirectoryFetched}
                              >
                                <span className="font-mono text-slate-700 dark:text-slate-300 hover:underline decoration-slate-300 dark:decoration-slate-600 underline-offset-2 cursor-pointer">
                                  {selectedEmail.recipientName
                                    ? `${selectedEmail.recipientName} <${selectedEmail.recipientEmail}>`
                                    : selectedEmail.recipientEmail}
                                </span>
                              </UserHoverCard>
                            </p>
                          </div>
                        </div>
                          );
                        })()}

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <time className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {formatFullTimestamp(selectedEmail.createdAt)}
                          </time>

                          {(selectedEmail.folder === 'sent' ||
                            selectedEmail.previousFolder === 'sent') && (
                            selectedEmail.isRead ? (
                              <span
                                title={
                                  selectedEmail.readAt
                                    ? `Seen on ${formatFullTimestamp(selectedEmail.readAt)}`
                                    : 'Seen by recipient'
                                }
                                className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/15 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap"
                              >
                                <span>Seen ✓✓</span>
                                {selectedEmail.readAt && (
                                  <span className="font-mono text-[11px] font-medium text-blue-600/90 dark:text-blue-300/80">
                                    · {formatFullTimestamp(selectedEmail.readAt)}
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                <span>Delivered ✓</span>
                              </span>
                            )
                          )}

                          {selectedEmail.senderUid === firebaseUser.uid &&
                            !selectedEmail.isRead &&
                            selectedEmail.folder !== 'trash' && (
                              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                <Lock className="h-3 w-3 shrink-0 text-slate-500 dark:text-slate-400" />
                                <span>
                                  Edit locked until recipient reads this email
                                </span>
                              </span>
                            )}
                        </div>
                      </div>

                      {(() => {
                        const isLockedEncrypted =
                          Boolean(selectedEmail.isEncrypted) &&
                          decryptedBody === null;
                        const activeMessageText = selectedEmail.isEncrypted
                          ? decryptedBody
                          : selectedEmail.body;
                        const canCheckExternalLinks =
                          activeMessageText !== null &&
                          (!selectedEmail.antiCapture || antiCaptureRevealed);
                        const viewerWatermarkText = `${
                          userProfile?.dakboxEmail || emailAddress
                        } • ${antiCaptureWatermarkTime}`;

                        return (
                          <>
                            {!isVerifiedSystemMail(selectedEmail) &&
                              canCheckExternalLinks &&
                              containsExternalLinks(activeMessageText) && (
                                <div
                                  role="note"
                                  className="flex items-start gap-2.5 rounded-xl border border-amber-200/90 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200"
                                >
                                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                                  <span>
                                    External links detected — be careful with
                                    external links from unknown senders.
                                  </span>
                                </div>
                              )}

                            {isLockedEncrypted ? (
                              <div className="max-w-2xl rounded-2xl border border-emerald-200 dark:border-emerald-500/35 bg-gradient-to-br from-emerald-50/90 via-white to-slate-50 dark:from-emerald-950/35 dark:via-slate-900 dark:to-slate-950 p-5 sm:p-7 shadow-sm space-y-4">
                                <div className="flex items-start gap-3.5">
                                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                                    <Lock className="h-5 w-5" />
                                  </div>
                                  <div className="min-w-0 space-y-1">
                                    <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                                      Locked Envelope 🔐
                                    </h2>
                                    <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                                      This message was encrypted locally in the
                                      sender&apos;s browser with AES-256-GCM.
                                      Enter the secret password to decrypt and
                                      view it in memory.
                                    </p>
                                  </div>
                                </div>

                                {selectedEmail.passwordHint && (
                                  <div className="rounded-xl border border-amber-200/90 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200">
                                    <span className="font-semibold">
                                      Password Hint:
                                    </span>{' '}
                                    <span>{selectedEmail.passwordHint}</span>
                                  </div>
                                )}

                                <form
                                  onSubmit={handleDecryptSelectedEmail}
                                  className="space-y-3"
                                >
                                  {decryptError && (
                                    <div
                                      role="alert"
                                      className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:text-red-300"
                                    >
                                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                                      <span>{decryptError}</span>
                                    </div>
                                  )}

                                  <div className="flex flex-col sm:flex-row gap-2.5 items-start">
                                    <div className="flex-1 w-full">
                                      <div className="relative">
                                        <input
                                          type={
                                            showUnlockPassword
                                              ? 'text'
                                              : 'password'
                                          }
                                          autoComplete="off"
                                          disabled={decrypting}
                                          value={unlockPasswordInput}
                                          onChange={(e) => {
                                            setUnlockPasswordInput(
                                              e.target.value
                                            );
                                            if (decryptError)
                                              setDecryptError(null);
                                          }}
                                          onKeyDown={
                                            unlockCapsMonitor.capsLockHandlers
                                              .onKeyDown
                                          }
                                          onKeyUp={
                                            unlockCapsMonitor.capsLockHandlers
                                              .onKeyUp
                                          }
                                          onBlur={
                                            unlockCapsMonitor.capsLockHandlers
                                              .onBlur
                                          }
                                          placeholder="Enter secret password to unlock..."
                                          aria-label="Secret password to decrypt email"
                                          className="block w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-3.5 pr-10 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setShowUnlockPassword(
                                              (prev) => !prev
                                            )
                                          }
                                          aria-label={
                                            showUnlockPassword
                                              ? 'Hide password'
                                              : 'Show password'
                                          }
                                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                        >
                                          {showUnlockPassword ? (
                                            <EyeOff className="h-4 w-4" />
                                          ) : (
                                            <Eye className="h-4 w-4" />
                                          )}
                                        </button>
                                      </div>
                                      <CapsLockWarningBadge
                                        visible={unlockCapsMonitor.capsLockOn}
                                      />
                                    </div>

                                    <button
                                      type="submit"
                                      disabled={decrypting}
                                      className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                                    >
                                      {decrypting ? (
                                        <>
                                          <Loader2 className="h-4 w-4 animate-spin" />
                                          <span>Decrypting...</span>
                                        </>
                                      ) : (
                                        <>
                                          <LockOpen className="h-4 w-4" />
                                          <span>Unlock Message</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </form>
                              </div>
                            ) : (
                              <div className="max-w-3xl space-y-3">
                                {selectedEmail.isEncrypted && (
                                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/90 dark:border-emerald-500/30 bg-emerald-50/75 dark:bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                                    <span className="flex items-center gap-2 font-medium">
                                      <LockOpen className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                      <span>
                                        Unlocked in browser memory only — never
                                        saved back to the server.
                                      </span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={handleLockEncryptedEmailAgain}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-200 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-500/20 cursor-pointer"
                                    >
                                      <Lock className="h-3.5 w-3.5" />
                                      <span>Lock Again</span>
                                    </button>
                                  </div>
                                )}

                                {selectedEmail.antiCapture ? (
                                  <div className="space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-indigo-200/90 dark:border-indigo-500/35 bg-indigo-50/80 dark:bg-indigo-500/10 px-3.5 py-2.5">
                                      <span className="flex items-center gap-2 text-xs font-medium text-indigo-900 dark:text-indigo-200">
                                        <Shield className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                                        <span>
                                          Anti-Capture Spotlight Mode active —
                                          copying disabled &amp; viewer watermarked.
                                        </span>
                                      </span>
                                      <button
                                        type="button"
                                        onMouseDown={() =>
                                          setAntiCaptureRevealed(true)
                                        }
                                        onMouseUp={() =>
                                          setAntiCaptureRevealed(false)
                                        }
                                        onMouseLeave={() =>
                                          setAntiCaptureRevealed(false)
                                        }
                                        onTouchStart={(e) => {
                                          e.preventDefault();
                                          setAntiCaptureRevealed(true);
                                        }}
                                        onTouchEnd={() =>
                                          setAntiCaptureRevealed(false)
                                        }
                                        onTouchCancel={() =>
                                          setAntiCaptureRevealed(false)
                                        }
                                        onContextMenu={(e) =>
                                          e.preventDefault()
                                        }
                                        className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-all select-none cursor-pointer ${
                                          antiCaptureRevealed
                                            ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                                            : 'border-indigo-300 dark:border-indigo-500/40 bg-white dark:bg-slate-900 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-500/20'
                                        }`}
                                      >
                                        <Eye className="h-4 w-4 shrink-0" />
                                        <span>
                                          {antiCaptureRevealed
                                            ? 'Revealing... Release to Hide'
                                            : 'Hold to Reveal Message 👁️'}
                                        </span>
                                      </button>
                                    </div>

                                    <div
                                      onContextMenu={(e) => e.preventDefault()}
                                      className="relative overflow-hidden rounded-2xl border border-indigo-200/80 dark:border-indigo-500/30 bg-slate-50/70 dark:bg-slate-950/70 p-4 sm:p-6 select-none"
                                    >
                                      {/* Repeating diagonal viewer identity watermark */}
                                      <div
                                        aria-hidden="true"
                                        className="pointer-events-none select-none absolute -inset-12 z-10 flex flex-wrap items-center justify-center gap-x-10 gap-y-8 -rotate-12 opacity-[0.09] dark:opacity-[0.11]"
                                      >
                                        {Array.from({ length: 16 }).map(
                                          (_, idx) => (
                                            <span
                                              key={idx}
                                              className="font-mono text-[11px] font-bold tracking-wider text-slate-900 dark:text-slate-100 whitespace-nowrap"
                                            >
                                              {viewerWatermarkText}
                                            </span>
                                          )
                                        )}
                                      </div>

                                      <div
                                        className={`relative z-0 text-[15px] leading-7 text-slate-800 dark:text-slate-200 break-words select-none transition duration-150 ${
                                          antiCaptureRevealed
                                            ? 'blur-none'
                                            : 'blur-md'
                                        }`}
                                      >
                                        <SafeMarkdownRenderer
                                          text={activeMessageText || ''}
                                        />
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <div
                                    className={`text-[15px] leading-7 text-slate-800 dark:text-slate-200 break-words ${
                                      privacyMode
                                        ? 'blur-sm transition duration-200 group-hover/reading:blur-none select-none group-hover/reading:select-auto'
                                        : 'transition duration-200'
                                    }`}
                                  >
                                    <SafeMarkdownRenderer
                                      text={activeMessageText || ''}
                                    />
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        );
                      })()}

                      {selectedEmail.voiceNote && (
                        <div
                          className={`max-w-2xl ${
                            privacyMode
                              ? 'blur-sm transition duration-200 group-hover/reading:blur-none'
                              : 'transition duration-200'
                          }`}
                        >
                          <VoiceNotePlayer
                            url={selectedEmail.voiceNote.url}
                            durationSeconds={
                              selectedEmail.voiceNote.durationSeconds
                            }
                          />
                        </div>
                      )}

                      {selectedEmail.attachments &&
                        selectedEmail.attachments.length > 0 && (
                          <div
                            className={
                              privacyMode
                                ? 'blur-sm transition duration-200 group-hover/reading:blur-none'
                                : 'transition duration-200'
                            }
                          >
                            <EmailAttachmentsSection
                              attachments={selectedEmail.attachments}
                              hasProofHash={Boolean(selectedEmail.proofHash)}
                              onImageClick={(img) => setLightboxImage(img)}
                            />
                          </div>
                        )}

                      {/* Emoji Reactions Bar & Active Reaction Pills */}
                      {selectedEmail.folder !== 'trash' && (
                        <div className="max-w-3xl space-y-3 pt-1">
                          {(() => {
                            const entries = Object.entries(
                              selectedEmail.reactions ?? {}
                            ).filter(([, uids]) => uids.length > 0);
                            if (entries.length === 0) return null;
                            return (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {entries.map(([emoji, uids]) => {
                                  const reactedByMe = uids.includes(
                                    firebaseUser.uid
                                  );
                                  return (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={(e) =>
                                        handleToggleReaction(
                                          e,
                                          selectedEmail,
                                          emoji
                                        )
                                      }
                                      title={
                                        reactedByMe
                                          ? 'Click to remove your reaction'
                                          : 'Click to react'
                                      }
                                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all hover:scale-105 ${
                                        reactedByMe
                                          ? 'border-blue-300 dark:border-blue-500/50 bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 shadow-2xs'
                                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                      }`}
                                    >
                                      <span className="text-sm leading-none">
                                        {emoji}
                                      </span>
                                      <span className="font-mono tabular-nums">
                                        {uids.length}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })()}

                          <div className="relative inline-flex flex-wrap items-center gap-1 rounded-full border border-slate-200/90 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 px-2 py-1 shadow-2xs">
                            {QUICK_REACTIONS.map((emoji) => {
                              const uids =
                                selectedEmail.reactions?.[emoji] ?? [];
                              const reactedByMe = uids.includes(
                                firebaseUser.uid
                              );
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={(e) =>
                                    handleToggleReaction(
                                      e,
                                      selectedEmail,
                                      emoji
                                    )
                                  }
                                  aria-label={`React with ${emoji}`}
                                  aria-pressed={reactedByMe}
                                  className={`flex h-8 w-8 items-center justify-center rounded-full text-base transition-all hover:scale-115 ${
                                    reactedByMe
                                      ? 'bg-blue-100 dark:bg-blue-500/25 ring-1 ring-blue-300 dark:ring-blue-500/50'
                                      : 'hover:bg-white dark:hover:bg-slate-700'
                                  }`}
                                >
                                  {emoji}
                                </button>
                              );
                            })}

                            <span
                              aria-hidden="true"
                              className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-slate-700"
                            />

                            <button
                              ref={reactionAddBtnRef}
                              type="button"
                              onClick={() =>
                                setShowReactionEmojiPicker((prev) => !prev)
                              }
                              aria-label="Choose custom emoji reaction"
                              aria-expanded={showReactionEmojiPicker}
                              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                                showReactionEmojiPicker
                                  ? 'bg-blue-100 dark:bg-blue-500/25 text-blue-700 dark:text-blue-300'
                                  : 'text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-slate-100'
                              }`}
                            >
                              <SmilePlus className="h-4 w-4" />
                            </button>

                            {showReactionEmojiPicker && (
                              <div
                                ref={reactionPickerRef}
                                className="absolute bottom-11 left-0 z-30 w-[min(320px,calc(100vw-2rem))] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden animate-dakbox-slide-up"
                              >
                                <EmojiPicker
                                  theme={isDark ? Theme.DARK : Theme.LIGHT}
                                  onEmojiClick={(emojiData) => {
                                    void handleToggleReaction(
                                      null,
                                      selectedEmail,
                                      emojiData.emoji
                                    );
                                  }}
                                  width="100%"
                                  height={280}
                                  lazyLoadEmojis
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Quoted text from parent message if this email is a reply */}
                      {selectedEmail.quotedText && (
                        <div className="max-w-3xl pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              setShowDetailQuotedText((prev) => !prev)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white"
                          >
                            {showDetailQuotedText ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {showDetailQuotedText
                                ? 'Hide quoted message'
                                : 'Show quoted message'}
                            </span>
                          </button>

                          {showDetailQuotedText && (
                            <blockquote
                              className={`mt-3 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-950/60 p-4 text-xs leading-relaxed text-slate-600 dark:text-slate-400 whitespace-pre-wrap break-words ${
                                privacyMode
                                  ? 'blur-sm transition duration-200 group-hover/reading:blur-none select-none group-hover/reading:select-auto'
                                  : 'transition duration-200'
                              }`}
                            >
                              {selectedEmail.quotedText}
                            </blockquote>
                          )}
                        </div>
                      )}

                      {remoteTypingIndicator && (
                        <div
                          role="status"
                          aria-live="polite"
                          className="max-w-3xl animate-dakbox-slide-up"
                        >
                          <div className="inline-flex items-center gap-2.5 rounded-full border border-blue-200/90 dark:border-blue-500/35 bg-blue-50/90 dark:bg-blue-950/40 px-3.5 py-1.5 text-xs font-medium text-blue-800 dark:text-blue-200 shadow-2xs">
                            <span aria-hidden="true">✍️</span>
                            <span>
                              {remoteTypingIndicator.typingName} is typing a
                              reply...
                            </span>
                            <span
                              aria-hidden="true"
                              className="inline-flex items-center gap-1"
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-bounce [animation-delay:-0.2s]" />
                              <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-bounce [animation-delay:-0.1s]" />
                              <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-bounce" />
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Bottom Reply Trigger or Inline Reply Composer */}
                      {selectedEmail.folder !== 'trash' && (
                        <div
                          ref={replySectionRef}
                          className="max-w-3xl pt-4 border-t border-slate-100 dark:border-slate-800"
                        >
                          {!replyOpen ? (
                            <button
                              type="button"
                              onClick={() => {
                                const defaultFrom =
                                  selectedEmail.folder === 'inbox' &&
                                  userAliases.includes(
                                    selectedEmail.recipientEmail
                                  )
                                    ? selectedEmail.recipientEmail
                                    : emailAddress;
                                setReplyFromEmail(defaultFrom);
                                handleOpenReply();
                              }}
                              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 shadow-2xs transition-all hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600"
                            >
                              <Reply className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                              <span>Reply</span>
                            </button>
                          ) : (
                            (() => {
                              const meta = getReplyMeta(selectedEmail);
                              const activeReplyFrom =
                                replyFromEmail &&
                                (replyFromEmail === emailAddress ||
                                  userAliases.includes(replyFromEmail))
                                  ? replyFromEmail
                                  : emailAddress;
                              return (
                                <form
                                  onSubmit={handleSendReply}
                                  className="relative rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/60 p-4 sm:p-5 shadow-xs space-y-4"
                                  noValidate
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-3">
                                    <div className="min-w-0 space-y-1">
                                      <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                                        <Reply className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                        <span>Replying to</span>
                                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                                          {meta.replyToEmail}
                                        </span>
                                      </div>
                                      {userAliases.length > 0 && (
                                        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                                          <span>From:</span>
                                          <select
                                            aria-label="Reply from address"
                                            disabled={replySending}
                                            value={activeReplyFrom}
                                            onChange={(e) =>
                                              setReplyFromEmail(e.target.value)
                                            }
                                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 font-mono text-xs text-slate-800 dark:text-slate-200 focus:border-blue-600 focus:outline-none"
                                          >
                                            <option value={emailAddress}>
                                              {emailAddress}
                                            </option>
                                            {userAliases.map((alias) => (
                                              <option key={alias} value={alias}>
                                                🎭 {alias}
                                              </option>
                                            ))}
                                          </select>
                                        </div>
                                      )}
                                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                        Subject:{' '}
                                        <span className="font-medium text-slate-700 dark:text-slate-300">
                                          {meta.replySubject}
                                        </span>
                                      </p>
                                    </div>

                                    <button
                                      type="button"
                                      disabled={replySending}
                                      onClick={() => {
                                        setReplyOpen(false);
                                        setReplyFromEmail('');
                                        setReplyDestructDurationSeconds(null);
                                        setReplyVibe('normal');
                                        clearReplyAttachments();
                                        clearReplyVoiceNote();
                                        setReplyVoiceUploadProgress(null);
                                        setReplyError(null);
                                        setShowReplyEmojiPicker(false);
                                      }}
                                      aria-label="Close reply box"
                                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50"
                                    >
                                      <X className="h-4 w-4" />
                                    </button>
                                  </div>

                                  {replyError && (
                                    <div
                                      role="alert"
                                      className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300"
                                    >
                                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                                      <span>{replyError}</span>
                                    </div>
                                  )}

                                  <div>
                                    <MarkdownToolbar
                                      compact
                                      disabled={replySending}
                                      onFormat={handleApplyReplyMarkdown}
                                    />
                                    <textarea
                                      ref={replyTextareaRef}
                                      rows={5}
                                      maxLength={10000}
                                      disabled={replySending}
                                      value={replyBody}
                                      onChange={(e) => {
                                        setReplyBody(e.target.value);
                                        syncReplyCursorPosition();
                                        if (replyError) setReplyError(null);
                                      }}
                                      onClick={syncReplyCursorPosition}
                                      onKeyUp={syncReplyCursorPosition}
                                      onSelect={syncReplyCursorPosition}
                                      onBlur={syncReplyCursorPosition}
                                      placeholder={`Write your reply to ${meta.replyToName}... Supports **bold**, *italic*, \`code\`, - lists, and > quotes.`}
                                      className="block w-full resize-y min-h-[130px] rounded-b-xl rounded-t-none border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-3 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                                    />
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                                      Vibe / Effect:
                                    </span>
                                    <div
                                      role="radiogroup"
                                      aria-label="Reply Vibe / Effect"
                                      className="inline-flex flex-wrap items-center gap-1.5"
                                    >
                                      {EMAIL_VIBE_OPTIONS.map((option) => {
                                        const active =
                                          replyVibe === option.value;
                                        const activeClasses =
                                          option.value === 'celebration'
                                            ? 'border-amber-300 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200'
                                            : option.value === 'urgent'
                                              ? 'border-red-300 dark:border-red-500/50 bg-red-50 dark:bg-red-500/15 text-red-800 dark:text-red-200'
                                              : 'border-blue-300 dark:border-blue-500/50 bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-blue-200';
                                        return (
                                          <button
                                            key={option.value}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            disabled={replySending}
                                            onClick={() =>
                                              setReplyVibe(option.value)
                                            }
                                            className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                                              active
                                                ? activeClasses
                                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                            } disabled:opacity-50`}
                                          >
                                            {option.label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <AttachmentChipsList
                                    items={replyAttachments}
                                    disabled={replySending}
                                    onRemove={handleRemoveReplyAttachment}
                                  />

                                  <VoiceNoteComposerPanel
                                    status={replyVoiceRecorder.status}
                                    elapsedSeconds={
                                      replyVoiceRecorder.elapsedSeconds
                                    }
                                    recordedNote={
                                      replyVoiceRecorder.recordedNote
                                    }
                                    recorderError={
                                      replyVoiceRecorder.recorderError
                                    }
                                    uploadProgress={replyVoiceUploadProgress}
                                    disabled={replySending}
                                    onStop={replyVoiceRecorder.stopRecording}
                                    onCancel={
                                      replyVoiceRecorder.cancelRecording
                                    }
                                    onDismissError={
                                      replyVoiceRecorder.dismissRecorderError
                                    }
                                  />

                                  {/* Collapsed Quoted Previous Message Preview */}
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setShowReplyQuotedPreview(
                                          (prev) => !prev
                                        )
                                      }
                                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                                    >
                                      {showReplyQuotedPreview ? (
                                        <ChevronUp className="h-3.5 w-3.5" />
                                      ) : (
                                        <ChevronDown className="h-3.5 w-3.5" />
                                      )}
                                      <span>
                                        {showReplyQuotedPreview
                                          ? 'Hide quoted previous message'
                                          : 'Show quoted previous message'}
                                      </span>
                                    </button>

                                    {showReplyQuotedPreview && (
                                      <blockquote className="mt-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 p-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400 whitespace-pre-wrap break-words">
                                        {meta.quotedText}
                                      </blockquote>
                                    )}
                                  </div>

                                  {showReplyEmojiPicker && (
                                    <div
                                      ref={replyPickerRef}
                                      className="absolute bottom-[68px] inset-x-2 sm:inset-x-auto sm:left-4 z-30 sm:w-[330px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden animate-dakbox-slide-up"
                                    >
                                      <EmojiPicker
                                        theme={isDark ? Theme.DARK : Theme.LIGHT}
                                        onEmojiClick={handleReplyEmojiClick}
                                        width="100%"
                                        height={280}
                                        lazyLoadEmojis
                                      />
                                    </div>
                                  )}

                                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        ref={replyEmojiBtnRef}
                                        type="button"
                                        disabled={replySending}
                                        onClick={() =>
                                          setShowReplyEmojiPicker(
                                            (prev) => !prev
                                          )
                                        }
                                        aria-label="Toggle emoji picker for reply"
                                        aria-expanded={showReplyEmojiPicker}
                                        className={`min-h-[38px] inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                                          showReplyEmojiPicker
                                            ? 'border-blue-200 dark:border-blue-500/40 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                                        } disabled:opacity-50`}
                                      >
                                        <Smile className="h-4 w-4 text-orange-500" />
                                        <span>Emoji</span>
                                      </button>

                                      <AttachFileButton
                                        currentCount={replyAttachments.length}
                                        disabled={replySending}
                                        compact
                                        onFilesSelected={
                                          handleReplyFilesSelected
                                        }
                                      />

                                      <VoiceNoteTriggerButton
                                        status={replyVoiceRecorder.status}
                                        elapsedSeconds={
                                          replyVoiceRecorder.elapsedSeconds
                                        }
                                        disabled={replySending}
                                        compact
                                        onStart={
                                          replyVoiceRecorder.startRecording
                                        }
                                        onStop={
                                          replyVoiceRecorder.stopRecording
                                        }
                                      />

                                      <div
                                        className={`relative inline-flex min-h-[38px] items-center rounded-xl border transition-colors ${
                                          replyDestructDurationSeconds !== null
                                            ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50/90 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200'
                                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                                        }`}
                                      >
                                        <Hourglass
                                          className={`pointer-events-none ml-2.5 h-3.5 w-3.5 shrink-0 ${
                                            replyDestructDurationSeconds !==
                                            null
                                              ? 'text-amber-600 dark:text-amber-400'
                                              : 'text-slate-400 dark:text-slate-500'
                                          }`}
                                        />
                                        <select
                                          aria-label="Self-destruct timer for reply"
                                          disabled={replySending}
                                          value={
                                            replyDestructDurationSeconds ===
                                            null
                                              ? ''
                                              : String(
                                                  replyDestructDurationSeconds
                                                )
                                          }
                                          onChange={(e) => {
                                            const raw = e.target.value;
                                            setReplyDestructDurationSeconds(
                                              raw
                                                ? (Number(
                                                    raw
                                                  ) as DestructDurationSeconds)
                                                : null
                                            );
                                          }}
                                          className="min-h-[36px] appearance-none bg-transparent pl-1.5 pr-7 py-1 text-xs font-medium focus:outline-none disabled:opacity-50 cursor-pointer dark:text-slate-100"
                                        >
                                          {DESTRUCT_TIMER_OPTIONS.map(
                                            (option) => (
                                              <option
                                                key={option.label}
                                                value={
                                                  option.value === null
                                                    ? ''
                                                    : String(option.value)
                                                }
                                              >
                                                {option.label}
                                              </option>
                                            )
                                          )}
                                        </select>
                                        <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 opacity-60" />
                                      </div>

                                      <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                                        {replyBody.length.toLocaleString()} /
                                        10,000
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={replySending}
                                        onClick={() => {
                                          setReplyOpen(false);
                                          setReplyDestructDurationSeconds(null);
                                          setReplyVibe('normal');
                                          clearReplyAttachments();
                                          clearReplyVoiceNote();
                                          setReplyVoiceUploadProgress(null);
                                          setReplyError(null);
                                          setShowReplyEmojiPicker(false);
                                        }}
                                        className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="submit"
                                        disabled={
                                          replySending ||
                                          isReplyUploadingAttachments ||
                                          replyVoiceRecorder.status ===
                                            'recording'
                                        }
                                        className="min-h-[38px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70 whitespace-nowrap"
                                      >
                                        {replySending ? (
                                          <>
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            <span>Sending reply...</span>
                                          </>
                                        ) : isReplyUploadingAttachments ? (
                                          <>
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            <span>Uploading...</span>
                                          </>
                                        ) : (
                                          <>
                                            <Send className="h-3.5 w-3.5" />
                                            <span>Send Reply</span>
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                </form>
                              );
                            })()
                          )}
                        </div>
                      )}

                      {(selectedEmail.proofHash || selectedEmail.isEdited) && (
                        <div className="max-w-3xl pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                          {selectedEmail.proofHash && (
                            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200/90 dark:border-emerald-500/30 bg-emerald-50/75 dark:bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-900 dark:text-emerald-200">
                              <span aria-hidden="true">🛡️</span>
                              <span>Verified Proof ID:</span>
                              <code className="font-mono font-semibold tracking-tight text-emerald-950 dark:text-emerald-100">
                                {selectedEmail.proofHash}
                              </code>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyProofId(
                                    selectedEmail.proofHash!
                                  )
                                }
                                title="Copy Proof ID"
                                aria-label="Copy Proof ID"
                                className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded-md text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200/60 dark:hover:bg-emerald-500/20 transition-colors"
                              >
                                {copiedProofId === selectedEmail.proofHash ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          )}

                          {selectedEmail.isEdited && (
                            <button
                              type="button"
                              onClick={() =>
                                setHistoryModalEmailId(selectedEmail.id)
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200/90 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 transition-colors hover:bg-amber-100 dark:hover:bg-amber-500/25 cursor-pointer"
                            >
                              <History className="h-3.5 w-3.5 shrink-0" />
                              <span>Edited • View Original &amp; History</span>
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  </>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 shadow-2xs">
                      <Mail className="h-6 w-6" />
                    </div>
                    <h2 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Select an email to read
                    </h2>
                    <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      Choose a conversation from {folderLabel} to preview it here, or press{' '}
                      <kbd className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        C
                      </kbd>{' '}
                      to compose a new message.
                    </p>
                  </div>
                )}
              </section>
            )}
            {/* Email List Pane */}
            {(!selectedEmail || desktopSplitView) && (
              <section
                aria-label={`${folderLabel} message list`}
                className={`${
                  selectedEmail && desktopSplitView
                    ? 'hidden lg:flex'
                    : 'flex'
                } flex-1 flex-col min-w-0 ${
                  desktopSplitView
                    ? 'lg:order-1 lg:flex-none lg:w-[390px] xl:w-[430px] lg:border-r lg:border-slate-200/80 dark:lg:border-slate-800 lg:h-full lg:overflow-y-auto'
                    : ''
                }`}
              >
                <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/95 backdrop-blur-sm px-4 sm:px-5 py-3.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <h1 className="font-display text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                      {folderLabel}
                    </h1>
                    <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {visibleEmails.length}{' '}
                      {visibleEmails.length === 1 ? 'message' : 'messages'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {activeFolder === 'vault' && vaultUnlocked && (
                      <button
                        type="button"
                        onClick={handleLockVault}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>Lock Vault</span>
                      </button>
                    )}

                    {activeFolder === 'trash' && trashEmailCount > 0 && (
                      <button
                        type="button"
                        disabled={emptyingTrash}
                        onClick={() => setConfirmEmptyTrashOpen(true)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 px-3 py-1 text-xs font-semibold text-red-700 dark:text-red-300 transition-colors hover:bg-red-100 dark:hover:bg-red-500/25 disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Empty Trash</span>
                      </button>
                    )}
                  </div>
                </div>

                {emailsLoading ? (
                  <div
                    className="divide-y divide-slate-200/80 dark:divide-slate-800"
                    aria-busy="true"
                    aria-label="Loading emails"
                  >
                    {[0, 1, 2, 3, 4, 5].map((row) => (
                      <div
                        key={row}
                        className="flex items-center gap-3.5 px-4 sm:px-5 py-4"
                      >
                        <div className="dakbox-shimmer h-5 w-5 rounded bg-slate-200/80 dark:bg-slate-800 shrink-0" />
                        <div className="dakbox-shimmer h-9 w-9 rounded-full bg-slate-200/80 dark:bg-slate-800 shrink-0" />
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <div className="dakbox-shimmer h-3.5 w-28 rounded bg-slate-200/90 dark:bg-slate-800" />
                            <div className="dakbox-shimmer h-3 w-12 rounded bg-slate-200/70 dark:bg-slate-800/80 shrink-0" />
                          </div>
                          <div className="dakbox-shimmer h-3.5 w-4/5 rounded bg-slate-200/70 dark:bg-slate-800/75" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : emailsError ? (
                  <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
                    <p className="text-sm font-medium text-red-700 dark:text-red-400">
                      {emailsError}
                    </p>
                  </div>
                ) : visibleEmails.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
                    <EmptyStateIllustration
                      variant={searchQuery ? 'search' : activeFolder}
                    />

                    <h2 className="mt-3 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {searchQuery
                        ? 'No matching emails'
                        : activeFolder === 'inbox'
                          ? 'Inbox Zero! ✨'
                          : activeFolder === 'starred'
                            ? 'No starred emails'
                            : activeFolder === 'vault'
                              ? 'Your Secret Vault is empty'
                              : activeFolder === 'trash'
                                ? 'Trash is empty'
                                : 'No sent emails yet'}
                    </h2>

                    <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {searchQuery
                        ? `No messages in ${folderLabel} matched "${searchQuery}".`
                        : activeFolder === 'inbox'
                          ? 'Messages sent to your @dakbox.com address will appear here.'
                          : activeFolder === 'starred'
                            ? 'Star important conversations to find them quickly here.'
                            : activeFolder === 'vault'
                              ? 'Open any email and click "Move to Vault 🔐" to hide sensitive messages behind your 4-digit PIN.'
                              : activeFolder === 'trash'
                                ? 'Deleted emails appear here until you restore them or remove them permanently.'
                                : 'Messages you send to other DakBox users will appear in Sent.'}
                    </p>

                    <div className="mt-6">
                      {searchQuery ? (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 shadow-2xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
                        >
                          Clear search
                        </button>
                      ) : activeFolder !== 'trash' ? (
                        <button
                          type="button"
                          onClick={() => setComposeOpen(true)}
                          className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700"
                        >
                          <Plus className="h-4 w-4" />
                          <span>Compose Message</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <ul
                    role="list"
                    className="divide-y divide-slate-200/75 dark:divide-slate-800"
                  >
                    {visibleEmails.map((emailItem) => {
                      const isSentCopy =
                        emailItem.folder === 'sent' ||
                        (emailItem.folder === 'trash' &&
                          emailItem.previousFolder === 'sent');
                      const isUnread = !isSentCopy && !emailItem.isRead;
                      const isSelected = selectedEmail?.id === emailItem.id;
                      const rowPartyEmail = isSentCopy
                        ? emailItem.recipientEmail
                        : emailItem.senderEmail;
                      const rowDirEntry =
                        resolveDirectoryEntryForEmail(rowPartyEmail);
                      const avatarName = isSentCopy
                        ? rowDirEntry?.displayName ||
                          emailItem.recipientName ||
                          emailItem.recipientEmail
                        : rowDirEntry?.displayName ||
                          emailItem.senderName ||
                          emailItem.senderEmail;
                      const avatarSeed = rowPartyEmail || avatarName;
                      const primaryParty = isSentCopy
                        ? `To: ${rowDirEntry?.displayName || emailItem.recipientName || emailItem.recipientEmail}`
                        : rowDirEntry?.displayName ||
                          emailItem.senderName ||
                          emailItem.senderEmail;
                      const rowReactions = Object.entries(
                        emailItem.reactions ?? {}
                      ).filter(([, uids]) => uids.length > 0);
                      const canManageSent =
                        emailItem.senderUid === firebaseUser.uid &&
                        emailItem.folder === 'sent';

                      return (
                        <li key={emailItem.id}>
                          <SwipeableEmailRow
                            canSwipeRead={!isSentCopy}
                            canSwipeTrash={emailItem.folder !== 'trash'}
                            isRead={Boolean(emailItem.isRead)}
                            onSwipeRight={() =>
                              void handleToggleRead(null, emailItem)
                            }
                            onSwipeLeft={() =>
                              void handleMoveToTrash(null, emailItem)
                            }
                          >
                            <div
                              role="button"
                              tabIndex={0}
                            onClick={() => handleOpenEmail(emailItem)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleOpenEmail(emailItem);
                              }
                            }}
                            className={`group group/row flex items-start sm:items-center gap-3 px-4 sm:px-5 py-3.5 cursor-pointer transition-all duration-150 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-600 ${
                              emailItem.vibe === 'urgent'
                                ? 'border-l-4 border-l-red-500 dark:border-l-red-500'
                                : ''
                            } ${
                              isSelected
                                ? 'bg-blue-50/80 dark:bg-blue-500/15 ring-1 ring-inset ring-blue-500/20 dark:ring-blue-400/25'
                                : emailItem.vibe === 'urgent'
                                  ? 'bg-red-50/35 dark:bg-red-950/20 hover:bg-red-50/65 dark:hover:bg-red-950/35'
                                  : isUnread
                                    ? 'bg-white dark:bg-slate-900 hover:bg-blue-50/40 dark:hover:bg-slate-800/70'
                                    : 'bg-slate-50/45 dark:bg-slate-950/40 hover:bg-blue-50/40 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => handleToggleStar(e, emailItem)}
                              aria-label={
                                emailItem.isStarred
                                  ? 'Remove star'
                                  : 'Star email'
                              }
                              className="mt-0.5 sm:mt-0 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-all hover:bg-slate-200/60 dark:hover:bg-slate-700 hover:scale-105"
                            >
                              <Star
                                className={`h-4 w-4 ${
                                  emailItem.isStarred
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-slate-300 dark:text-slate-600 group-hover:text-slate-400 dark:group-hover:text-slate-400'
                                }`}
                              />
                            </button>

                            <UserHoverCard
                              email={avatarSeed}
                              displayName={avatarName}
                              directoryEntry={rowDirEntry}
                              isSystemVerified={isVerifiedSystemMail(emailItem)}
                              isContactSaved={savedContactEmailSet.has(
                                avatarSeed.trim().toLowerCase()
                              )}
                              disabled={privacyMode}
                              onSendMail={handleOpenComposeWithRecipient}
                              onSaveContact={handleSaveContactFromHover}
                              onOpenContacts={() => setContactsModalOpen(true)}
                              onDirectoryFetched={handleDirectoryFetched}
                            >
                              <UserAvatar
                                displayName={avatarName}
                                email={avatarSeed}
                                avatarUrl={rowDirEntry?.avatarUrl}
                                avatarColor={rowDirEntry?.avatarColor}
                                avatarEmoji={rowDirEntry?.avatarEmoji}
                                size="sm"
                                className="transition-transform duration-150 group-hover:scale-105"
                              />
                            </UserHoverCard>

                            <div
                              className={`min-w-0 flex-1 ${
                                desktopSplitView
                                  ? 'flex flex-col gap-1 lg:block lg:space-y-1'
                                  : 'grid grid-cols-1 md:grid-cols-12 md:items-center gap-1.5 md:gap-4'
                              }`}
                            >
                              <div
                                className={
                                  desktopSplitView
                                    ? 'flex items-center justify-between gap-2 min-w-0'
                                    : 'md:col-span-3 min-w-0 flex items-center gap-2'
                                }
                              >
                                <div className="min-w-0 flex items-center gap-2">
                                  {isUnread && (
                                    <span
                                      aria-hidden="true"
                                      className="h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400 shrink-0"
                                    />
                                  )}
                                  <UserHoverCard
                                    email={avatarSeed}
                                    displayName={avatarName}
                                    directoryEntry={rowDirEntry}
                                    isSystemVerified={isVerifiedSystemMail(
                                      emailItem
                                    )}
                                    isContactSaved={savedContactEmailSet.has(
                                      avatarSeed.trim().toLowerCase()
                                    )}
                                    disabled={privacyMode}
                                    onSendMail={handleOpenComposeWithRecipient}
                                    onSaveContact={handleSaveContactFromHover}
                                    onOpenContacts={() =>
                                      setContactsModalOpen(true)
                                    }
                                    onDirectoryFetched={handleDirectoryFetched}
                                  >
                                    <p
                                      className={`truncate text-sm hover:underline decoration-slate-300 dark:decoration-slate-600 underline-offset-2 ${
                                        isUnread
                                          ? 'font-semibold text-slate-900 dark:text-white'
                                          : 'font-medium text-slate-700 dark:text-slate-300'
                                      } ${
                                        privacyMode
                                          ? 'blur-sm transition duration-200 group-hover/row:blur-none group-focus-visible/row:blur-none select-none group-hover/row:select-auto'
                                          : 'transition duration-200'
                                      }`}
                                    >
                                      {primaryParty}
                                    </p>
                                  </UserHoverCard>
                                </div>

                                {desktopSplitView && (
                                  <span
                                    className={`hidden lg:inline font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0 ${
                                      isUnread
                                        ? 'font-semibold text-blue-700 dark:text-blue-400'
                                        : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {formatEmailTimestamp(emailItem.createdAt)}
                                  </span>
                                )}
                              </div>

                              <div
                                className={
                                  desktopSplitView
                                    ? 'min-w-0 space-y-1'
                                    : 'md:col-span-6 min-w-0 space-y-1'
                                }
                              >
                                <div className="flex items-baseline gap-2 min-w-0">
                                  <span
                                    className={`truncate text-sm ${
                                      isUnread
                                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                                        : 'font-normal text-slate-800 dark:text-slate-200'
                                    } ${
                                      privacyMode
                                        ? 'blur-sm transition duration-200 group-hover/row:blur-none group-focus-visible/row:blur-none select-none group-hover/row:select-auto'
                                        : 'transition duration-200'
                                    }`}
                                  >
                                    {emailItem.subject || '(No subject)'}
                                  </span>
                                  {emailItem.vibe === 'urgent' && (
                                    <span className="shrink-0 inline-flex items-center gap-1 rounded-md border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/15 px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-red-700 dark:text-red-300 animate-pulse whitespace-nowrap">
                                      🚨 URGENT
                                    </span>
                                  )}
                                  {emailItem.vibe === 'celebration' && (
                                    <span
                                      title="Celebration email"
                                      className="shrink-0 inline-flex items-center rounded-md border border-amber-200/90 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300 whitespace-nowrap"
                                    >
                                      🎉
                                    </span>
                                  )}
                                  {emailItem.isEncrypted && (
                                    <span
                                      title="Password-locked AES-GCM encrypted email"
                                      className="shrink-0 inline-flex items-center gap-1 rounded-md border border-emerald-200/90 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 whitespace-nowrap"
                                    >
                                      🔐 Locked
                                    </span>
                                  )}
                                  {emailItem.antiCapture && (
                                    <span
                                      title="Anti-Capture Spotlight Mode"
                                      className="shrink-0 inline-flex items-center gap-1 rounded-md border border-indigo-200/90 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-800 dark:text-indigo-300 whitespace-nowrap"
                                    >
                                      🛡️
                                    </span>
                                  )}
                                  {isVerifiedSystemMail(emailItem) && (
                                    <span className="shrink-0 inline-flex items-center gap-1 rounded-md border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                                      <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                      <span>Verified DakBox System ✓</span>
                                    </span>
                                  )}
                                  {emailItem.destructDurationSeconds != null && (
                                    <span
                                      title={
                                        emailItem.expiresAt
                                          ? `Self-destructs in ${formatCountdown(emailItem.expiresAt, nowMs)}`
                                          : `Self-destruct (${getDestructDurationLabel(emailItem.destructDurationSeconds)})`
                                      }
                                      className="shrink-0 inline-flex items-center gap-1 rounded-md border border-amber-200/90 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300 whitespace-nowrap"
                                    >
                                      ⏳ Self-destruct
                                    </span>
                                  )}
                                  {emailItem.voiceNote && (
                                    <span
                                      title="Voice note attached"
                                      className="shrink-0 inline-flex items-center gap-1 rounded-md border border-rose-200/90 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 px-1.5 py-0.5 text-[11px] font-medium text-rose-800 dark:text-rose-300 whitespace-nowrap"
                                    >
                                      🎙️ Voice Note
                                    </span>
                                  )}
                                  {emailItem.attachments &&
                                    emailItem.attachments.length > 0 && (
                                      <span
                                        title={`${emailItem.attachments.length} ${
                                          emailItem.attachments.length === 1
                                            ? 'attachment'
                                            : 'attachments'
                                        }`}
                                        aria-label={`${emailItem.attachments.length} ${
                                          emailItem.attachments.length === 1
                                            ? 'attachment'
                                            : 'attachments'
                                        }`}
                                        className="shrink-0 inline-flex items-center gap-0.5 text-slate-400 dark:text-slate-500"
                                      >
                                        <Paperclip className="h-3.5 w-3.5" />
                                        {emailItem.attachments.length > 1 && (
                                          <span className="font-mono text-[10px] font-semibold tabular-nums">
                                            {emailItem.attachments.length}
                                          </span>
                                        )}
                                      </span>
                                    )}
                                  {emailItem.isEdited && (
                                    <span className="shrink-0 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                                      (Edited)
                                    </span>
                                  )}
                                  {!desktopSplitView && (
                                    <>
                                      <span
                                        aria-hidden="true"
                                        className="hidden sm:inline text-slate-300 dark:text-slate-600 shrink-0"
                                      >
                                        —
                                      </span>
                                      <span
                                        className={`hidden sm:inline truncate text-sm font-normal text-slate-500 dark:text-slate-400 ${
                                          privacyMode
                                            ? 'blur-sm transition duration-200 group-hover/row:blur-none group-focus-visible/row:blur-none select-none group-hover/row:select-auto'
                                            : 'transition duration-200'
                                        }`}
                                      >
                                        {emailItem.isEncrypted
                                          ? '🔐 Password-locked encrypted message'
                                          : emailItem.antiCapture
                                            ? '🛡️ Protected Anti-Capture message'
                                            : stripMarkdownForPreview(
                                                emailItem.body
                                              )}
                                      </span>
                                    </>
                                  )}
                                </div>

                                {desktopSplitView && (
                                  <p
                                    className={`hidden lg:block truncate text-xs text-slate-500 dark:text-slate-400 ${
                                      privacyMode
                                        ? 'blur-sm transition duration-200 group-hover/row:blur-none group-focus-visible/row:blur-none select-none group-hover/row:select-auto'
                                        : 'transition duration-200'
                                    }`}
                                  >
                                    {emailItem.isEncrypted
                                      ? '🔐 Password-locked encrypted message'
                                      : emailItem.antiCapture
                                        ? '🛡️ Protected Anti-Capture message'
                                        : stripMarkdownForPreview(
                                            emailItem.body
                                          )}
                                  </p>
                                )}

                                {rowReactions.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1">
                                    {rowReactions.map(([emoji, uids]) => {
                                      const reactedByMe = uids.includes(
                                        firebaseUser.uid
                                      );
                                      return (
                                        <button
                                          key={emoji}
                                          type="button"
                                          onClick={(e) =>
                                            handleToggleReaction(
                                              e,
                                              emailItem,
                                              emoji
                                            )
                                          }
                                          className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                                            reactedByMe
                                              ? 'border-blue-300 dark:border-blue-500/50 bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300'
                                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                          }`}
                                        >
                                          <span className="leading-none">
                                            {emoji}
                                          </span>
                                          <span className="font-mono tabular-nums">
                                            {uids.length}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>

                              <div
                                className={`flex flex-wrap items-center gap-2 ${
                                  desktopSplitView
                                    ? 'justify-between pt-0.5'
                                    : 'md:col-span-3 justify-start md:justify-end'
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {emailItem.folder === 'trash' &&
                                    emailItem.previousFolder && (
                                      <span className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                        From{' '}
                                        {emailItem.previousFolder === 'vault'
                                          ? 'Vault 🔐'
                                          : emailItem.previousFolder === 'sent'
                                            ? 'Sent'
                                            : 'Inbox'}
                                      </span>
                                    )}

                                  {isSentCopy && (
                                    emailItem.isRead ? (
                                      <span
                                        title={
                                          emailItem.readAt
                                            ? `Seen on ${formatFullTimestamp(emailItem.readAt)}`
                                            : 'Seen by recipient'
                                        }
                                        className="inline-flex items-center rounded-md border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap"
                                      >
                                        Seen ✓✓
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                        Delivered ✓
                                      </span>
                                    )
                                  )}

                                  {emailItem.folder === 'trash' ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={restoringId === emailItem.id}
                                        onClick={(e) =>
                                          void handleRestoreFromTrash(
                                            e,
                                            emailItem
                                          )
                                        }
                                        title="Restore message"
                                        aria-label="Restore message"
                                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/90 dark:bg-emerald-500/15 px-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-500/25 disabled:opacity-50"
                                      >
                                        {restoringId === emailItem.id ? (
                                          <Loader2 className="h-3 w-3 animate-spin" />
                                        ) : (
                                          <RotateCcw className="h-3 w-3" />
                                        )}
                                        <span>Restore</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={deletingId === emailItem.id}
                                        onClick={(e) =>
                                          void handleDeleteForever(
                                            e,
                                            emailItem.id
                                          )
                                        }
                                        title="Delete permanently"
                                        aria-label="Delete permanently"
                                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50/90 dark:bg-red-500/15 px-2 text-[11px] font-semibold text-red-700 dark:text-red-300 transition-colors hover:bg-red-100 dark:hover:bg-red-500/25 disabled:opacity-50"
                                      >
                                        {deletingId === emailItem.id ? (
                                          <Loader2 className="h-3 w-3 animate-spin" />
                                        ) : (
                                          <Trash2 className="h-3 w-3" />
                                        )}
                                        <span>Delete</span>
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1">
                                      {canManageSent && (
                                        <>
                                          <span
                                            onClick={(e) => {
                                              if (
                                                !emailItem.isRead ||
                                                emailItem.isEncrypted
                                              ) {
                                                e.stopPropagation();
                                              }
                                            }}
                                            title={
                                              emailItem.isEncrypted
                                                ? 'Encrypted emails cannot be edited'
                                                : emailItem.isRead
                                                  ? 'Edit sent email'
                                                  : 'Edit locked until recipient reads this email'
                                            }
                                            className="inline-flex"
                                          >
                                            <button
                                              type="button"
                                              disabled={
                                                !emailItem.isRead ||
                                                Boolean(emailItem.isEncrypted)
                                              }
                                              aria-disabled={
                                                !emailItem.isRead ||
                                                Boolean(emailItem.isEncrypted)
                                              }
                                              onClick={(e) =>
                                                handleStartEditEmail(
                                                  e,
                                                  emailItem
                                                )
                                              }
                                              title={
                                                emailItem.isEncrypted
                                                  ? 'Encrypted emails cannot be edited'
                                                  : emailItem.isRead
                                                    ? 'Edit sent email'
                                                    : 'Edit locked until recipient reads this email'
                                              }
                                              aria-label={
                                                emailItem.isEncrypted
                                                  ? 'Encrypted emails cannot be edited'
                                                  : emailItem.isRead
                                                    ? 'Edit sent email'
                                                    : 'Edit locked until recipient reads this email'
                                              }
                                              className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                                                emailItem.isRead &&
                                                !emailItem.isEncrypted
                                                  ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:border-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white'
                                                  : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-65'
                                              }`}
                                            >
                                              {emailItem.isRead &&
                                              !emailItem.isEncrypted ? (
                                                <Pencil className="h-3.5 w-3.5" />
                                              ) : (
                                                <Lock className="h-3.5 w-3.5" />
                                              )}
                                            </button>
                                          </span>
                                          <span
                                            onClick={(e) => {
                                              if (emailItem.isRead) {
                                                e.stopPropagation();
                                              }
                                            }}
                                            title={
                                              emailItem.isRead
                                                ? 'Cannot unsend after the recipient has viewed this message (Proof locked).'
                                                : 'Unsend email'
                                            }
                                            className="inline-flex"
                                          >
                                            <button
                                              type="button"
                                              disabled={emailItem.isRead}
                                              aria-disabled={emailItem.isRead}
                                              onClick={(e) =>
                                                handleRequestUnsend(
                                                  e,
                                                  emailItem
                                                )
                                              }
                                              title={
                                                emailItem.isRead
                                                  ? 'Cannot unsend after the recipient has viewed this message (Proof locked).'
                                                  : 'Unsend email'
                                              }
                                              aria-label={
                                                emailItem.isRead
                                                  ? 'Cannot unsend after the recipient has viewed this message (Proof locked).'
                                                  : 'Unsend email'
                                              }
                                              className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                                                emailItem.isRead
                                                  ? 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-65'
                                                  : 'border-amber-200 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/25 hover:text-amber-900'
                                              }`}
                                            >
                                              {emailItem.isRead ? (
                                                <Lock className="h-3.5 w-3.5" />
                                              ) : (
                                                <Undo2 className="h-3.5 w-3.5" />
                                              )}
                                            </button>
                                          </span>
                                        </>
                                      )}
                                      <button
                                        type="button"
                                        disabled={deletingId === emailItem.id}
                                        onClick={(e) =>
                                          void handleMoveToTrash(e, emailItem)
                                        }
                                        title="Move to Trash"
                                        aria-label="Move to Trash"
                                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 transition-all hover:border-red-200 dark:hover:border-red-500/30 hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>

                                <span
                                  className={`font-mono text-xs tabular-nums whitespace-nowrap ${
                                    desktopSplitView ? 'lg:hidden' : ''
                                  } ${
                                    isUnread
                                      ? 'font-semibold text-blue-700 dark:text-blue-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {formatEmailTimestamp(emailItem.createdAt)}
                                </span>
                              </div>
                            </div>
                          </div>
                          </SwipeableEmailRow>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}
          </div>
        </main>
      </div>

      <ComposeModal
        isOpen={composeOpen}
        currentUser={firebaseUser}
        primaryDakBoxEmail={emailAddress}
        senderDisplayName={effectiveDisplayName}
        aliases={userAliases}
        initialRecipient={composeInitialRecipient}
        onClose={() => {
          setComposeOpen(false);
          setComposeInitialRecipient(null);
        }}
        onEmailSent={handleEmailSent}
        onDraftChange={setHasComposeDraft}
      />

      {/* Mobile Floating Compose Button (FAB) */}
      {!selectedEmail && !composeOpen && (
        <button
          type="button"
          onClick={() => handleOpenComposeWithRecipient(null)}
          aria-label="Compose new message"
          className="fixed bottom-5 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg shadow-blue-600/30 transition-transform duration-150 hover:bg-blue-700 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 md:hidden"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      {/* Burner / Anonymous Aliases (🎭) Modal */}
      {aliasesModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 p-0 sm:p-6 backdrop-blur-[2px] animate-dakbox-fade"
          role="dialog"
          aria-modal="true"
          aria-labelledby="aliases-modal-title"
        >
          <div className="relative flex w-full max-w-lg flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl max-h-[92dvh] overflow-hidden animate-dakbox-modal">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-4">
              <div>
                <h2
                  id="aliases-modal-title"
                  className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Burner &amp; Anonymous Aliases 🎭
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Receive and send mail anonymously without revealing your primary @dakbox.com address.
                </p>
              </div>
              <button
                type="button"
                disabled={savingAlias || Boolean(burningAlias)}
                onClick={() => setAliasesModalOpen(false)}
                aria-label="Close aliases modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
              {aliasError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs text-red-800 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span>{aliasError}</span>
                </div>
              )}

              <form onSubmit={handleSaveAlias} className="space-y-3" noValidate>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="burner-alias-prefix"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Create Alias Address
                  </label>
                  <button
                    type="button"
                    disabled={savingAlias || userProfileLoading}
                    onClick={handleGenerateRandomAlias}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 dark:border-violet-500/30 bg-violet-50 dark:bg-violet-500/15 px-2.5 py-1 text-xs font-semibold text-violet-800 dark:text-violet-200 transition-colors hover:bg-violet-100 dark:hover:bg-violet-500/25 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Generate Random Alias</span>
                  </button>
                </div>

                <div className="flex items-stretch rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 overflow-hidden">
                  <input
                    id="burner-alias-prefix"
                    type="text"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    disabled={savingAlias}
                    value={aliasPrefixInput}
                    onChange={(e) => {
                      setAliasPrefixInput(e.target.value);
                      if (aliasError) setAliasError(null);
                    }}
                    placeholder="ghost_4821 or custom-prefix"
                    className="min-w-0 flex-1 min-h-[42px] bg-transparent px-3.5 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none disabled:bg-slate-50 dark:disabled:bg-slate-900"
                  />
                  <span className="flex items-center border-l border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 font-mono text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap shrink-0">
                    {DAKBOX_DOMAIN}
                  </span>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingAlias || !aliasPrefixInput.trim()}
                    className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {savingAlias ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Saving Alias...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>Save Alias</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Active Burner Aliases ({userAliases.length})
                  </h3>
                </div>

                {userProfileLoading ? (
                  <div className="flex items-center gap-2 py-4 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
                    <span>Loading your aliases...</span>
                  </div>
                ) : userAliases.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-4 py-6 text-center">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      No burner aliases yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Click &ldquo;Generate Random Alias&rdquo; above or type a custom prefix to create one.
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {userAliases.map((aliasEmail) => (
                      <li
                        key={aliasEmail}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {aliasEmail}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Anonymous Alias · Routes to your Inbox
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopyAlias(aliasEmail)}
                            title="Copy alias address"
                            aria-label={`Copy ${aliasEmail}`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
                          >
                            {copiedAlias === aliasEmail ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-emerald-700 dark:text-emerald-300">
                                  Copied
                                </span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={burningAlias === aliasEmail}
                            onClick={() => void handleBurnAlias(aliasEmail)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 transition-colors hover:bg-red-100 dark:hover:bg-red-500/25 disabled:opacity-60"
                          >
                            {burningAlias === aliasEmail ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Flame className="h-3.5 w-3.5" />
                            )}
                            <span>Burn (Delete)</span>
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Secret Vault PIN Create / Unlock Modal */}
      {vaultModalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 p-4 backdrop-blur-[2px] animate-dakbox-fade"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vault-pin-modal-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4 animate-dakbox-modal">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  {vaultModalMode === 'create' ? (
                    <ShieldCheck className="h-5 w-5" />
                  ) : (
                    <KeyRound className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h2
                    id="vault-pin-modal-title"
                    className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
                  >
                    {vaultModalMode === 'create'
                      ? 'Create Secret Vault PIN 🔐'
                      : 'Unlock Secret Vault 🔐'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {vaultModalMode === 'create'
                      ? 'Set a 4-digit PIN (stored hashed with SHA-256) to protect your Secret Vault.'
                      : 'Enter your 4-digit PIN to view hidden Vault messages.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={vaultPinSaving}
                onClick={() => {
                  setVaultModalMode(null);
                  setVaultPinError(null);
                }}
                aria-label="Close vault PIN dialog"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleVaultPinSubmit} className="space-y-3.5" noValidate>
              {vaultModalMode === 'unlock' && isVaultLockedOut && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-3.5 py-2.5 text-xs font-medium text-amber-950 dark:text-amber-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    Too many wrong PIN attempts. Try again in{' '}
                    <span className="font-mono font-bold tabular-nums">
                      {vaultCooldownSeconds}s
                    </span>
                    .
                  </span>
                </div>
              )}

              {vaultPinError && !(vaultModalMode === 'unlock' && isVaultLockedOut) && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span>{vaultPinError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="vault-pin-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {vaultModalMode === 'create' ? 'New 4-Digit PIN' : '4-Digit PIN'}
                </label>
                <input
                  id="vault-pin-input"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  autoFocus
                  disabled={
                    vaultPinSaving ||
                    (vaultModalMode === 'unlock' && isVaultLockedOut)
                  }
                  value={vaultPinInput}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                    setVaultPinInput(digits);
                    if (vaultPinError) setVaultPinError(null);
                  }}
                  placeholder="••••"
                  className="mt-1.5 block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2 text-center font-mono text-lg tracking-[0.5em] text-slate-900 dark:text-slate-100 placeholder:tracking-normal placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                />
              </div>

              {vaultModalMode === 'create' && (
                <div>
                  <label
                    htmlFor="vault-pin-confirm"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Confirm 4-Digit PIN
                  </label>
                  <input
                    id="vault-pin-confirm"
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4}"
                    maxLength={4}
                    disabled={vaultPinSaving}
                    value={vaultPinConfirm}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                      setVaultPinConfirm(digits);
                      if (vaultPinError) setVaultPinError(null);
                    }}
                    placeholder="••••"
                    className="mt-1.5 block w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2 text-center font-mono text-lg tracking-[0.5em] text-slate-900 dark:text-slate-100 placeholder:tracking-normal placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={vaultPinSaving}
                  onClick={() => {
                    setVaultModalMode(null);
                    setVaultPinError(null);
                  }}
                  className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    vaultPinSaving ||
                    (vaultModalMode === 'unlock' && isVaultLockedOut)
                  }
                  className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap"
                >
                  {vaultPinSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : vaultModalMode === 'unlock' && isVaultLockedOut ? (
                    <span className="font-mono tabular-nums">
                      Wait {vaultCooldownSeconds}s
                    </span>
                  ) : (
                    <>
                      <LockOpen className="h-3.5 w-3.5" />
                      <span>
                        {vaultModalMode === 'create'
                          ? 'Save & Unlock Vault'
                          : 'Unlock Vault'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Sent Email Modal */}
      {editingEmail && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 p-0 sm:p-6 backdrop-blur-[2px] animate-dakbox-fade"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-email-modal-title"
        >
          <div className="relative flex w-full max-w-2xl flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl max-h-[92dvh] animate-dakbox-modal">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-4">
              <div>
                <h2
                  id="edit-email-modal-title"
                  className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Edit Sent Email
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Changes update both your Sent copy and the recipient&apos;s Inbox copy.
                </p>
              </div>
              <button
                type="button"
                disabled={editSaving}
                onClick={() => {
                  setEditingEmail(null);
                  setShowEditEmojiPicker(false);
                }}
                aria-label="Close edit dialog"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveEditedEmail}
              className="relative flex flex-1 flex-col overflow-hidden"
              noValidate
            >
              <div className="flex-1 overflow-y-auto space-y-4 px-4 sm:px-6 py-4 sm:py-5">
                {editError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm text-red-800 dark:text-red-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span>{editError}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="edit-email-subject"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Subject
                  </label>
                  <input
                    id="edit-email-subject"
                    type="text"
                    maxLength={SUBJECT_MAX_LENGTH}
                    disabled={editSaving}
                    value={editSubject}
                    onChange={(e) => {
                      setEditSubject(e.target.value);
                      if (editError) setEditError(null);
                    }}
                    placeholder="Write a subject..."
                    className="mt-1.5 block w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="edit-email-body"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Message
                    </label>
                    <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                      {editBody.length.toLocaleString()} /{' '}
                      {BODY_MAX_LENGTH.toLocaleString()}
                    </span>
                  </div>

                  <div className="mt-1.5">
                    <MarkdownToolbar
                      compact
                      disabled={editSaving}
                      onFormat={handleApplyEditMarkdown}
                    />
                    <textarea
                      ref={editTextareaRef}
                      id="edit-email-body"
                      rows={8}
                      maxLength={BODY_MAX_LENGTH}
                      disabled={editSaving}
                      value={editBody}
                      onChange={(e) => {
                        setEditBody(e.target.value);
                        syncEditCursorPosition();
                        if (editError) setEditError(null);
                      }}
                      onClick={syncEditCursorPosition}
                      onKeyUp={syncEditCursorPosition}
                      onSelect={syncEditCursorPosition}
                      onBlur={syncEditCursorPosition}
                      className="block w-full resize-y min-h-[180px] rounded-b-xl rounded-t-none border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-3 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:bg-slate-50 dark:disabled:bg-slate-900"
                    />
                  </div>
                </div>
              </div>

              {showEditEmojiPicker && (
                <div
                  ref={editPickerRef}
                  className="absolute bottom-[74px] inset-x-3 sm:inset-x-auto sm:left-6 z-30 sm:w-[340px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden animate-dakbox-slide-up"
                >
                  <EmojiPicker
                    theme={isDark ? Theme.DARK : Theme.LIGHT}
                    onEmojiClick={handleEditEmojiClick}
                    width="100%"
                    height={280}
                    lazyLoadEmojis
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 sm:px-6 py-3.5">
                <button
                  ref={editEmojiBtnRef}
                  type="button"
                  disabled={editSaving}
                  onClick={() => setShowEditEmojiPicker((prev) => !prev)}
                  aria-label="Toggle emoji picker"
                  aria-expanded={showEditEmojiPicker}
                  className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    showEditEmojiPicker
                      ? 'border-blue-200 dark:border-blue-500/40 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white'
                  } disabled:opacity-50`}
                >
                  <Smile className="h-4 w-4 text-orange-500" />
                  <span>Emoji</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={editSaving}
                    onClick={() => {
                      setEditingEmail(null);
                      setShowEditEmojiPicker(false);
                    }}
                    className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editSaving}
                    className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70 whitespace-nowrap"
                  >
                    {editSaving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-4 w-4" />
                        <span>Save Changes</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unsend Confirmation Modal */}
      {unsendTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 p-4 backdrop-blur-[2px] animate-dakbox-fade"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsend-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4 animate-dakbox-modal">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
                <Undo2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="unsend-modal-title"
                  className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Unsend this email?
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  This will permanently remove{' '}
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    &ldquo;{unsendTarget.subject || '(No subject)'}&rdquo;
                  </span>{' '}
                  from both your Sent folder and{' '}
                  <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
                    {unsendTarget.recipientEmail}
                  </span>
                  &apos;s Inbox.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={unsendingId === unsendTarget.id}
                onClick={() => setUnsendTarget(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={unsendingId === unsendTarget.id}
                onClick={handleConfirmUnsend}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {unsendingId === unsendTarget.id ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Unsending...</span>
                  </>
                ) : (
                  <>
                    <Undo2 className="h-4 w-4" />
                    <span>Unsend Email</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tamper-Proof Original & Edit History Modal */}
      {historyModalEmail && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 p-0 sm:p-6 backdrop-blur-[2px] animate-dakbox-fade"
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-modal-title"
          onClick={() => setHistoryModalEmailId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex w-full max-w-2xl flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl max-h-[90dvh] animate-dakbox-modal"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-5 sm:px-6 py-4">
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <h2
                    id="history-modal-title"
                    className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
                  >
                    Tamper-Proof Anti-Denial History
                  </h2>
                </div>
                {historyModalEmail.proofHash && (
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-900 dark:text-emerald-200">
                    <span aria-hidden="true">🛡️</span>
                    <span>Proof ID:</span>
                    <code className="font-mono font-semibold">
                      {historyModalEmail.proofHash}
                    </code>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setHistoryModalEmailId(null)}
                aria-label="Close edit history modal"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
              {/* Original Unedited Message */}
              <section className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/10 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Original Unedited Message</span>
                  </span>
                  <span className="font-mono text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                    {historyModalEmail.originalSnapshot
                      ? `Sent ${formatFullTimestamp(new Date(historyModalEmail.originalSnapshot.sentAt))}`
                      : historyModalEmail.createdAt
                        ? `Sent ${formatFullTimestamp(historyModalEmail.createdAt)}`
                        : 'Immutable Origin'}
                  </span>
                </div>

                {historyModalEmail.originalSnapshot ? (
                  <div
                    onContextMenu={
                      historyModalEmail.antiCapture
                        ? (e) => e.preventDefault()
                        : undefined
                    }
                    className={`space-y-2 ${
                      historyModalEmail.antiCapture ? 'select-none' : ''
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {historyModalEmail.originalSnapshot.subject ||
                        '(No subject)'}
                    </p>
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">
                      {historyModalEmail.originalSnapshot.body}
                    </p>
                    {historyModalEmail.originalSnapshot.attachments &&
                      historyModalEmail.originalSnapshot.attachments.length >
                        0 && (
                        <div className="pt-2 border-t border-emerald-200/70 dark:border-emerald-500/20 space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                            Verified Original Attachments (
                            {
                              historyModalEmail.originalSnapshot.attachments
                                .length
                            }
                            )
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {historyModalEmail.originalSnapshot.attachments.map(
                              (att, idx) => (
                                <a
                                  key={`${att.url}-${idx}`}
                                  href={att.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-white/80 dark:bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/80 dark:hover:bg-emerald-500/20"
                                >
                                  <Paperclip className="h-3 w-3 shrink-0" />
                                  <span className="max-w-[200px] truncate">
                                    {att.name}
                                  </span>
                                </a>
                              )
                            )}
                          </div>
                        </div>
                      )}
                    {historyModalEmail.originalSnapshot.voiceNote?.url && (
                      <div className="pt-2 border-t border-emerald-200/70 dark:border-emerald-500/20 space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                          Verified Original Voice Note
                        </p>
                        <a
                          href={historyModalEmail.originalSnapshot.voiceNote.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-white/80 dark:bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/80 dark:hover:bg-emerald-500/20"
                        >
                          <span>🎙️ Open verified voice note</span>
                        </a>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs italic text-slate-500 dark:text-slate-400">
                    Original snapshot was not recorded for this legacy message.
                  </p>
                )}
              </section>

              {/* Archived Edit Versions */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Edit Timeline (
                    {(historyModalEmail.editHistory ?? []).length}{' '}
                    {(historyModalEmail.editHistory ?? []).length === 1
                      ? 'archived revision'
                      : 'archived revisions'}
                    )
                  </h3>
                </div>

                {(historyModalEmail.editHistory ?? []).length === 0 ? (
                  <p className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                    No prior edit revisions recorded in history.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {(historyModalEmail.editHistory ?? []).map(
                      (entry, index) => (
                        <div
                          key={`${entry.editedAt}-${index}`}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                              <Clock className="h-3 w-3" />
                              <span>
                                Version #{index + 1} (Replaced on edit)
                              </span>
                            </span>
                            <time className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {formatFullTimestamp(new Date(entry.editedAt))}
                            </time>
                          </div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {entry.subject || '(No subject)'}
                          </p>
                          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">
                            {entry.body}
                          </p>
                        </div>
                      )
                    )}
                  </div>
                )}
              </section>

              {/* Current Live Version */}
              <section className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/40 dark:bg-blue-500/10 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-100 dark:bg-blue-500/20 px-2 py-0.5 text-xs font-semibold text-blue-900 dark:text-blue-200">
                    <span>Current Live Version</span>
                  </span>
                  <time className="font-mono text-[11px] text-blue-800/80 dark:text-blue-300/80">
                    {historyModalEmail.editedAt
                      ? `Last edited ${formatFullTimestamp(historyModalEmail.editedAt)}`
                      : 'Latest'}
                  </time>
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {historyModalEmail.subject || '(No subject)'}
                </p>
                <p
                  onContextMenu={
                    historyModalEmail.antiCapture
                      ? (e) => e.preventDefault()
                      : undefined
                  }
                  className={`text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words ${
                    historyModalEmail.antiCapture ? 'select-none' : ''
                  }`}
                >
                  {historyModalEmail.body}
                </p>
              </section>
            </div>

            <div className="flex items-center justify-end border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-5 sm:px-6 py-3.5 rounded-b-2xl">
              <button
                type="button"
                onClick={() => setHistoryModalEmailId(null)}
                className="min-h-[38px] rounded-xl bg-slate-900 dark:bg-slate-100 px-4 py-1.5 text-sm font-semibold text-white dark:text-slate-900 transition-colors hover:bg-slate-800 dark:hover:bg-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Empty Trash Confirmation Modal */}
      {confirmEmptyTrashOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 p-4 backdrop-blur-[2px] animate-dakbox-fade"
          role="dialog"
          aria-modal="true"
          aria-labelledby="empty-trash-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4 animate-dakbox-modal">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="empty-trash-modal-title"
                  className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Empty Trash?
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Permanently delete{' '}
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {trashEmailCount}
                  </span>{' '}
                  {trashEmailCount === 1 ? 'message' : 'messages'} in Trash? This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={emptyingTrash}
                onClick={() => setConfirmEmptyTrashOpen(false)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={emptyingTrash}
                onClick={() => void handleEmptyTrash()}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {emptyingTrash ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Emptying...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    <span>Empty Trash</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <AccountSecurityModal
        isOpen={securityModalOpen}
        firebaseUser={firebaseUser}
        emailAddress={emailAddress}
        effectiveDisplayName={effectiveDisplayName}
        userProfile={userProfile}
        directoryAvatar={directoryProfile}
        userProfileLoading={userProfileLoading}
        onDisplayNameUpdated={(newName) => {
          setUserProfile((prev) =>
            prev ? { ...prev, displayName: newName } : prev
          );
          if (directoryProfile) {
            onProfileUpdated({
              ...directoryProfile,
              displayName: newName,
            });
          } else {
            onProfileUpdated({
              uid: firebaseUser.uid,
              email: emailAddress,
              displayName: newName,
              createdAt: null,
            });
          }
          if (emailAddress && emailAddress.endsWith(DAKBOX_DOMAIN)) {
            setSavedAccounts(
              upsertSavedAccount({
                dakboxEmail: emailAddress,
                displayName: newName,
                avatarUrl: effectiveAvatarUrl,
                avatarColor: effectiveAvatarColor,
                avatarEmoji: effectiveAvatarEmoji,
              })
            );
          }
        }}
        onAvatarUpdated={(avatar) => {
          setUserProfile((prev) =>
            prev
              ? {
                  ...prev,
                  avatarUrl: avatar.avatarUrl,
                  avatarColor: avatar.avatarColor,
                  avatarEmoji: avatar.avatarEmoji,
                }
              : prev
          );
          const nextDirEntry: UserDirectoryEntry = directoryProfile
            ? {
                ...directoryProfile,
                avatarUrl: avatar.avatarUrl,
                avatarColor: avatar.avatarColor,
                avatarEmoji: avatar.avatarEmoji,
              }
            : {
                uid: firebaseUser.uid,
                email: emailAddress,
                displayName: effectiveDisplayName,
                avatarUrl: avatar.avatarUrl,
                avatarColor: avatar.avatarColor,
                avatarEmoji: avatar.avatarEmoji,
                createdAt: null,
              };
          onProfileUpdated(nextDirEntry);
          if (emailAddress) {
            setDirectoryCache((prev) => ({
              ...prev,
              [emailAddress.trim().toLowerCase()]: nextDirEntry,
            }));
            if (emailAddress.endsWith(DAKBOX_DOMAIN)) {
              setSavedAccounts(
                upsertSavedAccount({
                  dakboxEmail: emailAddress,
                  displayName: effectiveDisplayName,
                  avatarUrl: avatar.avatarUrl,
                  avatarColor: avatar.avatarColor,
                  avatarEmoji: avatar.avatarEmoji,
                })
              );
            }
          }
        }}
        onClose={() => setSecurityModalOpen(false)}
        onNotify={(msg) => setToastMessage(msg)}
        onFatalError={(err) => setFatalError(err)}
      />

      <ImageLightboxModal
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />

      <ContactsModal
        isOpen={contactsModalOpen}
        contacts={contacts}
        contactsLoading={contactsLoading}
        directoryCache={directoryCache}
        onAddContact={handleAddContact}
        onDeleteContact={handleDeleteContact}
        onSendMail={(recipient) => handleOpenComposeWithRecipient(recipient)}
        onClose={() => setContactsModalOpen(false)}
      />

      <CommandPaletteModal
        isOpen={commandPaletteOpen}
        isDark={isDark}
        privacyMode={privacyMode}
        vaultUnlocked={vaultUnlocked}
        hasAppLockEnabled={hasAppLockEnabled}
        unreadInboxCount={unreadInboxCount}
        emails={emails}
        contacts={contacts}
        directoryCache={directoryCache}
        currentUserUid={firebaseUser.uid}
        currentUserEmail={emailAddress}
        onClose={() => setCommandPaletteOpen(false)}
        onCompose={(recipient) => handleOpenComposeWithRecipient(recipient)}
        onNavigateFolder={(folder) => handleSelectFolder(folder)}
        onToggleTheme={toggleTheme}
        onTogglePrivacyMode={handleTogglePrivacyMode}
        onLockScreen={handleCommandLockScreen}
        onOpenSecurityCenter={() => setSecurityModalOpen(true)}
        onOpenContacts={() => setContactsModalOpen(true)}
        onSelectEmail={handleCommandSelectEmail}
      />

      {undoTrashToast && (
        <div
          key={undoTrashToast.key}
          role="status"
          aria-live="polite"
          className="fixed bottom-24 right-4 left-4 sm:left-auto sm:right-5 md:bottom-5 z-50 flex items-center justify-between gap-3 rounded-xl border border-slate-700/90 dark:border-slate-700 bg-slate-900 dark:bg-slate-800 px-4 py-3 text-sm font-medium text-white shadow-xl animate-dakbox-slide-up"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Trash2 className="h-4 w-4 shrink-0 text-red-400" />
            <span className="truncate">{undoTrashToast.message}</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const target = undoTrashToast.email;
                setUndoTrashToast(null);
                void handleRestoreFromTrash(null, target);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-blue-500 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={() => setUndoTrashToast(null)}
              aria-label="Dismiss undo notification"
              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-800 dark:hover:bg-slate-700 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {toastMessage && !undoTrashToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 right-4 left-4 sm:left-auto sm:right-5 md:bottom-5 z-50 flex items-center justify-between sm:justify-start gap-3 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-slate-900 px-4 py-3 text-sm font-medium text-slate-900 dark:text-slate-100 shadow-lg animate-dakbox-slide-up"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="truncate">{toastMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss notification"
            className="ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      </div>

      <PrintableProofModal
        email={printProofPayload?.email ?? null}
        decryptedBody={printProofPayload?.decryptedBody ?? null}
        onClose={() => setPrintProofPayload(null)}
      />

      <WelcomeTourModal
        isOpen={welcomeTourOpen && !isScreenLocked}
        displayName={effectiveDisplayName}
        dakboxEmail={emailAddress}
        saving={welcomeTourSaving}
        onComplete={() => void handleFinishWelcomeTour()}
        onSkip={() => void handleFinishWelcomeTour()}
      />

      {isScreenLocked && appLockPinHash && (
        <ScreenLockOverlay
          isOpen={isScreenLocked}
          uid={firebaseUser.uid}
          appLockPinHash={appLockPinHash}
          displayName={effectiveDisplayName}
          emailAddress={emailAddress}
          avatarUrl={effectiveAvatarUrl}
          avatarColor={effectiveAvatarColor}
          avatarEmoji={effectiveAvatarEmoji}
          signingOut={signingOut}
          onUnlocked={() => setIsScreenLocked(false)}
          onLogout={handleSignOut}
        />
      )}
    </>
  );
}
