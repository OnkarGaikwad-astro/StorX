# StorX Product Specification

**Tagline:** Your Drive. Your Data. Your Backend.  
**Category:** Backend-as-a-Service (BaaS)

## 1. Vision & Core Concept

StorX is a Backend-as-a-Service (BaaS) platform that lets developers use their own Google Drive account as the persistent storage foundation for their application backends. Instead of provisioning and paying for a separate managed database or object storage bucket, developers connect their Google Drive, create projects, define structured tables, store files, and interact with their backend through a REST API and TypeScript/JavaScript SDK.

## 2. Target Users

- Indie developers and small teams building web/mobile apps who want zero-cost or user-owned storage.
- Developers who want full visibility and ownership of their persisted data inside their own Google Drive.
- Prototypers and builders who want a Supabase/Firebase-like DX without vendor lock-in for data persistence.

## 3. Core Capabilities

1. **Control Plane & Developer Accounts**: Developer registration, login, workspaces, project management, API key generation/rotation/revocation, and usage/activity tracking.
2. **Google Drive Integration**: Least-privilege OAuth 2.0 (`drive.file`), encrypted refresh token storage, automatic token refresh, idempotent project folder hierarchy (`StorX/projects/project_<id>/...`), and disconnect/reconnect flows.
3. **Page-Based Document Database Engine**: Tables, typed schemas (`string`, `integer`, `float`, `boolean`, `text`, `timestamp`, `date`, `json`, `uuid`), primary keys, unique constraints, paged JSON storage, manifests, rebuildable indexes, structured query execution, and write-ahead logging (WAL) with recovery.
4. **Object Storage Engine**: Buckets (public/private), file upload/download/rename/delete/list, MIME & size validation, metadata indexing, and short-lived signed download URLs.
5. **Developer API & SDK**: Versioned REST API (`/api/v1/`), OpenAPI specification, and `@storx/sdk` TypeScript/JavaScript client.
6. **Dashboard**: Dark-first developer console with Database Explorer, Table/Schema Editor, Storage Explorer, API Keys, Integrations, Activity Logs, Settings, and interactive Docs.

## 4. Non-Goals & Honest Boundaries

- **Not PostgreSQL-compatible**: Google Drive is a file storage API, not a POSIX block device. StorX does not emulate PostgreSQL wire protocol or full SQL.
- **Per-project serialized writes**: Concurrency is coordinated per project via backend write leases; high-throughput concurrent OLTP workloads are outside the design envelope of Google Drive.
- **Realtime**: Deferred until committed event streaming is backed by reliable commit logs; not faked with local-only emitters.
- **Row-Level Security (RLS)**: Project-level and table-level authorization are enforced in v1; fine-grained per-row policy evaluation is designed for a later phase.
