# Bug Fix & Regression Report — Block Pages (Phase 7 Audit)

รายการ Bug และจุดบกพร่องจริงที่ตรวจพบระหว่าง Phase 7 Full System Audit (Code Audit, Security Audit, Dependency Audit และ Playwright Automated E2E) เรียงตามระดับความรุนแรง พร้อมหลักฐานการแก้ไขและผล Regression Test

---

## สรุปจำนวนปัญหาที่แก้ไข

| ระดับความรุนแรง | พบทั้งหมด | แก้ไขแล้ว | คงเหลือ |
|---|---:|---:|---:|
| Critical | 0 | 0 | 0 |
| High | 1 | 1 | 0 |
| Medium | 4 | 4 | 0 |
| Low | 2 | 2 | 0 |
| **รวม** | **7** | **7** | **0** |

---

## รายละเอียดการแก้ไขทั้งหมด

### 1. [HIGH] Search ไม่พบคำค้นหาที่มีเครื่องหมาย `_` (Underscore) หรือ `%`
- **ค้นพบโดย:** Playwright E2E Test 6 (ค้นหา `search_token_466457` แล้วได้ผลลัพธ์ 0 รายการ ทั้งที่ Block ดังกล่าวแสดงอยู่บน Page จริง)
- **สาเหตุ (Root Cause):** ใน `backend/src/modules/search/search.service.ts` ใช้ JS Template Literal ``WHERE search_text ILIKE ${pattern} ESCAPE '\'`` ซึ่งใน JavaScript `\'` ถูกตีความเป็นอักขระ `'` ทำให้ PostgreSQL ได้รับ `ESCAPE ''` แทน `ESCAPE '\'` ส่งผลให้คำที่ถูก `escapeLikePattern()` แปลงเป็น `search\_token\_...` ไม่ถูก unescape
- **การแก้ไข:** เปลี่ยนเป็น `ESCAPE '\\'` ทั้งใน Query หลักและ Fallback Count Query
- **การยืนยันผล (Regression):**
  - เพิ่ม Regression Test ใน `backend/src/__tests__/phase7Audit.test.ts` ทดสอบค้นหาคำที่มี `_` (`search_token_underscore_99`) -> **PASS**
  - Playwright E2E Test 6 ค้นหา `search_token_...` และคลิกเปิด Block สำเร็จ -> **PASS (724ms)**

### 2. [MEDIUM] HTML5 Drag & Drop Race Condition เมื่อลากวางอย่างรวดเร็ว
- **ค้นพบโดย:** Playwright E2E Test 3 (`blockCards.nth(0).dragTo(blockCards.nth(1))` ไม่เกิดการย้ายลำดับ)
- **สาเหตุ (Root Cause):** `BlockItem.tsx` (`handleDragOver`) ตรวจสอบ `if (!draggedBlockId) return;` ก่อนเรียก `e.preventDefault()` ทำให้เมื่อ `dragover` ทำงานก่อน React commit state `draggedBlockId` จาก `onDragStart` เบราว์เซอร์จะยกเลิก drop event
- **การแก้ไข:** ปรับ `handleDragOver` ใน `frontend/src/components/editor/BlockItem.tsx` ให้รองรับ `e.dataTransfer.types.includes('text/plain')` เป็น fallback เมื่อ state ยังไม่ commit
- **การยืนยันผล (Regression):** Playwright E2E Test 3 ลากสลับตำแหน่ง Block ด้วย Mouse จริงและตรวจ `data-block-id` ใหม่ -> **PASS**

### 3. [MEDIUM] Prisma `P2002` Error Response เปิดเผย `err.meta` (Internal DB Metadata)
- **ค้นพบโดย:** Phase 7 Security Code Audit (`backend/src/middlewares/errorHandler.ts`)
- **การแก้ไข:** ลบ `err.meta` ออกจาก `sendError(res, 409, 'CONFLICT', ...)`
- **การยืนยันผล:** Backend Test Suite 38/38 **PASS**

### 4. [MEDIUM] Helmet CSP ถูกปิดแบบ Global และยังไม่ได้ตั้งค่า `trust proxy`
- **ค้นพบโดย:** Phase 7 Security Code Audit (`backend/src/app.ts`)
- **การแก้ไข:** เพิ่ม `app.set('trust proxy', 1)` (จำเป็นสำหรับ Rate Limiter หลัง Render/Nginx Reverse Proxy) และเปิด `helmet()` เต็มรูปแบบสำหรับ API routes ทั้งหมด โดยผ่อนปรน CSP เฉพาะ `/api/docs`
- **การยืนยันผล:** `phase7Audit.test.ts` ตรวจ Security Headers (`x-content-type-options`, `content-security-policy`) -> **PASS**

### 5. [MEDIUM] Unused Dependency `swagger-jsdoc` ดึง Vulnerable Packages (`glob`, `minimatch`)
- **ค้นพบโดย:** Phase 7 `npm audit` ใน `backend/`
- **การแก้ไข:** ถอนการติดตั้ง `swagger-jsdoc` และ `@types/swagger-jsdoc` (ลด 40 packages, ปิด 3 Moderate CVEs) และเพิ่ม `vite@^6.3.5` ใน `devDependencies` ให้ Vitest 3 ทำงานสมบูรณ์ใน Docker
- **การยืนยันผล:** Backend Typecheck, Build และ 38/38 Tests -> **PASS**

### 6. [LOW] N+1 Query ใน `listBlockRevisions` เมื่อ Block เคยย้ายข้ามหลาย Page
- **ค้นพบโดย:** Phase 7 Performance Audit (`backend/src/modules/blocks/blocks.service.ts`)
- **การแก้ไข:** รวม `permissions` lookup ใน `prisma.page.findMany` ครั้งเดียว ลดเวลา p95 ลง **60.4%** (31.40 ms -> 12.42 ms)
- **การยืนยันผล:** `phase4c.test.ts` Cross-page revision redaction & Benchmark -> **PASS**

### 7. [LOW] ขาด HTTP Security Headers และ Gzip/Cache Headers บน Frontend Nginx
- **ค้นพบโดย:** Phase 7 Security & Performance Audit (`frontend/nginx.conf`)
- **การแก้ไข:** เพิ่ม `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `gzip on` และ `Cache-Control: public, immutable` สำหรับ `/assets/`
- **การยืนยันผล:** Frontend Docker Build + Playwright E2E 8/8 -> **PASS**
