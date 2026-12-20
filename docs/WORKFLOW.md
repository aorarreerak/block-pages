# System Workflows — Block Pages

This document describes the core operational workflows implemented in **Block Pages**, aligned with the current backend and frontend source code. Editable diagram sources are stored in [`docs/diagrams/`](./diagrams/).

---

## 1. Registration, Account Activation, and Login Flow

1. **Register (`POST /api/auth/register`)**:
   - Validates `username` (4–20 chars), unique `email`, and `password` (min 8 chars).
   - Hashes password with `bcryptjs` (12 salt rounds).
   - Always creates the account as `role = GENERAL_USER` and `isActive = false` (immune to mass assignment).
2. **Pending Activation**:
   - Login attempts before approval return `HTTP 403 ACCOUNT_INACTIVE`; frontend redirects to `/pending-activation`.
3. **Super Admin Activation (`PATCH /api/admin/users/:id/activate`)**:
   - Super Admin activates the account from `/admin/users`.
4. **Login (`POST /api/auth/login`)**:
   - Issues a Bearer JWT (`Authorization: Bearer <token>`).
   - Subsequent requests verify both JWT validity and live DB status (`isActive = true`, `deletedAt IS NULL`).

Diagram source: [`04_business_workflows.mmd`](./diagrams/04_business_workflows.mmd)

---

## 2. Page Management, Sharing, and Public Publishing Flow

1. **Create & Rename**: Authenticated users create pages (`POST /api/pages`) as `OWNER`. Owners, Editors, and Super Admins can rename titles (`PATCH /api/pages/:id`).
2. **Share (`POST /api/pages/:id/permissions`)**:
   - Restricted to `OWNER` and `SUPER_ADMIN`.
   - Grants `EDITOR` or `VIEWER` to active, non-deleted users; rejects self-sharing, owner-sharing, duplicate permissions (`409`), and inactive users (`400`).
3. **Revoke (`DELETE /api/pages/:id/permissions/:userId`)**:
   - Deletes the permission row and immediately terminates active SSE connections for that user on that page (`access_revoked`).
4. **Publish / Unpublish (`PATCH /api/pages/:id`)**:
   - Restricted to `OWNER` and `SUPER_ADMIN`.
   - First publish generates a unique `publicSlug`. Unauthenticated visitors read `/api/public/pages/:slug` (read-only, zero internal PII/permissions).
   - Unpublishing immediately causes the same public slug URL to return `HTTP 404 PUBLIC_PAGE_NOT_FOUND`.

---

## 3. Block Creation, Nested Toggles, and Transactional Movement Flow

1. **Create (`POST /api/pages/:pageId/blocks`)**:
   - Validates payload by block type (`HEADING`, `TEXT`, `POST`, `IMAGE`, `CHECKLIST`, `TOGGLE`).
   - For `POST`, server assigns `authorName` and `createdAt`. For `IMAGE`, verifies an `uploaded_assets` record owned by the actor.
   - Validates parent is an active `TOGGLE` on the same page and total toggle depth `<= 3`.
   - Acquires container advisory lock (`lockSiblingContainer`), computes fractional `sortOrder` (O(1) `findFirst` for top/bottom; midpoint for before/after), inserts block, logs `CREATE` revision, and broadcasts `block:created` post-commit.
2. **Move (`POST /api/blocks/:id/move`)**:
   - Verifies edit permission on source page (and destination page if cross-page).
   - Acquires deterministic sorted page-tree advisory locks (`lockPageTreesSorted`) and sibling container locks (`lockSiblingContainersSorted`) to prevent deadlocks and concurrent cycles.
   - Runs recursive CTE `fetchSubtreeAll` to reject cycles (`400 CIRCULAR_REFERENCE`) and verify `ancestorToggleDepth + subtreeMaxToggleDepth <= 3`.
   - Updates root block atomically with optimistic version check (`WHERE id = ? AND version = ?`), updates `pageId` on all descendants atomically for cross-page moves, logs `MOVE` revision, commits, and emits isolated SSE events (`block:moved` or `block:moved_out` + `block:moved_in`).

Diagram sources: [`05_block_hierarchy.mmd`](./diagrams/05_block_hierarchy.mmd), [`06_block_movement_flow.mmd`](./diagrams/06_block_movement_flow.mmd)

---

## 4. Soft Delete and 7-Day Restore Flow

1. **Cascade Soft Delete (`DELETE /api/blocks/:id`)**:
   - Under tree + sibling locks, fetches active descendants (`fetchActiveSubtree`), enforces optimistic `version` on the root block first, sets `deletedAt`, `deletedById`, and `deletedRootId = rootId` across the active subtree, and logs `DELETE` revision.
   - Descendants previously deleted separately retain their original `deletedRootId`.
2. **Restore (`POST /api/blocks/:id/restore`)**:
   - Rejects non-delete-roots (`400 NOT_DELETE_ROOT`) and blocks older than 7 days (`410 RESTORE_WINDOW_EXPIRED`).
   - Validates original parent is active (`409 PARENT_UNAVAILABLE` if still deleted) and nesting depth `<= 3`.
   - Restores original `sortOrder` (or places immediately after colliding sibling if exact `sortOrder` was reused), restores descendants matching `deletedRootId`, logs `RESTORE` revision, and broadcasts `block:restored`.

---

## 5. Concurrent Editing (HTTP 409) and Real-Time SSE Flow

1. **SSE Subscription (`GET /api/pages/:pageId/events`)**:
   - Authenticates strictly via `Authorization: Bearer <JWT>` (rejects query-string tokens with `400 TOKEN_IN_QUERY_FORBIDDEN`).
   - Sends `retry: 3000`, `connected`, and `: heartbeat` every 25 seconds; enforces JWT expiration timer (`session_expired`).
2. **Draft Preservation & Optimistic Locking**:
   - When User A updates Block X, `block:updated` is broadcast after DB commit.
   - If User B has unsaved local edits (`dirty = true`), the frontend preserves User B's draft and `baseVersion`.
   - When User B saves, the backend atomic `updateMany` returns `409 VERSION_CONFLICT` with `currentVersion`, opening `ConflictModal` so User B can copy their draft or reload the latest version without losing work.

Diagram sources: [`07_concurrent_editing_sequence.mmd`](./diagrams/07_concurrent_editing_sequence.mmd), [`08_sse_sequence.mmd`](./diagrams/08_sse_sequence.mmd)
