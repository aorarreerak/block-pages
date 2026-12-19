# Block Pages

ระบบจัดการเนื้อหาแบบ Block (Block-based Content Management System) ออกแบบด้วยสถาปัตยกรรม **Modular Monolith** เน้น Backend Architecture, Data Integrity, Security และ Maintainability

## Tech Stack

- **Backend**: Node.js, Express, TypeScript, Prisma ORM, Zod, JWT, bcrypt, Multer 2.x, Cloudinary, Swagger/OpenAPI, SSE
- **Frontend**: React, Vite, TypeScript, Tailwind CSS
- **Database**: PostgreSQL 16 (Local via Docker Compose / Production via Neon)
- **Testing**: Vitest + Supertest
- **Deployment Target**: Vercel (Frontend) + Render (Backend) + Neon (PostgreSQL)

## Project Structure

```text
Block Pages/
├── backend/                # Express + TypeScript + Prisma API
│   ├── prisma/             # schema.prisma, migrations/, seed.ts
│   ├── src/                # Modular monolith source code
│   └── .env.example
├── frontend/               # React + Vite + Tailwind CSS UI
│   ├── src/
│   └── .env.example
├── docs/                   # System design & architecture documents
│   ├── REQUIREMENTS.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE_DESIGN.md
│   ├── API_DESIGN.md
│   ├── PERMISSION_MATRIX.md
│   └── IMPLEMENTATION_PLAN.md
├── docker-compose.yml      # Full stack (PostgreSQL + Backend + Frontend + Test profile)
├── docker-compose.dev.yml  # Hot-reload dev override (Linux containers)
└── README.md
```

## Documentation

- [Requirements & Traceability](docs/REQUIREMENTS.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Database Design](docs/DATABASE_DESIGN.md)
- [API Design](docs/API_DESIGN.md)
- [Permission Matrix](docs/PERMISSION_MATRIX.md)
- [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)

## Local Development (Docker Compose — Recommended)

> แนะนำให้รันผ่าน Docker Linux Container เพื่อหลีกเลี่ยงปัญหา Windows Application Control Policy บล็อก native binary ของ Rollup (Vitest/Vite) โดยไม่ต้องปิดความปลอดภัยของระบบ

### 1. Environment Setup
คัดลอกไฟล์ `.env.example` แล้วกำหนดค่าในเครื่องของคุณ (ไฟล์ `.env` ถูกกันไว้ใน `.gitignore`):

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

### 2. Start / Stop Full Stack (Build & Run)
```powershell
# Start PostgreSQL + Backend + Frontend (Background)
docker compose up --build -d

# View logs
docker compose logs -f

# Stop containers (ข้อมูลใน Database Volume ยังอยู่)
docker compose down
```

### 3. Start Hot-Reload Development Mode (Docker Linux Container)
```powershell
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```
- **Frontend UI**: `http://localhost:5173`
- **Backend API Health**: `http://localhost:4000/api/health`

### 4. Run Tests (Vitest + Typecheck + Build in Docker)
```powershell
docker compose --profile test run --rm backend-test
```

### 5. Database & Prisma Migration
PostgreSQL Container ของโปรเจกต์นี้แยกพอร์ตอยู่ที่ **`localhost:5433`** และฐานข้อมูลชื่อ **`block_pages_dev`** (ไม่ชนกับพอร์ต `5432` ของโปรเจกต์อื่น)

```powershell
# Start เฉพาะ PostgreSQL
docker compose up -d postgres

# รัน Migration (จากโฟลเดอร์ backend/)
cd backend
npx prisma migrate dev
```

### 6. DBeaver Connection
- **Host**: `localhost`
- **Port**: `5433`
- **Database**: `block_pages_dev`
- **Username / Password**: ดูค่า `POSTGRES_USER` และ `POSTGRES_PASSWORD` ในไฟล์ `backend/.env` ของเครื่องคุณ
