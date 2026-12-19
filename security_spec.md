# Security Specification — Ganesha Career Center (Firestore Spark)

## Phase 0: Data Invariants
1. **Default-Deny First**: Any path not explicitly matched under `/databases/{database}/documents` is denied for both read and write.
2. **Verified Identity**: Every authenticated write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **No Self-Assigned Roles**: Newly registered users creating `/users/{uid}` may ONLY set `role: 'peserta'` (or `perusahaan` via controlled registration? No — strict default `'peserta'`, elevated only by admin or verified bootstrapped admin email `bambang.hendrarso28@guru.sma.belajar.id`).
4. **Admin Directory Isolation**: `/admins/{uid}` is writable only by verified bootstrapped admin or existing admins. Never by regular users.
5. **PII Isolation**: `/users/{uid}` and `/profiles/{uid}` never allow blanket `isSignedIn()` reads. Verified companies can read a profile only when `consentShareWithCompany == true`.
6. **Split Documents & Size Caps**: Participant uploaded documents live under `/profiles/{profileId}/documents/{docKey}` with `dataUrl.size() <= 700000` (safe under Firestore's 1 MB hard limit). Custom logo in `/site_settings/branding` caps `logoDataUrl.size() <= 650000`.
7. **Zero-PII Public Lookups**: `/public_certs/{certNumber}` permits `get` only (no `list`) with zero email/phone/NISN fields. `/trainings/{id}` contains no `enrolledUserIds` array; enrollments live in `/trainings/{id}/enrollments/{uid}`.
8. **Immutable Fields & Timestamps**: `id`, `userId`, `ownerId`, `createdAt`, `submittedAt`, and `companyOwnerId` cannot change on update. `createdAt`/`submittedAt`/`enrolledAt`/`timestamp` must equal `request.time` on create; `updatedAt` must equal `request.time` on update.
9. **Append-Only Audit Logs**: `/audit_logs/{logId}` denies `update` and `delete` for all users (including admins).
10. **Strict List Queries**: Every `allow list` validates `resource.data` directly (never delegates filtering to the client).

## The "Dirty Dozen" Adversarial Payloads
1. **Privilege Escalation on Create**: Regular user creates `/users/uidA` with `{ role: "super_admin", status: "active" }` -> MUST return `PERMISSION_DENIED`.
2. **Role Tampering on Update**: Regular user updates `/users/uidA` changing `role` from `"peserta"` to `"admin_bkk"` -> MUST return `PERMISSION_DENIED`.
3. **Spoofed Unverified Admin Email**: Caller claims email `bambang.hendrarso28@guru.sma.belajar.id` with `email_verified: false` reading `/audit_logs` -> MUST return `PERMISSION_DENIED`.
4. **Shadow Field Injection (Ghost Field)**: User creates `/portfolios/p1` adding undocumented key `{ isVerified: true }` -> MUST return `PERMISSION_DENIED`.
5. **Cross-User Profile Read (IDOR)**: User `uidB` gets `/profiles/uidA` where `consentShareWithCompany == false` -> MUST return `PERMISSION_DENIED`.
6. **Blanket User List Scraping**: Non-admin runs `list` on `/users` without `where('id', '==', uid)` -> MUST return `PERMISSION_DENIED`.
7. **Path ID Poisoning**: User creates `/portfolios/../../bad!id` or 200-char ID -> MUST return `PERMISSION_DENIED`.
8. **Oversized Document Payload (1MB DoW)**: User writes `/profiles/uidA/documents/ktp` with `dataUrl` length 900000 -> MUST return `PERMISSION_DENIED`.
9. **Forged Timestamp**: User creates `/consultations/c1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` -> MUST return `PERMISSION_DENIED`.
10. **Immutable Audit Log Tampering**: Even admin attempts `delete` or `update` on `/audit_logs/log1` -> MUST return `PERMISSION_DENIED`.
11. **Public Certificate Scraping**: Anonymous caller runs `list` on `/public_certs` -> MUST return `PERMISSION_DENIED`.
12. **Terminal State Bypass on Approvals**: Non-admin attempts `update` on `/approvals/a1` changing `status` to `"approved"` -> MUST return `PERMISSION_DENIED`.
