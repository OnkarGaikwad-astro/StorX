# StorX REST API Reference (`/api/v1`)

All responses use a consistent envelope:

```json
{
  "data": { ... },
  "error": null
}
```

Error responses:

```json
{
  "data": null,
  "error": {
    "code": "TABLE_NOT_FOUND",
    "message": "The requested table does not exist."
  }
}
```

## Health
- `GET /health` — API process liveness
- `GET /health/ready` — Control plane DB, cache, and Drive integration readiness

## Developer Auth
- `POST /api/v1/auth/register` — Register developer account
- `POST /api/v1/auth/login` — Login and receive JWT session
- `POST /api/v1/auth/logout` — Invalidate session
- `GET /api/v1/auth/me` — Current developer profile & default workspace

## Workspaces & Projects
- `GET /api/v1/workspaces` — List developer workspaces
- `POST /api/v1/workspaces` — Create workspace
- `GET /api/v1/projects` — List projects
- `POST /api/v1/projects` — Create project (provisions Drive folder structure)
- `GET /api/v1/projects/:projectId` — Project details & status
- `PATCH /api/v1/projects/:projectId` — Rename / update project
- `DELETE /api/v1/projects/:projectId` — Delete project

## Google Drive Integration
- `GET /api/v1/integrations/google/status` — Connection status & account email
- `GET /api/v1/integrations/google/connect` — Returns Google OAuth consent URL
- `GET /api/v1/integrations/google/callback` — OAuth callback handler
- `DELETE /api/v1/integrations/google/disconnect` — Disconnect & revoke stored tokens

## Database (Data Plane — Developer JWT or Project API Key)
- `GET /api/v1/projects/:projectId/database/tables` — List tables
- `POST /api/v1/projects/:projectId/database/tables` — Create table
- `GET /api/v1/projects/:projectId/database/tables/:table` — Get table schema & manifest stats
- `PATCH /api/v1/projects/:projectId/database/tables/:table` — Alter table (rename, add/remove column)
- `DELETE /api/v1/projects/:projectId/database/tables/:table` — Drop table
- `GET /api/v1/projects/:projectId/database/tables/:table/records` — Query records (filters, sort, limit, offset)
- `POST /api/v1/projects/:projectId/database/tables/:table/records` — Insert record(s)
- `PATCH /api/v1/projects/:projectId/database/tables/:table/records` — Update matching records
- `DELETE /api/v1/projects/:projectId/database/tables/:table/records` — Delete matching records
- `POST /api/v1/projects/:projectId/database/query` — Execute structured query payload (used by `@storx/sdk`)

## Storage (Data Plane)
- `GET /api/v1/projects/:projectId/storage/buckets` — List buckets
- `POST /api/v1/projects/:projectId/storage/buckets` — Create bucket
- `DELETE /api/v1/projects/:projectId/storage/buckets/:bucket` — Delete bucket
- `GET /api/v1/projects/:projectId/storage/buckets/:bucket/files` — List files
- `POST /api/v1/projects/:projectId/storage/buckets/:bucket/upload` — Upload file
- `GET /api/v1/projects/:projectId/storage/buckets/:bucket/files/:fileId/download` — Download file
- `POST /api/v1/projects/:projectId/storage/buckets/:bucket/files/:fileId/sign` — Create signed download URL
- `PATCH /api/v1/projects/:projectId/storage/buckets/:bucket/files/:fileId` — Rename file
- `DELETE /api/v1/projects/:projectId/storage/buckets/:bucket/files/:fileId` — Delete file

## API Keys, Usage & Activity
- `GET /api/v1/projects/:projectId/keys` — List API keys (prefix & metadata only)
- `POST /api/v1/projects/:projectId/keys` — Generate `public` or `secret` key (plaintext returned once)
- `POST /api/v1/projects/:projectId/keys/:keyId/rotate` — Rotate key
- `DELETE /api/v1/projects/:projectId/keys/:keyId` — Revoke key
- `GET /api/v1/projects/:projectId/usage` — Real project usage metrics
- `GET /api/v1/projects/:projectId/activity` — Real project activity & audit logs
- `GET /api/v1/openapi.json` — OpenAPI 3.0 specification
