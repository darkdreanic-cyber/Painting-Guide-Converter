# Brushwork Codex — Firestore Security Specification

## Data Invariants
1. Every document in `/paintingGuides/{guideId}` MUST belong strictly to its authenticated, email-verified owner (`ownerId == request.auth.uid`). No cross-user reads or writes are permitted.
2. Every document in `/paintingGuides/{guideId}/images/{imageId}` MUST belong to an existing parent `/paintingGuides/{guideId}` whose `ownerId == request.auth.uid` (Master Gate), and its `guideId` field MUST match the path parameter `{guideId}`.
3. Document IDs (`{guideId}`, `{imageId}`) MUST satisfy `^[a-zA-Z0-9_-]{1,128}$` on single-document operations (`get`, `create`, `update`, `delete`).
4. `ownerId` and `createdAt` are immutable after creation; `createdAt` (on create) and `updatedAt` (on create/update) MUST equal `request.time`.
5. Every string field and array field has explicit `.size()` bounds; unknown "ghost" fields are rejected via `hasAll`/`hasOnly` on create and `affectedKeys().hasOnly(...)` on update.

## The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Create**: Create `/paintingGuides/g1` with `auth == null`.
2. **Unverified Email Write**: Create `/paintingGuides/g1` with `auth.token.email_verified == false`.
3. **Owner Spoofing**: Create `/paintingGuides/g1` where `ownerId != request.auth.uid`.
4. **Cross-User Read**: `get` `/paintingGuides/g1` owned by `userB` while signed in as `userA`.
5. **Blanket List Scraping**: `list` `/paintingGuides` without filtering `ownerId == request.auth.uid`.
6. **Shadow / Ghost Field Injection**: Create or update `/paintingGuides/g1` with an extra field `isAdmin: true`.
7. **Immutable Field Tampering**: Update `/paintingGuides/g1` changing `ownerId` or `createdAt`.
8. **Backdated Timestamp**: Create `/paintingGuides/g1` where `createdAt != request.time` or update where `updatedAt != request.time`.
9. **ID Poisoning**: Create `/paintingGuides/{150-char-invalid-id}` containing illegal characters or exceeding 128 chars.
10. **Oversized String / Denial of Wallet**: Create `/paintingGuides/g1` with `title` length > 200 or `paints.size() > 50`.
11. **Orphaned Subcollection Image**: Create `/paintingGuides/nonexistent/images/img1` where parent guide does not exist.
12. **Cross-Owner Subcollection Hijack**: Create `/paintingGuides/userBGuide/images/img1` as `userA` with `ownerId: userA`.
