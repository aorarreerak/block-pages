# API Design — Block Pages

## 1. Conventions

- **Base URL**: `/api`
- **Content-Type**: `application/json` (ยกเว้น Image Upload ใช้ `multipart/form-data` และ SSE ใช้ `text/event-stream`)
- **Authentication**: `Authorization: Bearer <jwt_token>`
- **Standard Success Response**:
```json
{
  "success": true,
  "data": {},
  "meta": {}
}
```
- **Standard Error Response**:
```json
{
  "success": false,
  "error": {
    "code": "CONFLICT",
    "message": "Block has been modified by another user",
    "details": { "currentVersion": 4 }
  }
}
```

### Standard HTTP Status Codes
| Status | Usage |
| :--- | :--- |
| `200 OK` | อ่าน / แก้ไข / ย้าย / กู้คืน สำเร็จ |
| `201 Created` | สมัครสมาชิก / สร้าง Page / สร้าง Block / อัปโหลดรูป สำเร็จ |
| `400 Bad Request` | Validation error, Cycle detected, Max depth exceeded, Invalid file |
| `401 Unauthorized` | ไม่มี Token หรือ Token ไม่ถูกต้อง/หมดอายุ |
| `403 Forbidden` | ไม่มีสิทธิ์เข้าถึงทรัพยากร หรือบัญชีผู้ใช้ยังไม่ถูก Activate |
| `404 Not Found` | ไม่พบ Page, Block, User หรือ Revision |
| `409 Conflict` | Email ซ้ำ, Optimistic Locking version mismatch, Parent deleted on restore |
| `410 Gone` | Block ถูกลบเกิน 7 วัน ไม่สามารถกู้คืนได้ |
| `413 Payload Too Large` | ไฟล์รูปภาพเกิน 5 MB |
| `500 Internal Server Error` | ข้อผิดพลาดภายในระบบ |

---

## 2. Endpoints Overview

### 2.1 Health Check (Phase 1)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | ตรวจสอบสถานะ Backend และ Database Connection |

### 2.2 Authentication (Phase 2 — Implemented)
| Method | Endpoint | Auth | Rate Limit | Description |
| :--- | :--- | :--- | :---: | :--- |
| `POST` | `/api/auth/register` | Public | ✅ | สมัครสมาชิกใหม่ (`username` 4–20, `email` unique, `password` >= 8; บังคับ `GENERAL_USER`, `isActive: false`) |
| `POST` | `/api/auth/login` | Public | ✅ | เข้าสู่ระบบด้วย `email` + `password` รับ JWT (ปฏิเสธผู้ใช้ที่ยังไม่ Active หรือถูกลบด้วย `403`) |
| `GET` | `/api/auth/me` | Required | - | ดูข้อมูลโปรไฟล์ผู้ใช้ปัจจุบัน (ไม่รวม `passwordHash`) |

### 2.3 User Management — Super Admin Only (Phase 2 — Implemented)
| Method | Endpoint | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/users` | `SUPER_ADMIN` | ดูรายการผู้ใช้ทั้งหมด พร้อม Pagination (`page`, `limit`), Search (`search` จาก `username`/`email`) และ Filter (`isActive`, `role`) |
| `GET` | `/api/admin/users/:id` | `SUPER_ADMIN` | ดูรายละเอียดผู้ใช้รายบุคคล |
| `PATCH` | `/api/admin/users/:id/activate` | `SUPER_ADMIN` | เปิด/ปิดการใช้งานบัญชี (`{ isActive: true/false }`) ป้องกันการปิดบัญชีตัวเองและ Super Admin คนสุดท้าย |
| `PATCH` | `/api/admin/users/:id` | `SUPER_ADMIN` | แก้ไขข้อมูลผู้ใช้ (`username`, `email`, `role`, `isActive`) ป้องกันการลดสิทธิ์/ปิดบัญชีตัวเองและ Super Admin คนสุดท้าย |
| `DELETE` | `/api/admin/users/:id` | `SUPER_ADMIN` | ลบผู้ใช้แบบ Soft Delete (`deletedAt`, `isActive = false`) ป้องกันการลบตัวเองและ Super Admin คนสุดท้าย |

### 2.4 Page Management, Sharing & Public Pages (Phase 3 — Implemented)
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/pages` | Required | สร้าง Page ใหม่ (ผู้สร้างเป็น Owner) |
| `GET` | `/api/pages` | Required | ดูรายการ Page ที่ผู้ใช้เข้าถึงได้ พร้อม Pagination (`page`, `limit`), Search (`search`) และ Scope (`all`, `owned`, `shared`) |
| `GET` | `/api/pages/:id` | Viewer / Editor / Owner / Super Admin | ดูข้อมูล Page พร้อม Ordered Nested Block Tree (ไม่รวม Block ที่ถูกลบ) |
| `PATCH` | `/api/pages/:id` | Editor* / Owner / Super Admin | แก้ไข `title` (*Editor แก้ได้เฉพาะ `title`; ตั้งค่า `isPublished` ได้เฉพาะ Owner / Super Admin) |
| `DELETE` | `/api/pages/:id` | Owner / Super Admin | ลบ Page |
| `GET` | `/api/pages/:id/permissions` | Owner / Super Admin | ดูรายชื่อผู้ที่ได้รับแชร์ Page |
| `POST` | `/api/pages/:id/permissions` | Owner / Super Admin | แชร์ Page ให้ผู้ใช้ที่ Active (`{ userId` หรือ `email`, `role: "EDITOR" \| "VIEWER" }`) ป้องกัน Duplicate (`409`), Self-sharing และ Inactive/Deleted user |
| `PATCH` | `/api/pages/:id/permissions/:userId` | Owner / Super Admin | เปลี่ยนสิทธิ์ผู้ใช้ที่ได้รับแชร์ (`EDITOR` <-> `VIEWER`) |
| `DELETE` | `/api/pages/:id/permissions/:userId` | Owner / Super Admin | ยกเลิกการแชร์ Page ให้ผู้ใช้ |
| `GET` | `/api/public/pages/:slug` | Public | เปิดอ่าน Page ที่ Publish แล้วแบบ Read-only ผ่าน Public Slug (ไม่เปิดเผย Email, Permissions หรือข้อมูลภายใน; หาก Unpublish จะคืน `404`) |

### 2.5 Block Management (Phase 4A–4C — All Implemented)
| Method | Endpoint | Auth / Permission | Status | Description |
| :--- | :--- | :--- | :---: | :--- |
| `POST` | `/api/pages/:pageId/blocks` | Owner / Editor / Super Admin | ✅ Phase 4A | สร้าง Block 6 ชนิด (`type`, `data`, `parentId?`, `position?`, `afterBlockId?`, `beforeBlockId?`); `IMAGE` ต้องอ้างอิง Asset ที่อัปโหลดผ่านระบบเท่านั้น |
| `GET` | `/api/blocks/:id` | Viewer+ / Super Admin | ✅ Phase 4A | อ่านข้อมูล Block รายตัวที่ยังไม่ถูกลบ |
| `PATCH` | `/api/blocks/:id` | Owner / Editor / Super Admin | ✅ Phase 4A/4C | แก้ไขข้อมูล `data` ของ Block (**บังคับส่ง `version`** -> `409 VERSION_CONFLICT` หากไม่ตรง) |
| `POST` | `/api/blocks/:id/move` | Owner / Editor / Super Admin | ✅ Phase 4B/4C | ย้ายลำดับ / ย้ายเข้า-ออก Toggle / ย้ายข้าม Page พร้อม Subtree (**บังคับส่ง `version`**, Page Tree Lock ป้องกัน Concurrent Cycle) |
| `DELETE` | `/api/blocks/:id` | Owner / Editor / Super Admin | ✅ Phase 4B/4C | Soft Delete Block พร้อม Active Descendants (**บังคับส่ง `version`** ใน body หรือ `If-Match` header) |
| `GET` | `/api/pages/:pageId/blocks/trash` | Owner / Editor / Super Admin | ✅ Phase 4B | แสดงรายการ Deleted Root Blocks ที่กู้คืนได้ภายใน 7 วัน |
| `POST` | `/api/blocks/:id/restore` | Owner / Editor / Super Admin | ✅ Phase 4B/4C | กู้คืน Block กลับตำแหน่งเดิมภายใน 7 วัน (**บังคับส่ง `version`** ใน body หรือ `If-Match` header) |
| `GET` | `/api/blocks/:id/revisions` | Viewer+ / Super Admin | ✅ Phase 4C | ดูประวัติการแก้ไขแบบ Pagination (รองรับ Block ที่ถูกลบ และ Redact/กรองประวัติจาก Source Page ที่ผู้ใช้ไม่มีสิทธิ์) |

### 2.6 Image Upload (Phase 4C — Implemented)
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/uploads/images` | Page Edit (`EDITOR`+ / `SUPER_ADMIN`) | อัปโหลดรูปภาพ `multipart/form-data` (`file`, `pageId`) ตรวจ MIME + Magic Bytes (`jpg`/`png`/`webp`, <= 5 MB) ขึ้น Cloudinary และบันทึก Metadata ลง `uploaded_assets` |

### 2.7 Search (Phase 5 — Implemented)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/search?q=keyword&page=1&limit=20&pageId?` | Required | ค้นหาข้อความใน Block ครบ 6 ชนิดด้วย Database-level Permission Filtering และ Top-down Recursive CTE (ไม่รวม Deleted Blocks และ Blocks ภายใต้ Deleted Parent) |

**Search Response Example (`200 OK`)**:
```json
{
  "success": true,
  "data": [
    {
      "pageId": "550e8400-e29b-41d4-a716-446655440000",
      "pageTitle": "Engineering Handbook",
      "blockId": "880e8400-e29b-41d4-a716-446655440003",
      "blockType": "POST",
      "preview": "...System Architecture overview and deployment...",
      "updatedAt": "2026-12-19T14:30:00.000Z"
    }
  ],
  "meta": { "q": "architecture", "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

### 2.8 Real-time Notifications — SSE (Phase 5 — Implemented)
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/pages/:pageId/events` | `VIEWER`+ / `SUPER_ADMIN` (Bearer Header Only) | Subscribe `text/event-stream` รับ Event หลัง Transaction Commit (`block:created`, `block:updated`, `block:moved`, `block:moved_in`, `block:moved_out`, `block:deleted`, `block:restored`, `page:updated`); ห้ามส่ง JWT ผ่าน Query String (`400`); ตัดการเชื่อมต่อทันทีเมื่อ Revoke Permission, Deactivate/Delete User หรือ Token หมดอายุ |

**SSE Stream Example**:
```text
retry: 3000
event: connected
data: {"pageId":"550e8400-e29b-41d4-a716-446655440000","timestamp":"2026-12-19T14:30:00.000Z"}

event: block:created
data: {"pageId":"550e8400-e29b-41d4-a716-446655440000","blockId":"880e8400-...","type":"TEXT","parentId":null,"version":1,"actorId":"...","actorUsername":"alice_dev","timestamp":"..."}
```

> **Multi-instance Note**: SSE Hub ใช้ In-memory `Map` เหมาะกับ Single-instance Modular Monolith (เช่น Docker / Render single service) หากขยายเป็น Multi-instance ในอนาคตสามารถเปลี่ยน Backend ของ `sseHub` เป็น PostgreSQL `LISTEN/NOTIFY` หรือ Redis Pub/Sub ได้โดยไม่กระทบ API Contract

### 2.9 API Documentation (Phase 5 — Implemented)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/docs` | Public | Swagger UI |
| `GET` | `/api/docs.json` | Public | OpenAPI 3.0 JSON Spec |

---

## 3. Key Request / Response Examples

### Move Block (`POST /api/blocks/:id/move`)
```json
// Request
{
  "targetPageId": "550e8400-e29b-41d4-a716-446655440000",
  "targetParentId": "660e8400-e29b-41d4-a716-446655440001",
  "afterBlockId": "770e8400-e29b-41d4-a716-446655440002",
  "version": 3
}

// Response 200 OK
{
  "success": true,
  "data": {
    "id": "880e8400-e29b-41d4-a716-446655440003",
    "pageId": "550e8400-e29b-41d4-a716-446655440000",
    "parentId": "660e8400-e29b-41d4-a716-446655440001",
    "sortOrder": "1536.000000000000000",
    "version": 4
  }
}
```

### Optimistic Locking Conflict (`409 Conflict`)
```json
{
  "success": false,
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "Block was modified by another user. Please refresh and retry.",
    "details": {
      "expectedVersion": 3,
      "currentVersion": 4
    }
  }
}
```
