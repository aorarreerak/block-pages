# Database Design — Block Pages

## 1. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    USERS ||--o{ PAGES : "owns"
    USERS ||--o{ PAGE_PERMISSIONS : "has access"
    USERS ||--o{ BLOCKS : "creates"
    USERS ||--o{ BLOCK_REVISIONS : "edits"
    USERS ||--o{ UPLOADED_ASSETS : "uploads"

    PAGES ||--o{ PAGE_PERMISSIONS : "shared with"
    PAGES ||--o{ BLOCKS : "contains"

    BLOCKS ||--o{ BLOCKS : "parent of (toggle)"
    BLOCKS ||--o{ BLOCK_REVISIONS : "has history"

    USERS {
        uuid id PK
        varchar username "4-20 chars"
        varchar email UK
        varchar password_hash
        enum role "SUPER_ADMIN | GENERAL_USER"
        boolean is_active "default false"
        timestamp deleted_at "nullable"
        timestamp created_at
        timestamp updated_at
    }

    PAGES {
        uuid id PK
        varchar title
        uuid owner_id FK
        boolean is_published "default false"
        varchar public_slug UK "nullable"
        timestamp created_at
        timestamp updated_at
    }

    PAGE_PERMISSIONS {
        uuid id PK
        uuid page_id FK
        uuid user_id FK
        enum role "EDITOR | VIEWER"
        timestamp created_at
        timestamp updated_at
    }

    BLOCKS {
        uuid id PK
        uuid page_id FK
        uuid parent_id FK "nullable, self-ref"
        enum type "HEADING|TEXT|POST|IMAGE|CHECKLIST|TOGGLE"
        jsonb data "type-specific payload"
        text search_text "denormalized searchable text"
        decimal sort_order "DECIMAL(30,15)"
        int version "default 1, optimistic lock"
        uuid created_by_id FK
        uuid updated_by_id FK "nullable"
        timestamp deleted_at "nullable"
        uuid deleted_by_id FK "nullable"
        uuid deleted_root_id "nullable"
        timestamp created_at
        timestamp updated_at
    }

    BLOCK_REVISIONS {
        uuid id PK
        uuid block_id FK
        int version
        enum action "CREATE|UPDATE|MOVE|DELETE|RESTORE"
        jsonb before_data "nullable"
        jsonb after_data "nullable"
        uuid edited_by_id FK
        timestamp created_at
    }

    UPLOADED_ASSETS {
        uuid id PK
        uuid uploaded_by_id FK
        varchar public_id UK "Cloudinary public_id"
        varchar url UK
        varchar mime_type
        int size_bytes
        timestamp created_at
    }
```

---

## 2. Table Specifications & Constraints

### 2.1 `users`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK, `default(uuid())` | รหัสผู้ใช้ |
| `username` | `VARCHAR(20)` | NOT NULL | ชื่อผู้ใช้ (4–20 ตัวอักษร ตรวจด้วย Zod) |
| `email` | `VARCHAR(255)` | UNIQUE, NOT NULL | อีเมลสำหรับเข้าสู่ระบบ (จัดเก็บเป็น lowercase) |
| `password_hash` | `VARCHAR(255)` | NOT NULL | bcrypt hash |
| `role` | `UserRole` | NOT NULL, DEFAULT `GENERAL_USER` | `SUPER_ADMIN` หรือ `GENERAL_USER` |
| `is_active` | `BOOLEAN` | NOT NULL, DEFAULT `false` | ต้องได้รับการ Activate จาก Super Admin ก่อนใช้งาน |
| `deleted_at` | `TIMESTAMPTZ` | NULL | Soft delete สำหรับบัญชีผู้ใช้ (ป้องกันประวัติแก้ไข Block หาย) |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `now()` | วันที่สร้าง |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | วันที่แก้ไขล่าสุด |

### 2.2 `pages`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK, `default(uuid())` | รหัสหน้า |
| `title` | `VARCHAR(255)` | NOT NULL | ชื่อหน้า |
| `owner_id` | `UUID` | FK -> `users.id` (`ON DELETE RESTRICT`) | เจ้าของหน้า |
| `is_published` | `BOOLEAN` | NOT NULL, DEFAULT `false` | สถานะเผยแพร่สาธารณะ (อ่านได้โดยไม่ต้อง Login) |
| `public_slug` | `VARCHAR(100)` | UNIQUE, NULL | Slug สำหรับลิงก์สาธารณะ (optional) |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `now()` | วันที่สร้าง |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | วันที่แก้ไขล่าสุด |

### 2.3 `page_permissions`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK, `default(uuid())` | รหัสสิทธิ์ |
| `page_id` | `UUID` | FK -> `pages.id` (`ON DELETE CASCADE`) | หน้าที่ถูกแชร์ |
| `user_id` | `UUID` | FK -> `users.id` (`ON DELETE CASCADE`) | ผู้ใช้ที่ได้รับสิทธิ์ |
| `role` | `PageRole` | NOT NULL | `EDITOR` หรือ `VIEWER` |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `now()` | วันที่แชร์ |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | วันที่แก้ไขสิทธิ์ล่าสุด |

- **Unique Constraint**: `UNIQUE (page_id, user_id)` — ผู้ใช้ 1 คนมีได้ 1 Role ต่อ 1 Page

### 2.4 `blocks`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK, `default(uuid())` | รหัส Block |
| `page_id` | `UUID` | FK -> `pages.id` (`ON DELETE CASCADE`) | หน้าที่ Block สังกัด |
| `parent_id` | `UUID` | FK -> `blocks.id` (`ON DELETE SET NULL`), NULL | Parent Block (ต้องเป็น `TOGGLE` เท่านั้น) |
| `type` | `BlockType` | NOT NULL | `HEADING`, `TEXT`, `POST`, `IMAGE`, `CHECKLIST`, `TOGGLE` |
| `data` | `JSONB` | NOT NULL | ข้อมูลเฉพาะตามชนิด Block (Validate ด้วย Zod) |
| `search_text` | `TEXT` | NOT NULL, DEFAULT `''` | ข้อความรวมสำหรับ Search (อัปเดตอัตโนมัติ) |
| `sort_order` | `DECIMAL(30,15)` | NOT NULL | ลำดับแบบ Sparse/Fractional Ordering |
| `version` | `INTEGER` | NOT NULL, DEFAULT `1` | เวอร์ชันสำหรับ Optimistic Locking |
| `created_by_id` | `UUID` | FK -> `users.id` (`ON DELETE RESTRICT`) | ผู้สร้าง Block |
| `updated_by_id` | `UUID` | FK -> `users.id` (`ON DELETE SET NULL`), NULL | ผู้แก้ไขล่าสุด |
| `deleted_at` | `TIMESTAMPTZ` | NULL | เวลาที่ Soft Delete |
| `deleted_by_id` | `UUID` | FK -> `users.id` (`ON DELETE SET NULL`), NULL | ผู้ลบ Block |
| `deleted_root_id` | `UUID` | NULL | ID ของ Root Block ที่ถูกสั่งลบ (ใช้กู้คืนทั้ง Subtree) |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `now()` | วันที่สร้าง |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | วันที่แก้ไขล่าสุด |

### 2.5 `block_revisions`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK, `default(uuid())` | รหัสประวัติ |
| `block_id` | `UUID` | FK -> `blocks.id` (`ON DELETE CASCADE`) | Block ที่มีการเปลี่ยนแปลง |
| `version` | `INTEGER` | NOT NULL | เวอร์ชันของ Block หลังการเปลี่ยนแปลง |
| `action` | `RevisionAction` | NOT NULL | `CREATE`, `UPDATE`, `MOVE`, `DELETE`, `RESTORE` |
| `before_data` | `JSONB` | NULL | Snapshot ข้อมูลก่อนแก้ (รวม `parentId`, `pageId`, `sortOrder`, `data`) |
| `after_data` | `JSONB` | NULL | Snapshot ข้อมูลหลังแก้ |
| `edited_by_id` | `UUID` | FK -> `users.id` (`ON DELETE RESTRICT`) | ผู้ดำเนินการแก้ไข |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `now()` | เวลาที่แก้ไข |

### 2.6 `uploaded_assets`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK, `default(uuid())` | รหัสไฟล์อัปโหลด |
| `uploaded_by_id` | `UUID` | FK -> `users.id` (`ON DELETE RESTRICT`) | ผู้อัปโหลด |
| `public_id` | `VARCHAR(255)` | UNIQUE, NOT NULL | Cloudinary `public_id` |
| `url` | `VARCHAR(1024)` | UNIQUE, NOT NULL | Cloudinary Secure URL |
| `mime_type` | `VARCHAR(50)` | NOT NULL | `image/jpeg`, `image/png`, `image/webp` |
| `size_bytes` | `INTEGER` | NOT NULL | ขนาดไฟล์ (<= 5,242,880 bytes) |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `now()` | เวลาที่อัปโหลด |

---

## 3. Indexing Strategy

| Table | Index | Purpose |
| :--- | :--- | :--- |
| `users` | `UNIQUE(email)` | Login lookup & duplicate email prevention |
| `users` | `INDEX(role, is_active)` | Super Admin filtering pending/active users |
| `pages` | `INDEX(owner_id, updated_at DESC)` | Paginated list of user's owned pages |
| `pages` | `INDEX(is_published)` | Fast lookup for public pages |
| `page_permissions` | `UNIQUE(page_id, user_id)` | Permission check & preventing duplicate shares |
| `page_permissions` | `INDEX(user_id)` | Listing all pages shared with a user |
| `blocks` | `INDEX(page_id, deleted_at, parent_id, sort_order)` | Fast ordered tree loading per page (active & trash) |
| `blocks` | `INDEX(parent_id, sort_order)` | Sibling ordering & midpoint calculation |
| `blocks` | `INDEX(deleted_root_id)` | Fast subtree restore & cleanup |
| `block_revisions` | `INDEX(block_id, created_at DESC)` | Chronological revision history lookup |
| `uploaded_assets` | `UNIQUE(url)`, `INDEX(uploaded_by_id)` | Fast validation when creating/updating image blocks |

> **Search Optimization (Phase 5)**: สามารถเพิ่ม PostgreSQL GIN Index (`pg_trgm` หรือ `to_tsvector`) บน `blocks.search_text` ใน Migration ภายหลังได้หากข้อมูลมีขนาดใหญ่ โดยไม่กระทบ Schema หลัก

---

## 4. JSONB Payload Schemas (`blocks.data`)

```json
// HEADING
{ "level": 1, "text": "Introduction" }

// TEXT
{ "text": "Paragraph content up to 10,000 characters..." }

// POST (authorName & createdAt set by backend)
{
  "title": "Release Notes",
  "body": "Details of the release...",
  "tags": ["backend", "v1"],
  "authorName": "alice",
  "createdAt": "2026-12-19T12:00:00.000Z"
}

// IMAGE (url must exist in uploaded_assets)
{
  "url": "https://res.cloudinary.com/.../image.webp",
  "alt": "Architecture diagram",
  "caption": "System overview"
}

// CHECKLIST (max 50 items)
{
  "items": [
    { "text": "Setup Prisma", "done": true },
    { "text": "Write tests", "done": false }
  ]
}

// TOGGLE
{ "title": "Advanced Details", "collapsed": false }
```
