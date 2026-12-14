# StorX

**Your Drive. Your Data. Your Backend.**

StorX is a Google Drive-powered Backend-as-a-Service (BaaS) platform featuring a custom page-based document database engine, write-ahead logging & recovery, object storage, REST API, TypeScript/JavaScript SDK, and a developer dashboard.

## Architecture

- **Control Plane** (`apps/api` + PostgreSQL): Developer accounts, workspaces, project metadata, encrypted Google OAuth tokens, API key hashes, usage & activity logs.
- **Data Plane** (`packages/database-engine`, `query-engine`, `transaction-manager`, `storage-engine`, `drive-adapter`): Persists all project tables, pages, manifests, WAL journals, and storage files in the developer's connected Google Drive (`StorX/projects/project_<id>/...`).
- **SDK** (`packages/sdk-js`): `@storx/sdk` fluent TypeScript client.
- **Dashboard** (`apps/dashboard`): Next.js App Router developer console.

## Quick Start

```bash
pnpm install
cp .env.example .env
pnpm build
pnpm dev
```

- Dashboard: `http://localhost:3000`
- API: `http://localhost:4000`
- OpenAPI Spec: `http://localhost:4000/api/v1/openapi.json`

## Documentation

See `docs/` for full specifications:
- [Product Spec](docs/PRODUCT_SPEC.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database Engine](docs/DATABASE_ENGINE.md)
- [Google Drive Integration](docs/GOOGLE_DRIVE_INTEGRATION.md)
- [API Reference](docs/API_REFERENCE.md)
- [Security](docs/SECURITY.md)
- [Development Roadmap](docs/DEVELOPMENT_ROADMAP.md)
