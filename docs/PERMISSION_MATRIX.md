# Permission Matrix — Block Pages

> ทุก Endpoint ที่เข้าถึงข้อมูลต้องตรวจสอบสิทธิ์ที่ Backend เสมอ (Backend-enforced RBAC & Page-level ACL)

---

## 1. System Roles & Page Roles

### System Roles (`users.role`)
- **`SUPER_ADMIN`**: ผู้ดูแลระบบ จัดการผู้ใช้ทุกคน และมีสิทธิ์เทียบเท่า Owner ในทุก Page
- **`GENERAL_USER`**: ผู้ใช้ทั่วไป สร้าง Page ของตนเอง และเข้าถึง Page ที่ได้รับแชร์

### Page Roles (Effective Permission on a Specific Page)
- **`OWNER`**: ผู้สร้าง Page (`page.ownerId === user.id`)
- **`EDITOR`**: ผู้ใช้ที่ได้รับแชร์ในตาราง `page_permissions` ด้วย `role = EDITOR`
- **`VIEWER`**: ผู้ใช้ที่ได้รับแชร์ในตาราง `page_permissions` ด้วย `role = VIEWER`
- **`GUEST / NO_ACCESS`**: ผู้ใช้ที่ไม่ได้เข้าสู่ระบบ หรือผู้ใช้ที่ไม่มีสิทธิ์ใน Page นั้น

---

## 2. Full Permission Matrix

| Action / Resource | Guest (Unauthenticated) | General User (No Access) | Viewer | Editor | Owner | Super Admin |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Auth** | | | | | | |
| Register | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Login (Active user only) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| View Own Profile (`/auth/me`) | ❌ (401) | ✅ | ✅ | ✅ | ✅ | ✅ |
| **User Management** | | | | | | |
| List / View Users | ❌ (401) | ❌ (403) | ❌ (403) | ❌ (403) | ❌ (403) | ✅ |
| Activate / Deactivate User | ❌ (401) | ❌ (403) | ❌ (403) | ❌ (403) | ❌ (403) | ✅ |
| Edit / Delete User | ❌ (401) | ❌ (403) | ❌ (403) | ❌ (403) | ❌ (403) | ✅ |
| **Page Management** | | | | | | |
| Create New Page | ❌ (401) | ✅ | ✅ | ✅ | ✅ | ✅ |
| List Accessible Pages (Paginated) | ❌ (401) | ✅ (own/shared) | ✅ (own/shared) | ✅ (own/shared) | ✅ (own/shared) | ✅ (all pages) |
| Read Private Page + Block Tree | ❌ (401) | ❌ (403) | ✅ | ✅ | ✅ | ✅ |
| Read Published Page (Read-only) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Update Page Title | ❌ (401) | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ |
| Share Page / Change Member Role | ❌ (401) | ❌ (403) | ❌ (403) | ❌ (403) | ✅ | ✅ |
| Toggle Page Publish (`isPublished`) | ❌ (401) | ❌ (403) | ❌ (403) | ❌ (403) | ✅ | ✅ |
| Delete Page | ❌ (401) | ❌ (403) | ❌ (403) | ❌ (403) | ✅ | ✅ |
| **Block Management** | | | | | | |
| Create Block | ❌ (401) | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ |
| Update Block Content | ❌ (401) | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ |
| Move Block (Same Page) | ❌ (401) | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ |
| Move Block (Cross Page A -> B) | ❌ (401) | ❌ (403) | ❌ (403) | ✅* | ✅* | ✅ |
| Soft Delete Block (+ Children) | ❌ (401) | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ |
| View Trash & Restore Block (<= 7d) | ❌ (401) | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ |
| View Block Revision History | ❌ (401) | ❌ (403) | ✅ | ✅ | ✅ | ✅ |
| **Uploads, Search & Real-time** | | | | | | |
| Upload Image (Cloudinary) | ❌ (401) | ✅ | ✅ | ✅ | ✅ | ✅ |
| Search Blocks | ❌ (401) | ✅ (accessible only) | ✅ (accessible only) | ✅ (accessible only) | ✅ (accessible only) | ✅ (all pages) |
| Subscribe SSE (`pageId/events`) | ✅ (published only) | ❌ (403) | ✅ | ✅ | ✅ | ✅ |

> **`*` Cross-Page Move Rule**: ผู้ใช้ต้องมีสิทธิ์ระดับ `EDITOR` ขึ้นไป (Editor, Owner, หรือ Super Admin) **ทั้งใน Page ต้นทาง และ Page ปลายทาง** หากไม่มีสิทธิ์ในหน้าใดหน้าหนึ่ง ระบบจะปฏิเสธด้วย HTTP `403 Forbidden`

---

## 3. Data Visibility & Leakage Prevention

1. **Private Pages**: ผู้ใช้ที่ไม่มีสิทธิ์ (`No Access`) จะไม่ได้รับข้อมูล `title`, `blocks`, `revisions`, หรือ `permissions` ของ Page นั้น และผลการค้นหา (`/api/search`) จะกรองเฉพาะ `pageId` ที่ผู้ใช้เป็น Owner, มี record ใน `page_permissions`, หรือเป็น `SUPER_ADMIN`
2. **Inactive Users**: หาก Super Admin ปิดการใช้งาน (`isActive = false`) ของผู้ใช้ที่เคย Login อยู่แล้ว Auth Middleware จะตรวจสอบสถานะ `isActive` และ `deletedAt` จาก Database (หรือ cache สั้นๆ) เพื่อให้การระงับสิทธิ์มีผลทันที
3. **Self-Protection for Super Admin**: Super Admin ไม่สามารถ Deactivate หรือ Delete บัญชีของตนเองผ่าน Admin API ได้ เพื่อป้องกันระบบขาด Super Admin
