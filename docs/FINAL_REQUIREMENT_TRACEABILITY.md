# Final Requirement Traceability Matrix — Block Pages

เอกสารนี้ตรวจสอบความสอดคล้องระหว่าง **Requirement ต้นฉบับ (PDF ใน `requirements/`)** กับ **Source Code จริง (Backend + Frontend)** และ **หลักฐานการทดสอบอัตโนมัติ (Vitest + Supertest และ Playwright E2E)** โดยไม่สรุปจากรายงาน Phase ก่อนหน้าเพียงอย่างเดียว

---

## สรุปภาพรวม (Summary)

| หมวดหมู่ | จำนวนข้อกำหนด | PASS | FAIL | NOT VERIFIED |
|---|---:|---:|---:|---:|
| 1. Register & User Activation | 5 | 5 | 0 | 0 |
| 2. Login & Token Authentication | 3 | 3 | 0 | 0 |
| 3. Role & Backend Authorization | 4 | 4 | 0 | 0 |
| 4. Page Management, Sharing & Public Page | 7 | 7 | 0 | 0 |
| 5. Block Management (6 Types, Tree, Ordering, Move, Delete/Restore, 409, Revisions) | 15 | 15 | 0 | 0 |
| 6. Search | 2 | 2 | 0 | 0 |
| 7. Optional Features (SSE, OpenAPI, Unit Tests, Docker Compose) | 4 | 4 | 0 | 0 |
| 8. Deployment & Submission Deliverables | 3 | 0 | 0 | 3 (รอ Phase ถัดไป) |
| **รวมทั้งหมด** | **43** | **40** | **0** | **3** |

> **หมายเหตุ:** รายการ `NOT VERIFIED` คงเหลือ 3 ข้อเฉพาะส่วน **Cloud Production Deployment** (`DEP-1` ถึง `DEP-3`: GitHub Repo Link, Live Deployed URL และ Production Test Accounts) ส่วน **Live Cloudinary Upload (`FR-5.4b`)** ได้รับการทดสอบจริงครบถ้วนแล้วใน Phase 9A (`PASS`)

---

## ตาราง Requirement Traceability Matrix

### 1) Register (สมัครสมาชิก)

| ID | Requirement จาก PDF | Implementation (Source Code) | Test Evidence | สถานะ |
|---|---|---|---|---|
| FR-1.1 | ผู้ใช้สามารถสมัครสมาชิกใหม่ได้ | `POST /api/auth/register` (`backend/src/modules/auth/auth.service.ts`), `frontend/src/pages/RegisterPage.tsx` | `auth.test.ts` (6 tests), Playwright E2E Test 1 | **PASS** |
| FR-1.2 | Username ความยาว 4–20 ตัวอักษร | `auth.schema.ts` (`z.string().trim().min(4).max(20)`), Prisma `@db.VarChar(20)` | `auth.test.ts` boundary validation | **PASS** |
| FR-1.3 | Email ไม่ซ้ำกับผู้ใช้คนอื่น | Prisma `@unique` + `auth.service.ts` check + `P2002` catch -> `409 EMAIL_ALREADY_EXISTS` | `auth.test.ts` sequential & concurrent duplicate email | **PASS** |
| FR-1.4 | Password อย่างน้อย 8 ตัวอักษร และเก็บแบบ Hash | `auth.schema.ts` (`min(8)`), `bcryptjs.hash(password, 12)` (`BCRYPT_ROUNDS = 12`) | `auth.test.ts` verifies `$2b$12$` hash & no `passwordHash` in response | **PASS** |
| FR-1.5 | Super Admin ต้อง Active User ก่อนจึงใช้งานได้ | `auth.service.ts` บังคับ `role: GENERAL_USER, isActive: false`; `PATCH /api/admin/users/:id/activate` | `auth.test.ts`, Playwright E2E Test 1 (Pending -> Activate -> Login) | **PASS** |

### 2) Login (เข้าสู่ระบบ)

| ID | Requirement จาก PDF | Implementation (Source Code) | Test Evidence | สถานะ |
|---|---|---|---|---|
| FR-2.1 | เข้าสู่ระบบด้วย Email และ Password แล้วได้รับ Token | `POST /api/auth/login`, `utils/jwt.ts` (`signAccessToken`), `LoginPage.tsx` | `auth.test.ts`, Playwright E2E Test 1 | **PASS** |
| FR-2.2 | User ที่ยังไม่ถูก Active ต้องเข้าสู่ระบบไม่ได้ | `auth.service.ts` (`!user.isActive` -> `403 ACCOUNT_INACTIVE`), `auth.middleware.ts` | `auth.test.ts`, Playwright E2E Test 1 | **PASS** |
| FR-2.3 | ปฏิเสธ User ที่ถูกลบ / Invalid & Expired JWT | `auth.service.ts` (`deletedAt !== null` -> `403`), `auth.middleware.ts` (`401`) | `auth.test.ts`, `users.test.ts` (token invalidation after deactivate/delete) | **PASS** |

### 3) Role & Authorization

| ID | Requirement จาก PDF | Implementation (Source Code) | Test Evidence | สถานะ |
|---|---|---|---|---|
| FR-3.1 | Super Admin จัดการข้อมูล User (Active, แก้ไข, ลบ) | `backend/src/modules/users/users.routes.ts` (`requireSuperAdmin`), `AdminUsersPage.tsx` | `users.test.ts` (5 tests), Playwright E2E Test 1 | **PASS** |
| FR-3.2 | Super Admin จัดการ Page ได้ทุกหน้า | `pagePermission.middleware.ts` (`SUPER_ADMIN` rank = 4), `pages.service.ts` | `pages.test.ts`, `blocks.test.ts` | **PASS** |
| FR-3.3 | General User สร้าง/จัดการ Page ของตัวเอง และแชร์เป็น Editor/Viewer | `pages.routes.ts`, `pages.service.ts`, `SharePublishModal.tsx` | `pages.test.ts` (4 tests), Playwright E2E Test 2 | **PASS** |
| FR-3.4 | ตรวจสิทธิ์ที่ Backend ทุก API ผู้ไม่มีสิทธิ์ต้องไม่เห็นข้อมูล Page | `requireAuth`, `requireSuperAdmin`, `requirePagePermission`, DB-level filtering ใน Search/List | `pages.test.ts`, `blocks.test.ts`, `phase5.test.ts`, Playwright E2E Test 2 | **PASS** |

### 4) Page Management (จัดการหน้า)

| ID | Requirement จาก PDF | Implementation (Source Code) | Test Evidence | สถานะ |
|---|---|---|---|---|
| FR-4.1 | Create สร้าง Page ใหม่ | `POST /api/pages` (`pages.service.ts`), `WorkspaceHomePage.tsx` | `pages.test.ts`, Playwright E2E Test 2 | **PASS** |
| FR-4.2 | Read แสดงรายการ Page ที่ผู้ใช้เข้าถึงได้ (แบ่งหน้า) | `GET /api/pages?page=&limit=&scope=&search=` | `pages.test.ts` pagination & scoping | **PASS** |
| FR-4.3 | Read by ID แสดงข้อมูล Page พร้อม Block เป็น Tree เรียงลำดับแล้ว | `GET /api/pages/:id`, `utils/blockTree.ts` (`buildBlockTree`) | `pages.test.ts`, `blocks.test.ts` | **PASS** |
| FR-4.4 | Update แก้ไขชื่อ Page | `PATCH /api/pages/:id` (Owner/Super Admin/Editor) | `pages.test.ts`, Playwright E2E Test 2 | **PASS** |
| FR-4.5 | แชร์ Page (Share / List / Update Role / Revoke) | `/api/pages/:id/permissions` (`GET/POST/PATCH/DELETE`), `SharePublishModal.tsx` | `pages.test.ts`, Playwright E2E Test 2 & 7 | **PASS** |
| FR-4.6 | Delete Page เฉพาะเจ้าของ Page และ Super Admin | `DELETE /api/pages/:id` (`requirePagePermission('OWNER')`) | `pages.test.ts` (Editor & Viewer rejected with 403) | **PASS** |
| FR-4.7 | Page ที่ Publish แล้วเปิดอ่านได้โดยไม่ต้องเข้าสู่ระบบ (Read-only) | `GET /api/public/pages/:slug` (No Auth), `PublicPageView.tsx` (`/p/:slug`), Unpublish returns 404 | `pages.test.ts`, `phase7Audit.test.ts` (0 PII), Playwright E2E Test 5 | **PASS** |

### 5) Block Management (จัดการ Block)

| ID | Requirement จาก PDF | Implementation (Source Code) | Test Evidence | สถานะ |
|---|---|---|---|---|
| FR-5.1 | `heading`: `level` 1–3, `text` ไม่เกิน 200 ตัวอักษร | `blocks.schema.ts` (`headingDataSchema`), `BlockItem.tsx` | `blocks.test.ts`, Playwright E2E Test 3 | **PASS** |
| FR-5.2 | `text`: `text` ไม่เกิน 10,000 ตัวอักษร | `blocks.schema.ts` (`textDataSchema`), `BlockItem.tsx` | `blocks.test.ts`, Playwright E2E Test 3 | **PASS** |
| FR-5.3 | `post`: `title` บังคับ, `body`, `tags` ไม่เกิน 5 อัน, ระบบบันทึกชื่อผู้เขียนและวันที่สร้างเอง | `blocks.schema.ts` (`postDataSchema`), `blocks.service.ts` L312–318 & L452–462 | `blocks.test.ts` (server-managed authorName/createdAt immutable), Playwright E2E Test 3 | **PASS** |
| FR-5.4 | `image`: `url, alt, caption` อัปโหลดผ่านระบบ (JPG/PNG/WebP <= 5 MB) — API & Test Storage | `POST /api/uploads/images` (`uploads.controller.ts`, `imageStorage.ts`), `resolveVerifiedImageAsset` | `phase4c.test.ts`, `phase7Audit.test.ts` (5 MB exact / >5 MB / 0 B / corrupt / spoofed MIME / RBAC) | **PASS** |
| FR-5.4b | `image`: Live Cloudinary Production Storage Upload | `imageStorage.ts` (`cloudinary.uploader.upload_stream`), `docker-compose.yml` (`env_file`), `BlockItem.tsx` & `PublicPageView.tsx` (`loading="lazy" decoding="async"`) | Phase 9A Live Verification: 14/14 API tests (JPG/PNG/WebP/1.03MB, rejections, DB, Public Page, RBAC/Ownership) + 7/7 Playwright Live Browser tests (Upload, Reload, Access Denied, Public `/p/:slug`, 0 errors) | **PASS** |
| FR-5.5 | `checklist`: `items (text, done)` ไม่เกิน 50 รายการ | `blocks.schema.ts` (`checklistDataSchema`), `BlockItem.tsx` | `blocks.test.ts` (50 ok, 51 rejected), Playwright E2E Test 3 | **PASS** |
| FR-5.6 | `toggle`: `title, collapsed`, มี Block ลูกได้ ซ้อนได้สูงสุด 3 ชั้น | `blocks.schema.ts`, `blocks.service.ts` (`MAX_TOGGLE_DEPTH = 3`) | `blocks.test.ts`, `blocksMoveDeleteRestore.test.ts`, Playwright E2E Test 3 | **PASS** |
| FR-5.7 | Create เพิ่ม Block ในตำแหน่งที่ต้องการ (บนสุด, ต่อจาก Block ใด, ภายใน toggle) | `POST /api/pages/:pageId/blocks` (`position`, `afterBlockId`, `beforeBlockId`, `parentId`) | `blocks.test.ts`, Playwright E2E Test 3 | **PASS** |
| FR-5.8 | Update แก้ไขข้อมูล Block (เฉพาะ Owner / Editor / Super Admin) | `PATCH /api/blocks/:id` (`blocks.service.ts`) | `blocks.test.ts`, Playwright E2E Test 2 & 3 | **PASS** |
| FR-5.9 | Move ย้ายลำดับ, ย้ายเข้า/ออกจาก toggle, ย้ายข้าม Page พร้อม Block ลูก | `POST /api/blocks/:id/move` (`blocks.service.ts`), `MoveBlockModal.tsx`, Drag & Drop | `blocksMoveDeleteRestore.test.ts`, Playwright E2E Test 3 (Mouse Drag & Drop + Cross-Page) | **PASS** |
| FR-5.10 | ห้ามย้าย Block เข้าไปอยู่ภายใน Block ลูกของตัวเอง (Cycle Prevention) | `blocks.service.ts` (`fetchSubtreeAll` + `lockPageTreesSorted`) | `blocksMoveDeleteRestore.test.ts`, `phase4c.test.ts` (concurrent mutual toggle move) | **PASS** |
| FR-5.11 | การย้าย 1 ครั้งไม่ควรต้องแก้ไขลำดับของทุก Block ในหน้า | `utils/ordering.ts` (Sparse/Fractional `Decimal(30,15)` step 1024, midpoint, local rebalance only when gap <= `1e-12`) | `blocks.test.ts`, `blocksMoveDeleteRestore.test.ts` (verifies unaffected siblings unchanged) | **PASS** |
| FR-5.12 | Delete ลบ Block (รวม Block ลูก) และกู้คืนได้ภายใน 7 วัน กลับตำแหน่งเดิม | `DELETE /api/blocks/:id`, `POST /api/blocks/:id/restore`, `GET /api/pages/:pageId/blocks/trash` | `blocksMoveDeleteRestore.test.ts` (cascade, <=7d, >7d -> 410, collision, parent unavailable), Playwright E2E Test 4 | **PASS** |
| FR-5.13 | Concurrent Editing 2 คนแก้ Block เดียวกัน -> ไม่บันทึกทับ (409 Conflict) | Atomic `updateMany({ where: { id, version } })` -> `409 VERSION_CONFLICT`, `ConflictModal.tsx` | `phase4c.test.ts` (concurrent PATCH), Playwright E2E Test 7 (Draft Preservation + 409) | **PASS** |
| FR-5.14 | แสดงประวัติการแก้ไขของแต่ละ Block (ใครแก้, เมื่อไร, ข้อมูลก่อน/หลัง) | `GET /api/blocks/:id/revisions`, `BlockRevision` table, `RevisionHistoryModal.tsx` | `phase4c.test.ts` (incl. cross-page redaction), Playwright E2E Test 4 | **PASS** |

### 6) Search

| ID | Requirement จาก PDF | Implementation (Source Code) | Test Evidence | สถานะ |
|---|---|---|---|---|
| FR-6.1 | ค้นหาข้อความใน Block จากทุก Page ที่ผู้ใช้มีสิทธิ์ | `GET /api/search` (`search.service.ts` DB-level CTE), `SearchPage.tsx` | `phase5.test.ts`, `phase7Audit.test.ts` (SQLi + `_` escape), Playwright E2E Test 6 | **PASS** |
| FR-6.2 | ไม่รวม Block ที่ถูกลบ (และ Block ภายใต้ Parent ที่ถูกลบ) | Top-down recursive CTE filtering `deleted_at IS NULL` at every level | `phase5.test.ts` | **PASS** |

### 7) Optional Features

| ID | Requirement จาก PDF | Implementation (Source Code) | Test Evidence | สถานะ |
|---|---|---|---|---|
| OPT-1 | แจ้งเตือนแบบ Real-time (SSE) เมื่อมีคนแก้ไข Page ที่เปิดอยู่ | `GET /api/pages/:pageId/events` (`sseHub.ts`, Bearer header only, heartbeat, expiry, revoke), `frontend/src/lib/sse.ts` | `phase5.test.ts`, `phase7Audit.test.ts` (expiry + reconnect), Playwright E2E Test 7 | **PASS** |
| OPT-2 | เอกสาร API (Swagger / OpenAPI) | `backend/src/config/swagger.ts` (21 OpenAPI paths), `/api/docs` & `/api/docs.json` | Verified live HTTP 200 at `http://localhost:4000/api/docs` | **PASS** |
| OPT-3 | Unit/Integration Test การเรียงลำดับ, การย้าย Block และการแก้ไขพร้อมกัน | `blocks.test.ts`, `blocksMoveDeleteRestore.test.ts`, `phase4c.test.ts` | 9 test files, **38/38 tests PASS** in Docker (`block_pages_test`) | **PASS** |
| OPT-4 | Docker Compose สำหรับรันระบบทั้งหมดด้วยคำสั่งเดียว | `docker-compose.yml` (`postgres`, `backend`, `frontend`, `backend-test` profile) | `docker compose config --quiet` valid, all 3 runtime services running cleanly | **PASS** |

### 8) Remark / Deployment Deliverables (รอขั้นตอนถัดไป)

| ID | รายการตาม PDF Remark | สถานะ | หมายเหตุ |
|---|---|---|---|
| DEP-1 | GitHub Repository Link | **NOT VERIFIED** | Git เป็น Read-only ใน Phase 7 — ผู้พัฒนาจะ Commit/Push เอง |
| DEP-2 | Live Deployed API Base URL + Docs | **NOT VERIFIED** | รอขั้นตอน Production Deployment (Vercel + Render + Neon) |
| DEP-3 | Production Test Accounts (1 Super Admin + >= 2 General Users) | **NOT VERIFIED** | Seed script พร้อมแล้ว รอ Deploy & Seed บน Neon Production DB |
