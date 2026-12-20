# Block Pages

[English](README.md) | **ภาษาไทย**

## ภาพรวมโปรเจกต์ (Project Overview)

**Block Pages** คือระบบ **Block-Based Content Management System (CMS)** แบบ Full-Stack ที่พัฒนาด้วยสถาปัตยกรรม **Modular Monolith** โดยใช้ **Node.js, Express, TypeScript, Prisma ORM, PostgreSQL (Neon), React 19 และ Cloudinary**

ระบบออกแบบโดยเน้นความถูกต้องของข้อมูลฝั่ง Backend (Data Integrity), การตรวจสอบสิทธิ์ที่ Backend ทุกเส้นทาง (Server-Side Authorization), การควบคุมการแก้ไขพร้อมกันแบบ Optimistic Concurrency Control, การจัดลำดับแบบ Fractional Ordering, การแจ้งเตือนแบบ Real-Time ผ่าน Server-Sent Events (SSE) และการส่งมอบไฟล์รูปภาพแบบ Authenticated Media Delivery — โดย Deploy และยืนยันการทำงานบน Production จริงครบทุกบริการบน Free Tier

---

## Live Demo & ลิงก์ Production (Live Demo & Production Links)

| รายการ | Production URL |
|---|---|
| **เว็บไซต์หลัก (Frontend)** | https://block-pages-mauve.vercel.app |
| **หน้าเข้าสู่ระบบ (Login Page)** | https://block-pages-mauve.vercel.app/login |
| **Public Demo Blog (เปิดอ่านได้โดยไม่ต้อง Login)** | https://block-pages-mauve.vercel.app/p/a-developer-s-journey-building-block-pages-1a7886d4 |
| **Backend API Base URL** | https://block-pages-backend.onrender.com/api |
| **API Health Check** | https://block-pages-backend.onrender.com/api/health |
| **Swagger UI (Interactive API Docs)** | https://block-pages-backend.onrender.com/api/docs |
| **OpenAPI 3.0.3 JSON Spec** | https://block-pages-backend.onrender.com/api/docs.json |
| **GitHub Repository** | https://github.com/aorarreerak/block-pages |

> **หมายเหตุเรื่อง Render Free Tier Cold Start:** Backend API ทำงานบน Render Free Tier ซึ่งจะพักการทำงาน (Spin down) อัตโนมัติเมื่อไม่มีการใช้งานประมาณ 15 นาที คำขอแรกหลังพักอาจใช้เวลา **30–50 วินาที** ในการปลุกระบบ หลังจากนั้นจะตอบสนองตามปกติ (~50–250 ms) แนะนำให้เปิด [API Health Check](https://block-pages-backend.onrender.com/api/health) เพื่อปลุก Backend ก่อนเริ่มทดสอบ

---

## ฟีเจอร์หลัก (Key Features)

- **การสมัครสมาชิกและเปิดใช้งานโดยผู้ดูแลระบบ (Account Registration & Admin Activation):** สมัครสมาชิกพร้อม Validation เข้มงวด (`username` 4–20 ตัวอักษร, Email ไม่ซ้ำ, `password` >= 8 ตัวอักษรและ Hash ด้วย `bcryptjs` cost 12) โดย Super Admin ต้อง Active บัญชีก่อนจึงจะเข้าสู่ระบบได้
- **การควบคุมสิทธิ์ตามบทบาทและการแชร์หน้า (RBAC & Page Sharing):** ตรวจสิทธิ์ที่ Backend ทุก Endpoint ครอบคลุม `SUPER_ADMIN`, `OWNER`, `EDITOR`, `VIEWER` และผู้เข้าชม Public Page โดยไม่ต้องเข้าสู่ระบบ (`GET /api/public/pages/:slug`)
- **Block ครบทั้ง 6 ประเภทพร้อม Validation:** `heading` (H1–H3, <= 200 ตัวอักษร), `text` (<= 10,000 ตัวอักษร), `post` (บังคับ `title`, `tags` <= 5 รายการ, ระบบบันทึกชื่อผู้เขียนและวันที่สร้างเอง), `image` (อัปโหลดผ่านระบบเท่านั้น JPG/PNG/WebP <= 5 MB ผ่าน Cloudinary), `checklist` (<= 50 รายการ) และ `toggle` (มี Block ลูกและซ้อนได้สูงสุด 3 ชั้น)
- **Fractional Block Ordering & Subtree Movement:** ใช้ PostgreSQL `DECIMAL(30, 15)` แบบ Sparse Ordering (ระยะห่างเริ่มต้น `1024`) ทำให้การย้ายลำดับ การย้ายเข้า/ออก Toggle และการย้าย Subtree ข้ามหน้าแบบ Atomic (พร้อมป้องกัน Cycle และความลึกเกิน 3 ชั้น) **ปกติแก้ไขเฉพาะ Block ที่ย้าย** และจะทำ Local Rebalance เฉพาะกรณีที่ช่องว่างระหว่างลำดับไม่เพียงพอ (`<= 1e-12`)
- **Soft Delete, 7-Day Trash & Restore:** ลบ Block (รวม Block ลูกทั้งหมดใต้ Toggle) แบบ Soft Delete และกู้คืนกลับตำแหน่งเดิมได้ภายใน 7 วัน พร้อมจัดการกรณีตำแหน่งเดิมถูกใช้งานหรือ Parent ถูกลบ
- **Optimistic Concurrency Control & Revision History:** ตรวจสอบ Version แบบ Atomic เพื่อป้องกันการบันทึกทับกันโดยไม่รู้ตัว (`HTTP 409 VERSION_CONFLICT`) พร้อมรักษาข้อความ Draft ของผู้ใช้ และบันทึกประวัติ `BlockRevision` แบบ Before/After (แบ่งหน้า) สำหรับทุกการกระทำ `CREATE`, `UPDATE`, `MOVE`, `DELETE` และ `RESTORE`
- **Permission-Scoped Text Search:** ค้นหาข้อความด้วย Recursive CTE และ SQL `ILIKE` ข้ามทุกหน้าที่มีสิทธิ์และทุกประเภท Block (รองรับภาษาไทย/อังกฤษ และ Escape อักขระพิเศษ `%`/`_`) โดยไม่รวม Block ที่ถูกลบและ Block ภายใต้ Parent ที่ถูกลบ
- **Authenticated Private Image Delivery:** อัปโหลดรูปขึ้น Cloudinary ด้วย `type: 'authenticated'` (Direct URL ที่ไม่มีลายเซ็นจะถูก Cloudinary ปฏิเสธด้วย `401 Unauthorized`) และส่งรูปผ่าน Backend Signed Proxy (`GET /api/uploads/images/:assetId`) ที่ลงนาม HMAC-SHA256 และตรวจสิทธิ์จริงในฐานข้อมูลทุกคำขอ โดยยังคงแสดงรูปบน Public Page ได้ตามปกติโดยไม่ต้องเข้าสู่ระบบ
- **Real-Time Collaboration (SSE) & หน้าเว็บ 2 ภาษา (EN/TH):** แจ้งเตือนและอัปเดตหน้าเว็บแบบ Real-Time โดยไม่ต้อง Refresh (ไม่ทำให้ Draft ที่กำลังพิมพ์สูญหาย) พร้อม Responsive UI รองรับ Desktop, Tablet และ Mobile

---

## ความครอบคลุมของข้อกำหนดหลัก (Mandatory Requirements Coverage)

| หมวดหมู่ | ขอบเขตที่ตรวจสอบแล้ว | สถานะ |
|---|---|---|
| **1. Register & Activation** | Username 4–20 ตัวอักษร, Email ไม่ซ้ำ, Password >= 8 ตัวอักษร (bcrypt hash), ต้องรอ Super Admin Active, ป้องกัน Mass Assignment | **PASS** |
| **2. Login & Token Auth** | เข้าสู่ระบบด้วย Email/Password -> JWT Bearer Token, บล็อกบัญชี Pending/Deactivated/Deleted, ปฏิเสธ Token ที่ผิด/ถูกแก้ไข (`401`) | **PASS** |
| **3. Role & Authorization** | Super Admin จัดการ User และทุก Page, General User จัดการ Page ตนเองและแชร์ Editor/Viewer, ตรวจสิทธิ์ที่ Backend ทุก API และป้องกัน IDOR | **PASS** |
| **4. Page Management** | Create, Read รายการแบบแบ่งหน้า (`all`/`owned`/`shared`), Read by ID เป็น Block Tree เรียงลำดับ, Rename, Share/Revoke, Publish/Unpublish, Public Page อ่านอย่างเดียว, Delete เฉพาะ Owner/Super Admin | **PASS** |
| **5. Block Management** | Block ทั้ง 6 ประเภทพร้อม Frontend/Backend Validation, เพิ่มตามตำแหน่ง, Fractional Ordering, Move/Cross-page/Cycle/Depth-3 Guards, Soft Delete & Restore 7 วัน, `409 Conflict`, Revision History | **PASS** |
| **6. Search** | ค้นหาข้อความตามสิทธิ์ทุก Page ที่เข้าถึงได้ (ไทย/อังกฤษ, อักขระพิเศษ), ไม่รวม Block ที่ถูกลบและ Block ลูกของ Parent ที่ถูกลบ | **PASS** |

---

## ความครอบคลุมของฟีเจอร์เสริม (Optional Features Coverage)

| ฟีเจอร์เสริม | รายละเอียดการพัฒนา | สถานะ |
|---|---|---|
| **Real-Time Notifications (SSE)** | `GET /api/pages/:pageId/events` (ใช้ Bearer Header เท่านั้น, Heartbeat 25 วินาที, `X-Accel-Buffering: no`, ตัดการเชื่อมต่อทันทีเมื่อถูก Revoke/หมดอายุ, รักษา Draft) | **PASS (Production)** |
| **API Documentation (Swagger / OpenAPI)** | OpenAPI 3.0.3 (`21 OpenAPI paths`) เปิดใช้งานจริงที่ `/api/docs` และ `/api/docs.json` | **PASS (Production)** |
| **Unit & Integration Tests** | ชุดทดสอบ Vitest + Supertest 38 เคส (`block_pages_test`) ครอบคลุม Fractional Ordering, Block Movement, Concurrency (`409`), Permissions, Validation, Soft Delete และ Restore 7 วัน | **PASS (Local/Test)** |
| **Docker Compose** | รันระบบทั้งหมดด้วยคำสั่งเดียว (`docker compose up --build -d`) สำหรับ PostgreSQL, Backend, Frontend พร้อมโปรไฟล์ `backend-test` แยกต่างหาก | **PASS (Local/Test)** |

---

## เทคโนโลยีที่ใช้ (Tech Stack)

- **Backend:** Node.js 22, Express 5, TypeScript, Prisma ORM 6, Zod, JWT (`jsonwebtoken`), `bcryptjs`, Multer 2.x, Helmet, `express-rate-limit`, Cloudinary SDK, Swagger UI Express, Server-Sent Events (SSE)
- **Frontend:** React 19, Vite 6, TypeScript, Tailwind CSS v4, React Router v7, `i18next` (EN/TH), `lucide-react`
- **Database:** PostgreSQL 16 — **Deploy จริงบน Neon** (Local Development ผ่าน Docker Compose)
- **Media Storage:** **Cloudinary** (Authenticated Delivery + Backend HMAC-Signed Proxy)
- **Hosting / Deployment:** **Vercel** (Frontend SPA) · **Render** (Backend API & SSE) · **Neon** (PostgreSQL) · **Cloudinary** (Images)
- **Testing:** Vitest + Supertest (Backend) · Playwright Chromium (Full-Stack E2E & Production Verification)

---

## สถาปัตยกรรมระบบ (System Architecture)

Block Pages พัฒนาด้วยสถาปัตยกรรม **Modular Monolith** (`backend/src/modules/*`) ที่แยกชั้นความรับผิดชอบชัดเจนระหว่าง Routing, Zod Request Validation, Authorization Middlewares, Transactional Domain Services และ Prisma Data Access:

```text
React 19 + Vite SPA (Vercel)
   │  HTTPS (REST JSON + Bearer JWT + SSE + Signed Image Proxy)
   ▼
Express 5 + TypeScript API (Render)
   ├── Middlewares: Helmet, CORS, Rate Limit, JWT Auth, RBAC, Page Permission, Zod Validation
   ├── Modules: auth · users · pages · blocks · uploads · search · realtime (SSE) · health
   ├── Data Layer: Prisma ORM (Transactions, FOR UPDATE locks, Recursive CTE Text Search)
   │      ├──► Neon PostgreSQL (DATABASE_URL pooled + DIRECT_URL direct, TLS sslmode=require)
   │      └──► Cloudinary (type: 'authenticated', magic-bytes verified, signed server-side fetch)
```

ดูแผนภาพสถาปัตยกรรมฉบับเต็มได้ที่ [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) และ [docs/diagrams/](docs/diagrams/)

---

## สถาปัตยกรรมการ Deploy บน Production (Production Deployment Architecture)

บริการ Cloud ทั้ง 4 ส่วน **ได้รับการ Deploy และยืนยันการทำงานจริงบน Production แล้ว** โดยใช้ Free Tier ทั้งหมด:

| บริการ | แพลตฟอร์ม | การตั้งค่า |
|---|---|---|
| **Frontend SPA** | **Vercel** | `rootDir: frontend`, Vite build (`npm run build` -> `dist`), ตั้ง SPA Rewrite และ Security Headers ใน [frontend/vercel.json](frontend/vercel.json) |
| **Backend API + SSE** | **Render** | `rootDir: backend`, Node 22 runtime, Blueprint ใน [render.yaml](render.yaml), รัน `prisma migrate deploy` อัตโนมัติผ่าน `npm run start:prod`, Health Check ที่ `/api/health` |
| **PostgreSQL Database** | **Neon** | Serverless PostgreSQL 16 แยก `DATABASE_URL` แบบ Pooled (`-pooler`) และ `DIRECT_URL` แบบ Direct โดยบังคับ `?sslmode=require` ทั้งคู่ |
| **Image Storage** | **Cloudinary** | อัปโหลดจริงแบบ Authenticated (`folder: block-pages`, `type: 'authenticated'`) และส่งภาพผ่าน Backend Proxy ที่ตรวจสิทธิ์จริง |

ดูคู่มือการตั้งค่าแบบละเอียดได้ที่ [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md)

---

## โครงสร้างโปรเจกต์ (Project Structure)

```text
Block Pages/
├── backend/                  # Express 5 + TypeScript + Prisma Modular Monolith API
│   ├── prisma/               # schema.prisma, migrations/, seed.ts
│   ├── scripts/              # Performance benchmark script (block_pages_test)
│   ├── src/                  # Domain modules, middlewares, utils, Vitest tests
│   ├── Dockerfile
│   └── .env.example
├── frontend/                 # React 19 + Vite + Tailwind CSS + i18next (EN/TH) SPA
│   ├── src/
│   ├── vercel.json           # Vercel SPA rewrites & security headers
│   ├── nginx.conf            # Docker runner config
│   └── .env.example
├── e2e/                      # Repeatable Playwright automated browser E2E suite
├── docs/                     # Technical documentation, diagrams, deployment & QA reports
│   ├── Block_Pages_Technical_Documentation_EN.docx
│   ├── Block_Pages_Technical_Documentation_TH.docx
│   ├── PRODUCTION_VERIFICATION_REPORT.md
│   ├── DEPLOYMENT_GUIDE.md
│   ├── diagrams/             # Mermaid (.mmd) and rendered PNG diagrams (EN & TH)
│   └── screenshots/phase10/  # Production browser verification screenshots
├── render.yaml               # Render Free Tier deployment blueprint
├── docker-compose.yml        # Full stack (PostgreSQL + Backend + Frontend + Test profile)
├── docker-compose.dev.yml    # Hot-reload dev override
├── README.md                 # English README (Primary)
└── README.th.md              # Thai README
```

---

## บทบาทและสิทธิ์การใช้งาน (Roles & Permissions)

| บทบาท | สิทธิ์การใช้งาน |
|---|---|
| **Super Admin** | จัดการผู้ใช้ทั้งหมด (ดูรายการ, ค้นหา, Active, Deactivate, แก้ไข, ลบ พร้อมป้องกันการลบ/ปิดใช้งานตัวเองและ Super Admin คนสุดท้าย) และเข้าถึง/จัดการทุก Page และ Block |
| **Owner (General User)** | สร้าง, เปลี่ยนชื่อ, แชร์, Publish/Unpublish และลบ Page ของตนเอง รวมถึงจัดการ Block, ย้าย, Trash/Restore และอัปโหลดรูปภาพทั้งหมด |
| **Editor (Shared)** | อ่านและแก้ไขชื่อ Page และ Block (สร้าง, แก้ไข, ย้าย, ลบ/กู้คืน, อัปโหลดรูปภาพ) แต่ไม่สามารถแชร์/ยกเลิกสิทธิ์ หรือลบ Page ได้ |
| **Viewer (Shared)** | อ่านข้อมูล Page, Block และค้นหาได้เท่านั้น คำขอแก้ไขหรืออัปโหลดทั้งหมดจะถูกปฏิเสธด้วย `HTTP 403` |
| **Public Guest (Unauthenticated)** | อ่านหน้า Page ที่ Publish แล้ว (`/p/:slug` และ `GET /api/public/pages/:slug`) ได้อย่างเดียวโดยไม่เปิดเผย PII ของเจ้าของ ส่วนหน้าที่ไม่ Publish/Private จะตอบ `404`/`401` |

ดูตารางสิทธิ์ฉบับเต็มได้ที่ [docs/PERMISSION_MATRIX.md](docs/PERMISSION_MATRIX.md)

---

## บัญชีทดสอบ (Demo Accounts)

ฐานข้อมูล Production มีบัญชีเริ่มต้นพร้อมใช้งานแล้ว **1 Super Admin** และ **2 General Users ที่เปิดใช้งานแล้ว**:

| Email | Role | สถานะ |
|---|---|---|
| `admin@blockpages.example` | **Super Admin** | Active |
| `alice@blockpages.example` | **General User** (เจ้าของ Demo Blog) | Active |
| `bob@blockpages.example` | **General User** (Editor / Viewer / พื้นที่ทำงานส่วนตัว) | Active |

> **หมายเหตุด้านความปลอดภัย:** รหัสผ่านของบัญชีทดสอบบน Production **ไม่ได้เก็บไว้ใน Repository นี้** โดยจะจัดส่งให้ผู้ตรวจแยกต่างหาก

---

## หน้า Demo บน Production (Demo Pages)

สร้างเนื้อหา Demo จริงและเก็บรักษาไว้บน Production พร้อมให้เปิดตรวจสอบได้ทันที:

| ชื่อหน้า (Page Title) | URL | เจ้าของ / การแชร์ | สถานะ Publish | จำนวน Block |
|---|---|---|---|---|
| **A Developer’s Journey — Building Block Pages** *(Demo Blog หลัก)* | [Public Blog](https://block-pages-mauve.vercel.app/p/a-developer-s-journey-building-block-pages-1a7886d4) · [Editor](https://block-pages-mauve.vercel.app/pages/412747ba-c803-4ee8-a446-dca8649ccb22) | `alice@blockpages.example` (Owner) · `bob@blockpages.example` (**EDITOR**) | **Published** | **28** (ครบ 6 ประเภท, H1–H3, Nested Toggle 3 ชั้น, แผนภาพ Cloudinary 2 ภาพ, Revision History) |
| **Demo — Viewer Access** | [เปิดหน้า](https://block-pages-mauve.vercel.app/pages/6d01e0c1-9569-4abe-957b-a83603cc9bf0) | `alice@blockpages.example` (Owner) · `bob@blockpages.example` (**VIEWER**) | Unpublished | **3** |
| **Demo — Private Workspace** | [เปิดหน้า](https://block-pages-mauve.vercel.app/pages/dfaf02ea-44f1-4de9-b6ec-0b5c33bebf6d) | `alice@blockpages.example` (Private) | Unpublished | **2** |
| **Demo — Block Movement & Nested Toggles** | [เปิดหน้า](https://block-pages-mauve.vercel.app/pages/0b251d80-ddff-4738-a115-d3ce098f9779) | `alice@blockpages.example` (Private) | Unpublished | **6** (รวม Block ที่ย้ายข้ามหน้าและ Nested Toggle) |
| **Demo — Trash & Revision History** | [เปิดหน้า](https://block-pages-mauve.vercel.app/pages/157d1abe-4e39-4fcf-96df-82c48f7e9cc6) | `alice@blockpages.example` (Private) | Unpublished | **2 active + 2 in Trash** |
| **Demo — Bob's Workspace** | [เปิดหน้า](https://block-pages-mauve.vercel.app/pages/ce1bda61-8098-4383-bbad-ac4596a74784) | `bob@blockpages.example` (Private) | Unpublished | **3** |

---

## ตัวอย่างการเรียกใช้งาน API (API Usage Examples)

สามารถดูเอกสารแบบ Interactive ได้ที่ **[Swagger UI](https://block-pages-backend.onrender.com/api/docs)** ด้านล่างคือตัวอย่างคำสั่ง `curl` สำหรับ Production API (แทนที่ `<YOUR_PASSWORD>` และ `<ACCESS_TOKEN>` ด้วยค่าจริง):

### 1. เข้าสู่ระบบเพื่อรับ Bearer Token (Login)
```bash
curl -X POST https://block-pages-backend.onrender.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "alice@blockpages.example",
    "password": "<YOUR_PASSWORD>"
  }'
```

### 2. ดูรายการ Page ที่ผู้ใช้เข้าถึงได้ (ใช้ Bearer Token)
```bash
curl -X GET "https://block-pages-backend.onrender.com/api/pages?page=1&limit=10&scope=all" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

### 3. สร้าง Page ใหม่ (Create Page)
```bash
curl -X POST https://block-pages-backend.onrender.com/api/pages \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "My Architecture Notes"
  }'
```

---

## การพัฒนาในเครื่อง (Local Development)

### ความต้องการเบื้องต้น (Prerequisites)
- Node.js 22+ และ npm (หรือ Docker Desktop สำหรับรันครบทั้งระบบด้วยคำสั่งเดียว)
- PostgreSQL 16 (จัดเตรียมอัตโนมัติผ่าน Docker Compose)

### การตั้งค่า Environment
คัดลอกไฟล์ `.env.example` แล้วกำหนดค่าสำหรับเครื่อง Local (ไฟล์ `.env` ถูกกำหนดไว้ใน `.gitignore`):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

---

## การรันด้วย Docker Compose (Docker Compose Setup)

รันระบบทั้งหมด (**PostgreSQL 16 + Backend API + Frontend Nginx**) ด้วยคำสั่งเดียว:

```bash
# Build และเริ่มทำงานทุก Service
docker compose up --build -d

# ติดตาม Logs
docker compose logs -f

# หยุดการทำงาน (ยังคงเก็บรักษา PostgreSQL data volume)
docker compose down
```

- **Local Frontend:** `http://localhost:5173`
- **Local Backend Health:** `http://localhost:4000/api/health`
- **Local Swagger UI:** `http://localhost:4000/api/docs`
- **Local PostgreSQL:** `127.0.0.1:5433` (`block_pages_dev`)

---

## การทดสอบอัตโนมัติ (Automated Testing)

> **สภาพแวดล้อม:** Local/Test Docker (`node:22-alpine` + ฐานข้อมูลทดสอบ `block_pages_test` แยกจากฐานข้อมูล Development และ Production โดยสมบูรณ์)

```bash
# รัน Prisma migrations, TypeScript typecheck, build และชุดทดสอบ Vitest + Supertest ทั้ง 38 เคส
docker compose --profile test run --rm --build backend-test
```

| ชุดทดสอบ | สภาพแวดล้อม | ผลลัพธ์ |
|---|---|---|
| **Backend Integration & Unit Tests** (Vitest + Supertest, 9 ไฟล์) | Local/Test Docker (`block_pages_test`) | **38 / 38 PASS** |
| **Full-Stack Browser E2E** (Playwright Chromium, 8 สถานการณ์) | Local Docker Stack | **8 / 8 PASS** |
| **Backend & Frontend Production Builds** (`tsc`, `vite build`) | Linux Docker (`node:22-alpine`) | **0 Errors** |

ดูรายงานฉบับเต็มได้ที่ [docs/FINAL_TEST_REPORT.md](docs/FINAL_TEST_REPORT.md)

---

## ผลการตรวจสอบระบบ Production จริง (Production Verification Results)

> **สภาพแวดล้อม:** Live Production (`Vercel + Render + Neon + Cloudinary`) — ตรวจสอบครบวงจรใน **Phase 10** โดยยังคงเก็บรักษา Demo Content ทั้งหมดไว้

| ขอบเขตการตรวจสอบ | สภาพแวดล้อม | ผลลัพธ์ |
|---|---|---|
| **Production API Suite** (Auth, RBAC, IDOR, Pages, 6 Block Types, อัปโหลดจริง Cloudinary ขนาด 5 MB พอดี, Ordering, 409 Conflict, Trash/Restore, Search, Security) | Live Production (`Render + Neon + Cloudinary`) | **PASS** (20/20 + Cloudflare Edge WAF บล็อก SQLi) |
| **Production Browser E2E** (Playwright Chromium: Desktop, Tablet, Mobile, Demo Blog, Public Incognito, SSE Live, 409 Conflict, Trash, Revision History, Search, TH/EN) | Live Production (`Vercel + Render`) | **PASS** (18/18 เคส, **0** `pageerror`, **0** `5xx`, **0** broken images, **0** horizontal overflow) |
| **Trash หมดอายุ > 7 วัน (`410 GONE`) & Fractional Ordering ไม่แก้ Siblings อื่น** | Local/Test (`block_pages_test`) | **PASS** (ยืนยันด้วย Automated Tests โดยไม่แก้ไข Timestamp บน Production DB) |

ดูรายงานฉบับเต็มพร้อม Requirement Traceability Matrix, Validation Matrix, Role/Permission Matrix และภาพหลักฐาน 14 ภาพได้ที่ **[docs/PRODUCTION_VERIFICATION_REPORT.md](docs/PRODUCTION_VERIFICATION_REPORT.md)**

---

## เอกสารทางเทคนิค (Technical Documentation)

- **เอกสารเทคนิคฉบับสมบูรณ์ (Word `.docx` — 16 บท พร้อม Diagrams ฝังในเอกสาร):**
  - [ฉบับภาษาอังกฤษ (`Block_Pages_Technical_Documentation_EN.docx`)](docs/Block_Pages_Technical_Documentation_EN.docx)
  - [ฉบับภาษาไทย (`Block_Pages_Technical_Documentation_TH.docx`)](docs/Block_Pages_Technical_Documentation_TH.docx)
- **รายงานการ Deploy และการตรวจสอบระบบ:**
  - [รายงานการตรวจสอบ Production — Phase 10](docs/PRODUCTION_VERIFICATION_REPORT.md)
  - [คู่มือ Production Deployment (Neon + Render + Vercel + Cloudinary)](docs/DEPLOYMENT_GUIDE.md)
  - [รายงานการทดสอบอัตโนมัติ (Final Test Report)](docs/FINAL_TEST_REPORT.md)
  - [ตารางความสอดคล้องข้อกำหนด (Requirement Traceability Matrix)](docs/FINAL_REQUIREMENT_TRACEABILITY.md)
- **เอกสารอ้างอิงเชิงวิศวกรรม:**
  - [System Architecture](docs/ARCHITECTURE.md) · [Database Design](docs/DATABASE_DESIGN.md) · [API Design](docs/API_DESIGN.md) · [Permission Matrix](docs/PERMISSION_MATRIX.md) · [Workflows](docs/WORKFLOW.md) · [Technical Decisions](docs/TECHNICAL_DECISIONS.md) · [Diagrams](docs/diagrams/)

---

## ภาพหน้าจอจากระบบ Production จริง (Screenshots)

บันทึกจากหน้าเว็บไซต์ Production จริง (`https://block-pages-mauve.vercel.app`):

| Demo Blog (Desktop) | Public Blog (Incognito — Read-Only) |
|---|---|
| ![Demo Blog Desktop](docs/screenshots/phase10/01-demo-blog-desktop.png) | ![Public Blog Incognito](docs/screenshots/phase10/03-public-blog-incognito.png) |

| Block ทั้ง 6 ประเภท & Nested Toggle 3 ชั้น | การแจ้งเตือนแก้ไขพร้อมกัน (HTTP 409 Conflict) |
|---|---|
| ![All 6 Block Types](docs/screenshots/phase10/04-all-6-block-types-and-nested-toggle.png) | ![409 Conflict Dialog](docs/screenshots/phase10/09-concurrent-editing-409-conflict.png) |

| อัปเดตแบบ Real-Time (SSE Live) | หน้าจอ Mobile Responsive (`390x844`) |
|---|---|
| ![Real-Time SSE](docs/screenshots/phase10/13-realtime-sse-live.png) | ![Mobile View](docs/screenshots/phase10/02-demo-blog-mobile.png) |

---

## ข้อจำกัดที่ทราบ (Known Limitations)

- **Render Free Tier Cold Start:** Backend Instance บน Free Tier จะพักการทำงานเมื่อไม่มีการใช้งาน ~15 นาที ทำให้คำขอแรกใช้เวลาปลุกระบบประมาณ 30–50 วินาที
- **Single-Instance In-Memory SSE Hub:** ระบบ SSE Broadcast ภายใน Node.js Process เดียว (เหมาะกับ Single-Instance บน Render; หากขยายเป็น Multi-Instance ในอนาคตควรเปลี่ยนไปใช้ PostgreSQL `LISTEN/NOTIFY` หรือ Redis Pub/Sub)
- **การจัดการ Trash ครบ 7 วัน:** ระบบปฏิเสธการกู้คืน Block ที่ลบเกิน 7 วันตอนเรียก Restore (`HTTP 410 GONE`) โดยยังไม่ได้ตั้ง Background Worker สำหรับลบถาวรอัตโนมัติบน Free Tier
- **Auth Rate Limiting:** เส้นทาง `/api/auth/login` และ `/api/auth/register` จำกัดอัตราที่ 20 คำขอต่อ 15 นาทีต่อ IP เพื่อป้องกันการสุ่มรหัสผ่าน
