# Requirements Specification — Block Pages

> เอกสารนี้สรุป Functional Requirements, Non-Functional Requirements, Optional Features, Assumptions และ Requirement Traceability Matrix จากเอกสารโจทย์ต้นฉบับเพื่อใช้เป็นแหล่งอ้างอิงกลางตลอดการพัฒนา

---

## 1. Functional Requirements

### FR-01: User Registration (สมัครสมาชิก)
- **FR-01.1**: ผู้ใช้สามารถสมัครสมาชิกใหม่ผ่าน API ด้วย `username`, `email`, `password`
- **FR-01.2**: `username` ต้องมีความยาวระหว่าง 4 – 20 ตัวอักษร
- **FR-01.3**: `email` ต้องอยู่ในรูปแบบอีเมลที่ถูกต้องและห้ามซ้ำกับผู้ใช้คนอื่นในระบบ
- **FR-01.4**: `password` ต้องมีความยาวอย่างน้อย 8 ตัวอักษร และต้องจัดเก็บแบบ Hash (`bcrypt`) เท่านั้น
- **FR-01.5**: บัญชีที่สมัครใหม่จะมีสถานะเริ่มต้นเป็น `isActive = false` และ `role = GENERAL_USER`
- **FR-01.6**: ต้องรอให้ `SUPER_ADMIN` ทำการ Activate บัญชีก่อนจึงจะสามารถเข้าสู่ระบบและใช้งานได้

### FR-02: Authentication & Login (เข้าสู่ระบบ)
- **FR-02.1**: ผู้ใช้สามารถเข้าสู่ระบบด้วย `email` และ `password` และได้รับ JWT Access Token สำหรับเรียกใช้งาน API
- **FR-02.2**: ผู้ใช้ที่ยังไม่ได้รับการ Activate (`isActive = false`) หรือถูกลบ ต้องไม่สามารถเข้าสู่ระบบได้ (HTTP `403 Forbidden`)

### FR-03: Role-Based Access Control (RBAC) & User Management
- **FR-03.1**: `SUPER_ADMIN` สามารถจัดการข้อมูลผู้ใช้ได้ทั้งหมด ได้แก่ ดูรายการผู้ใช้, Activate/Deactivate, แก้ไขข้อมูลผู้ใช้ และลบผู้ใช้
- **FR-03.2**: `SUPER_ADMIN` สามารถจัดการ Page ได้ทุกหน้าในระบบ (Read, Update, Delete, Share, Publish และจัดการ Block)
- **FR-03.3**: `GENERAL_USER` สามารถสร้างและจัดการ Page ของตนเอง (ในฐานะ Owner) และแชร์ Page ให้ผู้อื่นเป็น `EDITOR` (แก้ไขได้) หรือ `VIEWER` (อ่านอย่างเดียว)
- **FR-03.4**: ต้องตรวจสอบสิทธิ์ที่ Backend ทุก Endpoint ที่ต้องการสิทธิ์ ผู้ที่ไม่มีสิทธิ์ใน Page ต้องไม่สามารถเข้าถึงหรือเห็นข้อมูลของ Page นั้นได้

### FR-04: Page Management (จัดการหน้า)
- **FR-04.1 (Create)**: ผู้ใช้ที่เข้าสู่ระบบสามารถสร้าง Page ใหม่ได้ โดยผู้สร้างจะเป็น Owner ของ Page นั้น
- **FR-04.2 (Read List)**: แสดงรายการ Page ที่ผู้ใช้มีสิทธิ์เข้าถึง (Owned + Shared สำหรับ General User, ทั้งหมดสำหรับ Super Admin) พร้อม Pagination (`page`, `limit`, `total`, `totalPages`)
- **FR-04.3 (Read by ID)**: แสดงข้อมูล Page พร้อม Block ทั้งหมดที่ยังไม่ถูกลบในรูปแบบโครงสร้าง Tree ที่เรียงลำดับอย่างถูกต้อง
- **FR-04.4 (Update)**: แก้ไขชื่อ Page (`title`), จัดการการแชร์ (`EDITOR` / `VIEWER`), และตั้งค่า Publish (`isPublished`)
- **FR-04.5 (Delete)**: ลบ Page ได้เฉพาะเจ้าของ Page (Owner) และ `SUPER_ADMIN` เท่านั้น
- **FR-04.6 (Public Page)**: Page ที่ตั้งค่า Publish (`isPublished = true`) ต้องสามารถเปิดอ่านได้โดยไม่ต้องเข้าสู่ระบบ (Read-only)

### FR-05: Block Management (จัดการ Block)
- **FR-05.1 (Block Types & Validation)**: รองรับ Block 6 ชนิด พร้อมการ Validate ข้อมูลตามชนิดดังนี้:

| Block Type | Data Fields | Validation Rules |
| :--- | :--- | :--- |
| `heading` | `level`, `text` | `level` เป็นจำนวนเต็ม 1–3, `text` ห้ามว่างและไม่เกิน 200 ตัวอักษร |
| `text` | `text` | ความยาวไม่เกิน 10,000 ตัวอักษร |
| `post` | `title`, `body`, `tags` (+ `authorName`, `createdAt` จากระบบ) | `title` บังคับกรอก, `tags` ไม่เกิน 5 รายการ, ระบบบันทึกชื่อผู้เขียนและวันที่สร้างให้อัตโนมัติ |
| `image` | `url`, `alt`, `caption` | รูปภาพต้องอัปโหลดผ่านระบบเท่านั้น (รองรับ `jpg`/`jpeg`, `png`, `webp` ขนาดไม่เกิน 5 MB) |
| `checklist` | `items: [{ text, done }]` | `items` ไม่เกิน 50 รายการ, แต่ละรายการมี `text` (string) และ `done` (boolean) |
| `toggle` | `title`, `collapsed` | สามารถมี Block ลูกอยู่ภายในได้ ซ้อน Toggle ได้สูงสุด 3 ชั้น |

- **FR-05.2 (Create)**: สามารถเพิ่ม Block ในตำแหน่งที่ต้องการได้ ได้แก่ บนสุด, ต่อจาก Block ใด Block หนึ่ง (`afterBlockId`), หรือภายใน `toggle` (`parentId`)
- **FR-05.3 (Update)**: แก้ไขข้อมูล Block ได้เฉพาะ Owner ของ Page, `EDITOR`, และ `SUPER_ADMIN`
- **FR-05.4 (Move)**:
  - ย้ายลำดับ Block ภายใน Parent เดิมได้
  - ย้ายเข้า / ออกจาก `toggle` ได้
  - ย้ายข้ามไปยัง Page อื่นได้ โดย Block ลูกทั้งหมดต้องย้ายตามไปด้วย
  - **Cycle Prevention**: ห้ามย้าย Block เข้าไปอยู่ภายในตัวมันเองหรือ Block ลูกหลานของตัวเอง
  - **Nesting Depth Validation**: การย้ายต้องไม่ทำให้ระดับการซ้อนของ `toggle` เกิน 3 ชั้น
  - **Sparse/Fractional Ordering**: การย้าย 1 ครั้ง ต้องไม่แก้ไขลำดับของทุก Block ในหน้า (อัปเดตเฉพาะ Block ที่ย้าย ยกเว้นกรณีช่องว่างระหว่างค่าลำดับแคบเกินเกณฑ์ซึ่งจะ Rebalance เฉพาะพี่น้องใน Parent เดียวกัน)
- **FR-05.5 (Soft Delete & Restore)**:
  - ลบ Block แบบ Soft Delete (รวม Block ลูกทั้งหมดที่อยู่ภายใน)
  - กู้คืน (Restore) ได้ภายใน 7 วันนับจากเวลาที่ลบ โดยกลับไปอยู่ตำแหน่งเดิม (`parentId` และ `sortOrder` เดิม)
- **FR-05.6 (Optimistic Locking)**:
  - หากมีผู้ใช้ 2 คนแก้ไข Block เดียวกันพร้อมกัน ระบบต้องไม่บันทึกทับกันโดยไม่รู้ตัว โดยใช้ `version` ตรวจสอบและตอบกลับ HTTP `409 Conflict`
- **FR-05.7 (Revision History)**:
  - แสดงประวัติการแก้ไขของแต่ละ Block ได้แก่ ผู้แก้ไข (`editedBy`), เวลาที่แก้ไข (`createdAt`), ประเภทการเปลี่ยนแปลง (`action`), ข้อมูลก่อนแก้ไข (`beforeData`), และข้อมูลหลังแก้ไข (`afterData`)

### FR-06: Permission-Based Search
- **FR-06.1**: ค้นหาข้อความภายใน Block จากทุก Page ที่ผู้ใช้มีสิทธิ์เข้าถึงเท่านั้น
- **FR-06.2**: ไม่รวม Block ที่ถูก Soft Delete (`deletedAt IS NULL`) และไม่รวม Page ที่ถูกลบ

### FR-07: Optional Features (พัฒนาครบทุกข้อ)
- **FR-07.1 (Real-time Notification)**: แจ้งเตือนแบบ Real-time ผ่าน Server-Sent Events (SSE) เมื่อมีผู้แก้ไข Page ที่ผู้ใช้อื่นเปิดดูอยู่
- **FR-07.2 (API Documentation)**: เอกสาร API แบบ Interactive ด้วย Swagger / OpenAPI 3.0
- **FR-07.3 (Automated Tests)**: Unit Test และ Integration Test สำหรับการเรียงลำดับ (Fractional Ordering), การย้าย Block (Move, Cycle, Depth, Cross-Page) และการแก้ไขพร้อมกัน (Optimistic Locking / 409 Conflict)
- **FR-07.4 (Docker Compose)**: รันระบบทั้งหมด (PostgreSQL + Backend + Frontend) ได้ด้วยคำสั่งเดียว (`docker compose up --build`)

### FR-08: Deployment & Evaluation Readiness
- **FR-08.1**: รองรับการ Deploy ขึ้น Neon (PostgreSQL), Render (Backend), Vercel (Frontend)
- **FR-08.2**: มี Seed Script สำหรับสร้างบัญชีทดสอบ (Super Admin 1 บัญชี และ General User อย่างน้อย 2 บัญชี) โดยไม่ Hardcode Secret ลงใน Source Code

---

## 2. Assumptions (สมมติฐานสำหรับจุดที่เอกสารไม่ได้ระบุละเอียด)

1. **Toggle Nesting Depth 3 ชั้น**:
   - นับความลึกจากจำนวน `toggle` ที่ซ้อนกัน:
     - Level 1: `toggle` ที่อยู่ระดับบนสุดของ Page (`parentId = null`)
     - Level 2: `toggle` ที่อยู่ภายใน `toggle` ระดับ 1
     - Level 3: `toggle` ที่อยู่ภายใน `toggle` ระดับ 2 (ลึกสุดที่อนุญาตสำหรับ `toggle`)
   - Block ชนิดอื่น (`heading`, `text`, `post`, `image`, `checklist`) สามารถวางอยู่ภายใน `toggle` ระดับ 3 ได้ แต่ไม่สามารถสร้างหรือย้าย `toggle` เข้าไปเป็นลูกของ `toggle` ระดับ 3 (ซึ่งจะกลายเป็นระดับ 4)
   - Block ที่ไม่ใช่ `toggle` ไม่สามารถมี Block ลูกได้ (`parentId` ต้องชี้ไปยัง Block ชนิด `toggle` เท่านั้น)
2. **Username Uniqueness**:
   - เอกสารระบุชัดเจนว่า `email` ห้ามซ้ำ และ `username` ต้องยาว 4–20 ตัวอักษร ดังนั้นระบบบังคับ `UNIQUE` ที่ `email` ส่วน `username` อนุญาตให้ซ้ำได้แต่เก็บเป็น Display Name สำหรับ `post.authorName` และข้อมูลผู้ใช้
3. **Image Upload Verification**:
   - เพื่อบังคับเงื่อนไข "รูปต้องอัปโหลดผ่านระบบ" ระบบจะมี Endpoint `POST /api/uploads/images` ที่รับไฟล์ผ่าน Multer (ตรวจ MIME type + Magic Bytes + ขนาด <= 5 MB) แล้วอัปโหลดขึ้น Cloudinary พร้อมบันทึก Metadata ลงตาราง `uploaded_assets`
   - เมื่อสร้าง/แก้ไข Block ชนิด `image` ระบบจะตรวจสอบว่า `url` (หรือ `assetId`) มาจาก `uploaded_assets` ในระบบจริง
4. **Restore Block Edge Cases**:
   - เมื่อลบ Block แบบ Soft Delete ระบบจะบันทึก `deletedRootId` ลงใน Block ตัวแม่ที่ถูกสั่งลบและ Block ลูกหลานทั้งหมดที่ถูกลบพร้อมกันใน Transaction เดียวกัน
   - การ Restore ทำได้ที่ Root Block ที่ถูกลบภายใน 7 วัน (`NOW() <= deletedAt + 7 days`) เพื่อกู้คืนทั้ง Subtree กลับตำแหน่งเดิม
   - หาก Parent `toggle` ของ Block ที่จะกู้คืนถูกลบไปก่อนหน้า ระบบจะคืนค่า `409 Conflict` แจ้งให้กู้คืน Parent `toggle` ก่อน (หรือระบุทางเลือกชัดเจน) เพื่อคงความถูกต้องของ Tree
5. **Cross-Page Block Move Permission**:
   - การย้าย Block จาก Page A ไปยัง Page B ผู้ใช้ต้องมีสิทธิ์แก้ไข (`OWNER`, `EDITOR`, หรือ `SUPER_ADMIN`) ทั้งใน Page A และ Page B
6. **Public Page & Auth**:
   - Page ที่ `isPublished = true` สามารถอ่านได้ผ่าน `GET /api/public/pages/:id` โดยไม่ต้องส่ง Token และสำหรับ `GET /api/pages/:id` หากไม่ได้ส่ง Token แต่ Page ถูก Publish อยู่ จะอนุญาตให้อ่านได้แบบ Read-only เช่นกัน (หากไม่ Publish จะคืน `401 Unauthorized` หรือ `403 Forbidden`)
7. **Post Block Auto Metadata**:
   - `authorName` และ `createdAt` ภายใน `post` block data ถูกกำหนดโดย Server จากผู้ใช้ที่สร้าง Block และเวลาปัจจุบัน โดย Client ไม่สามารถปลอมแปลงค่านี้ได้

---

## 3. Requirement Traceability Matrix

| Req ID | Requirement Summary | API / Component | DB Table(s) | Planned Phase | Test Coverage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| FR-01 | Register + Validation + Pending Active | `POST /api/auth/register` | `users` | Phase 2 | Validation & Hash Tests |
| FR-02 | Login + JWT + Block Inactive User | `POST /api/auth/login` | `users` | Phase 2 | Auth & Inactive User Tests |
| FR-03 | Super Admin User CRUD & Page Access | `/api/admin/users/*`, Auth/RBAC Middleware | `users`, `pages`, `page_permissions` | Phase 2 | RBAC Permission Tests |
| FR-04 | Page CRUD, Pagination, Tree, Share, Publish | `/api/pages/*`, `/api/public/pages/:id` | `pages`, `page_permissions`, `blocks` | Phase 3 | Page CRUD & Public Access Tests |
| FR-05.1 | 6 Block Types Validation | `blocks.schema.ts`, `POST /api/uploads/images` | `blocks`, `uploaded_assets` | Phase 4 | Per-Type Zod & Upload Tests |
| FR-05.2 | Block Create at Position / Inside Toggle | `POST /api/pages/:pageId/blocks` | `blocks` | Phase 4 | Ordering & Depth Tests |
| FR-05.3 | Block Update (Owner/Editor/Admin) | `PATCH /api/blocks/:id` | `blocks`, `block_revisions` | Phase 4 | Permission & Validation Tests |
| FR-05.4 | Block Move, Cross-Page, Cycle, Depth, Sparse Order | `POST /api/blocks/:id/move` | `blocks`, `block_revisions` | Phase 4 | Unit & Integration Move Tests |
| FR-05.5 | Soft Delete (with children) & Restore <= 7 Days | `DELETE /api/blocks/:id`, `POST /api/blocks/:id/restore` | `blocks`, `block_revisions` | Phase 4 | Soft Delete & 7-Day Window Tests |
| FR-05.6 | Optimistic Locking (409 Conflict) | `PATCH /api/blocks/:id`, `POST /api/blocks/:id/move` | `blocks.version` | Phase 4 | Concurrency 409 Unit/Int Tests |
| FR-05.7 | Block Revision History | `GET /api/blocks/:id/revisions` | `block_revisions` | Phase 4 | Revision Diff Tests |
| FR-06 | Permission-based Search (exclude deleted) | `GET /api/search` | `blocks`, `pages`, `page_permissions` | Phase 5 | Permission & Soft-Delete Filter Tests |
| FR-07.1 | Real-time Notifications (SSE) | `GET /api/pages/:pageId/events` | N/A (In-memory Event Bus) | Phase 5 | SSE Connection & Event Tests |
| FR-07.2 | Swagger / OpenAPI Documentation | `GET /api/docs`, `GET /api/docs.json` | N/A | Phase 5 | OpenAPI Spec Smoke Test |
| FR-07.3 | Unit & Integration Tests | Vitest + Supertest | Test DB / Unit | Phase 4–6 | Ordering, Move, Concurrency |
| FR-07.4 | Docker Compose Single-Command Run | `docker-compose.yml` | PostgreSQL Container | Phase 1 & 6 | Container Health & Startup |
| FR-08 | Deployment + Seed Accounts | `prisma/seed.ts`, Render/Vercel/Neon | `users`, `pages`, `blocks` | Phase 6 | Deployment Verification |
