# StorX Custom Database Engine

## 1. Design Rationale

Google Drive has high per-request latency (100–400ms+), strict rate limits, and no multi-file atomic transactions. Creating one Drive file per row would exhaust quotas immediately. StorX therefore implements a **page-based document database engine** with write-ahead logging (WAL) and manifest versioning.

## 2. Storage Layout on Drive

```text
StorX/projects/project_<projectId>/database/
├── catalog.json
├── journal/
│   └── wal_<txId>.json
└── tables/
    └── <tableName>/
        ├── schema.json
        ├── manifest.json
        ├── pages/
        │   └── page_001_v1.json
        └── indexes/
            ├── pk.json
            └── unique_<col>.json
```

## 3. Data Types & Constraints

Supported column types: `string`, `integer`, `float`, `boolean`, `text`, `timestamp`, `date`, `json`, `uuid`.  
Constraints: `primaryKey`, `nullable`, `unique`, `defaultValue`.

Every record automatically carries:
- Primary key value (auto-generated UUID if `uuid` PK and omitted)
- `_created_at` (ISO-8601 timestamp)
- `_updated_at` (ISO-8601 timestamp)
- `_version` (monotonically increasing integer)

## 4. Page & Manifest Model

- **Pages**: Records are grouped into JSON pages up to a configurable threshold (default: 200 records or ~256 KB per page).
- **Immutable Page Versions**: Updates write a new page version (e.g., `page_001_v2.json`) rather than mutating in place, enabling safe rollback if a manifest update fails.
- **Manifest**: `manifest.json` lists active `pageId`s, their `driveFileId`s, `version`, `recordCount`, and `currentVersion`. Readers always read against the latest committed manifest.

## 5. Write Protocol & Recovery

1. Acquire project-level write lease (Redis / in-process mutex + TTL).
2. Validate request against table schema and unique constraints.
3. Write `PENDING` WAL entry to `database/journal/wal_<txId>.json`.
4. Upload new immutable page file(s) and updated index file(s).
5. Verify upload metadata (file ID & size).
6. Update `manifest.json` to point to new page versions.
7. Mark WAL entry `COMMITTED` (and prune old WAL entries).
8. Invalidate relevant caches.
9. Release write lease.

**Recovery**: Before a write (or on project load), the transaction manager checks `database/journal/`. Any `PENDING` WAL entry older than the lease TTL or from an interrupted process is either rolled forward (if all target pages and manifest version match) or rolled back (keeping the previous committed manifest intact).
