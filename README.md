# Block Pages

A full-stack **Block-Based Content Management System** built with a **Modular Monolith** architecture, focusing on backend data integrity, concurrency control, defense-in-depth security, and maintainable engineering.

## Tech Stack

- **Backend**: Node.js 22, Express 5, TypeScript, Prisma ORM, Zod, JWT, bcryptjs, Multer 2.x, Cloudinary SDK, Swagger/OpenAPI 3.0.3, Server-Sent Events (SSE)
- **Frontend**: React 19, Vite 6, TypeScript, Tailwind CSS v4, React Router v7, i18next (EN/TH)
- **Database**: PostgreSQL 16 (Local via Docker Compose / Planned Production via Neon)
- **Testing**: Vitest + Supertest (38 backend tests on `block_pages_test`), Playwright 1.52.0 (8 full-stack browser E2E scenarios)
- **Planned Deployment Target**: Vercel (Frontend) + Render (Backend) + Neon (PostgreSQL) + Cloudinary (Image Storage)

## Project Structure

```text
Block Pages/
├── backend/                # Express 5 + TypeScript + Prisma Modular Monolith API
│   ├── prisma/             # schema.prisma, migrations/, seed.ts
│   ├── scripts/            # Performance benchmark script (block_pages_test)
│   ├── src/                # Domain modules, middlewares, utils, Vitest tests
│   └── .env.example
├── frontend/               # React 19 + Vite + Tailwind CSS + i18next (EN/TH) SPA
│   ├── src/
│   ├── nginx.conf
│   └── .env.example
├── e2e/                    # Repeatable Playwright automated browser E2E suite
├── docs/                   # Technical documentation, diagrams, and audit reports
│   ├── Block_Pages_Technical_Documentation_EN.docx
│   ├── Block_Pages_Technical_Documentation_TH.docx
│   ├── diagrams/           # Editable Mermaid (.mmd) and rendered PNG diagrams (EN & TH)
│   ├── WORKFLOW.md
│   ├── TECHNICAL_DECISIONS.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE_DESIGN.md
│   ├── API_DESIGN.md
│   ├── PERMISSION_MATRIX.md
│   └── FINAL_*.md / SECURITY_AUDIT_REPORT.md / PERFORMANCE_REPORT.md
├── docker-compose.yml      # Full stack (PostgreSQL + Backend + Frontend + Test profile)
├── docker-compose.dev.yml  # Hot-reload dev override (Linux containers)
└── README.md
```

## Documentation

- **Technical Project Documentation (.docx)** — Complete 16-section Word document with embedded diagrams, data dictionary, API reference, security & performance benchmarks, and QA results:
  - [English Version (`Block_Pages_Technical_Documentation_EN.docx`)](docs/Block_Pages_Technical_Documentation_EN.docx)
  - [Thai Version (`Block_Pages_Technical_Documentation_TH.docx`)](docs/Block_Pages_Technical_Documentation_TH.docx)
- [System Workflows](docs/WORKFLOW.md)
- [Technical Decisions & Trade-offs](docs/TECHNICAL_DECISIONS.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Database Design](docs/DATABASE_DESIGN.md)
- [API Design](docs/API_DESIGN.md) (Live Swagger UI at `http://localhost:4000/api/docs`)
- [Permission Matrix](docs/PERMISSION_MATRIX.md)
- [Editable Diagrams (`docs/diagrams/`)](docs/diagrams/)
- Phase 7 Audit Reports: [Requirement Traceability](docs/FINAL_REQUIREMENT_TRACEABILITY.md) · [Test Report](docs/FINAL_TEST_REPORT.md) · [Security Audit](docs/SECURITY_AUDIT_REPORT.md) · [Performance Report](docs/PERFORMANCE_REPORT.md) · [Bug Fix Report](docs/BUG_FIX_REPORT.md) · [Production Readiness](docs/PRODUCTION_READINESS_REPORT.md)

## Local Development (Docker Compose — Recommended)

> Running inside Docker Linux containers ensures consistent behavior across Windows/macOS/Linux and avoids host OS restrictions on native Rollup binaries.

### 1. Environment Setup
Copy `.env.example` files and configure local values (`.env` files are gitignored):

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

### 2. Start / Stop Full Stack
```powershell
# Build and start PostgreSQL + Backend + Frontend
docker compose up --build -d

# Follow logs
docker compose logs -f

# Stop containers (database volume is preserved)
docker compose down
```

- **Frontend UI**: `http://localhost:5173`
- **Backend API Health**: `http://localhost:4000/api/health`
- **Swagger / OpenAPI Docs**: `http://localhost:4000/api/docs`

### 3. Run Automated Tests
```powershell
# Backend Vitest + Supertest + Typecheck + Build (runs on isolated block_pages_test DB)
docker compose --profile test run --rm --build backend-test
```

### 4. Local PostgreSQL / DBeaver Connection
PostgreSQL is bound strictly to localhost on port **`5433`** (`block_pages_dev`):
- **Host**: `127.0.0.1`
- **Port**: `5433`
- **Database**: `block_pages_dev`
- **Credentials**: Defined locally in `backend/.env` (never committed to Git).
