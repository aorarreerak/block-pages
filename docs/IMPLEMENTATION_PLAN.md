# Implementation Plan — Block Pages

แผนการพัฒนาแบ่งออกเป็น 6 Phases ตามลำดับความสำคัญและความขึ้นต่อกันของระบบ

---

## Phase 1: Project Setup & System Design (Current Phase)
- [x] อ่านและวิเคราะห์ Requirement PDF ทุกหน้า
- [x] จัดทำเอกสารสถาปัตยกรรมและการออกแบบทั้ง 6 ฉบับใน `docs/`
- [x] สร้างโครงสร้าง `backend/`, `frontend/`, `docs/`
- [x] Initialize Backend (Node.js + Express + TypeScript + Prisma + Zod + Vitest)
- [x] ออกแบบและสร้าง `prisma/schema.prisma` พร้อม `prisma/seed.ts`
- [x] สร้าง Health Check API (`GET /api/health`) พร้อม Test
- [x] Initialize Frontend (React + Vite + TypeScript + Tailwind CSS)
- [x] ตั้งค่า `.gitignore`, `.env.example`, `README.md`, `docker-compose.yml`
- [x] ตรวจสอบการ Build และ Start ของ Backend และ Frontend

## Phase 2: Authentication, RBAC & User Management
- [ ] `POST /api/auth/register` (Validation + bcrypt hash + default `isActive = false`)
- [ ] `POST /api/auth/login` (ตรวจ `isActive = true` + ออก JWT)
- [ ] `GET /api/auth/me`
- [ ] Auth & RBAC Middlewares (ตรวจสอบ JWT, `isActive`, `role`)
- [ ] Super Admin User Management (`/api/admin/users/*`: List, Activate/Deactivate, Update, Delete)
- [ ] Seed Script สร้าง Super Admin 1 บัญชี + General User 2 บัญชี
- [ ] Integration Tests สำหรับ Auth & RBAC

## Phase 3: Page Management, Sharing & Public Pages
- [ ] Page CRUD (`POST`, `GET` paginated, `GET /:id` with ordered tree, `PATCH`, `DELETE`)
- [ ] Page Permission Service (`OWNER`, `EDITOR`, `VIEWER`, `SUPER_ADMIN`)
- [ ] Page Sharing Endpoints (`GET/PUT/DELETE /api/pages/:id/permissions`)
- [ ] Publish Toggle & Public Read-only Endpoint (`GET /api/public/pages/:id`)
- [ ] Integration Tests สำหรับ Page CRUD, Permission Matrix และ Public Access

## Phase 4: Block Engine, Tree, Ordering, Move, Locking, Revisions & Uploads
- [ ] Image Upload Module (Multer + Magic Bytes check + Cloudinary + `uploaded_assets`)
- [ ] Zod Discriminated Schemas สำหรับ Block ทั้ง 6 ชนิด (`heading`, `text`, `post`, `image`, `checklist`, `toggle`)
- [ ] Sparse/Fractional Ordering Utility (`DECIMAL(30,15)` + Local Rebalance Fallback)
- [ ] Block Create (Top / After Block / Inside Toggle + Depth validation)
- [ ] Block Update (Optimistic Locking `version` -> `409 Conflict` + Revision log)
- [ ] Block Move (Reorder, Toggle in/out, Cross-page with children, Cycle prevention, Depth validation)
- [ ] Block Soft Delete (Cascade subtree) & Restore within 7 days (กลับตำแหน่งเดิม)
- [ ] Block Revision History (`GET /api/blocks/:id/revisions`)
- [ ] Unit & Integration Tests: Ordering, Move (Cycle/Depth/Cross-Page), Optimistic Locking (409), Soft Delete & Restore

## Phase 5: Search, Real-time SSE & Swagger Documentation
- [ ] Permission-based Full-text Search (`GET /api/search` กรองสิทธิ์และไม่รวม Block ที่ถูกลบ)
- [ ] Real-time SSE Hub (`GET /api/pages/:pageId/events` + Broadcast บน Page/Block mutations)
- [ ] Swagger / OpenAPI 3.0 Documentation (`/api/docs`)
- [ ] Integration Tests สำหรับ Search และ SSE

## Phase 6: Frontend UI, Docker Compose Verification & Deployment
- [ ] Frontend Auth Pages (Register, Login)
- [ ] Frontend Super Admin Dashboard (User Activation & Management)
- [ ] Frontend Page List, Sharing Modal, Public Page View
- [ ] Frontend Block Editor (ครบทั้ง 6 ชนิด, Nested Toggle 3 ชั้น, Move/Reorder, Image Upload, Trash/Restore, Revision History, Conflict Handling, SSE Live Toast/Refresh)
- [ ] Frontend Search Bar
- [ ] Full Stack Docker Compose Verification (`docker compose up --build`)
- [ ] Production Deployment: Neon (DB) + Render (Backend) + Vercel (Frontend)
- [ ] Final End-to-End Verification & Submission Checklist
