import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  StorXConfigError,
  createClient,
} from "@storx/sdk";
import { buildServer, BuiltServer } from "../../apps/api/src/server.js";

interface TestDatabase {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          name: string;
          email: string;
          age: number | null;
          role: string;
        };
        Insert: {
          id?: string;
          name: string;
          email: string;
          age?: number | null;
          role: string;
        };
        Update: {
          name?: string;
          age?: number | null;
          role?: string;
        };
      };
    };
  };
}

describe("StorX SDK Integration (@storx/sdk)", () => {
  let tmpDir: string;
  let server: BuiltServer;
  let baseUrl: string;
  let projectId: string;
  let secretKey: string;
  let publicKey: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "storx-sdk-int-"));
    const dbPath = path.join(tmpDir, "control-plane");
    const drivePath = path.join(tmpDir, "drive");

    server = await buildServer({
      DATABASE_URL: `pglite://${dbPath}`,
      LOCAL_DRIVE_ROOT: drivePath,
      LOG_LEVEL: "silent",
    });

    baseUrl = await server.app.listen({ port: 0, host: "127.0.0.1" });

    // Register & create project
    const reg = await server.app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: {
        name: "SDK Tester",
        email: "sdk@storx.dev",
        password: "strongpassword123",
      },
    });
    expect(reg.statusCode).toBe(201);
    const token = reg.json().data.token as string;
    const authHeaders = { authorization: `Bearer ${token}` };

    const projRes = await server.app.inject({
      method: "POST",
      url: "/api/v1/projects",
      headers: authHeaders,
      payload: { name: "SDK Integration App", environment: "development" },
    });
    expect(projRes.statusCode).toBe(201);
    projectId = projRes.json().data.id as string;

    // Create users table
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
          { name: "role", type: "string", nullable: false },
        ],
      },
    });
    expect(tblRes.statusCode).toBe(201);

    // Create secret & public API keys
    const skRes = await server.app.inject({
      method: "POST",
      url: `/api/v1/projects/${projectId}/keys`,
      headers: authHeaders,
      payload: { name: "Secret Key", type: "secret" },
    });
    expect(skRes.statusCode).toBe(201);
    secretKey = skRes.json().data.key as string;

    const pkRes = await server.app.inject({
      method: "POST",
      url: `/api/v1/projects/${projectId}/keys`,
      headers: authHeaders,
      payload: { name: "Public Key", type: "public" },
    });
    expect(pkRes.statusCode).toBe(201);
    publicKey = pkRes.json().data.key as string;
  });

  afterAll(async () => {
    await server?.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("validates createClient configuration", () => {
    expect(() => createClient({ url: "not-a-url", key: "pk_live_123" })).toThrow(
      StorXConfigError
    );
    expect(() =>
      createClient({ url: baseUrl, key: "   " })
    ).toThrow(StorXConfigError);
  });

  it("executes typed CRUD, all filters, sorting, pagination, and single/maybeSingle", async () => {
    const storx = createClient<TestDatabase>({
      url: baseUrl,
      key: secretKey,
      projectId,
    });

    // Bulk insert
    const ins = await storx.from("users").insert([
      { name: "Alice", email: "alice@storx.dev", age: 20, role: "admin" },
      { name: "Bob", email: "bob@storx.dev", age: 25, role: "member" },
      { name: "Charlie", email: "charlie@storx.dev", age: null, role: "member" },
      { name: "alberto", email: "alberto@storx.dev", age: 30, role: "guest" },
    ]);
    expect(ins.error).toBeNull();
    expect(ins.data).toHaveLength(4);

    // Case-sensitive like vs case-insensitive ilike
    const likeRes = await storx.from("users").select("*").like("name", "Al%");
    expect(likeRes.error).toBeNull();
    expect(likeRes.data?.map((r) => r.name)).toEqual(["Alice"]);

    const ilikeRes = await storx.from("users").select("*").ilike("name", "al%");
    expect(ilikeRes.error).toBeNull();
    expect(ilikeRes.data).toHaveLength(2);

    // Numeric & set & null filters + order + range
    const filtered = await storx
      .from("users")
      .select("id, name, age, role")
      .gte("age", 20)
      .lte("age", 30)
      .neq("role", "guest")
      .in("role", ["admin", "member"])
      .order("age", { ascending: false })
      .range(0, 1);
    expect(filtered.error).toBeNull();
    expect(filtered.data?.map((r) => r.name)).toEqual(["Bob", "Alice"]);

    // is(null) / isNotNull()
    const nullAge = await storx.from("users").select("*").is("age", null).single();
    expect(nullAge.error).toBeNull();
    expect(nullAge.data?.name).toBe("Charlie");

    // maybeSingle on missing row
    const missing = await storx
      .from("users")
      .select("*")
      .eq("email", "nobody@storx.dev")
      .maybeSingle();
    expect(missing.error).toBeNull();
    expect(missing.data).toBeNull();

    // single on missing row -> RECORD_NOT_FOUND (404)
    const missingSingle = await storx
      .from("users")
      .select("*")
      .eq("email", "nobody@storx.dev")
      .single();
    expect(missingSingle.data).toBeNull();
    expect(missingSingle.error?.code).toBe("RECORD_NOT_FOUND");
    expect(missingSingle.error?.status).toBe(404);

    // Update & verify persistence with a fresh client
    const upd = await storx
      .from("users")
      .update({ age: 21 })
      .eq("email", "alice@storx.dev");
    expect(upd.error).toBeNull();
    expect(upd.data?.[0]?.age).toBe(21);

    const freshClient = createClient<TestDatabase>({ url: baseUrl, key: publicKey });
    const persisted = await freshClient
      .from("users")
      .select("*")
      .eq("email", "alice@storx.dev")
      .single();
    expect(persisted.error).toBeNull();
    expect(persisted.data?.age).toBe(21);

    // Delete
    const del = await storx.from("users").delete().eq("email", "alberto@storx.dev");
    expect(del.error).toBeNull();
    const afterDel = await storx.from("users").select("*");
    expect(afterDel.data).toHaveLength(3);
  });

  it("uploads, lists, reads metadata, downloads, generates public & signed URLs, and deletes files", async () => {
    const storx = createClient({
      url: baseUrl,
      key: secretKey,
      projectId,
    });

    const bucketRes = await storx.storage.createBucket("avatars", { public: true });
    expect(bucketRes.error).toBeNull();
    expect(bucketRes.data?.name).toBe("avatars");

    const buckets = await storx.storage.listBuckets();
    expect(buckets.error).toBeNull();
    expect(buckets.data?.some((b) => b.name === "avatars")).toBe(true);

    const progressEvents: number[] = [];
    const payload = Buffer.from("hello-storx-binary-file", "utf8");
    const upload = await storx.storage
      .from("avatars")
      .upload("folder/hello.txt", payload, {
        contentType: "text/plain",
        onProgress: ({ percent }) => progressEvents.push(percent),
      });

    expect(upload.error).toBeNull();
    expect(upload.data?.id).toBeTruthy();
    expect(progressEvents).toContain(100);
    const fileId = upload.data!.id;

    // List & metadata
    const list = await storx.storage.from("avatars").list();
    expect(list.error).toBeNull();
    expect(list.data?.some((f) => f.id === fileId)).toBe(true);

    const meta = await storx.storage.from("avatars").getMetadata(fileId);
    expect(meta.error).toBeNull();
    expect(meta.data?.id).toBe(fileId);

    // Download
    const dl = await storx.storage.from("avatars").download(fileId);
    expect(dl.error).toBeNull();
    expect(Buffer.from(dl.data!).toString("utf8")).toBe("hello-storx-binary-file");

    // Public URL works
    const publicUrl = storx.storage.from("avatars").getPublicUrl(fileId);
    const pubFetch = await fetch(publicUrl);
    expect(pubFetch.status).toBe(200);
    expect(await pubFetch.text()).toBe("hello-storx-binary-file");

    // Signed URL works
    const signed = await storx.storage.from("avatars").createSignedUrl(fileId, 60);
    expect(signed.error).toBeNull();
    const signedParsed = new URL(signed.data!.signedUrl);
    const signedFetch = await fetch(
      `${baseUrl}${signedParsed.pathname}${signedParsed.search}`
    );
    expect(signedFetch.status).toBe(200);
    expect(await signedFetch.text()).toBe("hello-storx-binary-file");

    // Remove
    const rem = await storx.storage.from("avatars").remove(fileId);
    expect(rem.error).toBeNull();
    expect(rem.data?.deleted).toEqual([fileId]);
  });

  it("returns structured errors for invalid API keys, missing tables, timeouts, and network failures", async () => {
    const badKeyClient = createClient({ url: baseUrl, key: "pk_live_invalid_key" });
    const authErr = await badKeyClient.from("users").select("*");
    expect(authErr.data).toBeNull();
    expect(authErr.error?.status).toBe(401);

    const goodClient = createClient({ url: baseUrl, key: secretKey });
    const missingTable = await goodClient.from("does_not_exist").select("*");
    expect(missingTable.data).toBeNull();
    expect(missingTable.error?.status).toBe(404);

    // Timeout
    const slowFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    const timeoutClient = createClient({
      url: baseUrl,
      key: secretKey,
      timeoutMs: 25,
      retry: false,
      fetch: slowFetch,
    });
    const timeoutRes = await timeoutClient.from("users").select("*");
    expect(timeoutRes.error?.code).toBe("REQUEST_TIMEOUT");
    expect(timeoutRes.error?.status).toBe(408);

    // Network failure
    const failingClient = createClient({
      url: baseUrl,
      key: secretKey,
      retry: false,
      fetch: async () => {
        throw new Error("ECONNREFUSED");
      },
    });
    const netRes = await failingClient.from("users").select("*");
    expect(netRes.error?.code).toBe("NETWORK_ERROR");
    expect(netRes.error?.status).toBe(0);
  });

  it("exposes synchronized OpenAPI specification", async () => {
    const res = await fetch(`${baseUrl}/api/v1/openapi.json`);
    expect(res.status).toBe(200);
    const spec = (await res.json()) as { paths: Record<string, unknown> };
    expect(spec.paths["/api/v1/sdk/database/query"]).toBeDefined();
    expect(
      spec.paths["/api/v1/sdk/storage/buckets/{bucket}/files/{fileId}"]
    ).toBeDefined();
  });
});
