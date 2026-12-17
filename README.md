<div align="center">

<img src="docs/assets/hero-banner.svg" alt="StorX — Your Drive. Your Data. Your Backend." width="100%" />

<br/><br/>

<img src="apps/dashboard/public/logo.svg" alt="StorX Logo" width="56" height="56" />

### *Turn Google Drive into a Production-Minded BaaS*

<sub>Page-based document database engine • Write-Ahead Log (WAL) recovery • L1/L2 caching • Object storage • TypeScript &amp; Flutter SDKs</sub>

<br/>

[![Live Console](https://img.shields.io/badge/Live_Console-storx--gamma.vercel.app-0F172A?style=for-the-badge&logo=vercel&logoColor=white)](https://storx-gamma.vercel.app/)
[![Live API](https://img.shields.io/badge/Live_API-storx--api.vercel.app-2563EB?style=for-the-badge&logo=fastapi&logoColor=white)](https://storx-api.vercel.app)
[![OpenAPI 3.0](https://img.shields.io/badge/OpenAPI_3.0-Specification-10B981?style=for-the-badge&logo=openapiinitiative&logoColor=white)](https://storx-api.vercel.app/api/v1/openapi.json)

**Live Dashboard:** https://storx-gamma.vercel.app/ &nbsp;|&nbsp; **Backend API:** https://storx-api.vercel.app &nbsp;|&nbsp; **OpenAPI Spec:** https://storx-api.vercel.app/api/v1/openapi.json

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-15.5-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Control_Plane-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-L2_Cache_%26_Leases-DC382D?style=flat-square&logo=redis&logoColor=white)
![Google Drive](https://img.shields.io/badge/Google_Drive-API_v3-4285F4?style=flat-square&logo=googledrive&logoColor=white)
![Dart / Flutter](https://img.shields.io/badge/Flutter_SDK-storx__flutter-02569B?style=flat-square&logo=flutter&logoColor=white)

[Architecture](#system-architecture) • [Engineering Highlights](#engineering-highlights) • [Benchmarks](#performance-benchmarks) • [SDKs](#sdk-ecosystem) • [Quick Start](#quick-start) • [Docs](#documentation)

</div>

---

## Why StorX?

Traditional BaaS platforms lock application data inside vendor-managed databases and object buckets. **StorX** flips that model: developers authenticate once with **Google OAuth 2.0**, and StorX turns their own **Google Drive** into the persistent storage layer for structured tables and files—while handling querying, indexing, two-tier caching, concurrency, and crash recovery in a modular TypeScript backend.

> **Key Architectural Principle:** Google Drive is a file-storage API, not a transactional database. StorX never tries to mount Drive as PostgreSQL; instead, it implements a dedicated **page-based document database engine** with manifest versioning, write leases, and WAL journals designed specifically around Drive's persistence model.

---

## System Architecture

<p align="center">
  <img src="docs/assets/architecture-flow.svg" alt="StorX Animated Architecture Flow" width="100%" />
</p>

StorX separates **Control Plane** metadata from **Data Plane** application storage across a clean modular monorepo:

```mermaid
flowchart LR
    Client["Developer App / Next.js Console"] -->|"REST / @storx/sdk / storx_flutter"| Gateway["Fastify API Gateway\n(JWT + pk_live_ / sk_live_)"]

    subgraph ControlPlane ["Control Plane (PostgreSQL / PGlite)"]
        Meta["Users, Projects, API Keys\nAES-256-GCM OAuth Tokens\nActivity & Usage Logs"]
    end

    subgraph DataPlane ["Data Plane (packages/*)"]
        Query["Query Engine\n(Filter, Sort, Range, Index Lookup)"]
        Cache["2-Tier Version-Aware Cache\nL1 Bounded LRU + L2 Redis"]
        Tx["Transaction Manager\n(Write Lease + WAL Journal)"]
        Storage["Storage Engine\n(Buckets, Multipart, Signed URLs)"]
        Adapter["Google Drive Adapter\n(API v3, Backoff + Jitter, Idempotent IDs)"]
    end

    Drive[("Developer's Google Drive\nStorX/projects/project_<id>/")]

    Gateway --> ControlPlane
    Gateway --> Query
    Gateway --> Storage
    Query --> Cache
    Query --> Tx
    Storage --> Adapter
    Tx --> Adapter
    Adapter -->|"drive.file scope"| Drive
```

<details>
<summary><strong>Google Drive Storage Layout</strong> (click to expand)</summary>

Every project is provisioned idempotently inside the developer's Drive using tracked Drive file IDs:

```text
Google Drive/
└── StorX/
    └── projects/
        └── project_<project_id>/
            ├── database/
            │   ├── catalog.json
            │   ├── journal/               # Write-Ahead Log & commit records
            │   └── tables/
            │       └── <table_name>/
            │           ├── schema.json    # Typed columns & constraints
            │           ├── manifest.json  # Versioned page map & Drive file IDs
            │           ├── pages/         # Batched immutable/replaced JSON pages
            │           └── indexes/       # Rebuildable primary & unique indexes
            ├── storage/
            │   └── <bucket_name>/         # Uploaded files & bucket metadata
            └── system/
                ├── config.json
                └── metadata.json
```

</details>

---

## Engineering Highlights

| Area | What Was Built |
| :--- | :--- |
| **Custom Page-Based DB Engine** | Batched JSON page storage (`packages/database-engine`) with typed schemas (`uuid`, `string`, `integer`, `float`, `boolean`, `text`, `timestamp`, `date`, `json`), primary-key & unique-constraint enforcement, and schema evolution (add/remove columns, rename tables). |
| **WAL & Crash Recovery** | Write-Ahead Log transaction coordinator (`packages/transaction-manager`) with project-level write leases, page checksums, commit records, idempotency keys, and recovery from interrupted writes. |
| **Two-Tier Caching** | Bounded in-memory L1 LRU cache + Redis L2 shared cache with version-aware keys, cross-instance invalidation after durable commits, and hit/miss instrumentation—eliminating Drive API calls on warm reads. |
| **Centralized Google OAuth 2.0** | Platform-owned OAuth 2.0 with PKCE, least-privilege `drive.file` scope, CSRF state binding, `AES-256-GCM` encrypted refresh tokens at rest, automatic refresh, and strict per-user Drive isolation. |
| **Object Storage & Signed URLs** | Public/private buckets (`packages/storage-engine`), multipart streaming uploads, file previews, and `HMAC-SHA256` time-limited signed URLs. |
| **Multi-Platform SDK Ecosystem** | Strongly-typed `@storx/sdk` (dual ESM + CJS + `.d.ts` for Browser/Next.js/Node) and `storx_flutter` (Dart/Flutter), backed by a live OpenAPI 3.0 spec (`/api/v1/openapi.json`). |

---

## Performance Benchmarks

Measured via `tests/benchmarks/perf.bench.test.ts` (Vitest) using `FileSystemDriveAdapter` to benchmark engine, index, cache, and serialization performance across **1,000**, **10,000**, and **100,000** records:

| Dataset Size | Bulk Insert | Cold PK Read (p50) | Warm PK Read (p50) | Paginated Read (p50) | L1 Cache Hit Ratio | Heap Used |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **1,000 rows** | `12.94 ms` | `1.45 ms` | `0.03 ms` *(0 Drive calls)* | `0.01 ms` *(0 Drive calls)* | `70.86%` | `23.82 MB` |
| **10,000 rows** | `482.46 ms` | `7.39 ms` | `0.00 ms` *(0 Drive calls)* | `0.01 ms` *(0 Drive calls)* | `63.98%` | `40.25 MB` |
| **100,000 rows** | `34,254.88 ms` | `85.26 ms` | `0.00 ms` *(0 Drive calls)* | `0.01 ms` *(0 Drive calls)* | `53.25%` | `120.33 MB` |

---

## SDK Ecosystem

### TypeScript / JavaScript (`@storx/sdk`)

```typescript
import { createClient } from "@storx/sdk";

interface Database {
  public: {
    Tables: {
      notes: {
        Row: { id: string; title: string; content: string; pinned: boolean };
        Insert: { id?: string; title: string; content: string; pinned?: boolean };
        Update: { title?: string; content?: string; pinned?: boolean };
      };
    };
  };
}

const storx = createClient<Database>({
  url: "https://storx-api.vercel.app",
  key: "pk_live_your_public_key",
  projectId: "your-project-id",
});

// Insert & Query with autocomplete + type-safe results
await storx.from("notes").insert({
  title: "Hello StorX",
  content: "Persisted directly in Google Drive",
  pinned: true,
});

const { data, error } = await storx
  .from("notes")
  .select("id, title, pinned")
  .eq("pinned", true)
  .ilike("title", "%storx%")
  .order("title", { ascending: true })
  .range(0, 9);

// Upload & get public/signed URL
const { data: file } = await storx.storage
  .from("avatars")
  .upload("profile.png", fileOrBuffer, { contentType: "image/png" });
```

### Flutter / Dart (`storx_flutter`)

```dart
import 'package:storx_flutter/storx_flutter.dart';

final storx = StorXClient(
  url: 'https://storx-api.vercel.app',
  key: 'pk_live_your_public_key',
  projectId: 'your-project-id',
);

final res = await storx
    .from('notes')
    .select()
    .eq('pinned', true)
    .order('title', ascending: true)
    .limit(10)
    .execute();
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend Console** | Next.js 15 (App Router), React, TypeScript, Tailwind CSS, Lucide Icons, React Hook Form, Zod |
| **Backend API** | Node.js 22, TypeScript, Fastify 5, Zod, Pino, `@fastify/multipart`, `@fastify/cors`, `@fastify/rate-limit` |
| **Control Plane & Cache** | PostgreSQL (Supabase/Neon), PGlite (zero-config local dev), Redis |
| **Storage & Auth** | Google Drive API v3, Google OAuth 2.0 (PKCE), `scrypt`, `AES-256-GCM`, `HMAC-SHA256`, JWT |
| **SDKs** | `@storx/sdk` (Dual ESM/CJS + `.d.ts`), `storx_flutter` (Dart 3 / `http`) |
| **Testing & Tooling** | pnpm workspaces, Vitest, Dart `test`, ESLint, Docker Compose |

---

## Monorepo Structure

```text
storx/
├── apps/
│   ├── api/                 # Fastify REST API + PostgreSQL control plane + OpenAPI 3.0
│   └── dashboard/           # Next.js App Router developer console & SDK docs
├── packages/
│   ├── auth-engine/         # scrypt, AES-256-GCM, JWT, API key hashing, signed URLs
│   ├── config/              # Zod-validated environment configuration
│   ├── database-engine/     # Catalog, schema, page, manifest, index managers
│   ├── drive-adapter/       # GoogleDriveAdapter (v3) & FileSystemDriveAdapter
│   ├── query-engine/        # Structured query execution (filters, sort, pagination)
│   ├── sdk-js/              # @storx/sdk (TypeScript/JavaScript ESM + CJS client)
│   ├── shared/              # Shared types, error codes, response envelopes
│   ├── storage-engine/      # Buckets & file management
│   ├── storx_flutter/       # storx_flutter (Dart / Flutter SDK)
│   ├── transaction-manager/ # Write leases, L1 LRU + L2 Redis cache, WAL recovery
│   └── validators/          # Zod request schemas
├── examples/
│   └── notes-app/           # Full CRUD Notes example using @storx/sdk
├── docs/                    # Architecture, DB engine, API, and Security specs
└── tests/                   # Unit, E2E, SDK integration, and benchmark suites
```

---

## Quick Start

### 1. Install & configure

```bash
pnpm install
cp .env.example .env
```

`.env.example` defaults to `pglite://./.storx-data/control-plane` and `LOCAL_DRIVE_ROOT=./.storx-data/drive`, so StorX runs locally out of the box without Docker. To connect live **Google Drive**, add your Google OAuth credentials in `.env`:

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
# TypeScript unit, integration, SDK, and benchmark suites
pnpm test

# Dart / Flutter SDK tests
cd packages/storx_flutter && dart test
```

---

## Deployment

- **Dashboard (`apps/dashboard`)**: Deployed on **Vercel** at https://storx-gamma.vercel.app/ ([`apps/dashboard/vercel.json`](apps/dashboard/vercel.json)) with `NEXT_PUBLIC_API_URL=https://storx-api.vercel.app`.
- **API (`apps/api`)**: Deployed on **Vercel** at https://storx-api.vercel.app ([OpenAPI Spec](https://storx-api.vercel.app/api/v1/openapi.json)) with PostgreSQL (`DATABASE_URL`), Redis (`REDIS_URL`), `TOKEN_ENCRYPTION_KEY`, `JWT_SECRET`, and Google OAuth credentials.

---

## Documentation

- [Product Specification](docs/PRODUCT_SPEC.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Custom Database Engine](docs/DATABASE_ENGINE.md)
- [Google Drive Integration](docs/GOOGLE_DRIVE_INTEGRATION.md)
- [REST API Reference](docs/API_REFERENCE.md)
- [Security Architecture](docs/SECURITY.md)
- [Development Roadmap](docs/DEVELOPMENT_ROADMAP.md)
