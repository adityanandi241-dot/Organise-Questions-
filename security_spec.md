# Security Specification — TopicBank Firestore Rules

## 1. Data Invariants

1. **Strict Ownership Isolation**: Every `Topic` (`/users/{userId}/topics/{topicId}`) and `Question` (`/users/{userId}/questions/{questionId}`) belongs exclusively to `userId == request.auth.uid`, and `ownerId` inside the document must equal `request.auth.uid` and `userId`.
2. **Verified Identity Mandate**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Referential Integrity**: A `Question` with a non-empty `topicId` cannot be created or updated unless `/users/{userId}/topics/{topicId}` exists. An empty `topicId` (`""`) explicitly represents Uncategorized.
4. **Schema & Volumetric Bounds**: All fields are strictly allowlisted via `hasAll` and `hasOnly` on create, and `affectedKeys().hasOnly(...)` on action-based updates. Every string has explicit `.size()` bounds matching `firebase-blueprint.json`.
5. **Immutable & Server-Validated Timestamps**: `ownerId` and `createdAt` are immutable after create; `createdAt` on create and `updatedAt` on create/update must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Read/Write**: `request.auth == null` attempting `get`/`create` on `/users/u1/topics/t1`. Must return `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `request.auth = { uid: "u1", token: { email_verified: false } }` attempting `create` on `/users/u1/topics/t1`. Must return `PERMISSION_DENIED`.
3. **Cross-User Read (PII/Data Leak)**: `u2` attempting `get` or `list` on `/users/u1/questions`. Must return `PERMISSION_DENIED`.
4. **Identity Spoofing on Create**: `u1` creating `/users/u1/topics/t1` with `{ ownerId: "u2", name: "Math", description: "", createdAt: request.time, updatedAt: request.time }`. Must return `PERMISSION_DENIED`.
5. **Shadow Field Injection on Create**: `u1` creating `/users/u1/topics/t1` with extra ghost key `isAdmin: true`. Must return `PERMISSION_DENIED`.
6. **Document ID Poisoning**: `u1` creating `/users/u1/topics/bad$id..1500chars` failing `isValidId()`. Must return `PERMISSION_DENIED`.
7. **Volumetric String Overflow**: `u1` creating `/users/u1/topics/t1` with `name` of 81+ chars or `Question` with `text` of 2001+ chars. Must return `PERMISSION_DENIED`.
8. **Orphaned Topic Reference**: `u1` creating `/users/u1/questions/q1` with `topicId: "nonexistent_topic"`. Must return `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: `u1` creating `/users/u1/questions/q1` with `createdAt` != `request.time`. Must return `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: `u1` updating `/users/u1/topics/t1` attempting to alter `ownerId` or `createdAt`. Must return `PERMISSION_DENIED`.
11. **Shadow Update Injection**: `u1` updating `/users/u1/questions/q1` with an extra key `verified: true` alongside `topicId`. Must return `PERMISSION_DENIED`.
12. **Value Poisoning on Allowed Key**: `u1` updating `/users/u1/questions/q1` setting `text` to a boolean `true` or an empty string `""`. Must return `PERMISSION_DENIED`.
