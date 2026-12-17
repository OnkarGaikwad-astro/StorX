# Changelog

## 0.1.0

- Production-ready `@storx/sdk` release with dual ESM and CommonJS builds + TypeScript declarations.
- Added `createClient<Database>()` with Zod configuration validation, custom headers, `timeoutMs`, `fetch` override, secret-redacted `debug` mode, and safe idempotent retries.
- Added strongly typed `TableQueryBuilder` supporting `select`, `insert`, `update`, `delete`, `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`, `ilike`, `in`, `is`, `isNull`, `isNotNull`, `order`, `limit`, `offset`, `range`, `single`, `maybeSingle`, `abortSignal`, and `idempotencyKey`.
- Added `StorageClient` & `StorageBucketClient` supporting `listBuckets`, `createBucket`, `upload` (multipart `FormData` + base64 fallback + `onProgress`), `download`, `list`, `getMetadata`, `remove`, `getPublicUrl`, and `createSignedUrl`.
- Standardized `{ data, error }` envelope and typed error classes (`StorXSdkError`, `StorXConfigError`, `StorXNetworkError`, `StorXTimeoutError`).
