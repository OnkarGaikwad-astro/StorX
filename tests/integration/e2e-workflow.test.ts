import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@storx/sdk";
import { buildServer, BuiltServer } from "../../apps/api/src/server.js";

function makeInjectFetch(server: BuiltServer): typeof globalThis.fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === "string" ? input : input.toString();
    const parsed = new URL(rawUrl);
    const headers: Record<string, string> = {};
    if (init?.headers) {
      const h = new Headers(init.headers);
      h.forEach((v, k) => {
        headers[k] = v;
      });
    }
    const res = await server.app.inject({
      method: (init?.method as any) ?? "GET",
      url: `${parsed.pathname}${parsed.search}`,
      headers,
      payload: init?.body as string | undefined,
    });
    return new Response(res.rawPayload, {
      status: res.statusCode,
      headers: res.headers as Record<string, string>,
    });
  };
}

describe("StorX End-to-End Platform Workflow", () => {
  let tmpDir: string;
  let dbPath: string;
  let drivePath: string;
  let server: BuiltServer;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "storx-e2e-"));
    dbPath = path.join(tmpDir, "control-plane");
    drivePath = path.join(tmpDir, "drive");

    server = await buildServer({
      DATABASE_URL: `pglite://${dbPath}`,
      LOCAL_DRIVE_ROOT: drivePath,
      LOG_LEVEL: "silent",
    });
  });

  afterAll(async () => {
    await server?.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("completes the full developer workflow and persists across backend restarts", async () => {
    // 1. Health checks
    const health = await server.app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);

    // 2. Register developer
    const reg = await server.app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: {
        name: "Alex Rivera",
        email: "alex@storx.dev",
        password: "strongpassword123",
      },
    });
    expect(reg.statusCode).toBe(201);
    const regJson = reg.json();
    expect(regJson.data.token).toBeTruthy();

    // 3. Login
    const login = await server.app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "alex@storx.dev", password: "strongpassword123" },
    });
    expect(login.statusCode).toBe(200);
    const token = login.json().data.token as string;
    const authHeaders = { authorization: `Bearer ${token}` };

    // 4. Create project
    const projRes = await server.app.inject({
      method: "POST",
      url: "/api/v1/projects",
      headers: authHeaders,
      payload: { name: "E2E App", environment: "development" },
    });
    expect(projRes.statusCode).toBe(201);
    const projectId = projRes.json().data.id as string;

    // 5. Create 'users' table
    const tblRes = await server.app.inject({
      method: "POST",
      url: `/api/v1/projects/${projectId}/database/tables`,
      headers: authHeaders,
      payload: {
        name: "users",
        primaryKey: "id",
        columns: [
          { name: "id", type: "uuid", nullable: false, unique: true },
          { name: "name", type: "string", nullable: false },
          { name: "email", type: "string", nullable: false, unique: true },
          { name: "age", type: "integer", nullable: true },
        ],
      },
    });
    expect(tblRes.statusCode).toBe(201);

    // 6. Generate public API key
    const keyRes = await server.app.inject({
      method: "POST",
      url: `/api/v1/projects/${projectId}/keys`,
      headers: authHeaders,
      payload: { name: "sdk-key", type: "public" },
    });
    expect(keyRes.statusCode).toBe(201);
    const apiKey = keyRes.json().data.key as string;
    const keyId = keyRes.json().data.id as string;

    // 7. Use @storx/sdk for full CRUD & Storage
    const storx = createClient({
      url: "http://localhost:4000",
      key: apiKey,
      fetch: makeInjectFetch(server),
    });

    const ins = await storx.from("users").insert({
      name: "Alex",
      email: "alex@example.com",
      age: 20,
    });
    expect(ins.error).toBeNull();
    expect(ins.data?.length).toBe(1);

    const sel = await storx.from("users").select("*").eq("age", 20).limit(10);
    expect(sel.error).toBeNull();
    expect(sel.data?.[0]?.email).toBe("alex@example.com");

    const upd = await storx.from("users").update({ age: 21 }).eq("email", "alex@example.com");
    expect(upd.error).toBeNull();
    expect(upd.data?.[0]?.age).toBe(21);

    // 8. Storage bucket + upload + download via SDK
    const bkt = await storx.storage.createBucket("avatars", { public: false });
    expect(bkt.error).toBeNull();

    const up = await storx.storage
      .from("avatars")
      .upload("profile.txt", "avatar-bytes", { contentType: "text/plain" });
    expect(up.error).toBeNull();
    const fileId = up.data!.id;

    const dl = await storx.storage.from("avatars").download(fileId);
    expect(dl.error).toBeNull();
    expect(Buffer.from(dl.data!).toString("utf8")).toBe("avatar-bytes");

    // 9. Restart backend and verify persistence
    await server.close();
    server = await buildServer({
      DATABASE_URL: `pglite://${dbPath}`,
      LOCAL_DRIVE_ROOT: drivePath,
      LOG_LEVEL: "silent",
    });

    const storxAfterRestart = createClient({
      url: "http://localhost:4000",
      key: apiKey,
      fetch: makeInjectFetch(server),
    });

    const persisted = await storxAfterRestart.from("users").select("*").eq("age", 21);
    expect(persisted.error).toBeNull();
    expect(persisted.data?.length).toBe(1);
    expect(persisted.data?.[0]?.name).toBe("Alex");

    // 10. Revoke API key and verify access is denied
    const revokeRes = await server.app.inject({
      method: "DELETE",
      url: `/api/v1/projects/${projectId}/keys/${keyId}`,
      headers: authHeaders,
    });
    expect(revokeRes.statusCode).toBe(200);

    const denied = await storxAfterRestart.from("users").select("*");
    expect(denied.error?.code).toBe("API_KEY_REVOKED");
  });
});
