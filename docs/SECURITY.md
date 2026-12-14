# StorX Security Architecture

## 1. Credential & Token Protection
- **Developer Passwords**: Hashed with Node's native `crypto.scrypt` with random 16-byte salt and constant-time `timingSafeEqual` verification (no plaintext passwords ever stored or logged).
- **Google OAuth Refresh Tokens**: Encrypted at rest using `AES-256-GCM` with `TOKEN_ENCRYPTION_KEY` (32-byte hex/base64 key). Each ciphertext stores its own random 12-byte IV and 16-byte auth tag.
- **API Keys**:
  - `pk_live_...` (Public key): Safe for browser SDKs; restricted to data-plane CRUD/storage operations on the bound project (cannot manage project settings, keys, or Drive OAuth).
  - `sk_live_...` (Secret key): Server-side only; full project data-plane + schema management access.
  - Only the key prefix (first 12 chars) and SHA-256 hash are stored in the control-plane database. Plaintext keys are shown **only once** upon creation or rotation.

## 2. Request & Transport Security
- Strict Zod validation on all request params, query strings, and bodies.
- Fastify rate limiting per IP / API key.
- CORS restricted to configured `DASHBOARD_URL` for control-plane routes; configurable for data-plane SDK routes.
- Pino logger configured with `redact` rules stripping `authorization`, `x-api-key`, `password`, `refresh_token`, `access_token`, and `secret`.

## 3. Project Isolation
- Every data-plane request resolves a `projectId` and verifies either:
  1. The authenticated developer owns the project's workspace, OR
  2. The presented API key belongs to that exact `projectId` and is not revoked.
- Storage downloads for private buckets require authorization or a valid HMAC-SHA256 signed token with expiration.
