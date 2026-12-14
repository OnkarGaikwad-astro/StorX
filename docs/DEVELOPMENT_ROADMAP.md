# StorX Development Roadmap

## Phase 1: Foundation (Current)
- Monorepo setup (`pnpm` workspaces, TypeScript, ESLint, Prettier, Vitest)
- Core documentation (`docs/*`)
- Shared types, config validation, Zod validators
- Fastify API shell (`/health`, `/health/ready`), PostgreSQL control-plane schema & migrations
- Next.js App Router dashboard shell with dark-first & light theme

## Phase 2: Authentication & Google Drive
- Developer registration, login, JWT sessions, workspaces, projects
- `DriveAdapter` (`GoogleDriveAdapter` + `FileSystemDriveAdapter`)
- Google OAuth 2.0 flow, AES-256-GCM token encryption, idempotent Drive folder provisioning

## Phase 3: Custom Database Engine & Transactions
- Catalog, Schema, Page, Manifest, and Index managers
- Query Engine (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, filters, sort, pagination)
- Transaction Manager (project write leases, WAL journal, commit protocol, recovery)

## Phase 4: REST API Gateway & `@storx/sdk`
- API key generation, hashing, rotation, revocation
- Data-plane REST routes + OpenAPI 3.0 spec
- `@storx/sdk` package with fluent query & storage builders

## Phase 5: Storage Engine
- Buckets, file upload/download/rename/delete/list, signed URLs, MIME/size validation

## Phase 6: Full Dashboard Experience
- Landing page, Auth pages, Onboarding, Main Dashboard, Projects, Project Overview
- Database Explorer & Table/Schema Editor, Storage Explorer, API Keys, Integrations, Logs, Settings, Docs

## Phase 7: Testing & Verification
- Unit tests, Integration tests, and full E2E workflow verification
