# Technical Decisions & Architecture Trade-offs — Block Pages

This document records the key engineering decisions made in **Block Pages**, including alternatives evaluated, concrete benefits, and known limitations.

---

## 1. Modular Monolith vs. Microservices
- **Decision:** Modular Monolith (`backend/src/modules/{auth,users,pages,blocks,uploads,search,realtime,health}`) backed by a single PostgreSQL database.
- **Alternative Considered:** Microservices (separate Auth, Page, Block, Search, and Realtime services).
- **Rationale & Benefits:** Cross-page subtree moves, optimistic locking, revision logging, and permission-scoped recursive CTE search all require single-transaction ACID consistency. A Modular Monolith guarantees atomic transactions with zero distributed-saga complexity while maintaining clean module boundaries.
- **Limitations:** Scales vertically first; horizontal multi-instance scaling requires externalizing the in-memory SSE hub and rate limiter.

## 2. PostgreSQL + JSONB for Typed Block Payloads
- **Decision:** Single `blocks` table storing validated type-specific payloads in `data JSONB` alongside a denormalized `search_text TEXT` column.
- **Alternative Considered:** Six separate subtype tables (`heading_blocks`, `text_blocks`, `post_blocks`, etc.) joined at read time.
- **Rationale & Benefits:** Fetching an entire page's block tree requires a single indexed query (`blocks_page_id_deleted_at_parent_id_sort_order_idx`), avoiding 6-way outer joins while Zod schemas (`blocks.schema.ts`) enforce strict per-type validation at runtime.
- **Limitations:** Structural constraints inside `data` are enforced at the application layer (Zod) rather than individual SQL columns.

## 3. Self-Referencing `parent_id` + Recursive CTEs
- **Decision:** Adjacency list (`blocks.parent_id -> blocks.id`) paired with PostgreSQL `WITH RECURSIVE` CTEs and O(N) in-memory tree assembly (`buildBlockTree.ts`).
- **Alternative Considered:** Nested Sets or Materialized Path.
- **Rationale & Benefits:** Moving a subtree updates only the root's `parent_id` (and `page_id` on cross-page moves) rather than rewriting left/right bounds across the entire page. With toggle depth capped at 3 levels (`MAX_TOGGLE_DEPTH = 3`), recursive CTE depth is strictly bounded and fast (`0.261 ms` for 216 blocks).

## 4. Sparse / Fractional Ordering (`DECIMAL(30,15)`)
- **Decision:** `sort_order DECIMAL(30,15)` with initial step `1024`, O(1) `findFirst` fast path for top/bottom inserts, midpoint calculation for before/after inserts, and local sibling rebalancing only when adjacent gap `<= 1e-12`.
- **Alternative Considered:** Contiguous integer positions (`1, 2, 3, ...`) or LexoRank strings.
- **Rationale & Benefits:** Standard inserts and moves update only 1 row without rewriting unrelated siblings, directly satisfying the specification. PostgreSQL `DECIMAL(30,15)` provides exact arbitrary-precision arithmetic without floating-point rounding drift.
- **Limitations:** Repeated insertions at the exact same midpoint (~50+ consecutive splits) eventually trigger a localized sibling container rebalance inside the transaction.

## 5. Optimistic Locking (Atomic `version` Check + HTTP 409)
- **Decision:** Mandatory `version` parameter on block Update, Move, Delete, and Restore, enforced atomically via `updateMany({ where: { id, version, deletedAt } })`.
- **Alternative Considered:** Pessimistic row locks (`SELECT ... FOR UPDATE` held across edits) or Last-Write-Wins.
- **Rationale & Benefits:** Prevents silent overwrites without holding database connections open during user think-time, returning HTTP `409 VERSION_CONFLICT` with `currentVersion` so the UI preserves drafts and lets users resolve conflicts safely.

## 6. Deterministic Sorted PostgreSQL Advisory Locks
- **Decision:** Transaction-scoped `pg_advisory_xact_lock(hashtext(...))` acquired in lexicographical order (`lockPageTreesSorted` and `lockSiblingContainersSorted`).
- **Alternative Considered:** `SERIALIZABLE` isolation with application retry loops.
- **Rationale & Benefits:** Deterministically prevents deadlocks during concurrent cross-page moves, eliminates mutual-toggle cycle races, and prevents sibling `sortOrder` collisions with zero retry storm overhead.

## 7. Atomic Cross-Page Subtree Movement
- **Decision:** Update `page_id` on all descendant blocks in the same transaction as the moved root block.
- **Alternative Considered:** Deriving `page_id` only from the root ancestor at read time.
- **Rationale & Benefits:** Keeps `blocks.page_id` authoritative for single-query page tree reads, permission checks, Trash queries, and search indexing.

## 8. Soft Delete (`deleted_root_id`) & Cross-Page Revision Redaction
- **Decision:** Tag cascade-deleted blocks with `deleted_root_id = rootId` and store Before/After JSONB snapshots in `block_revisions` with batched cross-page permission filtering on read.
- **Rationale & Benefits:** Restoring a parent toggle restores only children deleted together with it (never resurrecting children deleted separately earlier), and revision history never leaks content from unauthorized source pages.

## 9. Server-Sent Events (SSE) over `fetch` + Bearer Header vs. WebSockets
- **Decision:** Unidirectional SSE (`GET /api/pages/:pageId/events`) using `fetch()` + `ReadableStream` with `Authorization: Bearer <JWT>`.
- **Alternative Considered:** WebSockets (Socket.io) or native `EventSource` with query-string token.
- **Rationale & Benefits:** Mutations already go through standard REST endpoints; SSE provides lightweight server-to-client push over plain HTTP/TLS without WebSocket upgrade complexity and avoids exposing JWTs in URL query strings.
- **Limitations:** In-memory `SseHub` broadcasts within a single Node.js instance; multi-instance deployments should back `SseHub` with PostgreSQL `LISTEN/NOTIFY` or Redis Pub/Sub.
