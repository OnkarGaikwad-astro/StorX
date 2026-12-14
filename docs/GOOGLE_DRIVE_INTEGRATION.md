# Google Drive Integration (Centralized Platform OAuth)

## 1. Centralized OAuth Architecture

StorX uses a **single centralized Google OAuth 2.0 application** owned and configured by the StorX platform administrator via environment variables:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI` (must use `https://` in production; `http://localhost:4000/api/v1/integrations/google/callback` for local development)

Individual StorX developers **never** create a Google Cloud project or enter OAuth client credentials. They simply click **Connect Google Drive** in `/integrations`.

## 2. Authorization Code + PKCE Flow & Security

1. Authenticated developer clicks **Connect Google Drive** (`GET /api/v1/integrations/google/connect`).
2. `OAuthService` generates:
   - A 32-byte cryptographically random `state` token.
   - A 32-byte PKCE `code_verifier` and `S256` `code_challenge`.
   - Binds `{ developerId, operation, codeVerifier }` in the server coordinator cache with a 10-minute TTL.
3. Developer consents on Google's authorization screen (`access_type=offline`, `prompt=consent`).
4. Google redirects to `/api/v1/integrations/google/callback` with `code` and `state`.
5. `OAuthService.consumeState` validates and immediately invalidates `state` (single-use CSRF & replay protection).
6. Backend exchanges `code` + `code_verifier` for access & refresh tokens, fetches the user's Google account ID & email, verifies Drive access by idempotently ensuring the `StorX` root folder (`drive.ensureFolder("StorX")`), encrypts the refresh token with **AES-256-GCM** (`TokenEncryptionService`), and stores the connection per `developer_id` in `google_connections`.

## 3. Scope Justification (`drive.file`)

StorX requests:
```text
https://www.googleapis.com/auth/drive.file openid email profile
```

**Why `drive.file` is sufficient and least-privilege:**
- `drive.file` grants access **only** to files and folders created or opened by StorX.
- Verified operations supported under `drive.file`:
  - Create/locate `StorX` root folder and `StorX/projects/project_<id>/` hierarchy.
  - Create, read, update, and delete database files (`catalog.json`, `schema.json`, `manifest.json`, `pages/*.json`, `indexes/*.json`, `journal/*.json`).
  - Create, read, update, and delete storage bucket folders and uploaded application files.
- StorX cannot read or modify unrelated personal files in the developer's Google Drive, simplifying Google OAuth app verification and maximizing user trust.

## 4. Multi-User Drive Isolation

- Each developer has at most one `google_connections` row keyed by `developer_id`.
- Every project stores `developer_id` and `storage_mode`.
- `resolveDriveForDeveloper` and `requireProjectAccess` enforce ownership on every API request so Developer A can never access Developer B's Drive connection or project data.
- Revoked authorizations (`400`/`401` from Google) mark the connection status as `revoked` and prompt the developer to reconnect.
