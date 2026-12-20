# Block Pages

**English** | [ภาษาไทย](README.th.md)

## Project Overview

**Block Pages** is a full-stack **Block-Based Content Management System (CMS)** built with a **Modular Monolith** architecture using **Node.js, Express, TypeScript, Prisma ORM, PostgreSQL (Neon), React 19, and Cloudinary**.

The project is engineered around backend data integrity, strict server-side authorization, optimistic concurrency control, fractional block ordering, real-time collaboration via Server-Sent Events (SSE), and authenticated media delivery—deployed live to production on Free Tier cloud infrastructure.

---

## Live Demo & Production Links

| Resource | Live URL |
|---|---|
| **Live Website (Frontend)** | https://block-pages-mauve.vercel.app |
| **Login Page** | https://block-pages-mauve.vercel.app/login |
| **Public Demo Blog (No Login Required)** | https://block-pages-mauve.vercel.app/p/a-developer-s-journey-building-block-pages-1a7886d4 |
| **Backend API Base URL** | https://block-pages-backend.onrender.com/api |
| **API Health Check** | https://block-pages-backend.onrender.com/api/health |
| **Swagger UI (Interactive API Docs)** | https://block-pages-backend.onrender.com/api/docs |
| **OpenAPI 3.0.3 JSON Spec** | https://block-pages-backend.onrender.com/api/docs.json |
| **GitHub Repository** | https://github.com/aorarreerak/block-pages |

> **Render Free Tier Cold Start Note:** The backend API is hosted on Render's Free Tier, which spins down after ~15 minutes of inactivity. The first request after an idle period may take **30–50 seconds** to wake up. Subsequent requests respond normally (~50–250 ms). You can warm up the backend first by opening the [API Health Check](https://block-pages-backend.onrender.com/api/health).

---

## Key Features

- **Account Registration & Admin Activation:** Self-registration with strict validation (`username` 4–20 chars, unique email, `password` >= 8 chars hashed with `bcryptjs` cost 12) requiring Super Admin activation before login.
- **Role-Based Access Control (RBAC) & Page Sharing:** Backend-enforced authorization across `SUPER_ADMIN`, `OWNER`, `EDITOR`, `VIEWER`, and unauthenticated public readers (`GET /api/public/pages/:slug`).
- **6 Validated Block Types:** `heading` (H1–H3, <= 200 chars), `text` (<= 10,000 chars), `post` (required title, <= 5 tags, server-managed author & timestamp), `image` (upload-only JPG/PNG/WebP <= 5 MB via Cloudinary), `checklist` (<= 50 items), and `toggle` (nested up to 3 levels deep).
- **Fractional Block Ordering & Subtree Movement:** PostgreSQL `DECIMAL(30, 15)` sparse ordering (step `1024`) normally updates only the moved block during reordering, moving into/out of toggles, and atomic cross-page subtree moves (with cycle & depth prevention), and performs local rebalancing only when the numeric gap between neighbors becomes insufficient (`<= 1e-12`).
- **Soft Delete, 7-Day Trash & Restore:** Cascading soft delete for toggle subtrees with 7-day restoration back to the original position (with collision and deleted-parent safeguards).
- **Optimistic Concurrency Control & Revision History:** Atomic version checks return `HTTP 409 VERSION_CONFLICT` with client draft preservation, backed by paginated before/after `BlockRevision` history for every `CREATE`, `UPDATE`, `MOVE`, `DELETE`, and `RESTORE`.
- **Permission-Scoped Text Search:** Recursive CTE SQL `ILIKE` search across all accessible pages and block types (including Thai/English and literal `%`/`_` escaping), excluding deleted blocks and blocks under deleted parents.
- **Authenticated Private Image Delivery:** Images are uploaded to Cloudinary with `type: 'authenticated'` (direct unsigned Cloudinary URLs return `401 Unauthorized`) and served through a short-lived HMAC-signed backend proxy (`GET /api/uploads/images/:assetId`) that verifies live permissions on every request while keeping published public pages accessible without login.
- **Real-Time Collaboration (SSE) & Bilingual UI (EN/TH):** Live page updates without refresh (preserving unsaved local drafts) and responsive desktop/tablet/mobile interface.

---

## Mandatory Requirements Coverage

| Category | Scope Verified | Status |
|---|---|---|
| **1. Register & Activation** | Username 4–20 chars, unique email, password >= 8 chars (bcrypt hash), Super Admin activation required, mass-assignment blocked | **PASS** |
| **2. Login & Token Auth** | Email/password login -> JWT Bearer token, pending/deactivated/deleted accounts blocked, invalid/modified tokens rejected (`401`) | **PASS** |
| **3. Role & Authorization** | Super Admin user & global page management, General User page ownership & Editor/Viewer sharing, backend enforcement & IDOR prevention | **PASS** |
| **4. Page Management** | Create, paginated list (`all`/`owned`/`shared`), ordered tree read by ID, rename, share/revoke, publish/unpublish, public read-only page, Owner/Admin-only delete | **PASS** |
| **5. Block Management** | All 6 block types + frontend/backend validation, positioned create, fractional ordering, move/cross-page/cycle/depth-3 guards, 7-day soft delete & restore, `409 Conflict`, revision history | **PASS** |
| **6. Search** | Permission-scoped search across all accessible pages (TH/EN, special chars), excluding soft-deleted blocks & descendants | **PASS** |

---

## Optional Features Coverage

| Optional Feature | Implementation | Status |
|---|---|---|
| **Real-Time Notifications (SSE)** | `GET /api/pages/:pageId/events` (Bearer auth only, 25s heartbeat, `X-Accel-Buffering: no`, instant revoke/expiry disconnect, draft preservation) | **PASS (Production)** |
| **API Documentation (Swagger / OpenAPI)** | OpenAPI 3.0.3 (`21 OpenAPI paths`) live at `/api/docs` and `/api/docs.json` | **PASS (Production)** |
| **Unit & Integration Tests** | 38 Vitest + Supertest tests (`block_pages_test`) covering fractional ordering, block movement, concurrency (`409`), permissions, validation, soft delete & 7-day restore | **PASS (Local/Test)** |
| **Docker Compose** | Single-command full stack (`docker compose up --build -d`) for PostgreSQL, Backend, Frontend, plus isolated `backend-test` profile | **PASS (Local/Test)** |

---

## Tech Stack

- **Backend:** Node.js 22, Express 5, TypeScript, Prisma ORM 6, Zod, JWT (`jsonwebtoken`), `bcryptjs`, Multer 2.x, Helmet, `express-rate-limit`, Cloudinary SDK, Swagger UI Express, Server-Sent Events (SSE)
- **Frontend:** React 19, Vite 6, TypeScript, Tailwind CSS v4, React Router v7, `i18next` (EN/TH), `lucide-react`
- **Database:** PostgreSQL 16 — **Deployed on Neon** (local development via Docker Compose)
- **Media Storage:** **Cloudinary** (Authenticated Delivery + HMAC-signed Backend Proxy)
- **Hosting / Deployment:** **Vercel** (Frontend SPA) · **Render** (Backend API & SSE) · **Neon** (PostgreSQL) · **Cloudinary** (Images)
- **Testing:** Vitest + Supertest (Backend) · Playwright Chromium (Full-Stack E2E & Production Verification)

---

## System Architecture

Block Pages follows a **Modular Monolith** design (`backend/src/modules/*`) separating routing, Zod request validation, authorization middleware, transactional domain services, and Prisma data access:

```text
React 19 + Vite SPA (Vercel)
   │  HTTPS (REST JSON + Bearer JWT + SSE + Signed Image Proxy)
   ▼
Express 5 + TypeScript API (Render)
   ├── Middlewares: Helmet, CORS, Rate Limit, JWT Auth, RBAC, Page Permission, Zod Validation
   ├── Modules: auth · users · pages · blocks · uploads · search · realtime (SSE) · health
   ├── Data Layer: Prisma ORM (Transactions, FOR UPDATE locks, Recursive CTE Search)
   │      ├──► Neon PostgreSQL (DATABASE_URL pooled + DIRECT_URL direct, TLS sslmode=require)
   │      └──► Cloudinary (type: 'authenticated', magic-bytes verified, signed server-side fetch)
```

For full architectural diagrams, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/diagrams/](docs/diagrams/).

---

## Production Deployment Architecture

All four cloud services are **deployed and verified live in production** on Free Tier:

| Service | Platform | Configuration |
|---|---|---|
| **Frontend SPA** | **Vercel** | `rootDir: frontend`, Vite build (`npm run build` -> `dist`), SPA rewrite & security headers in [frontend/vercel.json](frontend/vercel.json) |
| **Backend API + SSE** | **Render** | `rootDir: backend`, Node 22 runtime, Blueprint in [render.yaml](render.yaml), auto `prisma migrate deploy` via `npm run start:prod`, health check `/api/health` |
| **PostgreSQL Database** | **Neon** | Serverless PostgreSQL 16 with pooled `DATABASE_URL` (`-pooler`) and direct `DIRECT_URL`, both enforcing `?sslmode=require` |
| **Image Storage** | **Cloudinary** | Live authenticated uploads (`folder: block-pages`, `type: 'authenticated'`) delivered through permission-checked backend proxy |

See [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) for complete setup instructions.

---

## Project Structure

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
└── README.md
```

---

## Roles & Permissions

| Role | Capabilities |
|---|---|
| **Super Admin** | Manage all users (list, search, activate, deactivate, edit, delete with self/last-admin protection) and full access to all pages and blocks. |
| **Owner (General User)** | Create, rename, share, publish/unpublish, and delete own pages; full block CRUD, move, trash/restore, and image upload. |
| **Editor (Shared)** | Read and edit page title & blocks (create, update, move, delete/restore, upload images); cannot share/revoke permissions or delete the page. |
| **Viewer (Shared)** | Read-only access to the shared page, its blocks, and search results; all mutating and upload endpoints return `HTTP 403`. |
| **Public Guest (Unauthenticated)** | Read-only access to published pages (`/p/:slug` and `GET /api/public/pages/:slug`) with zero owner PII; unpublished/private pages return `404`/`401`. |

Full matrix: [docs/PERMISSION_MATRIX.md](docs/PERMISSION_MATRIX.md).

---

## Demo Accounts

The production database is pre-seeded with **1 Super Admin** and **2 active General Users**:

| Email | Role | Status |
|---|---|---|
| `admin@blockpages.example` | **Super Admin** | Active |
| `alice@blockpages.example` | **General User** (Demo Blog Owner) | Active |
| `bob@blockpages.example` | **General User** (Editor / Viewer / Independent Workspace) | Active |

> **Security Notice:** Production passwords for these demo accounts are **not stored in this repository** and are provided separately to reviewers.

---

## Demo Pages

Live demonstration content has been created and preserved on Production for immediate review:

| Page Title | URL | Owner / Sharing | Publish Status | Blocks |
|---|---|---|---|---|
| **A Developer’s Journey — Building Block Pages** *(Main Demo Blog)* | [Public Blog](https://block-pages-mauve.vercel.app/p/a-developer-s-journey-building-block-pages-1a7886d4) · [Editor](https://block-pages-mauve.vercel.app/pages/412747ba-c803-4ee8-a446-dca8649ccb22) | `alice@blockpages.example` (Owner) · `bob@blockpages.example` (**EDITOR**) | **Published** | **28** (all 6 types, H1–H3, 3-level nested toggle, 2 Cloudinary diagrams, revision history) |
| **Demo — Viewer Access** | [Open Page](https://block-pages-mauve.vercel.app/pages/6d01e0c1-9569-4abe-957b-a83603cc9bf0) | `alice@blockpages.example` (Owner) · `bob@blockpages.example` (**VIEWER**) | Unpublished | **3** |
| **Demo — Private Workspace** | [Open Page](https://block-pages-mauve.vercel.app/pages/dfaf02ea-44f1-4de9-b6ec-0b5c33bebf6d) | `alice@blockpages.example` (Private) | Unpublished | **2** |
| **Demo — Block Movement & Nested Toggles** | [Open Page](https://block-pages-mauve.vercel.app/pages/0b251d80-ddff-4738-a115-d3ce098f9779) | `alice@blockpages.example` (Private) | Unpublished | **6** (includes cross-page moved block & nested toggle) |
| **Demo — Trash & Revision History** | [Open Page](https://block-pages-mauve.vercel.app/pages/157d1abe-4e39-4fcf-96df-82c48f7e9cc6) | `alice@blockpages.example` (Private) | Unpublished | **2 active + 2 in Trash** |
| **Demo — Bob's Workspace** | [Open Page](https://block-pages-mauve.vercel.app/pages/ce1bda61-8098-4383-bbad-ac4596a74784) | `bob@blockpages.example` (Private) | Unpublished | **3** |

---

## API Usage Examples

Interactive documentation is available at **[Swagger UI](https://block-pages-backend.onrender.com/api/docs)**. Below are quick `curl` examples against the live Production API (replace `<YOUR_PASSWORD>` and `<ACCESS_TOKEN>` with actual values):

### 1. Login & Obtain Bearer Token
```bash
curl -X POST https://block-pages-backend.onrender.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "alice@blockpages.example",
    "password": "<YOUR_PASSWORD>"
  }'
```

### 2. List Accessible Pages (Using Bearer Token)
```bash
curl -X GET "https://block-pages-backend.onrender.com/api/pages?page=1&limit=10&scope=all" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

### 3. Create a New Page
```bash
curl -X POST https://block-pages-backend.onrender.com/api/pages \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "My Architecture Notes"
  }'
```

---

## Local Development

### Prerequisites
- Node.js 22+ and npm (or Docker Desktop for single-command setup)
- PostgreSQL 16 (automatically provided by Docker Compose)

### Environment Setup
Copy `.env.example` templates and configure local values (`.env` files are gitignored):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

---

## Docker Compose Setup

Run the entire stack (**PostgreSQL 16 + Backend API + Frontend Nginx**) with a single command:

```bash
# Build and start all runtime services
docker compose up --build -d

# Follow logs
docker compose logs -f

# Stop services (preserves PostgreSQL data volume)
docker compose down
```

- **Local Frontend:** `http://localhost:5173`
- **Local Backend Health:** `http://localhost:4000/api/health`
- **Local Swagger UI:** `http://localhost:4000/api/docs`
- **Local PostgreSQL:** `127.0.0.1:5433` (`block_pages_dev`)

---

## Automated Testing

> **Environment:** Local/Test Docker (`node:22-alpine` + isolated `block_pages_test` database, separate from development and production databases).

```bash
# Run Prisma migrations, TypeScript typecheck, build, and all 38 Vitest + Supertest tests
docker compose --profile test run --rm --build backend-test
```

| Test Suite | Environment | Result |
|---|---|---|
| **Backend Integration & Unit Tests** (Vitest + Supertest, 9 files) | Local/Test Docker (`block_pages_test`) | **38 / 38 PASS** |
| **Full-Stack Browser E2E** (Playwright Chromium, 8 scenarios) | Local Docker Stack | **8 / 8 PASS** |
| **Backend & Frontend Production Builds** (`tsc`, `vite build`) | Linux Docker (`node:22-alpine`) | **0 Errors** |

Detailed report: [docs/FINAL_TEST_REPORT.md](docs/FINAL_TEST_REPORT.md).

---

## Production Verification Results

> **Environment:** Live Production (`Vercel + Render + Neon + Cloudinary`) — verified end-to-end in **Phase 10** without modifying or cleaning up demo content.

| Verification Area | Environment | Result |
|---|---|---|
| **Production API Suite** (Auth, RBAC, IDOR, Pages, 6 Block Types, Exact 5 MB Cloudinary Upload, Ordering, 409 Conflict, Trash/Restore, Search, Security) | Live Production (`Render + Neon + Cloudinary`) | **PASS** (20/20 + Cloudflare Edge WAF SQLi block) |
| **Production Browser E2E** (Playwright Chromium: Desktop, Tablet, Mobile, Demo Blog, Public Incognito, SSE Live, 409 Conflict, Trash, Revision History, Search, TH/EN) | Live Production (`Vercel + Render`) | **PASS** (18/18 checks, **0** `pageerror`, **0** `5xx`, **0** broken images, **0** horizontal overflow) |
| **7-Day Trash Expiry (`410 GONE`) & Fractional Ordering Sibling Efficiency** | Local/Test (`block_pages_test`) | **PASS** (verified via automated tests without altering Production DB timestamps) |

Full report with Requirement Traceability Matrix, Validation Matrix, Role/Permission Matrix, and 14 screenshots: **[docs/PRODUCTION_VERIFICATION_REPORT.md](docs/PRODUCTION_VERIFICATION_REPORT.md)**.

---

## Technical Documentation

- **Complete Technical Documentation (Word `.docx` — 16 Sections with Embedded Diagrams):**
  - [English Version (`Block_Pages_Technical_Documentation_EN.docx`)](docs/Block_Pages_Technical_Documentation_EN.docx)
  - [Thai Version (`Block_Pages_Technical_Documentation_TH.docx`)](docs/Block_Pages_Technical_Documentation_TH.docx)
- **Deployment & Verification Reports:**
  - [Production Verification Report — Phase 10](docs/PRODUCTION_VERIFICATION_REPORT.md)
  - [Production Deployment Guide (Neon + Render + Vercel + Cloudinary)](docs/DEPLOYMENT_GUIDE.md)
  - [Final Automated Test Report](docs/FINAL_TEST_REPORT.md)
  - [Requirement Traceability Matrix](docs/FINAL_REQUIREMENT_TRACEABILITY.md)
- **Engineering Reference Docs:**
  - [System Architecture](docs/ARCHITECTURE.md) · [Database Design](docs/DATABASE_DESIGN.md) · [API Design](docs/API_DESIGN.md) · [Permission Matrix](docs/PERMISSION_MATRIX.md) · [Workflows](docs/WORKFLOW.md) · [Technical Decisions](docs/TECHNICAL_DECISIONS.md) · [Diagrams](docs/diagrams/)

---

## Screenshots

Captured directly from the live production deployment (`https://block-pages-mauve.vercel.app`):

| Demo Blog (Desktop) | Public Blog (Incognito — Read-Only) |
|---|---|
| ![Demo Blog Desktop](docs/screenshots/phase10/01-demo-blog-desktop.png) | ![Public Blog Incognito](docs/screenshots/phase10/03-public-blog-incognito.png) |

| All 6 Block Types & 3-Level Nested Toggle | Concurrent Editing Conflict (HTTP 409) |
|---|---|
| ![All 6 Block Types](docs/screenshots/phase10/04-all-6-block-types-and-nested-toggle.png) | ![409 Conflict Dialog](docs/screenshots/phase10/09-concurrent-editing-409-conflict.png) |

| Real-Time SSE Live Update | Mobile Responsive View (`390x844`) |
|---|---|
| ![Real-Time SSE](docs/screenshots/phase10/13-realtime-sse-live.png) | ![Mobile View](docs/screenshots/phase10/02-demo-blog-mobile.png) |

---

## Known Limitations

- **Render Free Tier Cold Start:** Idle backend instances spin down after ~15 minutes; the first request takes ~30–50 seconds to cold start.
- **Single-Instance In-Memory SSE Hub:** Real-time SSE events broadcast within a single Node.js instance (sufficient for single-instance Render deployments; horizontal scaling would adopt PostgreSQL `LISTEN/NOTIFY` or Redis Pub/Sub).
- **7-Day Trash Retention Enforcement:** Soft-deleted blocks older than 7 days are rejected at restore time (`HTTP 410 GONE`); automated background physical purging is not scheduled on Free Tier.
- **Auth Rate Limiting:** `/api/auth/login` and `/api/auth/register` are rate-limited (20 requests per 15 minutes per IP) to prevent credential stuffing.
