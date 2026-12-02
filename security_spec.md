# DakBox Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants

1. **Directory Lookup & Anti-Scraping (`user_directory/{email}`)**:
   - Single-document `get` is permitted (`allow get: if true;`) so the sign-up wizard can verify handle availability, unauthenticated Login and Forgot Password flows can resolve `authEmail` for a single `@dakbox.com` address, users can manage burner aliases, and senders can verify recipient existence. Only directory lookup fields (`uid`, `email`, `displayName`, `authEmail`, `pendingAuthEmail`, `isAlias`, `createdAt`) live here; private PII (`dob`, `gender`, `vaultPin`, `vaultPinHash`, `aliases`, `recoveryGmail`, `recoveryGmailVerified`, `recoveryGmailVerifiedAt`, `recoveryKeyHash`) is strictly excluded.
   - Collection `list` is strictly denied (`allow list: if false;`) to prevent directory scraping.
   - `create` requires `request.auth != null`, `request.resource.data.uid == request.auth.uid`, valid `@dakbox.com` email matching doc ID, strict schema keys, and `createdAt == request.time` (when provided).
   - `update` is permitted ONLY when `request.auth != null && resource.data.uid == request.auth.uid`, preserving immutable `uid`, `email`, `isAlias`, and `createdAt` while permitting updates to `displayName`, `authEmail`, and `pendingAuthEmail`.
   - `delete` is permitted ONLY when `request.auth != null && resource.data.uid == request.auth.uid` (supporting burning owned aliases).
2. **Private User Profile Isolation (`users/{uid}`)**:
   - `get`, `create`, and `update` are permitted ONLY when `request.auth != null && request.auth.uid == uid`, enforcing strict owner-only isolation for `firstName`, `lastName`, `dob`, `gender`, `aliases`, `vaultPin`, `vaultPinHash`, `recoveryGmail`, `recoveryGmailVerified`, `recoveryGmailVerifiedAt`, and `recoveryKeyHash`.
   - Collection `list` is strictly denied (`allow list: if false;`).
   - `create` and `update` require core identity fields (`uid`, `displayName`, and `dakboxEmail` or legacy `email`) and validate optional field types, lengths, `dob` format (`YYYY-MM-DD`), `gender` length, bounded `aliases` array (<= 50 valid `@dakbox.com` strings), `vaultPinHash` 64-char SHA-256 hex format, `recoveryGmail` email format/bounds, `recoveryGmailVerified` boolean, `recoveryGmailVerifiedAt` timestamp (`request.time`), `recoveryKeyHash` 64-char SHA-256 hex format, `updatedAt == request.time`, and `uid`/`dakboxEmail`/`email`/`createdAt` immutability.
3. **2-Document Email Ownership (`emails/{emailId}`)**:
   - Each email creates two independent copies: one for the sender (`folder: 'sent'`, `ownerUid: senderUid`) and one for the recipient (`folder: 'inbox'`, `ownerUid: recipientUid`), cross-referenced via `linkedDocId`. Owners may also move their copies into `folder: 'vault'`, `folder: 'trash'` (preserving `previousFolder`), or back to `'inbox'`/`previousFolder`.
   - `get` and `list` are permitted ONLY when `request.auth != null && resource.data.ownerUid == request.auth.uid`.
   - `delete` is permitted ONLY when `request.auth != null && (resource.data.ownerUid == request.auth.uid || (resource.data.senderUid == request.auth.uid && resource.data.isRead == false))` (supporting owner Delete Forever / Empty Trash, and sender Unsend ONLY before the recipient has read the message).
   - `create` is permitted ONLY when `request.auth != null && request.resource.data.senderUid == request.auth.uid`, `senderEmail` is either `request.auth.token.email` or an active `user_directory` alias owned by `request.auth.uid`, `subject is string`, `body is string`, strict bounds hold, `proofHash`, `originalSnapshot`, and empty `editHistory: []` are included, optional `attachments` (<= 3 valid Cloudinary attachment maps with `size <= 5MB` and `https://res.cloudinary.com/c30gd0wd/...` URLs) and `originalSnapshot.attachments` (<= 3 `{ name, url }` entries) satisfy strict schema/type/size checks, `destructDurationSeconds` is null or in `[60, 600, 3600, 86400]`, optional `vibe` is in `['normal', 'celebration', 'urgent']`, optional `antiCapture` is boolean, optional `isEncrypted` (when true) enforces `body == '[Encrypted Message]'` and valid `{ ciphertext, iv, salt }` `encryptedPayload` (stored both at root and in `originalSnapshot`) plus optional `passwordHint` (<= 120 chars), and if `recipientEmail` is supplied, the recipient exists in `user_directory`.
4. **Immutability, Anti-Denial Proof & Scoped Updates**:
   - Once created, `originalSnapshot`, `proofHash`, `attachments`, `senderUid`, `recipientUid`, `senderEmail`, `ownerUid`, `type`, `destructDurationSeconds`, `vibe`, `isEncrypted`, `encryptedPayload`, `passwordHint`, `antiCapture`, and `createdAt` cannot be modified via `update` (`!request.resource.data.diff(resource.data).affectedKeys().hasAny(['originalSnapshot', 'proofHash', 'attachments', 'senderUid', 'recipientUid', 'senderEmail', 'vibe', 'isEncrypted', 'encryptedPayload', 'passwordHint', 'antiCapture'])`).
   - Any update that modifies `['subject', 'body', 'isEdited', 'editedAt', 'editHistory']` strictly requires `resource.data.senderUid == request.auth.uid && resource.data.isRead == true` and non-encrypted mail (`isEncrypted != true`).
   - Mailbox owners (`resource.data.ownerUid == request.auth.uid`) can update `isRead`, `isStarred`, `isPinned`, `label`, `deletedAt`, `folder`, `previousFolder` (only `'inbox' | 'sent' | 'vault'` when moving to `'trash'`, or `null` when restoring), `readAt`, `reactions`, `expiresAt`, `updatedAt` regardless of `isRead`.
   - Only `senderUid == request.auth.uid && resource.data.isRead == true` can edit `subject`, `body`, append the previous version to `editHistory` (bounded `<= 50`, strictly `existing.size() + 1`), and set `isEdited: true`, `editedAt: request.time`, `updatedAt` (on own copy and `linkedDocId`). `senderUid == request.auth.uid` may also update `reactions` on `linkedDocId`.
   - Only `recipientUid == request.auth.uid` can update `isRead`, `readAt` (`request.time`), `reactions`, `expiresAt` (only once when `destructDurationSeconds != null` and `expiresAt` is not yet set), `updatedAt` on `linkedDocId`.
5. **Write-Only Password Reset Requests (`password_reset_requests/{requestId}`)**:
   - Unauthenticated and authenticated clients may `create` a strictly validated request document (`email`, `method` in `['recovery_key', 'recovery_gmail']`, `recoveryKeyHashAttempt` or `recoveryGmailAttempt`, `status: 'pending'`, `requestedAt: request.time`).
   - Plaintext passwords (`newPassword`) and arbitrary shadow fields are strictly rejected via `keys().hasOnly(...)`.
   - `read` (`get`, `list`), `update`, and `delete` are strictly denied (`if false;`) for all client callers.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Directory Scraping (`list`)**: Authenticated or unauthenticated user calls `getDocs(collection(db, 'user_directory'))` -> `PERMISSION_DENIED`.
2. **Cross-User Private Profile Read (`users/{uid}`)**: Authenticated user `uid_A` calls `getDoc(doc(db, 'users', 'uid_B'))` -> `PERMISSION_DENIED`.
3. **Directory UID Spoofing**: User `uid_A` attempts to create `user_directory/alice@dakbox.com` with `{ uid: 'uid_B', ... }` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Directory or Profile**: User creates `user_directory` or `users` entry with `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Cross-Owner Email Read (`get` / `list`)**: User `uid_A` attempts to read or query an `emails/{emailId}` document where `ownerUid == 'uid_B'` -> `PERMISSION_DENIED`.
6. **Sender Spoofing on Email Create**: User `uid_A` attempts to create an email with `senderUid: 'uid_B'` -> `PERMISSION_DENIED`.
7. **Invalid Body / Subject Types**: User creates an email with `body: { html: '<script>' }` or `subject: 12345` -> `PERMISSION_DENIED`.
8. **Oversized Email Payload (Denial of Wallet)**: User creates an email with a 200KB `body` or 1KB `subject` -> `PERMISSION_DENIED`.
9. **External / Non-Existent Recipient Injection**: User sends an email specifying a `recipientEmail` that is not a valid `@dakbox.com` entry in `user_directory` -> `PERMISSION_DENIED`.
10. **Shadow Field Injection on Email**: User adds `isAdmin: true` or `bypassFilter: true` to an email payload -> `PERMISSION_DENIED`.
11. **Recipient Content Tampering (`update`)**: Recipient (`ownerUid == recipientUid`, `senderUid != recipientUid`) tries to edit `body`, `subject`, `senderUid`, or `ownerUid` after creation -> `PERMISSION_DENIED`.
12. **Unauthorized Cross-User Delete**: Uninvolved user `uid_C` (neither `ownerUid` nor `senderUid`) attempts to delete an email copy -> `PERMISSION_DENIED`.
