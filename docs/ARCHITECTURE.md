# StorX System Architecture

## 1. Architectural Style

StorX is built as a **modular monolith** in a pnpm workspace monorepo. All domain engines (`drive-adapter`, `database-engine`, `query-engine`, `transaction-manager`, `storage-engine`, `auth-engine`) are isolated, testable TypeScript packages consumed by the Fastify API gateway (`apps/api`).

## 2. Two-Plane Separation

### A. Control Plane
- **Responsibility**: Developer accounts, sessions, workspaces, project metadata, encrypted Google OAuth tokens, API key hashes, audit/activity logs, and usage metrics.
- **Persistence**: Separate PostgreSQL database (never used to store project application rows or uploaded user files).
- **Local Dev Support**: Uses `pg` for standard PostgreSQL (`postgres://...`) and supports `@electric-sql/pglite` (`pglite://...`) for zero-dependency local execution and integration tests using identical PostgreSQL SQL.

### B. Data Plane
- **Responsibility**: Project database CRUD, schema management, query execution, indexing, file storage, and write coordination.
- **Persistence**: Developer's connected Google Drive (`StorX/projects/project_<id>/...`).
- **Caching & Coordination**: Redis (`REDIS_URL`) for distributed caching and project-level write leases, with an in-memory fallback for single-instance local development.

## 3. Request Flow

```text
Developer App / Dashboard
  -> @storx/sdk (or HTTP client)
  -> StorX API Gateway (Fastify /api/v1)
  -> Auth & Authorization (Developer JWT or Project API Key pk_/sk_)
  -> Rate Limiter & Request Validator (Zod)
  -> Database / Storage / Auth Engine
  -> Cache & Query Execution (Redis / In-Memory)
  -> Transaction Manager (Project Write Lease + WAL)
  -> Drive Adapter (Google Drive API v3 + Exponential Backoff)
  -> Developer's Google Drive
```

## 4. Monorepo Layout

- `apps/api`: Fastify REST API server, OpenAPI docs, health checks, control-plane migrations.
- `apps/dashboard`: Next.js App Router frontend (dark-first + light theme).
- `packages/shared`: Shared TypeScript types, error codes, response envelopes.
- `packages/config`: Startup-validated environment configuration.
- `packages/validators`: Zod schemas for all API requests and data models.
- `packages/drive-adapter`: `DriveAdapter` interface, `GoogleDriveAdapter` (Drive v3), and `FileSystemDriveAdapter` (for tests/local mode).
- `packages/database-engine`: Catalog, schema, page, manifest, and index managers.
- `packages/query-engine`: Structured query builder and execution engine.
- `packages/transaction-manager`: Write leases, WAL journal, commit records, and crash recovery.
- `packages/storage-engine`: Bucket and file management with signed URLs.
- `packages/auth-engine`: Password hashing, JWT tokens, API key hashing/verification, AES-256-GCM token encryption.
- `packages/sdk-js`: `@storx/sdk` TypeScript/JavaScript client.
