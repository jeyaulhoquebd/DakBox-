export type EmailFolder = 'inbox' | 'sent' | 'trash';
export type MailboxNavFolder = 'inbox' | 'starred' | 'sent';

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
  isRead: boolean;
  isStarred: boolean;
  type?: 'user_mail';
  createdAt: Date | null;
}
