# Security Specification — Monolith Firestore Vault

## 1. Data Invariants
1. **Strict Ownership**: Every plate stored at `/users/{userId}/plates/{plateId}` belongs exclusively to `userId == request.auth.uid`, with `ownerUid == request.auth.uid` and `request.auth.token.email_verified == true`.
2. **No PII Storage**: Emails, phone numbers, and private auth tokens are never stored in Firestore documents.
3. **Immutable Identity & Creation Time**: `id`, `ownerUid`, and `createdAt` are immutable after creation.
4. **Server Timestamps**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
5. **Bounded Payloads**: All strings have strict max lengths (`title <= 120`, `creator <= 100`, `imageUrl <= 2000`), and arrays are bounded (`palette.size() <= 5`, `tags.size() <= 8`).
6. **Valid Path IDs**: `userId` and `plateId` match `^[a-zA-Z0-9_\-]+$` with max length 128.

## 2. Dirty Dozen Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `request.auth == null` reading or writing `/users/u1/plates/p1`.
2. **Unverified Email**: `request.auth.token.email_verified == false` attempting to create/update a plate.
3. **Cross-User Read/List**: User `u2` attempting `get` or `list` on `/users/u1/plates`.
4. **Identity Spoofing on Create**: User `u1` creating `/users/u1/plates/p1` with `ownerUid: "u2"`.
5. **Path-ID Mismatch**: Creating `/users/u1/plates/p1` with `id: "p2"`.
6. **ID Poisoning**: Creating `/users/u1/plates/invalid$id` or 200-char `plateId`.
7. **Shadow Field Injection**: Including extra key `isAdmin: true` or `role: "admin"` on create or update.
8. **Type Poisoning**: Updating `score: "high"` (string instead of number) or `saved: "yes"`.
9. **Array Overflow**: Sending `tags` with 25 strings or `palette` with 10 entries.
10. **Oversized String / DoW**: Sending `title` of 5,000 characters or `imageUrl` of 500KB base64 data.
11. **Client Timestamp Spoofing**: Sending `createdAt` or `updatedAt` not equal to `request.time`.
12. **Immutable Field Mutation**: Updating `ownerUid` or `createdAt` on an existing plate.
