# Final Automated Test Report — Block Pages

รายงานสรุปผลการทดสอบอัตโนมัติทั้งหมดของระบบ Block Pages ทั้งฝั่ง **Backend Integration & Unit Tests (Vitest + Supertest)** และฝั่ง **Full-Stack Automated Browser E2E Tests (Playwright)** ที่รันจริงใน Docker Linux Container

---

## 1. สรุปผลการทดสอบรวม (Executive Summary)

| ชุดทดสอบ | สภาพแวดล้อม | จำนวนไฟล์ | ผ่าน / ทั้งหมด | เวลาที่ใช้ | สถานะ |
|---|---|---:|---:|---:|---|
| **Backend Automated Tests** (Vitest + Supertest) | Docker `node:22-alpine` + `block_pages_test` | 9 | **38 / 38** | ~39.9s | **PASS** |
| **Playwright Full-Stack E2E** (Chromium) | Docker `mcr.microsoft.com/playwright:v1.52.0-noble` + Live Frontend/Backend/DB | 1 | **8 / 8** | 44.3s | **PASS** |
| **Backend Typecheck & Build** (`tsc --noEmit && tsc`) | Docker `node:22-alpine` | — | **0 Errors** | ~5.5s | **PASS** |
| **Frontend Typecheck & Build** (`tsc -b && vite build`) | Docker `node:22-alpine` | — | **0 Errors** | 4.80s | **PASS** |
| **Docker Compose Validation** (`docker compose config --quiet`) | Host Docker Engine | 1 | **Valid** | <1s | **PASS** |
| **Live Cloudinary Storage Integration (Phase 9A)** | Live Cloudinary + Docker Backend/Frontend + Local Dev DB | 2 (API + Playwright) | **21 / 21** (14 API + 7 Playwright) | ~55s | **PASS** |

---

## 2. รายละเอียด Backend Automated Tests (9 ไฟล์ / 38 เคส)

คำสั่งรัน: `docker compose --profile test run --rm --build backend-test` (เชื่อมฐานข้อมูล `block_pages_test` แยกจาก DEV โดยสมบูรณ์ พร้อม `assertTestDatabase()` ป้องกันการล้างข้อมูลผิดฐานข้อมูล)

| ไฟล์ทดสอบ | จำนวนเคส | ขอบเขตที่ทดสอบ | สถานะ |
|---|---:|---|---|
| `src/__tests__/health.test.ts` | 3 | Health check endpoint, DB connectivity, 404 handler | **PASS (3/3)** |
| `src/__tests__/auth.test.ts` | 6 | Register validation (4–20 username, >=8 password), bcrypt hash, privilege escalation/mass assignment, sequential & concurrent duplicate email (409), pending login blocked -> Super Admin activate -> login, invalid/expired JWT | **PASS (6/6)** |
| `src/__tests__/users.test.ts` | 5 | RBAC (General User 403 on Admin API), list/search/filter/pagination without `passwordHash`, update & duplicate email, immediate JWT invalidation after deactivate/delete, self-protection & Last Active Super Admin protection | **PASS (5/5)** |
| `src/__tests__/pages.test.ts` | 4 | Page CRUD & permission-scoped pagination, full Permission Matrix & IDOR prevention, Super Admin override, sharing safeguards (duplicate/self/inactive), revoke immediate loss, ordered nested block tree + deleted exclusion, publish/public read-only/unpublish | **PASS (4/4)** |
| `src/__tests__/blocks.test.ts` | 6 | CRUD ครบ 6 Block Types, server-managed Post metadata, validation boundaries (heading 200, text 10,000, post 5 tags, checklist 50 items), max 3-level toggle nesting, invalid/non-toggle/deleted/cross-page parent, fractional ordering (first/last/between + rebalance), concurrent inserts without collision, Permission Matrix & IDOR | **PASS (6/6)** |
| `src/__tests__/blocksMoveDeleteRestore.test.ts` | 5 | Reorder within parent, move in/out/between toggles without rewriting unaffected siblings, atomic cross-page subtree move + permissions, cycle prevention & max depth after move + rollback, concurrent cross-toggle moves without deadlock, cascade soft delete & 7-day restore (expired -> 410, position collision, unavailable parent) | **PASS (5/5)** |
| `src/__tests__/phase4c.test.ts` | 4 | Concurrent PATCH optimistic locking (1 succeeds, 1 gets 409 `VERSION_CONFLICT`), stale version on Move/Delete/Restore, concurrent mutual toggle move cycle prevention, paginated Revision History (incl. soft-deleted & cross-page redaction), image upload (JPG/PNG/WebP, magic bytes, upload-only & asset ownership) | **PASS (4/4)** |
| `src/__tests__/phase5.test.ts` | 2 | Permission-based search across all 6 block types, deleted block & deleted parent exclusion, pagination/pageId filter, wildcard/SQLi safety, SSE auth/permissions, query token rejected (400), post-commit isolated cross-page events, immediate disconnect on revoke/deactivate | **PASS (2/2)** |
| `src/__tests__/phase7Audit.test.ts` | 3 | **Image upload boundaries**: exact 5 MB (`5,242,880 B`) -> 201, 5 MB + 1 B -> 413, empty 0 B -> 400, truncated 6 B -> 400, MIME/magic mismatch -> 400, HTML/XSS spoofed `.png` -> 400, unauth/Viewer/Outsider rejected; **SSE short-lived JWT expiry** (`session_expired` + cleanup to 0 clients + clean reconnect); **Security headers + SQLi + literal `_` search regression + Public Page 0 PII** | **PASS (3/3)** |

---

## 3. รายละเอียด Playwright Full-Stack Automated E2E Tests (8 สถานการณ์)

- **Test Script:** `e2e/tests/block-pages.spec.ts`
- **Config & Docker Proxy:** `e2e/playwright.config.ts`, `e2e/global-setup.ts`
- **Architecture:** ใช้ **3 Isolated Browser Contexts** (`adminCtx`, `user1Ctx`, `user2Ctx`) + **1 Unauthenticated Context** (`anonCtx`) เชื่อมต่อ Live Frontend (`http://localhost:5173`), Live Backend (`http://localhost:4000/api`) และ PostgreSQL จริง พร้อม `afterAll` ลบ Page และ Soft-delete Test Users อัตโนมัติ

| # | สถานการณ์ทดสอบ | เวลา | สถานะ |
|---|---|---:|---|
| 1 | Register 2 General Users -> Pending Activation -> Login blocked -> Super Admin Activate in `/admin/users` -> Login & RBAC (`/admin/users` restricted for General User) | 6.2s | **PASS** |
| 2 | Page CRUD (Create A & B, Rename A), Unauthorized User 403 -> Share as Viewer (read-only UI) -> Upgrade to Editor (editable UI, no Share/Delete) | 3.5s | **PASS** |
| 3 | Block Editor ครบ 6 Types (Heading, Text, Post + server author, Checklist, Image Modal UI, Nested Toggle L1 -> L2 -> Child Text), **Real Mouse Drag & Drop** (`dragTo` + DOM order verification), **Cross-Page Subtree Move** (A -> B) | 5.7s | **PASS** |
| 4 | Soft Delete Toggle Subtree -> Page Empty -> Open Page Trash -> Restore (3 blocks) -> Verify Toggle & Child returned -> Open Revision History (`Restored` & `Deleted` badges) | 1.9s | **PASS** |
| 5 | Publish Page A -> Open `/p/:slug` in Unauthenticated Browser Context (Read-only badge, blocks visible, zero owner email/edit controls) -> Unpublish -> Public URL returns Page Not Available | 3.5s | **PASS** |
| 6 | Global Permission-Based Search (`/search`) with unique `_` token -> Click result card -> Navigate to `/pages/:id?block=...` | 0.7s | **PASS** |
| 7 | Real-Time SSE across 2 accounts (`Live` badge) -> User 2 unsaved draft -> User 1 commits update -> **User 2 draft preserved** -> User 2 saves stale version -> **HTTP 409 Conflict Modal** with preserved draft -> Reload latest -> **Access Revocation** while User 2 has page open | 3.5s | **PASS** |
| 8 | TH/EN Language Dropdown Switch + localStorage persistence across reload, Mobile Viewport (`390x844`) responsive drawer, **0 uncaught `pageerror` & 0 unexpected 5xx network errors** | 1.5s | **PASS** |

---

## 4. สถานะการทดสอบ Image Upload

| กรณีทดสอบ | ผลลัพธ์ | สภาพแวดล้อม |
|---|---|---|
| JPG / PNG / WebP ถูกต้อง | **PASS** (`201`) | Test Storage Adapter (`NODE_ENV=test`) |
| ขนาดพอดี 5 MB (`5,242,880 bytes`) | **PASS** (`201`) | Test Storage Adapter (`NODE_ENV=test`) |
| ขนาดเกิน 5 MB (`5,242,881 bytes`) | **PASS** (`413 FILE_TOO_LARGE`) | Multer limit + Controller |
| ไฟล์ว่าง (`0 bytes`) | **PASS** (`400 EMPTY_FILE`) | Controller validation |
| ไฟล์เสียหาย / ตัดทอน (`6 bytes`) | **PASS** (`400 INVALID_FILE_SIGNATURE`) | Magic bytes validation |
| นามสกุลปลอม / MIME ไม่ตรง Magic Bytes | **PASS** (`400 INVALID_FILE_SIGNATURE`) | Magic bytes validation |
| ไฟล์ HTML/XSS ปลอมนามสกุล `.png` | **PASS** (`400 INVALID_FILE_SIGNATURE`) | Magic bytes validation |
| Unauthenticated / Viewer / Outsider Upload | **PASS** (`401` / `403`) | Auth + Page Permission check |
| Asset Ownership & External URL Rejection | **PASS** (`403` / `400 IMAGE_NOT_UPLOADED`) | `resolveVerifiedImageAsset` |
| **Live Cloudinary Production Upload (Phase 9A)** | **PASS** (`201` + CDN `200`) | Live Cloudinary (`cloudinary.api.ping()` `ok`, JPG `1376ms`, PNG `1436ms`, WebP `782ms`, Large PNG `1.03 MB` `2365ms`, CDN `immutable, max-age=2592000`) |

---

## 5. รายละเอียดการทดสอบ Phase 9A — Live Cloudinary Integration

- **Environment & Docker Compose:** เพิ่ม `env_file` (`./backend/.env`, `required: false`) ใน `docker-compose.yml` และลบค่า default ว่างที่เคยทับตัวแปร `CLOUDINARY_*` เพื่อให้ `block-pages-backend` รับ Credentials จริงได้โดยไม่กระทบ `DATABASE_URL` ภายใน Docker Network
- **Live Cloudinary API Verification (14/14 PASS):**
  - อัปโหลดไฟล์จริงขึ้น Cloudinary (`folder: block-pages`, HTTPS `res.cloudinary.com`) ครบทั้ง **JPG**, **PNG**, **WebP** และ **Large PNG (1.03 MB <= 5 MB)** ทุกไฟล์ตอบ `201` และโหลดผ่าน Cloudinary CDN ได้ `200 OK` พร้อม Header `cache-control: private, no-transform, immutable, max-age=2592000`
  - ปฏิเสธไฟล์ไม่ถูกต้องครบทุกกรณี: `> 5 MB` (`413 FILE_TOO_LARGE`), `0 bytes` (`400 EMPTY_FILE`), MIME ต้องห้าม `txt/svg/gif` (`400 INVALID_FILE_TYPE`), ไฟล์ปลอม/XSS HTML/MIME mismatch/truncated (`400 INVALID_FILE_SIGNATURE`)
  - สร้าง `IMAGE` Block บันทึกลง Database ถูกต้อง, Publish แล้วแสดงรูปบน Public Page (`/api/public/pages/:slug`) โดยไม่รั่วไหล PII, Unpublish แล้วตอบ `404`
  - ตรวจสิทธิ์ & Asset Ownership: Unauthenticated (`401`), Outsider (`403`), Viewer upload (`403`) / read (`200`), External URL (`400 IMAGE_NOT_UPLOADED`), อ้างอิง Asset ของผู้อื่นข้ามหน้า (`403 UNAUTHORIZED_ASSET_REFERENCE`), URL ไม่ตรง Asset (`400 INVALID_ASSET_REFERENCE`), Editor แก้ไข `alt`/`caption` และอัปโหลดเพิ่มได้ (`200`/`201`), Revoke แล้วถูกปฏิเสธทันที (`403`)
- **Playwright Live Browser Verification (7/7 PASS):**
  - ทดสอบผ่านหน้าเว็บจริง (`ImageUploadModal`): ปฏิเสธ `.txt` ฝั่ง Client, อัปโหลด PNG ขึ้น Cloudinary จริง (`1443ms`) พร้อมแสดง Preview (`160x120`), สร้าง Image Block (`201`), Reload แล้วยังแสดงรูปและ Caption ครบ (`0ms` browser cache hit), ผู้ไม่มีสิทธิ์เห็น `Access Denied` และไม่พบรูป (`0 images`), เปิด Public Page `/p/:slug` ใน Unauthenticated Context รูปโหลดสมบูรณ์ (`70ms`, `872 B`, 0 PII), **0 `pageerror` & 0 `5xx`**
- **Image Loading Performance Optimization:** เพิ่ม `loading="lazy"` และ `decoding="async"` ให้ `<img>` ใน `frontend/src/components/editor/BlockItem.tsx` และ `frontend/src/pages/PublicPageView.tsx` แล้ว build/verify ผ่าน Playwright จริง (`0` TypeScript/Vite build errors)
- **Cleanup:** ล้างข้อมูลและรูปภาพทดสอบทั้งหมดทั้งใน Cloudinary (`uploader.destroy(..., { invalidate: true })`) และ Local Development Database (`0` test assets/pages/users คงเหลือ) โดยไม่กระทบข้อมูลเดิมในระบบ
