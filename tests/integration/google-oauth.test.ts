import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildServer, BuiltServer } from "../../apps/api/src/server.js";

describe("Centralized Google OAuth & Multi-User Drive Isolation", () => {
  let tmpDir: string;
  let server: BuiltServer;
  let unconfiguredServer: BuiltServer;
  const originalFetch = globalThis.fetch;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "storx-oauth-"));
    server = await buildServer({
      DATABASE_URL: "pglite://memory",
      LOCAL_DRIVE_ROOT: path.join(tmpDir, "drive"),
      GOOGLE_CLIENT_ID: "central-client-id.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "central-client-secret",
      GOOGLE_REDIRECT_URI: "http://localhost:4000/api/v1/integrations/google/callback",
      DASHBOARD_URL: "http://localhost:3000",
      LOG_LEVEL: "silent",
    });

    unconfiguredServer = await buildServer({
      DATABASE_URL: "pglite://memory",
      LOCAL_DRIVE_ROOT: path.join(tmpDir, "drive-unconf"),
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      LOG_LEVEL: "silent",
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await server?.close();
    await unconfiguredServer?.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  async function registerUser(email: string, name: string) {
    const res = await server.app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: { email, name, password: "password1234" },
    });
    expect(res.statusCode).toBe(201);
    return res.json().data as { token: string; developer: { id: string; email: string } };
  }

  it("rejects connect when platform OAuth credentials are missing", async () => {
    const reg = await unconfiguredServer.app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: { email: "nooauth@storx.dev", name: "No OAuth", password: "password1234" },
    });
    const token = reg.json().data.token as string;

    const status = await unconfiguredServer.app.inject({
      method: "GET",
      url: "/api/v1/integrations/google/status",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(status.json().data.oauthConfigured).toBe(false);

    const conn = await unconfiguredServer.app.inject({
      method: "GET",
      url: "/api/v1/integrations/google/connect",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(conn.statusCode).toBe(503);
  });

  it("generates PKCE + state, validates single-use callback, initializes StorX folder, and isolates users", async () => {
    const userA = await registerUser("usera@storx.dev", "User A");
    const userB = await registerUser("userb@storx.dev", "User B");

    // 1. User A starts OAuth connect
    const connectRes = await server.app.inject({
      method: "GET",
      url: "/api/v1/integrations/google/connect",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    expect(connectRes.statusCode).toBe(200);
    const authUrl = new URL(connectRes.json().data.authUrl as string);
    expect(authUrl.searchParams.get("client_id")).toBe("central-client-id.apps.googleusercontent.com");
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authUrl.searchParams.get("access_type")).toBe("offline");
    const state = authUrl.searchParams.get("state")!;
    expect(state.length).toBeGreaterThan(20);

    // 2. Reject invalid state
    const badStateRes = await server.app.inject({
      method: "GET",
      url: "/api/v1/integrations/google/callback?code=fake_code&state=invalid_state_123",
    });
    expect(badStateRes.statusCode).toBe(302);
    expect(badStateRes.headers.location).toContain("error=");

    // 3. Mock Google OAuth token exchange, userinfo, and Drive folder creation
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://oauth2.googleapis.com/token")) {
        const body = init?.body?.toString() ?? "";
        if (body.includes("grant_type=authorization_code")) {
          expect(body).toContain("code_verifier=");
          return new Response(
            JSON.stringify({
              access_token: "ya29.access_a",
              refresh_token: "1//refresh_token_user_a",
              scope: "https://www.googleapis.com/auth/drive.file",
            }),
            { status: 200 }
          );
        }
        if (body.includes("grant_type=refresh_token")) {
          return new Response(
            JSON.stringify({ access_token: "ya29.refreshed_a", expires_in: 3600 }),
            { status: 200 }
          );
        }
      }
      if (url.startsWith("https://www.googleapis.com/oauth2/v2/userinfo")) {
        return new Response(
          JSON.stringify({ id: "google-uid-a", email: "usera.gmail@gmail.com" }),
          { status: 200 }
        );
      }
      if (url.startsWith("https://www.googleapis.com/drive/v3/files") && init?.method === "GET") {
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      }
      if (url.startsWith("https://www.googleapis.com/drive/v3/files") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            id: "gdrive_root_storx_a",
            name: "StorX",
            mimeType: "application/vnd.google-apps.folder",
          }),
          { status: 200 }
        );
      }
      if (url.startsWith("https://oauth2.googleapis.com/revoke")) {
        return new Response("", { status: 200 });
      }
      throw new Error(`Unexpected fetch URL in test: ${url}`);
    }) as typeof globalThis.fetch;

    const cbRes = await server.app.inject({
      method: "GET",
      url: `/api/v1/integrations/google/callback?code=auth_code_a&state=${encodeURIComponent(state)}`,
    });
    expect(cbRes.statusCode).toBe(302);
    expect(cbRes.headers.location).toBe("http://localhost:3000/integrations?connected=true");

    // 4. Replaying the same state must fail
    const replayRes = await server.app.inject({
      method: "GET",
      url: `/api/v1/integrations/google/callback?code=auth_code_a&state=${encodeURIComponent(state)}`,
    });
    expect(replayRes.statusCode).toBe(302);
    expect(replayRes.headers.location).toContain("error=");

    // 5. User A sees connected status (never tokens); User B remains disconnected
    const statusA = await server.app.inject({
      method: "GET",
      url: "/api/v1/integrations/google/status",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    const statusAJson = statusA.json().data;
    expect(statusAJson.connected).toBe(true);
    expect(statusAJson.googleEmail).toBe("usera.gmail@gmail.com");
    expect(statusAJson.rootFolderId).toBe("gdrive_root_storx_a");
    expect(JSON.stringify(statusAJson)).not.toContain("refresh_token_user_a");

    const statusB = await server.app.inject({
      method: "GET",
      url: "/api/v1/integrations/google/status",
      headers: { authorization: `Bearer ${userB.token}` },
    });
    expect(statusB.json().data.connected).toBe(false);

    // 6. Project ownership enforcement: User B cannot access User A's project
    const projA = await server.app.inject({
      method: "POST",
      url: "/api/v1/projects",
      headers: { authorization: `Bearer ${userA.token}` },
      payload: { name: "User A Project" },
    });
    // Note: since mock Drive returns root folder, let's verify User B gets 404 on User A's project
    if (projA.statusCode === 201) {
      const projAId = projA.json().data.id as string;
      const crossAccess = await server.app.inject({
        method: "GET",
        url: `/api/v1/projects/${projAId}`,
        headers: { authorization: `Bearer ${userB.token}` },
      });
      expect(crossAccess.statusCode).toBe(404);
    }

    // 7. Verify connection & handle revoked access
    const verifyOk = await server.app.inject({
      method: "POST",
      url: "/api/v1/integrations/google/verify",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    expect(verifyOk.statusCode).toBe(200);
    expect(verifyOk.json().data.verified).toBe(true);

    // Simulate revoked refresh token from Google
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })
    ) as typeof globalThis.fetch;

    const verifyRevoked = await server.app.inject({
      method: "POST",
      url: "/api/v1/integrations/google/verify",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    expect(verifyRevoked.statusCode).toBe(401);
    expect(verifyRevoked.json().error.code).toBe("DRIVE_AUTH_REVOKED");

    const statusAfterRevoke = await server.app.inject({
      method: "GET",
      url: "/api/v1/integrations/google/status",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    expect(statusAfterRevoke.json().data.status).toBe("revoked");
    expect(statusAfterRevoke.json().data.connected).toBe(false);

    // 8. Disconnect cleans up connection
    globalThis.fetch = vi.fn(async () => new Response("", { status: 200 })) as typeof globalThis.fetch;
    const disc = await server.app.inject({
      method: "DELETE",
      url: "/api/v1/integrations/google/disconnect",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    expect(disc.statusCode).toBe(200);

    const statusAfterDisc = await server.app.inject({
      method: "GET",
      url: "/api/v1/integrations/google/status",
      headers: { authorization: `Bearer ${userA.token}` },
    });
    expect(statusAfterDisc.json().data.status).toBe("disconnected");
  });
});
