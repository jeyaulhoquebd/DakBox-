# DakBox Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants

1. **Identity Binding**: A `/user_directory/{emailId}` document can only be created by an authenticated Firebase Auth user whose `request.auth.uid` matches `request.resource.data.uid` and whose `request.auth.token.email` matches both `emailId` and `request.resource.data.email`.
2. **Closed-Loop Domain Constraint**: Every `emailId` and `email` field in `user_directory` must strictly match `^[a-z0-9._-]+@dakbox\.com$` with length between 12 and 128 characters.
3. **Strict Schema & No Shadow Fields**: Only `{ uid, email, displayName, createdAt }` are permitted on `user_directory` documents; no extra keys (e.g. `isAdmin`, `role`, `verified`) are allowed.
4. **Temporal & Ownership Immutability**: `createdAt` must equal `request.time` on creation. `uid`, `email`, and `createdAt` are immutable after creation; only `displayName` can be updated by the owning user.
5. **PII Isolation**: Unauthenticated reads are completely denied. `list` queries on `user_directory` are denied (`allow list: if false`), and `get` reads are strictly restricted to the owning user (`resource.data.uid == request.auth.uid`).

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Create**: Unauthenticated user tries to create `/user_directory/rahim@dakbox.com` -> `PERMISSION_DENIED`.
2. **Identity Spoofing (UID Mismatch)**: Authenticated user `uid_A` tries to create `/user_directory/alice@dakbox.com` with `{ uid: "uid_B", ... }` -> `PERMISSION_DENIED`.
3. **Email Spoofing (Path/Token Mismatch)**: Authenticated user `bob@dakbox.com` (`uid_B`) tries to create `/user_directory/alice@dakbox.com` with `{ uid: "uid_B", email: "alice@dakbox.com", ... }` -> `PERMISSION_DENIED`.
4. **Non-DakBox Domain Injection**: User tries to create `/user_directory/bob@gmail.com` -> `PERMISSION_DENIED`.
5. **Path/Body Email Mismatch**: User `bob@dakbox.com` tries to create `/user_directory/bob@dakbox.com` with `{ email: "other@dakbox.com" }` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: User includes `isAdmin: true` or `role: "admin"` in payload -> `PERMISSION_DENIED`.
7. **Missing Required Field**: User omits `displayName` or `createdAt` -> `PERMISSION_DENIED`.
8. **Client-Forged Timestamp**: User supplies a backdated `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
9. **Oversized Display Name (Resource Exhaustion)**: User submits a 500-character `displayName` -> `PERMISSION_DENIED`.
10. **PII Cross-User Read**: Authenticated user `bob@dakbox.com` tries `getDoc` on `/user_directory/alice@dakbox.com` -> `PERMISSION_DENIED`.
11. **Directory Enumeration (`list`)**: Authenticated user attempts `getDocs(collection(db, 'user_directory'))` -> `PERMISSION_DENIED`.
12. **Immutable Field Tampering on Update**: Owning user attempts to change `uid`, `email`, or `createdAt` during an update -> `PERMISSION_DENIED`.
