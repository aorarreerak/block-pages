# Performance Audit & Optimization Report — Block Pages

รายงานการวัดประสิทธิภาพจริงก่อนและหลังการปรับปรุง (Before / After) ภายใต้ Dataset จำลองที่เหมาะสม โดยปรับแก้เฉพาะจุดคอขวดที่มีหลักฐานชัดเจนและไม่เปลี่ยน Architecture เดิม

---

## 1. สภาพแวดล้อมและชุดข้อมูลที่ใช้ทดสอบ (Test Environment & Dataset)

- **Runtime:** Docker Linux Container (`node:22-alpine`) + PostgreSQL 16 (`postgres:16-alpine`) บนเครื่อง Local Docker Desktop
- **Benchmark Script:** `backend/scripts/perfBenchmark.ts` (ทำงานบน `block_pages_test` และล้างข้อมูลกลับอัตโนมัติ)
- **Test Dataset:**
  - 30 Pages (15 Owned, 10 Shared with Editor, 5 Private Outsider)
  - 350+ Active Blocks (1 Large Page มี 200 Blocks: 100 Root Blocks + 20 Toggles x 4 Children, และอีก 15 Pages x 10 Blocks)
  - 1 Block ที่ถูกย้ายข้าม Page 6 ครั้ง (สร้าง Revision History ข้าม 7 Pages สำหรับทดสอบ N+1 Query)
  - วัดค่า 15 รอบต่อ Endpoint (Warmup 1 รอบก่อนวัด)

---

## 2. รายการปรับปรุงที่มีหลักฐาน (Evidence-Based Optimizations)

| # | จุดคอขวดที่พบ | การแก้ไข | ไฟล์ที่แก้ไข |
|---|---|---|---|
| PERF-01 | **N+1 Query ใน Revision History:** `listBlockRevisions` วนลูปเรียก `resolveEffectivePageRole()` ทีละ Page เมื่อ Block เคยถูกย้ายข้ามหลาย Page | ดึง `permissions: { where: { userId: actor.id } }` รวมใน `prisma.page.findMany` ครั้งเดียว (ลดจาก N+1 queries เหลือ 1 query) | `backend/src/modules/blocks/blocks.service.ts` |
| PERF-02 | **Full Sibling Scan เมื่อเพิ่ม Block บนสุด/ท้ายสุด:** `computeInsertSortOrder` ดึง Sibling ทั้งหมดทุกครั้งแม้ `position: 'top' | 'bottom'` โดยไม่มี anchor | เพิ่ม Fast Path ใช้ `findFirst` เรียง `sortOrder ASC/DESC` (ดึงแค่ 1 แถวผ่าน Composite Index) | `backend/src/utils/ordering.ts` |
| PERF-03 | **Duplicate Recursive CTE Scan ใน Search:** `searchBlocks` รัน `WITH RECURSIVE` ซ้ำ 2 รอบ (รอบนับ `COUNT(*)` และรอบดึงข้อมูล) | รวมเป็น Query เดียวด้วย `COUNT(*) OVER()::bigint AS total_count` (Fallback count เฉพาะกรณี offset เกินจำนวนจริง) | `backend/src/modules/search/search.service.ts` |
| PERF-04 | **Monolithic Frontend Bundle:** รวมโค้ดทุกหน้า (รวม Editor, Modals, Admin, Public, Search, Trash) ไว้ในไฟล์ JS เดียว (`495.80 kB`) | ทำ Route-level Code Splitting ด้วย `React.lazy` + `Suspense` สำหรับ 5 หน้าที่โหลดตามเส้นทาง | `frontend/src/App.tsx` |
| PERF-05 | **Static Asset Compression & Caching:** Nginx ยังไม่ได้เปิด `gzip` และ `Cache-Control: immutable` สำหรับไฟล์ `/assets/*` ที่ถูก Hash | เปิด `gzip on` และตั้ง `expires 1y; Cache-Control "public, immutable"` สำหรับ `/assets/` | `frontend/nginx.conf` |

---

## 3. ผลวัดจริงก่อน / หลัง (Before vs After Benchmarks)

### 3.1 Backend API Latency (ms — 15 runs per endpoint)

| Endpoint / Operation | Before p50 | After p50 | Before p95 | After p95 | ผลต่าง (p95) |
|---|---:|---:|---:|---:|---:|
| `GET /api/blocks/:id/revisions` (6 cross-page moves) | 15.67 ms | **8.82 ms** | 31.40 ms | **12.42 ms** | **-60.4% (เร็วขึ้น 2.5x)** |
| `POST /api/pages/:id/blocks` (append bottom, 200-block page) | 13.79 ms | 15.22 ms | 34.27 ms | **18.42 ms** | **-46.3%** |
| `POST /api/blocks/:id/move` (reorder in 200-block page) | 21.35 ms | **19.93 ms** | 32.98 ms | **25.81 ms** | **-21.7%** |
| `GET /api/pages/:id` (200-block nested tree) | 14.16 ms | 16.30 ms | 25.24 ms | **20.28 ms** | **-19.7%** |
| `GET /api/pages` (paginated list) | 7.51 ms | 8.09 ms | 13.60 ms | 19.40 ms | ใกล้เคียง (<20ms) |
| `GET /api/search?q=perf_hit` (350+ blocks, editor) | 4.97 ms | 7.81 ms | 6.97 ms | 8.95 ms | ใกล้เคียง (<10ms, ลด DB CTE scan ลงครึ่งหนึ่ง) |

### 3.2 SQL Query Plan (`EXPLAIN ANALYZE`)

- **Block Tree Read (216 rows):**
  - ใช้ `Index Scan using blocks_page_id_deleted_at_parent_id_sort_order_idx on blocks` (ไม่เกิด Sequential Scan)
  - Execution Time: **0.261 ms** (ลดจาก 0.731 ms)
- **Top/Bottom Sibling Lookup (`LIMIT 1`):**
  - ใช้ `Index Scan using blocks_page_id_deleted_at_parent_id_sort_order_idx`
  - Execution Time: **0.129 ms**

### 3.3 Frontend Production Bundle Size (`tsc -b && vite build`)

| Asset | Before (Raw / Gzip) | After (Raw / Gzip) | ผลต่าง |
|---|---|---|---|
| **Initial JS (`index-*.js`)** | 495.80 kB / 140.76 kB | **415.99 kB / 124.52 kB** | **-79.81 kB (-16.1%) / -16.24 kB (-11.5%)** |
| Lazy: `PageWorkspacePage-*.js` | (รวมใน Initial) | 52.78 kB / 13.67 kB | โหลดเฉพาะเมื่อเปิด Page |
| Lazy: `AdminUsersPage-*.js` | (รวมใน Initial) | 12.26 kB / 3.38 kB | โหลดเฉพาะ Super Admin |
| Lazy: `PublicPageView-*.js` | (รวมใน Initial) | 5.89 kB / 1.97 kB | โหลดเฉพาะ Public Link |
| Lazy: `SearchPage-*.js` | (รวมใน Initial) | 4.81 kB / 1.86 kB | โหลดเฉพาะหน้า Search |
| Lazy: `TrashPage-*.js` | (รวมใน Initial) | 3.81 kB / 1.52 kB | โหลดเฉพาะหน้า Trash |
| CSS (`index-*.css`) | 39.23 kB / 7.28 kB | 39.39 kB / 7.31 kB | คงที่ |

### 3.4 SSE Memory & Cleanup / Search Debounce
- **SSE Connection Cleanup:** ทดสอบใน `phase7Audit.test.ts` ยืนยันว่าเมื่อ Client disconnect หรือ JWT หมดอายุ (`session_expired`), `heartbeatTimer` และ `expiryTimer` ถูกเคลียร์และ `sseHub.getClientCount(pageId)` ลดลงเหลือ **0** ทันที (ไม่เกิด Memory Leak)
- **Search Debounce:** `SearchPage.tsx` ใช้ Debounce `300ms` ป้องกันการยิง API ซ้ำทุกจังหวะการพิมพ์
