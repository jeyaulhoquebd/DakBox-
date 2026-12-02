export type EmailFolder = 'inbox' | 'sent' | 'trash' | 'vault';
export type MailboxNavFolder = 'inbox' | 'starred' | 'sent' | 'vault' | 'trash';
export type DestructDurationSeconds = 60 | 600 | 3600 | 86400;
export type EmailVibe = 'normal' | 'celebration' | 'urgent';

export const EMAIL_VIBE_OPTIONS: ReadonlyArray<{
  value: EmailVibe;
  label: string;
}> = [
  { value: 'normal', label: 'Normal' },
  { value: 'celebration', label: '🎉 Celebration' },
  { value: 'urgent', label: '🚨 Urgent' },
];

export const DESTRUCT_TIMER_OPTIONS: ReadonlyArray<{
  label: string;
  value: DestructDurationSeconds | null;
}> = [
  { label: 'No Timer', value: null },
  { label: '1 Minute', value: 60 },
  { label: '10 Minutes', value: 600 },
  { label: '1 Hour', value: 3600 },
  { label: '24 Hours', value: 86400 },
];

export interface EmailAttachment {
  name: string;
  url: string;
  publicId: string;
  resourceType: string;
  size: number;
  format: string;
  isImage: boolean;
}

export interface EmailSnapshotAttachment {
  name: string;
  url: string;
}

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  salt: string;
}

export interface EmailVoiceNote {
  url: string;
  durationSeconds: number;
}

export interface EmailSnapshotVoiceNote {
  url: string;
}

export interface EmailOriginalSnapshot {
  subject: string;
  body: string;
  sentAt: number;
  attachments?: EmailSnapshotAttachment[];
  encryptedPayload?: EncryptedPayload;
  voiceNote?: EmailSnapshotVoiceNote;
}

export interface EmailEditHistoryEntry {
  subject: string;
  body: string;
  editedAt: number;
}

export interface DakBoxEmail {
  id: string;
  ownerUid: string;
  senderUid: string;
  senderEmail: string;
  senderName: string;
  recipientUid?: string;
  recipientEmail: string;
  recipientName?: string;
  subject: string;
  body: string;
  folder: EmailFolder;
  previousFolder?: 'inbox' | 'sent' | 'vault' | null;
  isRead: boolean;
  isStarred: boolean;
  type?: 'user_mail' | 'system_verify';
  linkedDocId?: string;
  replyToId?: string;
  quotedText?: string;
  readAt?: Date | null;
  reactions?: Record<string, string[]>;
  isEdited?: boolean;
  editedAt?: Date | null;
  proofHash?: string;
  originalSnapshot?: EmailOriginalSnapshot | null;
  attachments?: EmailAttachment[];
  voiceNote?: EmailVoiceNote | null;
  editHistory?: EmailEditHistoryEntry[];
  destructDurationSeconds?: DestructDurationSeconds | null;
  expiresAt?: Date | null;
  vibe?: EmailVibe;
  isEncrypted?: boolean;
  encryptedPayload?: EncryptedPayload | null;
  passwordHint?: string | null;
  antiCapture?: boolean;
  createdAt: Date | null;
}
