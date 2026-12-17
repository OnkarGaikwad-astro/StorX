# @storx/sdk

Official JavaScript and TypeScript SDK for **StorX** — the Google Drive-powered Backend-as-a-Service platform.

Works in **Browser**, **Next.js**, **React**, **Vite**, and **Node.js (18+)** with full TypeScript types, dual ESM + CommonJS exports, automatic retries for idempotent reads, request timeouts, `AbortSignal` support, and zero external runtime bloat.

## Installation

```bash
npm install @storx/sdk
# or
pnpm add @storx/sdk
```

> **Note:** `@storx/sdk` is currently prepared in this monorepo and has not yet been published to the public npm registry. For local monorepo development, use `"@storx/sdk": "workspace:*"` or `pnpm link`.

## Quick Start

```typescript
import { createClient } from "@storx/sdk";

const storx = createClient({
  url: "https://storx-api.vercel.app",
  key: "pk_live_your_public_key",
  projectId: "your-project-id", // optional; required for getPublicUrl()
});

const { data, error } = await storx
  .from("users")
  .select("*")
  .eq("age", 20);
```

## Strongly Typed Database

```typescript
interface Database {
  public: {
    Tables: {
      users: {
        Row: { id: string; name: string; age: number };
        Insert: { id?: string; name: string; age: number };
        Update: { name?: string; age?: number };
      };
    };
  };
}

const storx = createClient<Database>({
  url: "https://storx-api.vercel.app",
  key: "pk_live_your_public_key",
});

// Full autocomplete on table names, columns, insert/update payloads, and row results
const { data } = await storx.from("users").insert({ name: "Alex", age: 21 });
```

## Database Operations

- `select(columns?)` — `"*"`, `"id, name"`, or `["id", "name"]`
- `insert(record | records[])`
- `update(values)`
- `delete()`
- Filters: `.eq()`, `.neq()`, `.gt()`, `.gte()`, `.lt()`, `.lte()`, `.like()`, `.ilike()`, `.in()`, `.is(col, null | boolean)`, `.isNull()`, `.isNotNull()`
- Modifiers: `.order(col, { ascending })`, `.limit(n)`, `.offset(n)`, `.range(from, to)`, `.single()`, `.maybeSingle()`, `.abortSignal(signal)`, `.idempotencyKey(key)`

## Storage Operations

```typescript
// Upload (Browser File/Blob or Node.js Buffer/Uint8Array/string)
const { data: file } = await storx.storage
  .from("avatars")
  .upload("profile.png", fileOrBuffer, {
    contentType: "image/png",
    onProgress: ({ percent }) => console.log(`${percent}%`),
  });

// Download
const { data: bytes } = await storx.storage.from("avatars").download(file!.id);

// List & Metadata & Signed URLs
const { data: files } = await storx.storage.from("avatars").list();
const { data: meta } = await storx.storage.from("avatars").getMetadata(file!.id);
const { data: signed } = await storx.storage.from("avatars").createSignedUrl(file!.id, 3600);
const publicUrl = storx.storage.from("avatars").getPublicUrl(file!.id);

// Delete
await storx.storage.from("avatars").remove(file!.id);
```

## Error Handling

Every operation resolves to `{ data, error }` without throwing on API errors:

```typescript
const { data, error } = await storx.from("users").select("*").eq("id", "missing").single();
if (error) {
  console.error(error.code, error.status, error.message);
}
```
