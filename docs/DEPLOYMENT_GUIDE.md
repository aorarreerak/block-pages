# Production Deployment Guide — Block Pages

คู่มือการ Deploy ระบบ **Block Pages** ขึ้น Cloud Production บน **Free Tier** โดยคงสถาปัตยกรรม Monorepo เดิม:
- **Database:** Neon (Serverless PostgreSQL)
- **Backend API & SSE:** Render (Node.js Web Service — Express + TypeScript + Prisma)
- **Frontend SPA:** Vercel (React + Vite)
- **Image Storage:** Cloudinary (Authenticated Delivery + Backend Signed Proxy)

---

## 1. ภาพรวมสถาปัตยกรรม Production

```text
Browser (Users / Public Viewers)
  │
  ├── HTTPS ──► Vercel (Frontend SPA: React + Vite, rootDir: frontend/)
  │               └── SPA Routing via frontend/vercel.json
  │
  └── HTTPS (REST API + SSE + Signed Image Proxy)
        │
        ▼
      Render (Backend: Express + Prisma, rootDir: backend/)
        ├── Pooled / Direct TLS (sslmode=require) ──► Neon PostgreSQL
        └── Authenticated Upload & Signed Fetch    ──► Cloudinary
```

> **ความปลอดภัยของรูปภาพบน Private Page:** รูปภาพทั้งหมดถูกอัปโหลดขึ้น Cloudinary ด้วย `type: 'authenticated'` (Direct URL ที่ไม่มีลายเซ็นจะถูก Cloudinary ปฏิเสธด้วย `401 Unauthorized`) และส่งผ่าน Backend Signed Proxy (`GET /api/uploads/images/:assetId`) ที่ตรวจ HMAC Signature + วันหมดอายุ + สิทธิ์จริงในฐานข้อมูลทุกครั้ง ทำให้เมื่อถูก Revoke สิทธิ์หรือ Unpublish หน้า ลิงก์รูปจะใช้งานไม่ได้ทันที โดยยังคงแสดงผลบน Public Page (`/p/:slug`) ได้ตามปกติโดยไม่ต้องล็อกอิน

---

## 2. ขั้นตอนที่ 1 — ตั้งค่า Database บน Neon (Free Tier)

1. เข้าสู่ [Neon Console](https://console.neon.tech) แล้วสร้าง Project ใหม่ (เช่น `block-pages-prod`, PostgreSQL 16, Region ใกล้ผู้ใช้ เช่น Singapore `ap-southeast-1`)
2. ไปที่หน้า **Connection Details** และคัดลอก Connection String **ทั้ง 2 แบบ**:
   - **Pooled connection** (Hostname มี `-pooler`) → ใช้เป็น **`DATABASE_URL`**
     ```text
     postgresql://<user>:<password>@<ep-xxx>-pooler.<region>.aws.neon.tech/<dbname>?sslmode=require
     ```
   - **Direct connection** (Hostname **ไม่มี** `-pooler`) → ใช้เป็น **`DIRECT_URL`** (จำเป็นสำหรับ `prisma migrate deploy`)
     ```text
     postgresql://<user>:<password>@<ep-xxx>.<region>.aws.neon.tech/<dbname>?sslmode=require
     ```
3. ตรวจสอบให้แน่ใจว่าทั้งสอง URL มี `?sslmode=require` ต่อท้าย

---

## 3. ขั้นตอนที่ 2 — เตรียม Cloudinary Credentials

1. เข้า Cloudinary Dashboard → **Settings → API Keys**
2. เตรียมค่า 3 ตัวสำหรับใส่บน Render (ห้าม Commit ลง Git):
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`

---

## 4. ขั้นตอนที่ 3 — Deploy Backend บน Render (Free Tier)

โปรเจกต์มีไฟล์ `render.yaml` ที่ Root อยู่แล้ว สามารถ Deploy ได้ทั้งแบบ **Blueprint** (แนะนำ) หรือ **Manual Web Service**

### ค่า Configuration ที่ใช้จริง

| หัวข้อ | ค่าที่ต้องตั้ง |
|---|---|
| **Root Directory** | `backend` |
| **Runtime** | `Node` (Node 22+) |
| **Plan** | `Free` |
| **Build Command** | `npm install --include=dev && npm run prisma:generate && npm run build` |
| **Start Command** | `npm run start:prod` *(รัน `npx prisma migrate deploy && node dist/server.js` อัตโนมัติ)* |
| **Health Check Path** | `/api/health` |

> **เหตุผลที่ใช้ `--include=dev` ใน Build Command:** เนื่องจาก `NODE_ENV=production` จะทำให้ `npm install` ข้าม `devDependencies` (ซึ่งมี `typescript` และ `prisma` CLI) การระบุ `--include=dev` ทำให้ Build และ `prisma migrate deploy` ทำงานได้สมบูรณ์บน Render

### Environment Variables บน Render

| Variable | ค่าที่ต้องตั้ง | หมายเหตุ |
|---|---|---|
| `NODE_ENV` | `production` | เปิดใช้งาน Production Security Guards |
| `CORS_ORIGIN` | `https://<your-app>.vercel.app` | **ห้ามใส่ `/` ต่อท้าย** และห้ามใช้ `*` (ใส่ชั่วคราวก่อนแล้วอัปเดตหลังได้ URL จาก Vercel) |
| `DATABASE_URL` | Neon **Pooled** URL (`-pooler` + `?sslmode=require`) | ใช้สำหรับการ query ของแอป |
| `DIRECT_URL` | Neon **Direct** URL (`?sslmode=require`) | ใช้สำหรับ `prisma migrate deploy` |
| `JWT_SECRET` | สุ่มสตริงความยาว **อย่างน้อย 32 ตัวอักษร** | หากใช้ `render.yaml` ระบบจะสร้างให้ (`generateValue: true`) |
| `JWT_EXPIRES_IN` | `7d` | อายุของ Access Token |
| `CLOUDINARY_CLOUD_NAME` | ค่าจาก Cloudinary | สำหรับอัปโหลด/ดึงรูป authenticated |
| `CLOUDINARY_API_KEY` | ค่าจาก Cloudinary | สำหรับอัปโหลด/ดึงรูป authenticated |
| `CLOUDINARY_API_SECRET` | ค่าจาก Cloudinary | สำหรับอัปโหลด/ดึงรูป authenticated |

> **หมายเหตุเรื่อง `PORT` และ SSE:**
> - Render กำหนดตัวแปร `PORT` ให้อัตโนมัติ (เช่น `10000`) และ `backend/src/server.ts` อ่านจาก `env.PORT` อยู่แล้ว ไม่ต้องตั้งค่า `PORT` เอง
> - SSE endpoint (`/api/pages/:pageId/events`) ตั้ง Header `X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform` และส่ง Heartbeat ทุก 25 วินาทีเพื่อรองรับ Reverse Proxy ของ Render
> - Render Free Tier จะพัก Service (Spin down) เมื่อไม่มี Traffic เกิน 15 นาที คำขอแรกหลังพักอาจใช้เวลา Cold Start ~30–50 วินาที

---

## 5. ขั้นตอนที่ 4 — Seed บัญชีเริ่มต้นบน Neon Production Database

เนื่องจาก Render Free Tier ไม่มี Shell Tab ให้รัน Seed ครั้งเดียวจากเครื่อง Local โดยชี้ไปยัง Neon Production DB (ห้ามใช้รหัสผ่านตัวอย่าง `ChangeMe...` เพราะสคริปต์จะบล็อกในโหมด `production`):

```powershell
# PowerShell (รันภายในโฟลเดอร์ backend/)
cd backend
$env:NODE_ENV="production"
$env:DATABASE_URL="<NEON_POOLED_URL>"
$env:DIRECT_URL="<NEON_DIRECT_URL>"
$env:SEED_ADMIN_EMAIL="admin@yourdomain.com"
$env:SEED_ADMIN_PASSWORD="<STRONG_ADMIN_PASSWORD_MIN_8_CHARS>"
$env:SEED_USER_PASSWORD="<STRONG_USER_PASSWORD_MIN_8_CHARS>"

npx prisma migrate deploy
npm run prisma:seed
```

ผลลัพธ์จะได้บัญชีพร้อมใช้งาน **3 บัญชี** (Idempotent — รันซ้ำได้อย่างปลอดภัย):
- 1 Super Admin (`SEED_ADMIN_EMAIL`)
- 2 General Users (`alice@blockpages.local`, `bob@blockpages.local` — สถานะ Active)

---

## 6. ขั้นตอนที่ 5 — Deploy Frontend บน Vercel (Free Tier)

1. เข้า [Vercel Dashboard](https://vercel.com) → **Add New → Project** → Import GitHub Repository
2. ตั้งค่า Project Settings สำหรับ Monorepo:

| หัวข้อ | ค่าที่ต้องตั้ง |
|---|---|
| **Root Directory** | `frontend` |
| **Framework Preset** | `Vite` |
| **Build Command** | `npm run build` *(หรือปล่อยให้ Vercel อ่านจาก `frontend/vercel.json`)* |
| **Output Directory** | `dist` |

3. ตั้งค่า Environment Variable บน Vercel:

| Variable | ค่าที่ต้องตั้ง |
|---|---|
| `VITE_API_BASE_URL` | `https://<your-render-service>.onrender.com/api` *(ไม่มี `/` ต่อท้าย)* |

4. กด **Deploy** — ไฟล์ `frontend/vercel.json` จะจัดการ SPA Fallback Rewrite (`/(.*) -> /index.html`) สำหรับทุก Route (`/login`, `/pages/:id`, `/p/:slug`, `/search`, `/admin/users`) พร้อม Security Headers อัตโนมัติ
5. **SSE Routing:** Frontend เชื่อมต่อ SSE ไปยัง `VITE_API_BASE_URL` (Render) โดยตรง ไม่ผ่าน Vercel Serverless Function จึงไม่ติดข้อจำกัด Timeout 10 วินาทีของ Vercel Free Tier

---

## 7. ขั้นตอนที่ 6 — เชื่อม `CORS_ORIGIN` กลับที่ Render

1. คัดลอก Production URL จาก Vercel (เช่น `https://block-pages.vercel.app`)
2. กลับไปที่ Render Dashboard → Service `block-pages-backend` → **Environment** → อัปเดต `CORS_ORIGIN` เป็น URL ของ Vercel (หากมีหลายโดเมนคั่นด้วย `,`)
3. กด **Save Changes** เพื่อให้ Render Restart Service ด้วยค่าใหม่

---

## 8. Post-Deployment Smoke Verification Checklist

หลัง Deploy ครบทั้ง 3 บริการ ให้ตรวจสอบรายการต่อไปนี้:
1. `GET https://<render-url>/api/health` → ตอบ `200 OK` และ `"database": "connected"`
2. `GET https://<render-url>/api/docs` → เปิดหน้า Swagger / OpenAPI ได้
3. เปิด `https://<vercel-url>/login` → Login ด้วยบัญชี Super Admin และ General User ได้
4. Refresh หน้าใน Route ย่อย (เช่น `/search`, `/pages/:id`) → ไม่เจอ `404` (SPA Rewrite ทำงาน)
5. อัปโหลดรูป (JPG/PNG/WebP) ใน Image Block → รูปแสดงผลได้หลัง Reload และบน Public Page (`/p/:slug`)
6. เปิดหน้าเดียวกันด้วย 2 บัญชีพร้อมกัน → เห็นสถานะ `Live` (SSE เชื่อมต่อสำเร็จ)
