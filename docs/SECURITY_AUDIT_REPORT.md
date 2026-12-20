# Security Audit & Hardening Report — Block Pages

รายงานการตรวจสอบความปลอดภัยทั้งระบบ (Backend, Frontend, Database, Infrastructure, Dependencies และ Git Repository) พร้อมรายการแก้ไขที่ดำเนินการจริงใน Phase 7

---

## 1. สรุปผลการตรวจสอบตามหมวดหมู่ความปลอดภัย

| หมวดหมู่ | สถานะ | รายละเอียดและหลักฐาน |
|---|---|---|
| **Authentication & JWT** | **PASS** | `bcryptjs` 12 rounds, JWT signed with `HS256`, `requireAuth` ตรวจ `deletedAt === null` และ `isActive === true` จาก DB ทุก request ทำให้ Token ของผู้ใช้ที่ถูก Deactivate/Delete ใช้งานไม่ได้ทันที |
| **Password & Sensitive Data Exposure** | **PASS** | ใช้ `SAFE_USER_SELECT` และ `toSafeUser()` ทุกจุด ไม่ส่ง `passwordHash` กลับใน API Response ใดๆ |
| **Broken Access Control / IDOR** | **PASS** | ตรวจ `requireAuth`, `requireSuperAdmin`, `requirePagePermission` และ `resolveEffectivePageRole` ครบทุก Endpoint (Page, Block, Move Source+Dest, Trash, Restore, Revision, Upload, Search, SSE) |
| **Privilege Escalation & Mass Assignment** | **PASS** | Zod `.strip()` ทุก Request Schema; `/auth/register` บังคับ `GENERAL_USER` + `isActive: false`; Editor ถูกห้าม Publish/Unpublish/Share/Delete Page |
| **SQL Injection & XSS** | **PASS** | Prisma ORM + Parameterized `Prisma.sql` ทุก Raw Query; แก้ไข `ESCAPE '\\'` ใน `search.service.ts` แล้ว; React escape output โดย default ไม่มี `dangerouslySetInnerHTML` |
| **CORS, Security Headers & Rate Limiting** | **HARDENED** | เพิ่ม `app.set('trust proxy', 1)`, เปิด Helmet strict CSP บน API routes (ผ่อนปรนเฉพาะ `/api/docs`), เพิ่ม Security Headers ใน `frontend/nginx.conf` (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`), Auth Rate Limiter (20 req/15 min) ทำงานจริง |
| **Error Metadata Leakage** | **FIXED** | ลบ `err.meta` ออกจาก Prisma `P2002` error response ใน `errorHandler.ts` เพื่อไม่เปิดเผยชื่อ Table/Constraint ภายใน DB |
| **File Upload Security** | **PASS** | Memory storage, Multer 2.5.0 limit 5 MB, ตรวจทั้ง Declared MIME และ Binary Magic Bytes (JPG/PNG/WebP), ปฏิเสธไฟล์ว่าง/เสียหาย/ปลอมนามสกุล, บังคับ Upload-only และตรวจ Asset Ownership |
| **Public Page & Revision History Leakage** | **PASS** | Public Page ส่งเฉพาะ `owner.username` และ `toPublicBlockTree` (ไม่ส่ง email, permissions, createdById); Revision History คัดกรองและ Redact (`SOURCE_PAGE_UNAUTHORIZED`) สำหรับ Source Page ที่ผู้ใช้ไม่มีสิทธิ์ |
| **SSE Authorization & Token Leakage** | **PASS** | ปฏิเสธ Token ใน URL Query String (`400 TOKEN_IN_QUERY_FORBIDDEN`), ใช้ `Authorization: Bearer` header ผ่าน `fetch` stream, ตัดการเชื่อมต่อทันทีเมื่อ Revoke / Deactivate / Delete / JWT Expired |
| **Concurrency & Race Conditions** | **PASS** | PostgreSQL Advisory Locks (`lockPageTreesSorted`, `lockSiblingContainersSorted`) ตามลำดับคงที่ป้องกัน Deadlock/Cycle + Atomic `updateMany` Optimistic Locking (`409 VERSION_CONFLICT`) |
| **Last Active Super Admin Protection** | **PASS** | ป้องกัน Self-delete, Self-deactivate, Self-demote และตรวจสอบใน Transaction ว่าต้องเหลือ Active Super Admin อย่างน้อย 1 บัญชี |
| **Production Environment Guard** | **PASS** | `env.ts` ปฏิเสธการสตาร์ตใน `NODE_ENV=production` หากไม่มี `DATABASE_URL`, `JWT_SECRET < 32` หรือใช้ค่า Default/Example |
| **Secrets & Git History (Read-Only)** | **PASS** | ตรวจ `git ls-files` และสแกน Source Code ไม่พบ `.env`, `requirements/`, Private Keys หรือ Production Secrets ใดๆ |
| **PostgreSQL Host Binding** | **PASS** | `docker-compose.yml` bind พอร์ต PostgreSQL เฉพาะ `127.0.0.1:5433:5432` |

---

## 2. รายการช่องโหว่/จุดอ่อนที่พบและแก้ไขแล้วใน Phase 7

| ID | ระดับ | จุดที่พบ | การแก้ไข |
|---|---|---|---|
| SEC-01 | **Medium** | `backend/src/middlewares/errorHandler.ts`: ส่ง `err.meta` ของ Prisma `P2002` กลับไปยัง Client ทำให้เห็นชื่อคอลัมน์/Constraint ภายใน DB | ลบ `err.meta` ออกจาก `sendError(res, 409, 'CONFLICT', ...)` |
| SEC-02 | **Medium** | `backend/src/app.ts`: ปิด Helmet CSP แบบ Global (`helmet({ contentSecurityPolicy: false })`) และไม่ได้ตั้งค่า `trust proxy` สำหรับ Rate Limiter หลัง Reverse Proxy (Render/Nginx) | เพิ่ม `app.set('trust proxy', 1)` และเปิด `helmet()` เต็มรูปแบบเป็นค่าเริ่มต้น ผ่อนปรน CSP เฉพาะ route `/api/docs` |
| SEC-03 | **Medium** | `backend/package.json`: มี dependency `swagger-jsdoc` ที่ไม่ได้ใช้งานจริง ซึ่งดึง `glob` และ `minimatch` ที่มี CVE ระดับ Moderate ติดมาด้วย | ถอนการติดตั้ง `swagger-jsdoc` และ `@types/swagger-jsdoc` (ลด 40 packages และปิด 3 Moderate CVEs ทันที) |
| SEC-04 | **Low** | `frontend/nginx.conf`: ยังไม่มี HTTP Security Headers บน Frontend Nginx container | เพิ่ม `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` และ `Permissions-Policy` |

---

## 3. ผล `npm audit` และความเสี่ยงคงเหลือ (Dependency Risk Assessment)

### Frontend (`frontend/`)
- **`npm audit`: 0 vulnerabilities** (Clean)

### Backend (`backend/`)
- หลังถอน `swagger-jsdoc` และรัน `npm audit fix`:
  - **Runtime (`--omit=dev`) คงเหลือ 5 advisories (High) จาก 2 กลุ่มที่ไม่สามารถอัปเกรดแบบ Non-breaking ได้:**
    1. `zod < 4.6.6` (`GHSA-mrhx-c7xc-m3w5` — memory exhaustion on oversized collections; ต้องอัปเกรด Major v3 -> v4)
       - **Mitigation ที่มีผลจริง:** Express จำกัดขนาด Request Body ไว้ที่ `1mb` (`express.json({ limit: '1mb' })`) และทุก Zod array/string มี `.max()` ชัดเจน (เช่น tags <= 5, checklist <= 50, text <= 10,000)
    2. `@prisma/config` (`deepmerge-ts`, `effect`) — เป็น CLI config dependency ของ Prisma 6.x ไม่ถูกเรียกใช้ใน Express HTTP request runtime
  - **Dev-only (ไม่รวมใน Production Runtime Image):**
    3. `vitest` / `@vitest/mocker` / `tinypool` (ต้องอัปเกรด Major Vitest v3 -> v5) — ใช้งานเฉพาะใน Test Container เท่านั้น ไม่มีผลต่อ Production Runtime

---

## 4. ข้อแนะนำก่อนขึ้น Production

1. ตั้งค่า `JWT_SECRET` แบบ Random อย่างน้อย 32–64 ตัวอักษรบน Render (ห้ามใช้ค่าตัวอย่าง)
2. ตั้งค่า `CORS_ORIGIN` ให้ตรงกับ Domain จริงของ Vercel Frontend เท่านั้น
3. ตั้งค่า Cloudinary Credentials บน Render Environment Variables และทดสอบ Live Upload ก่อนเปิดใช้งานจริง
4. กำหนดรหัสผ่านบัญชี Seed (`SEED_ADMIN_PASSWORD`, `SEED_USER_PASSWORD`) ที่แข็งแรงผ่าน Environment Variables เท่านั้น
