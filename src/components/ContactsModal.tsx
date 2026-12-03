import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Mail,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  CONTACT_NOTE_MAX_LENGTH,
  ContactEntry,
} from '../utils/contacts';
import {
  DAKBOX_DOMAIN,
  getAvailabilityStatusOption,
  normalizeAvailabilityStatus,
  UserDirectoryEntry,
} from '../utils/dakboxAuth';
import { UserAvatar } from './UserAvatar';

interface ContactsModalProps {
  isOpen: boolean;
  contacts: ContactEntry[];
  contactsLoading: boolean;
  directoryCache: Record<string, UserDirectoryEntry | null>;
  onAddContact: (emailInput: string, note?: string) => Promise<void>;
  onDeleteContact: (contact: ContactEntry) => Promise<void>;
  onSendMail: (email: string) => void;
  onClose: () => void;
}

export function ContactsModal({
  isOpen,
  contacts,
  contactsLoading,
  directoryCache,
  onAddContact,
  onDeleteContact,
  onSendMail,
  onClose,
}: ContactsModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !adding && !deletingId) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, adding, deletingId, onClose]);

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((contact) => {
      const dir = directoryCache[contact.email];
      const name = (dir?.displayName || contact.displayName || '').toLowerCase();
      return (
        name.includes(q) ||
        contact.email.toLowerCase().includes(q) ||
        (contact.note || '').toLowerCase().includes(q)
      );
    });
  }, [contacts, searchQuery, directoryCache]);

  if (!isOpen) return null;

  const handleSubmitAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adding) return;
    setError(null);

    if (!emailInput.trim()) {
      setError('Enter a DakBox username or @dakbox.com email address.');
      return;
    }

    setAdding(true);
    try {
      await onAddContact(emailInput, noteInput);
      setEmailInput('');
      setNoteInput('');
      setShowAddForm(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save contact. Please check the address and try again.'
      );
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async (contact: ContactEntry) => {
    if (deletingId) return;
    setDeletingId(contact.id);
    setError(null);
    try {
      await onDeleteContact(contact);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not remove contact. Please try again.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 p-0 sm:p-6 backdrop-blur-[2px] animate-dakbox-fade"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contacts-modal-title"
      onClick={() => {
        if (!adding && !deletingId) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-full max-w-lg flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl max-h-[90dvh] overflow-hidden animate-dakbox-modal"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="contacts-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
              >
                <span>Contacts</span>
                <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                  {contacts.length}
                </span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Save trusted @dakbox.com teammates for one-click mailing and Command Palette lookup.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={adding || Boolean(deletingId)}
            onClick={onClose}
            aria-label="Close contacts modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Add Trigger Bar */}
        <div className="border-b border-slate-100 dark:border-slate-800 px-4 sm:px-6 py-3 flex items-center gap-2.5 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter saved contacts..."
              aria-label="Filter saved contacts"
              className="block w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setShowAddForm((prev) => !prev);
              setError(null);
            }}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showAddForm
                ? 'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                : 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>{showAddForm ? 'Cancel' : 'Add Contact'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {showAddForm && (
            <form
              onSubmit={handleSubmitAdd}
              className="rounded-2xl border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3"
              noValidate
            >
              <div>
                <label
                  htmlFor="add-contact-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  DakBox Address
                </label>
                <div className="mt-1.5 flex items-stretch rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 overflow-hidden">
                  <input
                    id="add-contact-email"
                    type="text"
                    autoFocus
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    disabled={adding}
                    value={emailInput}
                    onChange={(e) => {
                      setEmailInput(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="username or colleague@dakbox.com"
                    className="min-w-0 flex-1 min-h-[40px] bg-transparent px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
                  />
                  {!emailInput.includes('@') && (
                    <span className="flex items-center border-l border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-2.5 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                      {DAKBOX_DOMAIN}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="add-contact-note"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Optional Note
                </label>
                <input
                  id="add-contact-note"
                  type="text"
                  maxLength={CONTACT_NOTE_MAX_LENGTH}
                  disabled={adding}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="e.g. Design Lead, Project Coordinator"
                  className="mt-1.5 block w-full min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={adding || !emailInput.trim()}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {adding ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Save Contact</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {contactsLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
              <span>Loading your contacts...</span>
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-5 py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {searchQuery.trim()
                  ? 'No contacts match your search'
                  : 'No saved contacts yet'}
              </p>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                {searchQuery.trim()
                  ? 'Try another name or @dakbox.com address.'
                  : 'Hover any sender or recipient to click "Save Contact", or add one directly above.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {filteredContacts.map((contact) => {
                const dirEntry = directoryCache[contact.email];
                const displayName =
                  dirEntry?.displayName || contact.displayName || contact.email;
                const statusOpt = getAvailabilityStatusOption(
                  normalizeAvailabilityStatus(
                    dirEntry?.availabilityStatus ?? contact.availabilityStatus
                  )
                );

                return (
                  <li
                    key={contact.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 px-3.5 py-2.5 transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/60"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <UserAvatar
                        displayName={displayName}
                        email={contact.email}
                        avatarUrl={dirEntry?.avatarUrl ?? contact.avatarUrl}
                        avatarColor={
                          dirEntry?.avatarColor ?? contact.avatarColor
                        }
                        avatarEmoji={
                          dirEntry?.avatarEmoji ?? contact.avatarEmoji
                        }
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {displayName}
                          </p>
                          <span
                            title={statusOpt.label}
                            className="shrink-0 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
                          >
                            {statusOpt.emoji} {statusOpt.label}
                          </span>
                        </div>
                        <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                          {contact.email}
                        </p>
                        {contact.note && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {contact.note}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSendMail(contact.email);
                        }}
                        title={`Send mail to ${contact.email}`}
                        aria-label={`Send mail to ${displayName}`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 cursor-pointer whitespace-nowrap"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Send Mail</span>
                      </button>

                      <button
                        type="button"
                        disabled={deletingId === contact.id}
                        onClick={() => void handleDelete(contact)}
                        title="Remove contact"
                        aria-label={`Remove ${displayName} from contacts`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500 transition-colors hover:border-red-200 dark:hover:border-red-500/35 hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === contact.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
