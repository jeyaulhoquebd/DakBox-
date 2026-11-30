# DakBox Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants

1. **Directory Lookup & Anti-Scraping (`user_directory/{email}`)**:
   - Single-document `get` is permitted only for authenticated users (`request.auth != null`) on valid `@dakbox.com` document IDs so senders can verify recipient existence.
   - Collection `list` is strictly denied (`allow list: if false;`) to prevent directory scraping.
   - `create` requires `request.auth != null`, `request.resource.data.uid == request.auth.uid`, `request.auth.token.email == email`, strict schema keys, and `createdAt == request.time`.
2. **2-Document Email Ownership (`emails/{emailId}`)**:
   - Each email creates two independent copies: one for the sender (`folder: 'sent'`, `ownerUid: senderUid`) and one for the recipient (`folder: 'inbox'`, `ownerUid: recipientUid`).
   - `get`, `list`, `update`, and `delete` are permitted ONLY when `request.auth != null && resource.data.ownerUid == request.auth.uid`.
   - `create` is permitted ONLY when `request.auth != null && request.resource.data.senderUid == request.auth.uid`, `subject is string`, `body is string`, strict bounds hold, and if `recipientEmail` is supplied, the recipient exists in `user_directory`.
3. **Immutability & Anti-Update-Gap**:
   - Once created, `ownerUid`, `senderUid`, `senderEmail`, `recipientEmail`, `subject`, `body`, `type`, and `createdAt` cannot be modified via `update`. Only mailbox state fields (`isRead`, `isStarred`, `folder`, `updatedAt`) can be updated by `ownerUid`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Directory Scraping (`list`)**: Authenticated user calls `getDocs(collection(db, 'user_directory'))` -> `PERMISSION_DENIED`.
2. **Unauthenticated Directory Lookup**: Unauthenticated user calls `getDoc(doc(db, 'user_directory', 'rahim@dakbox.com'))` -> `PERMISSION_DENIED`.
3. **Directory UID Spoofing**: User `uid_A` attempts to create `user_directory/alice@dakbox.com` with `{ uid: 'uid_B', ... }` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Directory**: User creates directory entry with `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Cross-Owner Email Read (`get` / `list`)**: User `uid_A` attempts to read or query an `emails/{emailId}` document where `ownerUid == 'uid_B'` -> `PERMISSION_DENIED`.
6. **Sender Spoofing on Email Create**: User `uid_A` attempts to create an email with `senderUid: 'uid_B'` -> `PERMISSION_DENIED`.
7. **Invalid Body / Subject Types**: User creates an email with `body: { html: '<script>' }` or `subject: 12345` -> `PERMISSION_DENIED`.
8. **Oversized Email Payload (Denial of Wallet)**: User creates an email with a 200KB `body` or 1KB `subject` -> `PERMISSION_DENIED`.
9. **External / Non-Existent Recipient Injection**: User sends an email specifying a `recipientEmail` that is not a valid `@dakbox.com` entry in `user_directory` -> `PERMISSION_DENIED`.
10. **Shadow Field Injection on Email**: User adds `isAdmin: true` or `bypassFilter: true` to an email payload -> `PERMISSION_DENIED`.
11. **Post-Send Content Tampering (`update`)**: Owner of a sent/inbox copy tries to edit `body`, `subject`, `senderUid`, or `ownerUid` after creation -> `PERMISSION_DENIED`.
12. **Cross-Owner Delete**: User `uid_A` attempts to delete an email copy owned by `uid_B` (`ownerUid == 'uid_B'`) -> `PERMISSION_DENIED`.
