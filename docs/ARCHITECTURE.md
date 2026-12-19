# System Architecture — Block Pages

## 1. Architectural Style: Modular Monolith

ระบบออกแบบในรูปแบบ **Modular Monolith** แบ่งขอบเขตความรับผิดชอบออกเป็น Domain Modules ที่ชัดเจนภายใน Backend Service เดียว เพื่อ:
- รักษาความเรียบง่ายในการพัฒนา ทดสอบ และ Deploy (ไม่มีความซับซ้อนเกินจำเป็นของ Microservices)
- รองรับ ACID Transactions ข้ามตาราง (เช่น ย้าย Block ข้าม Page พร้อมบันทึก Revision History) ได้อย่างสมบูรณ์ภายใน PostgreSQL เดียว
- แยก Layer ชัดเจน: `Routes -> Controllers -> Services -> Repositories / Prisma`

```mermaid
flowchart TB
    subgraph Client["Frontend (React + Vite + Tailwind CSS)"]
        UI["Pages & Block Editor UI"]
        SSEClient["EventSource (SSE Client)"]
    end

    subgraph Backend["Backend (Node.js + Express + TypeScript)"]
        MW["Security, CORS, Auth, Validation, Error Middlewares"]
        subgraph Modules["Domain Modules"]
            Auth["auth"]
            Users["users (Super Admin)"]
            Pages["pages & sharing"]
            Blocks["blocks (tree, ordering, move, lock, revisions)"]
            Uploads["uploads (Multer + Cloudinary)"]
            Search["search (permission-scoped)"]
            Realtime["realtime (SSE Event Bus)"]
            Health["health"]
        end
        Swagger["Swagger / OpenAPI (/api/docs)"]
    end

    subgraph External["Data & External Services"]
        PG[("PostgreSQL (Neon / Docker)")]
        Cloud["Cloudinary (Image Storage)"]
    end

    UI -->|"REST JSON / Multipart"| MW
    SSEClient -->|"SSE Stream"| MW
    MW --> Modules
    Modules -->|"Prisma ORM"| PG
    Uploads -->|"HTTPS Upload"| Cloud
    Blocks -->|"Emit PageUpdated"| Realtime
    Pages -->|"Emit PageUpdated"| Realtime
```

---

## 2. Backend Module Structure

```
backend/src/
├── app.ts                  # Express app wiring (middlewares, routes, swagger, error handler)
├── server.ts               # HTTP server bootstrap & graceful shutdown
├── config/
│   ├── env.ts              # Zod-validated environment variables
│   ├── prisma.ts           # Singleton PrismaClient
│   ├── cloudinary.ts       # Cloudinary SDK configuration (Phase 4)
│   └── swagger.ts          # OpenAPI 3.0 specification builder (Phase 5)
├── middlewares/
│   ├── auth.middleware.ts  # JWT verification (required & optional modes)
│   ├── rbac.middleware.ts  # Role & Page permission guards
│   ├── validate.middleware.ts # Zod request validation
│   └── errorHandler.ts     # Centralized error mapping (AppError, ZodError, PrismaError)
├── modules/
│   ├── health/             # GET /api/health (Phase 1)
│   ├── auth/               # Register, Login, Me (Phase 2)
│   ├── users/              # Super Admin User CRUD & Activation (Phase 2)
│   ├── pages/              # Page CRUD, Sharing, Publish, Public Read (Phase 3)
│   ├── blocks/             # Block CRUD, Tree, Ordering, Move, Soft Delete, Restore, Revisions (Phase 4)
│   ├── uploads/            # Multer + Cloudinary image upload (Phase 4)
│   ├── search/             # Permission-based block search (Phase 5)
│   └── realtime/           # SSE subscription & broadcast hub (Phase 5)
└── utils/
    ├── apiResponse.ts      # Standardized JSON response helpers
    ├── appError.ts         # Typed domain errors (400, 401, 403, 404, 409)
    └── ordering.ts         # Sparse/Fractional ordering algorithm (Phase 4)
```

---

## 3. Core Engineering Algorithms & Strategies

### 3.1 Sparse / Fractional Ordering Strategy
Requirement: *"การย้าย 1 ครั้ง ไม่ควรต้องแก้ไขข้อมูลลำดับของทุก Block ในหน้า"*

- ใช้คอลัมน์ `sortOrder` ชนิด `DECIMAL(30, 15)` (PostgreSQL `NUMERIC(30, 15)`) ซึ่งเรียงลำดับได้อย่างแม่นยำและเป็นอิสระจาก OS/Database Collation (หลีกเลี่ยงปัญหา `en_US.UTF-8` vs `C` collation ของ string keys)
- **ค่าเริ่มต้น (Initial Gap)**: `STEP = 1024`
  - เพิ่มท้ายสุด: `lastOrder + 1024` (ถ้ายังไม่มี sibling: `1024`)
  - เพิ่มบนสุด: `firstOrder / 2` (หรือ `firstOrder - 1024` หากต้องการคงค่าบวก ให้ใช้ `firstOrder / 2` เมื่อ `firstOrder > 0.000001`)
  - แทรกระหว่าง `prevOrder` และ `nextOrder`: `midpoint = (prevOrder + nextOrder) / 2`
- **O(1) Move**: การย้าย Block 1 ครั้ง อัปเดตเพียง **1 แถว** (เฉพาะ Block ที่ย้าย)
- **Local Rebalance Fallback**: หากช่องว่าง `nextOrder - prevOrder < 1e-12` (เกิดขึ้นได้หลังแทรกที่ช่องเดิมติดกัน ~50 ครั้ง) ระบบจะ Rebalance **เฉพาะ Siblings ภายใต้ `parentId` เดียวกัน** ใหม่เป็น `1024, 2048, 3072, ...` ภายใน Transaction เดียวกัน ไม่กระทบ Block อื่นทั้งหน้า

### 3.2 Nested Block Tree & Toggle Depth Validation (Max 3 Levels)
- ความสัมพันธ์แบบ Adjacency List (`parentId -> blocks.id`) ร่วมกับ `pageId`
- เมื่ออ่าน Page (`GET /api/pages/:id`) จะ Query Block ที่ `pageId = :id AND deletedAt IS NULL` ทั้งหมดในครั้งเดียว (`ORDER BY sortOrder ASC`) แล้วประกอบเป็น Tree ในหน่วยความจำด้วย `O(N)` (ไม่มี N+1 Query)
- **กฎความลึก (Max 3 Toggle Levels)**:
  - `parentId` ต้องชี้ไปยัง Block ชนิด `toggle` เท่านั้น (Block ชนิดอื่นห้ามมีลูก)
  - นิยาม `toggleDepth(block)`: จำนวนบรรพบุรุษที่เป็น `toggle` รวมตัวมันเองหากเป็น `toggle`
  - เมื่อสร้าง Block ภายใน `parentId`:
    - หาก Block ใหม่เป็น `toggle`: `ancestorToggleDepth(parentId) + 1 <= 3`
    - หาก Block ใหม่ไม่ใช่ `toggle`: `ancestorToggleDepth(parentId) <= 3` (วางใน toggle ชั้นที่ 3 ได้)
  - เมื่อย้าย Block `B` ไปยัง `targetParentId`:
    - คำนวณ `subtreeMaxToggleDepth(B)` (ความลึกสูงสุดของ toggle ภายใน subtree ของ `B` นับจาก `B` ลงไป)
    - ตรวจสอบว่า `ancestorToggleDepth(targetParentId) + subtreeMaxToggleDepth(B) <= 3`

### 3.3 Cycle Prevention & Cross-Page Move
- **Cycle Prevention**: ก่อนย้าย Block `B` ไปยัง `targetParentId`:
  - ห้าม `targetParentId === B.id`
  - เดินย้อนขึ้นจาก `targetParentId` ผ่าน `parentId` จนถึง Root (สูงสุดไม่เกิน 4 ขั้น) หรือตรวจสอบด้วย Recursive CTE ใน PostgreSQL ว่า `targetParentId` ไม่ได้อยู่ใน Subtree ของ `B` หากพบ Cycle คืน HTTP `400 Bad Request`
- **Cross-Page Move**:
  - ตรวจสอบสิทธิ์แก้ไข (`OWNER` / `EDITOR` / `SUPER_ADMIN`) ทั้ง `sourcePageId` และ `targetPageId`
  - ดึง IDs ของ Block ลูกหลานทั้งหมดของ `B` (ด้วย Recursive CTE)
  - ภายใน `prisma.$transaction`: อัปเดต `pageId = targetPageId` ให้ `B` และลูกหลานทั้งหมด (รวมถึงลูกที่อาจถูก Soft Delete อยู่ภายในเพื่อไม่ให้เกิด Orphan Cross-Page Reference), อัปเดต `parentId`, `sortOrder`, `version + 1` ของ `B` และบันทึก `BlockRevision`

### 3.4 Soft Delete & 7-Day Restore
- เมื่อลบ Block `B`:
  - ใช้ Recursive CTE หา Block ลูกหลานทั้งหมดที่ `deletedAt IS NULL`
  - อัปเดต `deletedAt = NOW()`, `deletedById = userId`, `deletedRootId = B.id` ให้กับ `B` และลูกหลานทั้งหมดภายใน Transaction เดียวกัน
  - คงค่า `parentId` และ `sortOrder` เดิมไว้ เพื่อรองรับการกู้คืนกลับตำแหน่งเดิม
- เมื่อกู้คืน Block `B`:
  - ตรวจสอบว่า `B.deletedAt IS NOT NULL` และ `B.deletedRootId === B.id`
  - ตรวจสอบเงื่อนไขเวลา: `NOW() - B.deletedAt <= 7 days` (หากเกิน 7 วัน คืน `410 Gone` หรือ `400 Bad Request`)
  - ตรวจสอบว่า `B.parentId` (ถ้ามี) ยังมีอยู่และยังไม่ถูกลบ (`deletedAt IS NULL`)
  - กู้คืน `B` และลูกหลานทั้งหมดที่ `deletedRootId = B.id` โดยเซ็ต `deletedAt = NULL`, `deletedById = NULL`, `deletedRootId = NULL` และเพิ่ม `version + 1`

### 3.5 Optimistic Locking & Concurrency Control (HTTP 409 Conflict)
- ทุก Block มีคอลัมน์ `version INT DEFAULT 1`
- Client ต้องส่ง `version` ปัจจุบันที่ตนถืออยู่เมื่อเรียก `PATCH /api/blocks/:id` หรือ `POST /api/blocks/:id/move`
- Backend ใช้ Conditional Atomic Update:
  ```sql
  UPDATE blocks
  SET data = $1, version = version + 1, updated_at = NOW()
  WHERE id = $2 AND version = $3 AND deleted_at IS NULL
  ```
- หาก `affectedRows === 0`: ตรวจสอบว่า Block ไม่มีอยู่ (`404`) หรือ `version` ไม่ตรง (`409 Conflict`) พร้อมส่ง `currentVersion` กลับไปให้ Client จัดการ Refresh/Merge

### 3.6 Transaction Strategy
- **ใช้ `prisma.$transaction`** สำหรับ Operation ที่เปลี่ยนแปลงหลายแถวหรือต้องการความสอดคล้องสูง:
  1. Block Create + Revision Log (และ Rebalance หากจำเป็น)
  2. Block Update (Optimistic Lock check) + Revision Log
  3. Block Move (Cycle/Depth check + Cross-page subtree update + Revision Log)
  4. Block Soft Delete (Subtree cascade + Revision Log)
  5. Block Restore (7-day check + Subtree restore + Revision Log)
  6. Page Delete (Cascade clean-up)
- ใช้ Isolation Level `ReadCommitted` เป็นค่าเริ่มต้นร่วมกับ Atomic Conditional Update (`WHERE version = expectedVersion`) เพื่อป้องกัน Lost Update โดยไม่เกิด Lock Contention เกินความจำเป็น

### 3.7 Real-time Notification (SSE)
- Endpoint: `GET /api/pages/:pageId/events` (ตรวจสอบสิทธิ์เข้าถึง Page ก่อนเปิด Stream; รองรับ Token ผ่าน `Authorization` header หรือ query param สำหรับ `EventSource` บน Browser โดยแนะนำให้ใช้ short-lived token หรือ fetch-based SSE client)
- เก็บ Registry แบบ In-memory `Map<pageId, Set<SseClient>>`
- ส่ง Heartbeat (`: ping\n\n`) ทุก 25 วินาที เพื่อป้องกัน Proxy/Render ตัด Idle Connection
- เมื่อมีการแก้ไข Page หรือ Block สำเร็จ (หลัง Commit Transaction) ระบบจะ Broadcast Event (`page:updated`, `block:created`, `block:updated`, `block:moved`, `block:deleted`, `block:restored`) ไปยัง Client อื่นๆ ที่เปิด Page เดียวกันอยู่

---

## 4. Security Architecture

- **Password Security**: `bcrypt` (cost factor 12), ห้ามส่ง `passwordHash` กลับใน API Response เด็ดขาด
- **JWT Authentication**: ใช้ `HS256` พร้อม `JWT_SECRET` จาก Environment Variable และกำหนดอายุ Token (`JWT_EXPIRES_IN`)
- **Authorization Enforcement**: ตรวจสิทธิ์ที่ Backend ทุก Route (Deny-by-default) ไม่พึ่งพาการซ่อน UI บน Frontend
- **Input Validation**: Validate `body`, `params`, `query` ด้วย `Zod` ทุก Endpoint
- **File Upload Security**:
  - ตรวจ MIME type (`image/jpeg`, `image/png`, `image/webp`)
  - ตรวจขนาดไม่เกิน 5 MB ที่ Multer (`limits.fileSize = 5 * 1024 * 1024`)
  - ตรวจ Magic Bytes ของไฟล์ก่อนส่งขึ้น Cloudinary เพื่อป้องกันไฟล์ปลอมนามสกุล
- **HTTP Security Headers**: `helmet`, `cors` (จำกัด Origin ตาม `CORS_ORIGIN`), Rate Limiting บน Auth Endpoints (`/api/auth/*`)
- **Secrets Management**: ห้าม Hardcode Secret ลงโค้ด ใส่ `.env` และ `requirements/` ไว้ใน `.gitignore`

---

## 5. Deployment Architecture

| Layer | Platform | Notes |
| :--- | :--- | :--- |
| Frontend | **Vercel** | Build จาก `frontend/` (`npm run build`), ตั้งค่า `VITE_API_URL` ชี้ไปยัง Render Backend |
| Backend | **Render** | Web Service จาก `backend/`, รัน `prisma migrate deploy` ตอน Build/Release |
| Database | **Neon** | Serverless PostgreSQL พร้อม Connection Pooling (`DATABASE_URL` + `DIRECT_URL`) |
| Media | **Cloudinary** | จัดเก็บรูปภาพที่อัปโหลดผ่านระบบ |
| Local Dev | **Docker Compose** | `postgres` + `backend` + `frontend` รันด้วยคำสั่งเดียว |
