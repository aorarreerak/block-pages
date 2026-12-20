# รายงานการตรวจสอบระบบ Production ฉบับสมบูรณ์ (Phase 10) — Block Pages

เอกสารนี้สรุปผลการตรวจสอบระบบ **Block Pages** บน **Production Environment จริง** หลัง Deploy ครบทุกบริการ โดยอ้างอิงเอกสารต้นฉบับ `requirements/Programming Test - Block Pages - Backend.pdf` เป็น Source of Truth พร้อมหลักฐานการทดสอบผ่าน **Browser จริง (Playwright Chromium)**, **Production API Testing**, **Automated Tests (Local/Test)** และ **Demo Content** ที่ยังคงเก็บรักษาไว้บน Production สำหรับการตรวจสอบภายหลัง

> **หมายเหตุความปลอดภัย:** เอกสารฉบับนี้และภาพหน้าจอทั้งหมด **ไม่มีการเปิดเผยรหัสผ่าน, JWT Token, API Key หรือ Secrets ใด ๆ**

---

## 1. Executive Summary

| หัวข้อ | ผลลัพธ์ | รายละเอียด |
|---|---|---|
| **ภาพรวมความพร้อมระบบ Production** | **PASS (พร้อมส่งมอบหลังอัปเดตลิงก์ใน README)** | Mandatory Requirements และ Optional Features ผ่านครบถ้วนทุกข้อ ไม่มี Critical / High / Medium Severity Bug |
| **Production API Verification** | **PASS (20/20 + 1 WAF Edge Block)** | ตรวจครบ Auth, RBAC, IDOR, Page CRUD, Block 6 ประเภท (รวมอัปโหลดจริงขึ้น Cloudinary JPG/PNG/WebP และไฟล์ **5 MB พอดี**), Ordering, Cross-page Move, Concurrent 409, Trash/Restore, Search, Private Image Security |
| **Production Browser E2E (Playwright)** | **PASS (18/18 เช็ค, 14 Screenshots)** | ตรวจจริงบน `https://block-pages-mauve.vercel.app` ครบ Desktop / Tablet / Mobile, 0 `pageerror`, 0 unexpected `5xx`, 0 broken images, 0 horizontal overflow |
| **Demo Blog & Demo Pages** | **PASS (6 หน้า + QA Pages คงไว้ครบ)** | สร้าง Demo Blog จริง (`28` blocks, ครบ 6 ประเภท, แผนภาพ Cloudinary 2 ภาพ, Published) และ Demo Pages อีก 5 หน้า พร้อม Trash & Revision History เก็บไว้ครบ |
| **Data Preservation** | **PASS** | ไม่มีการ Cleanup ข้อมูล Demo, Cloudinary Assets, Trash หรือ Revision History; บัญชีหลักทั้ง 3 บัญชีสมบูรณ์พร้อมใช้งาน |

---

## 2. Production Environment

| องค์ประกอบ | ผู้ให้บริการ | URL / สถานะ |
|---|---|---|
| **Frontend (React 19 + Vite SPA)** | Vercel (Free Tier) | https://block-pages-mauve.vercel.app (`HTTP 200`, `206ms`) |
| **Backend API (Express 5 + TS + Prisma)** | Render (Free Tier) | https://block-pages-backend.onrender.com/api (`HTTP 200`, `database: "connected"`) |
| **Swagger / OpenAPI Docs** | Render | https://block-pages-backend.onrender.com/api/docs (`HTTP 200`, `21` OpenAPI paths) |
| **Database** | Neon PostgreSQL (Free Tier) | เชื่อมต่อผ่าน `DATABASE_URL` (Pooled) + `DIRECT_URL` (Direct) พร้อม `sslmode=require` |
| **Image Storage** | Cloudinary (Free Tier) | Live Authenticated Upload (`type: 'authenticated'`) + Backend Signed Proxy |
| **Source Code Repository** | GitHub (Public) | https://github.com/aorarreerak/block-pages (`private: false`, branch `main`) |
| **Test Accounts (บัญชีหลัก 3 บัญชี)** | Neon Production DB | 1 Super Admin (`admin@blockpages.local`) + 2 Active General Users (`alice@blockpages.local`, `bob@blockpages.local`) |

---

## 3. Requirement Traceability Matrix (เทียบเอกสารต้นฉบับ PDF)

| Requirement ID | Requirement จากโจทย์ต้นฉบับ | Mandatory / Optional | Test Case | Expected Result | Actual Result | Environment | Evidence | สถานะ |
|---|---|---|---|---|---|---|---|---|
| **FR-1.1** | สมัครสมาชิกใหม่ได้ | Mandatory | Register ผ่าน API & หน้าเว็บ | `201 Created`, `role=GENERAL_USER`, `isActive=false` | `201`, `role=GENERAL_USER`, `isActive=false` | Production | API Suite `[3.1]`, Screenshot `08` | **PASS** |
| **FR-1.2** | Username ยาว 4–20 ตัวอักษร | Mandatory | ทดสอบ len 3, 4, 20, 21, ว่าง/ช่องว่าง | 4–20 ผ่าน; 3, 21, ช่องว่าง -> `400` | `len3=400`, `len21=400`, `space=400`, `valid=201` | Production + Local/Test | API Suite `[3.1]`, `auth.test.ts` | **PASS** |
| **FR-1.3** | Email ไม่ซ้ำกับผู้ใช้คนอื่น | Mandatory | สมัครด้วย Email ซ้ำ | `409 EMAIL_ALREADY_EXISTS` | `409 EMAIL_ALREADY_EXISTS` | Production | API Suite `[3.1]` | **PASS** |
| **FR-1.4** | Password >= 8 ตัวอักษร และเก็บแบบ Hash | Mandatory | ทดสอบ pw 7 ตัว (`400`), pw >= 8 (`201`), ไม่คืน `passwordHash` | Reject `<8`, bcrypt hash 12 rounds, ไม่มี hash ใน response | `badEmailPw=400`, `noHash=true` | Production + Local/Test | API Suite `[3.1]`, `auth.test.ts` | **PASS** |
| **FR-1.5** | Super Admin ต้อง Active User ก่อนใช้งาน | Mandatory | สมัครใหม่ -> Login ถูกบล็อก -> Admin Activate -> Login ผ่าน | ก่อน Activate `403`; หลัง Activate `200` | `pending=403 ACCOUNT_INACTIVE`, `afterActivate=200` | Production | API Suite `[3.2]`, Screenshot `07` | **PASS** |
| **FR-2.1** | Login ด้วย Email/Password แล้วได้ Token | Mandatory | Login ทั้ง 3 บัญชีหลักผ่าน UI & API | `200 OK` + JWT Token ใช้เรียก Protected API ได้ | `admin=200`, `alice=200`, `bob=200` | Production | API Suite `[3.2]`, Playwright UI | **PASS** |
| **FR-2.2** | User ที่ยังไม่ Active เข้าสู่ระบบไม่ได้ | Mandatory | Login ด้วยบัญชี Pending | `403 ACCOUNT_INACTIVE` | `403 ACCOUNT_INACTIVE` | Production | API Suite `[3.2]` | **PASS** |
| **FR-3.1** | Super Admin จัดการ User (Active, Edit, Delete) | Mandatory | List/Search, Edit, Deactivate, Delete บัญชีทดสอบ | ทุก Operation `200`, Token เดิมถูกปฏิเสธทันที (`403`/`401`) | `list=200`, `edit=200`, `deactToken=403`, `delToken=401` | Production | API Suite `[3.3]`, Screenshot `07` | **PASS** |
| **FR-3.2** | Super Admin จัดการ Page ได้ทุกหน้า | Mandatory | Super Admin เปิด Page ส่วนตัวของ Alice | `200 OK` | `adminOverride=200` | Production | API Suite `[3.4]` | **PASS** |
| **FR-3.3** | General User จัดการ Page ตนเอง & แชร์ Editor/Viewer | Mandatory | Alice สร้าง Page, แชร์ Bob เป็น Editor & Viewer | Editor แก้ได้; Viewer อ่านอย่างเดียว (`0` ปุ่มแก้ไข) | ตรงตามสิทธิ์ทุกบทบาท | Production | Playwright Screenshots `05`, `06` | **PASS** |
| **FR-3.4** | ตรวจสิทธิ์ที่ Backend ทุก API ผู้ไม่มีสิทธิ์ต้องไม่เห็นข้อมูล | Mandatory | IDOR Page/Block/Revisions/Search/Private Image โดย Bob | `403 Forbidden` / UI แสดง `Access Denied` | `bobIdor=403`, `bobRevDeny=403`, `bobPrivSearch=0` | Production | API Suite `[3.4][3.8][3.9]`, Playwright | **PASS** |
| **FR-4.1** | Create Page | Mandatory | สร้างผ่าน UI & API + ทดสอบ title ว่าง | Valid `201`, Empty `400` | `create=201`, `emptyTitle=400` | Production | API Suite `[3.4]`, Playwright | **PASS** |
| **FR-4.2** | Read รายการ Page ที่เข้าถึงได้ (แบ่งหน้า) | Mandatory | `GET /api/pages?page=1&limit=10&scope=all/owned/shared` | `200 OK` พร้อม pagination meta | `200 OK` ทุก scope | Production | API Suite `[3.4]` | **PASS** |
| **FR-4.3** | Read by ID แสดง Page + Block Tree เรียงลำดับแล้ว | Mandatory | `GET /api/pages/:id` บน Demo Blog (มี Nested Toggle 3 ชั้น) | Tree และลำดับถูกต้องหลัง Refresh | ถูกต้องครบ 28 blocks | Production | Playwright Screenshot `01`, `04` | **PASS** |
| **FR-4.4** | Update ชื่อ Page, Share และ Publish | Mandatory | Share Editor/Viewer, เปลี่ยน Role, Publish/Unpublish | `200`/`201` ตามสิทธิ์ | ผ่านทุกกรณี | Production | API Suite `[3.4]`, Screenshot `06` | **PASS** |
| **FR-4.5** | Delete Page เฉพาะ Owner และ Super Admin | Mandatory | Editor/Outsider ลบ (`403`), Owner ลบ Page ทดสอบ (`200`) | Editor/Outsider `403`, Owner `200` | `editorDel=403`, `outsiderDel=403`, `ownerDel=200` | Production | API Suite `[3.4]` | **PASS** |
| **FR-4.6** | Public Page เปิดอ่านได้โดยไม่ต้อง Login (Read-only) | Mandatory | เปิด `/p/:slug` ใน Incognito + Unpublish แล้วตรวจ `404` | แสดงครบ 0 PII อ่านอย่างเดียว; หลัง Unpublish `404` | `noPii=true`, images loaded `2/2` | Production | Screenshot `03`, Phase 9B Live Test | **PASS** |
| **FR-5.1** | Block `heading`: level 1–3, text <= 200 | Mandatory | level 0/1/2/3/4, text 199/200/201, bad type | 1–3 & <=200 -> `201`; 0/4/201 -> `400` | ตรงตามเงื่อนไขทุกค่า | Production | API Suite `[3.5]` | **PASS** |
| **FR-5.2** | Block `text`: text <= 10,000 | Mandatory | TH+EN, multiline, 9999/10000/10001, XSS literal | <=10000 -> `201`; 10001 -> `400`; XSS escape ปลอดภัย | `t9999=201`, `t10000=201`, `t10001=400`, `tXss=201` | Production | API Suite `[3.5]` | **PASS** |
| **FR-5.3** | Block `post`: title บังคับ, tags <= 5, ระบบบันทึกผู้เขียน/วันที่เอง | Mandatory | title ว่าง, tags 0/5/6, ปลอม `authorName`/`createdAt` | 0/5 tags `201`, 6 tags/empty title `400`, author=server | `authorName="alice_dev"`, spoof ถูกเพิกเฉย | Production | API Suite `[3.5]`, Screenshot `04` | **PASS** |
| **FR-5.4** | Block `image`: อัปโหลดผ่านระบบ (JPG/PNG/WebP <= 5 MB) | Mandatory | อัปโหลดจริง Cloudinary JPG/PNG/WebP/5MB พอดี/>5MB/0B/corrupt/spoof/External URL/Private Proxy | Valid <=5MB `201`, Invalid `400`/`413`, Private Direct `401`, Proxy `200`/`403` | `jpg=201`, `png=201`, `webp=201`, `exact5m=201`, `over5m=413`, `proxy=200/403` | Production | API Suite `[3.5]`, Screenshots `01`, `03` | **PASS** |
| **FR-5.5** | Block `checklist`: items (text, done) <= 50 | Mandatory | 0, 50, 51 items, invalid `done` type | 0/50 -> `201`; 51/bad type -> `400` | `cl0=201`, `cl50=201`, `cl51=400`, `clBad=400` | Production | API Suite `[3.5]`, Screenshot `04` | **PASS** |
| **FR-5.6** | Block `toggle`: title, collapsed, ซ้อนได้สูงสุด 3 ชั้น | Mandatory | สร้าง Toggle L1->L2->L3 + Leaf Text + ทดสอบ L4 | L1–L3 & Leaf `201`; L4 `400 MAX_TOGGLE_DEPTH_EXCEEDED` | `L1/L2/L3=201`, `L4=400`, `leafInL3=201` | Production | API Suite `[3.5]`, Screenshot `04` | **PASS** |
| **FR-5.7** | Create Block ในตำแหน่งที่ต้องการ & Move (ลำดับ, ใน/นอก toggle, ข้าม Page) | Mandatory | Move ในหน้า, Cross-Page Move, Concurrent Inserts | `200 OK`, ไม่เกิด `sortOrder` collision | `crossMove=200`, `uniqueOrders=true` | Production | API Suite `[3.6]`, Playwright Part 2 | **PASS** |
| **FR-5.8** | ห้ามย้าย Block เข้าไปในตัวเองหรือ Block ลูก (Cycle Prevention) | Mandatory | Move `tg1 -> tg1` และ `tg1 -> tg2` | `400` ป้องกัน Cycle | `self=400`, `cycle=400`, `unauthTarget=403` | Production | API Suite `[3.6]` | **PASS** |
| **FR-5.9** | ย้าย 1 ครั้งไม่ต้องแก้ลำดับทุก Block ในหน้า | Mandatory | ตรวจ Fractional Ordering (`Decimal(30,15)` step 1024) | อัปเดตเฉพาะ Block ที่ย้าย ไม่แก้ siblings อื่น | ยืนยันใน Automated Test & Code (`ordering.ts`) | Local/Test + Static Code Review | `blocksMoveDeleteRestore.test.ts` (5/5 PASS) | **PASS** |
| **FR-5.10** | Delete (รวมลูก) และกู้คืนได้ภายใน 7 วัน กลับตำแหน่งเดิม | Mandatory | Soft delete -> Trash -> Restore (Production) + >7 วัน -> `410` (Test DB) | <=7d `200`, >7d `410 GONE`, Unauthorized `403` | Prod: `del=200`, `restore=200`, `bobDeny=403`; Test DB: >7d `410` | Production (<=7d) + Local/Test (>7d) | API `[3.7]`, Screenshot `10`, `blocksMoveDeleteRestore.test.ts` | **PASS** *(>7 วันยืนยันบน Test DB ไม่แก้ Timestamp บน Prod)* |
| **FR-5.11** | Concurrent Editing ไม่บันทึกทับ (409 Conflict) | Mandatory | Alice & Bob แก้ Block เดียวกันพร้อมกัน (API & Browser) | `409 VERSION_CONFLICT`, แสดง Conflict Modal + รักษา Draft | API `200/409`; UI แสดง `Edit Conflict Detected (HTTP 409)` | Production | API `[3.8]`, Screenshot `09` | **PASS** |
| **FR-5.12** | ประวัติการแก้ไข (Revision History: ใครแก้, เมื่อไร, ก่อน/หลัง) | Mandatory | เปิด History Modal บน Block ที่ผ่าน Create/Delete/Restore & API pagination | แสดงครบพร้อมผู้แก้ วันเวลา Before/After; ผู้ไม่มีสิทธิ์ `403` | `revCount>=2`, `bobDeny=403`, UI แสดง badges ครบ | Production | API `[3.8]`, Screenshot `11` | **PASS** |
| **FR-6.1** | Search ข้อความจากทุก Page ที่มีสิทธิ์ ไม่รวม Block ที่ถูกลบ | Mandatory | ค้นหา TH/EN, `%_`, Image alt, Shared/Unshared, Deleted | พบเฉพาะ Page ที่มีสิทธิ์ ไม่รวมที่ลบ | `special=1`, `img=1`, `thai=1`, `bobShared=1`, `bobPriv=0` | Production | API `[3.9]`, Screenshot `12` | **PASS** |
| **OPT-1** | แจ้งเตือน Real-time (SSE) เมื่อมีคนแก้ไข Page ที่เปิดอยู่ | Optional | Alice เพิ่ม Block ขณะ Bob เปิดหน้าเดียวกันและพิมพ์ Draft ค้างไว้ | Bob เห็น `Live` badge และได้รับ Block ใหม่ทันทีโดยไม่ Refresh และ Draft ไม่หาย | ได้รับทันที + Draft อยู่ครบ | Production | Playwright Screenshot `13` | **PASS** |
| **OPT-2** | เอกสาร API (Swagger / OpenAPI) | Optional | เปิด `/api/docs` และ `/api/docs.json` บน Production | `200 OK`, 21 endpoints ตรงกับ Backend, ไม่มี Secrets | `200 OK`, `title=Block Pages API`, `paths=21` | Production | Live Probe Stage 1 | **PASS** |
| **OPT-3** | Unit / Integration Tests (Ordering, Move, Concurrency) | Optional | หลักฐาน Vitest + Supertest (`block_pages_test`) | ผ่านครบทุกไฟล์ | 38/38 PASS (Phase 7) + 7/7 targeted PASS (Phase 9B) | Local/Test | `FINAL_TEST_REPORT.md` | **PASS** |
| **OPT-4** | Docker Compose รันระบบทั้งหมดด้วยคำสั่งเดียว | Optional | ตรวจ `docker-compose.yml` + `README.md` | `docker compose config --quiet` valid, 3 services ทำงานครบ | Valid & verified in Phase 7/9A/9B | Local/Test | `docker-compose.yml` | **PASS** |

---

## 4. Functional Test Results (สรุปผลตามหมวด 3.1–3.9)

- **3.1 Register:** ผ่านครบทั้ง Positive, Boundary (len 3/4/20/21, whitespace, duplicate email `409`, invalid email, pw len 7/8), ป้องกัน Mass Assignment (`role: SUPER_ADMIN`, `isActive: true` ถูกเพิกเฉยและบังคับเป็น `GENERAL_USER`, `isActive: false`), ไม่เปิดเผย `passwordHash`
- **3.2 Login & Authentication:** Login สำเร็จทั้ง 3 บัญชีหลักผ่าน UI & API, Wrong password (`401`), Pending user (`403 ACCOUNT_INACTIVE`), หลัง Activate (`200`), Missing/Invalid/Modified JWT (`401`), Session คงอยู่หลัง Refresh, Token เดิมหลัง Deactivate (`403`) / Delete (`401`) ถูกปฏิเสธทันที
- **3.3 Role & User Management:** Super Admin list/search/edit/deactivate/delete ผ่าน, General User เรียก Admin API ถูกบล็อก (`403`), Super Admin Self-Deactivate/Self-Delete ถูกป้องกัน (`400`) โดยไม่เสี่ยงกระทบบัญชีหลัก
- **3.4 Page Management:** CRUD, scopes (`all`/`owned`/`shared`), sharing safeguards (non-existent `404`, self `400`, duplicate `409`), role upgrade, Delete Page เฉพาะ Owner/Super Admin (`Editor/Outsider = 403`), Publish/Public Incognito Read-only 0 PII
- **3.5 All 6 Block Types:** ผ่านทั้ง 6 ประเภทครบทุก Boundary ทั้ง Frontend และ Backend (รวม Live Cloudinary Upload JPG `2002ms`, PNG, WebP, **Exact 5 MB `5,242,880 B` `5601ms`**, >5 MB `413`)
- **3.6 Ordering & Movement:** Self/Cycle Move ถูกบล็อก (`400`), Unauthorized Target Page (`403`), Cross-Page Move (`200`), 3 Concurrent Inserts ได้ `sortOrder` ไม่ชนกัน (`uniqueOrders: true`)
- **3.7 Soft Delete, Trash & Restore:** Soft delete -> แสดงใน Trash -> Unauthorized Restore (`403`) -> Owner Restore (`200`); การหมดอายุ >7 วัน (`410 GONE`) ยืนยันแล้วใน Automated Test (`blocksMoveDeleteRestore.test.ts` บน `block_pages_test` โดยไม่แก้ Timestamp บน Production DB)
- **3.8 Concurrent Editing & Revision History:** Concurrent PATCH ได้ `1x 200` + `1x 409`, หน้าเว็บแสดง `Edit Conflict Detected (HTTP 409)` พร้อมรักษา Draft ของ Bob, Revision History แสดงรายการ `Created` / `Deleted` / `Restored` พร้อมข้อมูล Before/After และผู้ไม่มีสิทธิ์ถูกบล็อก (`403`)
- **3.9 Search:** ค้นหาภาษาไทย, อังกฤษ, อักขระพิเศษ `100%_test`, Image alt text, Shared Page พบถูกต้อง; Unshared Page ได้ `0` รายการ; Empty query ได้ `400`

---

## 5. Validation Test Matrix (Frontend & Backend)

| ขอบเขต | Frontend Validation | Backend Validation | Positive Case | Negative Case | Boundary Case | Error Message / Code | Actual Result |
|---|---|---|---|---|---|---|---|
| **Register — Username** | ตรวจความยาวขั้นต่ำ & แสดง error ใต้ช่อง (Screenshot `08`) | `z.string().trim().min(4).max(20)` | `qa_u_...` (`201`) | `'     '` (`400`) | len `3` (`400`), len `21` (`400`) | `400 VALIDATION_ERROR` | **PASS** |
| **Register — Email** | `type="email"` + client check | `z.string().email()` + `@unique` | `qa_user_...@test.local` (`201`) | `not-an-email` (`400`) | Email ซ้ำ (`409`) | `409 EMAIL_ALREADY_EXISTS` | **PASS** |
| **Register — Password** | ตรวจความยาว >= 8 | `z.string().min(8)` | >= 8 chars (`201`) | ว่าง (`400`) | len `7` (`400`), len `8` (`201`) | `400 VALIDATION_ERROR` | **PASS** |
| **Page — Title** | Required field | `z.string().trim().min(1).max(255)` | Demo Blog Title (`201`) | `'   '` (`400`) | Invalid UUID (`400`), Non-existent (`404`) | `400 VALIDATION_ERROR` / `404` | **PASS** |
| **Heading Block** | `maxLength={200}`, select 1–3 | `level: int 1..3`, `text: max 200` | level 1–3, len 199/200 (`201`) | level `0`/`4`, bad type (`400`) | len `199`/`200` (`201`), `201` (`400`) | `400 VALIDATION_ERROR` | **PASS** |
| **Text Block** | `maxLength={10000}` | `text: max 10000` | TH+EN multiline, len 9999/10000 (`201`) | number type (`400`) | len `9999`/`10000` (`201`), `10001` (`400`) | `400 VALIDATION_ERROR` | **PASS** |
| **Post Block** | Required title, max 5 tags | `title: min 1`, `tags: max 5`, strip spoofed author | 0 tags & 5 tags (`201`) | title `'   '` (`400`), spoofed author stripped | `0`/`5` (`201`), `6` tags (`400`) | `400 VALIDATION_ERROR` | **PASS** |
| **Image Block** | ตรวจ MIME & `<= 5 MB` ก่อนส่ง | Multer 5 MB + Magic Bytes + `resolveVerifiedImageAsset` | JPG, PNG, WebP (`201`) | GIF, 0B, corrupt, HTML/XSS spoof, External URL (`400`) | **5,242,880 B** (`201`), **5,242,881 B** (`413`) | `413 FILE_TOO_LARGE`, `400 INVALID_FILE_SIGNATURE`, `IMAGE_NOT_UPLOADED` | **PASS** |
| **Checklist Block** | UI add/toggle/delete | `items: max 50`, `done: boolean` | 0 & 50 items (`201`) | `done: "yes"` (`400`) | `0`/`50` (`201`), `51` (`400`) | `400 VALIDATION_ERROR` | **PASS** |
| **Toggle Block** | UI hide nested toggle beyond L3 | `MAX_TOGGLE_DEPTH = 3` | L1 -> L2 -> L3 + leaf text (`201`) | L4 nested toggle (`400`) | Depth `3` (`201`), Depth `4` (`400`) | `400 MAX_TOGGLE_DEPTH_EXCEEDED` | **PASS** |
| **Search Query** | Input required | `q: trim().min(1)` + escape `%` `_` | TH/EN, `100%_test`, Image alt (`200`) | `q=` ว่าง (`400`) | Special chars `%` `_` literal match | `400 VALIDATION_ERROR` | **PASS** |

---

## 6. Role & Permission Test Matrix

| Action / Endpoint | Super Admin | Owner | Editor | Viewer | Unauthorized User | Guest (No Auth) | ผลทดสอบจริง |
|---|---|---|---|---|---|---|---|
| `GET/PATCH/DELETE /api/admin/users/*` | Allow (`200`) | Deny (`403`) | Deny (`403`) | Deny (`403`) | Deny (`403`) | Deny (`401`) | **PASS** |
| `GET /api/pages/:id` (Private Page) | Allow (`200`) | Allow (`200`) | Allow (`200`) | Allow (`200`) | Deny (`403`) | Deny (`401`) | **PASS** |
| `POST/PATCH/DELETE` Blocks & Move | Allow | Allow (`200`/`201`) | Allow (`200`/`201`) | Deny (`403`) | Deny (`403`) | Deny (`401`) | **PASS** |
| `POST /api/uploads/images` | Allow | Allow (`201`) | Allow (`201`) | Deny (`403`) | Deny (`403`) | Deny (`401`) | **PASS** |
| `POST/PATCH/DELETE /api/pages/:id/permissions` | Allow | Allow (`200`/`201`) | Deny (`403`) | Deny (`403`) | Deny (`403`) | Deny (`401`) | **PASS** |
| `DELETE /api/pages/:id` | Allow | Allow (`200`) | Deny (`403`) | Deny (`403`) | Deny (`403`) | Deny (`401`) | **PASS** |
| `GET /api/public/pages/:slug` (Published) | Allow (`200`) | Allow (`200`) | Allow (`200`) | Allow (`200`) | Allow (`200`) | Allow (`200`) | **PASS** |
| Private Image Proxy (`GET /api/uploads/images/:id`) | Signed `200` | Signed `200` | Signed `200` | Signed `200` (Revoke -> `403`) | Tampered/Unsigned `403` | Direct Cloudinary `401` | **PASS** |

---

## 7. Security Test Results

| หัวข้อความปลอดภัย | ผลการทดสอบ | หลักฐาน |
|---|---|---|
| **Authentication & JWT Integrity** | **PASS** | Missing/Invalid/Modified JWT -> `401`; Token เดิมหลัง Deactivate/Delete ถูกปฏิเสธทันที |
| **Password Hashing** | **PASS** | `bcryptjs` cost 12, ไม่คืน `passwordHash` ในทุก API |
| **Mass Assignment Prevention** | **PASS** | ส่ง `role: "SUPER_ADMIN"`, `isActive: true` ใน Register และปลอม `authorName`/`createdAt` ใน Post ถูกปฏิเสธ/เพิกเฉยทั้งหมด |
| **IDOR Prevention** | **PASS** | Bob เข้าถึง Page/Block/Revisions/Search ของ Private Page ไม่ได้ (`403` / `0` ผลลัพธ์) |
| **SQL Injection Prevention** | **PASS** | Parameterized Prisma queries (ยืนยันบน Test DB) + บน Production Render Edge (Cloudflare WAF) บล็อก `?q=' OR 1=1 --` เพิ่มอีกชั้นด้วย `403` |
| **XSS Prevention** | **PASS** | `<script>alert(...)</script>` ถูกเก็บเป็นข้อความล้วนและ React escape ไม่รันสคริปต์; HTML spoofed `.png` ถูกปฏิเสธด้วย `400 INVALID_FILE_SIGNATURE` |
| **Private Image Access Security** | **PASS** | อัปโหลด Cloudinary ด้วย `type: 'authenticated'` (Direct URL ตอบ `401`), ส่งผ่าน Backend Signed Proxy ที่ตรวจ HMAC + สิทธิ์จริงทุกครั้ง (`200`/`403`), Public Page ใช้งานได้ปกติ (`200`, Unpublish -> `404`) |
| **CORS, Helmet & Rate Limiting** | **PASS** | `Access-Control-Allow-Origin` ตรงกับ `https://block-pages-mauve.vercel.app` เป๊ะ, Helmet headers ครบ, `RateLimit` header (`draft-8`) ทำงานบน Auth endpoints (ไม่ยิง Brute Force กระทบ Free Tier) |
| **Error Hygiene & Zero PII on Public Page** | **PASS** | `404` Error Response ไม่มี Stack Trace/Secrets; Public Page ไม่มี Email ของ Owner/Editor |

---

## 8. Optional Feature Verification

1. **Real-time SSE (`4.1`):** **PASS (Production)** — เปิด Demo Blog พร้อมกันจาก Alice และ Bob เห็นสถานะ `Live`, เมื่อ Alice เพิ่ม Block ใหม่ Bob ได้รับอัปเดตทันทีโดยไม่ต้อง Refresh และข้อความ Draft ที่ Bob พิมพ์ค้างไว้ไม่สูญหาย (Screenshot `13`)
2. **Swagger / OpenAPI (`4.2`):** **PASS (Production)** — เปิดได้จริงทั้ง `/api/docs` และ `/api/docs.json` (`21` paths, BearerAuth, validation schemas, multipart upload, search & SSE docs, ไม่มี Secrets)
3. **Automated Tests (`4.3`):** **PASS (Local/Test Environment)** — 38/38 Vitest + Supertest tests (`block_pages_test`) ครอบคลุม Fractional Ordering, Block Movement, Concurrent Editing, Conflict 409, Permissions, Validation, Soft Delete & 7-day Restore (อ้างอิง `docs/FINAL_TEST_REPORT.md` และรันซ้ำ targeted 7/7 PASS ใน Phase 9B)
4. **Docker Compose (`4.4`):** **PASS (Local/Test Environment)** — `docker-compose.yml` ผ่าน `docker compose config --quiet` รันครบ PostgreSQL + Backend + Frontend ด้วยคำสั่งเดียว (`docker compose up --build -d`)

---

## 9. Frontend, Responsive & Browser Screenshots

- **Viewports ที่ทดสอบจริงบน Production:** Desktop (`1280x800`), Tablet (`768x1024`), Mobile (`390x844`)
- **ผลลัพธ์:** `0` uncaught `pageerror`, `0` unexpected `5xx` responses, `0` broken images (Cloudinary images โหลดครบ `naturalWidth: 2000`, `loading="lazy"`, `decoding="async"`), `0` horizontal overflow บนทั้ง Mobile และ Tablet, สลับภาษา TH/EN และคงอยู่หลัง Reload

### ภาพหลักฐานจาก Browser จริง (`docs/screenshots/phase10/`)

| # | หัวข้อ | ภาพหลักฐาน |
|---|---|---|
| 1 | Demo Blog — Desktop (`1280x800`) | ![Demo Blog Desktop](screenshots/phase10/01-demo-blog-desktop.png) |
| 2 | Demo Blog — Mobile (`390x844`, 0 overflow) | ![Demo Blog Mobile](screenshots/phase10/02-demo-blog-mobile.png) |
| 3 | Public Blog (`/p/:slug`) ใน Incognito (Read-only, 0 PII) | ![Public Blog Incognito](screenshots/phase10/03-public-blog-incognito.png) |
| 4 | Block ทั้ง 6 ประเภท & Nested Toggle 3 ระดับ | ![All 6 Block Types & Nested Toggle](screenshots/phase10/04-all-6-block-types-and-nested-toggle.png) |
| 5 | Viewer Permission (Read-only UI) | ![Viewer Permission Read-only](screenshots/phase10/05-viewer-permission-readonly.png) |
| 6 | Editor Permission & Share/Publish Dialog | ![Editor & Share Modal](screenshots/phase10/06-editor-permission-and-share-modal.png) |
| 7 | Admin User Management (`/admin/users`) | ![Admin User Management](screenshots/phase10/07-admin-user-management.png) |
| 8 | Frontend Validation Errors (`/register`) | ![Validation Errors UI](screenshots/phase10/08-validation-errors-ui.png) |
| 9 | Concurrent Editing 409 Conflict Dialog + Draft Preservation | ![Concurrent 409 Conflict](screenshots/phase10/09-concurrent-editing-409-conflict.png) |
| 10 | Page Trash Modal (พร้อมรายการให้ทดลอง Restore เอง) | ![Trash & Restore](screenshots/phase10/10-trash-and-restore.png) |
| 11 | Revision History Modal (Before/After + Badges) | ![Revision History](screenshots/phase10/11-revision-history.png) |
| 12 | Global Permission-Based Search Results | ![Search Results](screenshots/phase10/12-search-results.png) |
| 13 | Real-time SSE Live Update (ไม่ Refresh + Draft ไม่หาย) | ![Real-time SSE Live](screenshots/phase10/13-realtime-sse-live.png) |
| 14 | Thai Language Persistence & Tablet (`768x1024`) | ![Thai Language & Tablet](screenshots/phase10/14-thai-language-and-tablet.png) |

---

## 10. Demo Content Summary (ข้อมูลทั้งหมดยังคงอยู่บน Production)

| # | ชื่อ Page | Private URL (หลัง Login) | Public URL (ไม่ต้อง Login) | Owner | Sharing Permission | Publish Status | จำนวน Block |
|---|---|---|---|---|---|---|---|
| 1 | **A Developer’s Journey — Building Block Pages** *(Demo Blog หลัก)* | https://block-pages-mauve.vercel.app/pages/412747ba-c803-4ee8-a446-dca8649ccb22 | https://block-pages-mauve.vercel.app/p/a-developer-s-journey-building-block-pages-1a7886d4 | `alice@blockpages.local` | `bob@blockpages.local` (**EDITOR**) | **Published** | **28** (ครบ 6 ประเภท + 3-level Nested Toggle + 2 Cloudinary Diagrams + Revision History) |
| 2 | **Demo — Viewer Access** | https://block-pages-mauve.vercel.app/pages/6d01e0c1-9569-4abe-957b-a83603cc9bf0 | — | `alice@blockpages.local` | `bob@blockpages.local` (**VIEWER**) | Unpublished | **3** |
| 3 | **Demo — Private Workspace** | https://block-pages-mauve.vercel.app/pages/dfaf02ea-44f1-4de9-b6ec-0b5c33bebf6d | — | `alice@blockpages.local` | Private (Owner only) | Unpublished | **2** |
| 4 | **Demo — Block Movement & Nested Toggles** | https://block-pages-mauve.vercel.app/pages/0b251d80-ddff-4738-a115-d3ce098f9779 | — | `alice@blockpages.local` | Private (Owner only) | Unpublished | **6** (รวม Cross-page moved block + Nested Toggle) |
| 5 | **Demo — Trash & Revision History** | https://block-pages-mauve.vercel.app/pages/157d1abe-4e39-4fcf-96df-82c48f7e9cc6 | — | `alice@blockpages.local` | Private (Owner only) | Unpublished | **2 active + 2 in Trash** |
| 6 | **Demo — Bob's Workspace** | https://block-pages-mauve.vercel.app/pages/ce1bda61-8098-4383-bbad-ac4596a74784 | — | `bob@blockpages.local` | Private (Owner only) | Unpublished | **3** |

> นอกจากนี้ยังมี QA Test Pages (`QA Test — Validation & Blocks ...`, `QA Test — Cross-Page Target ...`, `QA Test — Bob Private ...`) คงไว้ตามข้อกำหนด Data Preservation

---

## 11. Bug List พร้อม Severity

- **Critical / High / Medium Severity Bugs:** **0 รายการ**
- **Low / Documentation / Informational Observations:**

| ID | Severity | รายละเอียด | Steps to Reproduce | Expected | Actual |
|---|---|---|---|---|---|
| **OBS-1** | **Low (Docs)** | [README.md](file:///c:/Users/arree/OneDrive/Desktop/Block%20Pages/README.md) ยังระบุข้อความ "Planned Deployment Target" แทน Production URLs จริง (Frontend, Backend API Base URL, Swagger URL, Demo Blog Public URL และ Production Test Accounts) | เปิด `README.md` บรรทัด 9–11 | ระบุ Live Production URLs และวิธีเรียกใช้งาน API ตาม Remark ของโจทย์ | ยังเป็นข้อความก่อน Deploy *(ตามกติกา Phase 10 ยังไม่แก้ README ในรอบนี้)* |
| **OBS-2** | **Info (Edge WAF)** | Render Edge (Cloudflare WAF) บล็อกคำขอที่มี SQLi pattern ชัดเจน (เช่น `GET /api/search?q=' OR 1=1 --`) ด้วย `403` ก่อนถึง Express | เรียก `GET /api/search?q=%27%20OR%201%3D1%20--` บน Render | ปลอดภัย ไม่เกิด SQL Injection | Cloudflare WAF ตัดด้วย `403` ก่อนถึง Backend (เพิ่มความปลอดภัยอีกชั้น; ฝั่ง Backend เองใช้ Prisma parameterized queries และผ่าน `phase7Audit.test.ts` แล้ว) |

---

## 12. Submission Readiness (ตรวจสอบตาม Remark ของโจทย์)

| เงื่อนไขการส่งงาน | สถานะ | รายละเอียด |
|---|---|---|
| GitHub Repository เป็น Public และเข้าถึงได้ | **PASS** | https://github.com/aorarreerak/block-pages (`private: false`) |
| Production Frontend เปิดใช้งานได้ | **PASS** | https://block-pages-mauve.vercel.app (`HTTP 200`) |
| Production Backend & API Base URL ถูกต้อง | **PASS** | https://block-pages-backend.onrender.com/api (`HTTP 200`, Neon connected) |
| Swagger / API Documentation ใช้งานได้ | **PASS** | https://block-pages-backend.onrender.com/api/docs (`HTTP 200`, 21 endpoints) |
| Super Admin 1 บัญชี + General User >= 2 บัญชีพร้อมใช้งาน | **PASS** | `admin@blockpages.local`, `alice@blockpages.local`, `bob@blockpages.local` ผ่าน Login จริงครบ |
| ไม่มี Secrets / Production Credentials ใน GitHub Repo | **PASS** | ยืนยันจาก Secret Scan (0 leaked secrets, `.env` ถูก ignore) |
| **รายการที่ควรอัปเดตก่อนส่งมอบจริง (รอบถัดไป)** | **ACTION NEEDED** | อัปเดต [README.md](file:///c:/Users/arree/OneDrive/Desktop/Block%20Pages/README.md) (และเอกสาร Word `.docx` หากต้องการส่งแนบ) ให้เพิ่ม Live Production URLs, Public Demo Blog URL, Swagger URL และคำแนะนำการเรียก API บน Production รวมถึง Commit รายงาน Phase 10 นี้ขึ้น GitHub |

---

## 13. Final Conclusion

ระบบ **Block Pages** บน Production (`Vercel + Render + Neon + Cloudinary`) **ผ่านการตรวจสอบครบทุก Mandatory Requirement และ Optional Feature** ทั้งฝั่ง UI จริงผ่าน Playwright และฝั่ง API Validation/Security โดยไม่พบ Bug ระดับ Critical, High หรือ Medium ข้อมูล Demo Blog และ Demo Pages ทั้ง 6 หน้า พร้อม Cloudinary Images, Revision History และรายการใน Trash ถูกเก็บรักษาไว้ครบถ้วนพร้อมให้ผู้ตรวจเปิดทดสอบได้ทันที เหลือเพียงการอัปเดต Production URLs ใน `README.md` และ Commit รายงาน Phase 10 ขึ้น GitHub ตามความต้องการของผู้พัฒนา
