# Security Specification — Firestore Rules

## 1. Data Invariants
1. **Strict Owner Isolation (PII Protection)**: Every document in `folders`, `contacts`, `templates`, and `auditLogs` MUST carry `ownerId == request.auth.uid`. No user may read, list, create, update, or delete another user's documents.
2. **Verified Identity Mandate**: All write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Creation Timestamps**: `id`, `ownerId`, and `createdAt` can NEVER be changed after creation. `createdAt` and `updatedAt` MUST equal `request.time` on create; `updatedAt` MUST equal `request.time` on update.
4. **Path Variable Hardening**: Every single-document target (`get`, `create`, `update`, `delete`) enforces `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) and `incoming().id == docId` on create.
5. **Relational Parent Integrity**: A `Folder` with a non-null `parentId` MUST reference an existing folder owned by `request.auth.uid` and MUST NOT reference itself.
6. **Bounded Array Guard**: `contacts.folderIds` MUST be a list with `size() <= 50`, and when non-empty its first element MUST be a valid ID string.
7. **Immutable Audit Logs**: `auditLogs` records are append-only (`allow update, delete: if false;`).
8. **Secure List Queries**: Every `allow list` rule explicitly enforces `existing().ownerId == request.auth.uid` without `get()` or `exists()` lookups.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Create**: Creating a `contacts` doc where `ownerId` is another UID (`"other-user-uid"`). -> MUST be `PERMISSION_DENIED`.
2. **Ghost / Shadow Field Injection**: Creating or updating a `folders` doc with an undeclared field `{ isAdmin: true }`. -> MUST be `PERMISSION_DENIED`.
3. **Unverified Email Write**: Writing to `templates` with `email_verified: false`. -> MUST be `PERMISSION_DENIED`.
4. **Cross-Tenant PII Get**: Reading `/contacts/{contactId}` owned by user A while authenticated as user B. -> MUST be `PERMISSION_DENIED`.
5. **Unfiltered List Scrape**: Listing `/contacts` without `where('ownerId', '==', uid)`. -> MUST be `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating `/folders/../../../evil$id` or a 200-char ID. -> MUST be `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Creating a `templates` doc with a client-supplied past timestamp instead of `serverTimestamp()` (`request.time`). -> MUST be `PERMISSION_DENIED`.
8. **Immortal Field Mutation**: Updating a `contacts` doc attempting to modify `ownerId`, `id`, or `createdAt`. -> MUST be `PERMISSION_DENIED`.
9. **Value Poisoning on Update**: Updating `contacts.status` to an invalid value `"superadmin"` or a 1MB string in `fullName`. -> MUST be `PERMISSION_DENIED`.
10. **Array Overflow**: Creating/updating `contacts` with 51 entries in `folderIds` or non-string first element `[123]`. -> MUST be `PERMISSION_DENIED`.
11. **Orphaned / Cross-Owner Parent Folder**: Creating a `folders` doc with `parentId` pointing to a non-existent folder or a folder owned by another user. -> MUST be `PERMISSION_DENIED`.
12. **Audit Log Tampering**: Updating or deleting an existing `/auditLogs/{auditLogId}` document. -> MUST be `PERMISSION_DENIED`.
