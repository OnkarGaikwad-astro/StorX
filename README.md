<p align="center">
  <img src="apps/dashboard/public/logo.svg" alt="StorX Logo" width="88" height="88" />
</p>

<h1 align="center">StorX</h1>

<p align="center">
  <strong>Your Drive. Your Data. Your Backend.</strong><br/>
  A Google Drive-powered Backend-as-a-Service (BaaS) platform with a page-based document database engine, WAL recovery, object storage, REST API, TypeScript SDK, and developer console.<br/>
  Live Console: <a href="https://storx-gamma.vercel.app">https://storx-gamma.vercel.app</a> • API: <a href="https://storx-api.vercel.app">https://storx-api.vercel.app</a>
</p>

---

## Overview

StorX lets developers connect their own Google Drive account and use it as the persistent storage foundation for their application backends—retaining full ownership and visibility of their data without provisioning external managed databases or object buckets.

### Two-Plane Architecture

- **Control Plane (`apps/api` + PostgreSQL)**: Developer accounts, sessions, workspaces, project metadata, AES-256-GCM encrypted Google OAuth refresh tokens, SHA-256 hashed API keys, and activity logs.
- **Data Plane (`packages/*`)**: Page-based document database engine, query engine, primary & unique indexes, write-ahead log (WAL) transaction coordinator, and object storage engine—all persisting directly to the developer's connected Google Drive.

```text
Developer App / Dashboard
  -> @storx/sdk (or REST /api/v1)
  -> Fastify API Gateway (JWT or pk_live_ / sk_live_ API Key)
  -> Database / Query / Storage Engine
  -> Transaction Manager (Write Lease + WAL Journal)
  -> Google Drive Adapter (Drive API v3, drive.file scope)
  -> Developer's Google Drive (StorX/projects/project_<id>/...)
```

---

## Features

- **Centralized Google Drive OAuth 2.0 (PKCE + `drive.file`)**: One-click Drive connection for every developer with encrypted refresh tokens, automatic token refresh, connection verification, and multi-user isolation.
- **Page-Based Document Database Engine**: Typed schemas (`uuid`, `string`, `integer`, `float`, `boolean`, `text`, `timestamp`, `date`, `json`), primary key & unique indexes, batched JSON pages, immutable page versioning, and WAL crash recovery.
- **Object Storage Engine**: Public and private buckets, drag-and-drop uploads, file previews, MIME/size validation, and HMAC-SHA256 signed download URLs.
- **Developer Console (`apps/dashboard`)**:
  - Database Explorer with table creation, **add/remove columns**, rename table, schema inspector, server-side filtering, sorting, pagination, and JSON export.
  - Storage Explorer with bucket management, file rename, preview, and signed URLs.
  - Scoped API Key management (`pk_live_` public keys and `sk_live_` secret keys) with rotation and revocation.
- **TypeScript/JavaScript SDK (`@storx/sdk`)**: Fluent Supabase-inspired query and storage client.

---

## Monorepo Structure

```text
storx/
├── apps/
│   ├── api/                 # Fastify REST API + PostgreSQL control plane
│   └── dashboard/           # Next.js App Router developer console
├── packages/
│   ├── auth-engine/         # scrypt, AES-256-GCM, JWT, API key hashing, signed URLs
│   ├── config/              # Zod-validated environment loader
│   ├── database-engine/     # Catalog, schema, page, manifest, index managers
│   ├── drive-adapter/       # GoogleDriveAdapter (v3) & FileSystemDriveAdapter
│   ├── query-engine/        # Structured query execution (filters, sort, pagination)
│   ├── sdk-js/              # @storx/sdk client
│   ├── shared/              # Shared types, error codes, response envelopes
│   ├── storage-engine/      # Buckets & file management
│   ├── transaction-manager/ # Write leases, Redis/in-memory cache, WAL recovery
│   └── validators/          # Zod request schemas
├── examples/
│   └── notes-app/           # Full CRUD Notes example using @storx/sdk
├── docs/                    # Architecture, DB engine, API, and Security specs
└── tests/                   # Unit & end-to-end integration tests
```

---

## Quick Start (Local Development)

### 1. Install dependencies & configure environment

```bash
pnpm install
cp .env.example .env
```

By default, `.env.example` uses `pglite://./.storx-data/control-plane` and `LOCAL_DRIVE_ROOT=./.storx-data/drive`, so StorX runs locally without requiring Docker.

To enable live **Google Drive** connections, set your platform OAuth credentials in `.env`:

```env
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:4000/api/v1/integrations/google/callback
```

### 2. Build & run

```bash
pnpm --filter "./packages/*" build
pnpm dev
```

- **Dashboard**: `http://localhost:3000`
- **API**: `http://localhost:4000`
- **OpenAPI Spec**: `http://localhost:4000/api/v1/openapi.json`

### 3. Run tests

```bash
pnpm test
```

---

## SDK Usage (`@storx/sdk`)

```typescript
import { createClient } from "@storx/sdk";

const storx = createClient({
  url: "http://localhost:4000",
  key: "pk_live_your_public_key",
});

// Insert
await storx.from("notes").insert({
  title: "Hello StorX",
  content: "Persisted in Google Drive",
  pinned: true,
});

// Query
const { data, error } = await storx
  .from("notes")
  .select("*")
  .eq("pinned", true)
  .order("_created_at", { ascending: false })
  .limit(10);

// Storage
await storx.storage
  .from("avatars")
  .upload("profile.png", fileBuffer, { contentType: "image/png" });
```

Try the included CRUD demo in [`examples/notes-app`](examples/notes-app/README.md).

---

## Deploying to Vercel & Cloud

StorX separates its frontend console from its stateful API backend:

### 1. Deploy the Dashboard (`apps/dashboard`) on Vercel
1. Import the repository in **Vercel**.
2. Set **Root Directory** to `apps/dashboard` (uses [`apps/dashboard/vercel.json`](apps/dashboard/vercel.json)).
3. Add environment variable:
   - `NEXT_PUBLIC_API_URL` = `https://your-storx-api-domain.com`
4. Deploy.

### 2. Deploy the API (`apps/api`) + PostgreSQL + Redis
Deploy `apps/api` to a Node.js host (Railway, Render, Fly.io, or Docker via `docker-compose.yml`) with:
- `NODE_ENV=production`
- `DATABASE_URL=postgres://...`
- `REDIS_URL=redis://...`
- `DASHBOARD_URL=https://storx-gamma.vercel.app`
- `API_BASE_URL=https://storx-api.vercel.app`
- `GOOGLE_CLIENT_ID=...`
- `GOOGLE_CLIENT_SECRET=...`
- `GOOGLE_REDIRECT_URI=https://storx-api.vercel.app/api/v1/integrations/google/callback` (HTTPS required in production)
- `TOKEN_ENCRYPTION_KEY=<64-char-hex-key>`
- `JWT_SECRET=<strong-random-secret>`

---

## Documentation

- [Product Specification](docs/PRODUCT_SPEC.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Custom Database Engine](docs/DATABASE_ENGINE.md)
- [Google Drive Integration](docs/GOOGLE_DRIVE_INTEGRATION.md)
- [REST API Reference](docs/API_REFERENCE.md)
- [Security Architecture](docs/SECURITY.md)
- [Development Roadmap](docs/DEVELOPMENT_ROADMAP.md)
