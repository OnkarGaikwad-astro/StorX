import crypto from "node:crypto";
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { decryptSecret, hashPassword, signDeveloperJwt, verifyPassword } from "@storx/auth-engine";
import { ok, StorXError } from "@storx/shared";
import { loginSchema, registerSchema } from "@storx/validators";
import { AppContext } from "../context.js";
import { requireDeveloper } from "../middleware/auth.js";
import { OAuthService } from "../services/oauth.service.js";

export async function signInWithGoogleUser(
  ctx: AppContext,
  input: { email: string; name?: string | null; avatarUrl?: string | null }
): Promise<{ token: string; developer: { id: string; email: string; name: string } }> {
  const email = input.email.toLowerCase().trim();
  const displayName = (input.name?.trim() || email.split("@")[0] || "Developer").slice(0, 120);

  const existing = await ctx.db.query<{
    id: string;
    email: string;
    name: string;
    avatar_url: string | null;
  }>(`SELECT id, email, name, avatar_url FROM developers WHERE email = $1`, [email]);

  let developerId: string;
  let finalName: string;

  if (existing.rows[0]) {
    developerId = existing.rows[0].id;
    finalName = existing.rows[0].name;
    if (input.avatarUrl && !existing.rows[0].avatar_url) {
      await ctx.db.query(
        `UPDATE developers SET avatar_url = $1, updated_at = NOW() WHERE id = $2`,
        [input.avatarUrl, developerId]
      );
    }
  } else {
    developerId = crypto.randomUUID();
    finalName = displayName;
    const workspaceId = crypto.randomUUID();
    const randomPassHash = await hashPassword(crypto.randomBytes(32).toString("hex"));

    await ctx.db.query(
      `INSERT INTO developers (id, email, name, password_hash, avatar_url)
       VALUES ($1, $2, $3, $4, $5)`,
      [developerId, email, finalName, randomPassHash, input.avatarUrl ?? null]
    );
    await ctx.db.query(
      `INSERT INTO workspaces (id, owner_id, name) VALUES ($1, $2, $3)`,
      [workspaceId, developerId, `${finalName}'s Workspace`]
    );
  }

  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await ctx.db.query(
    `INSERT INTO sessions (id, developer_id, expires_at) VALUES ($1, $2, $3)`,
    [sessionId, developerId, expiresAt]
  );

  const token = await signDeveloperJwt(
    { sub: developerId, email, name: finalName, sessionId },
    ctx.config.JWT_SECRET
  );

  return {
    token,
    developer: { id: developerId, email, name: finalName },
  };
}

const updateProfileSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  avatarUrl: z.string().max(350_000).nullable().optional(),
});

async function syncMissingGoogleAvatar(
  ctx: AppContext,
  developerId: string,
  encryptedRefreshToken: string
): Promise<{ picture: string | null; name: string | null }> {
  if (!ctx.config.googleOAuthConfigured) {
    return { picture: null, name: null };
  }
  try {
    const refreshToken = decryptSecret(encryptedRefreshToken, ctx.config.TOKEN_ENCRYPTION_KEY);
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: ctx.config.GOOGLE_CLIENT_ID,
        client_secret: ctx.config.GOOGLE_CLIENT_SECRET,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    if (!tokenRes.ok) return { picture: null, name: null };
    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens.access_token) return { picture: null, name: null };

    const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!userRes.ok) return { picture: null, name: null };
    const info = (await userRes.json()) as { picture?: string; name?: string };
    if (info.picture || info.name) {
      await ctx.db.query(
        `UPDATE google_connections
         SET google_avatar_url = COALESCE($1, google_avatar_url),
             google_name = COALESCE($2, google_name),
             updated_at = NOW()
         WHERE developer_id = $3`,
        [info.picture ?? null, info.name ?? null, developerId]
      );
    }
    return { picture: info.picture ?? null, name: info.name ?? null };
  } catch {
    return { picture: null, name: null };
  }
}

export function registerAuthRoutes(app: FastifyInstance, ctx: AppContext): void {
  const oauthService = new OAuthService(ctx.config, ctx.coordinator);

  app.get("/api/v1/auth/google", async () => {
    if (!oauthService.isConfigured()) {
      return ok({ configured: false, authUrl: null });
    }
    const { authUrl } = await oauthService.createLoginAuthorizationUrl();
    return ok({ configured: true, authUrl });
  });

  app.post("/api/v1/auth/register", async (request, reply) => {
    const body = registerSchema.parse(request.body);
    const email = body.email.toLowerCase().trim();

    const existing = await ctx.db.query<{ id: string }>(
      `SELECT id FROM developers WHERE email = $1`,
      [email]
    );
    if (existing.rows.length > 0) {
      throw new StorXError("EMAIL_ALREADY_EXISTS", "An account with this email already exists", 409);
    }

    const developerId = crypto.randomUUID();
    const workspaceId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    const passwordHash = await hashPassword(body.password);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await ctx.db.query(
      `INSERT INTO developers (id, email, name, password_hash) VALUES ($1, $2, $3, $4)`,
      [developerId, email, body.name.trim(), passwordHash]
    );
    await ctx.db.query(
      `INSERT INTO workspaces (id, owner_id, name) VALUES ($1, $2, $3)`,
      [workspaceId, developerId, `${body.name.trim()}'s Workspace`]
    );
    await ctx.db.query(
      `INSERT INTO sessions (id, developer_id, expires_at) VALUES ($1, $2, $3)`,
      [sessionId, developerId, expiresAt]
    );

    const token = await signDeveloperJwt(
      { sub: developerId, email, name: body.name.trim(), sessionId },
      ctx.config.JWT_SECRET
    );

    reply.code(201);
    return ok({
      token,
      developer: { id: developerId, email, name: body.name.trim() },
      defaultWorkspace: { id: workspaceId, name: `${body.name.trim()}'s Workspace` },
    });
  });

  app.post("/api/v1/auth/login", async (request) => {
    const body = loginSchema.parse(request.body);
    const email = body.email.toLowerCase().trim();

    const res = await ctx.db.query<{
      id: string;
      email: string;
      name: string;
      password_hash: string;
    }>(`SELECT id, email, name, password_hash FROM developers WHERE email = $1`, [email]);

    const dev = res.rows[0];
    if (!dev || !(await verifyPassword(body.password, dev.password_hash))) {
      throw new StorXError("INVALID_CREDENTIALS", "Invalid email or password", 401);
    }

    const sessionId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await ctx.db.query(
      `INSERT INTO sessions (id, developer_id, expires_at) VALUES ($1, $2, $3)`,
      [sessionId, dev.id, expiresAt]
    );

    const token = await signDeveloperJwt(
      { sub: dev.id, email: dev.email, name: dev.name, sessionId },
      ctx.config.JWT_SECRET
    );

    return ok({
      token,
      developer: { id: dev.id, email: dev.email, name: dev.name },
    });
  });

  app.post("/api/v1/auth/logout", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    await ctx.db.query(`DELETE FROM sessions WHERE id = $1`, [dev.sessionId]);
    return ok({ loggedOut: true });
  });

  app.get("/api/v1/auth/me", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const [devRes, wsRes, googleRes] = await Promise.all([
      ctx.db.query<{ name: string; avatar_url: string | null }>(
        `SELECT name, avatar_url FROM developers WHERE id = $1`,
        [dev.id]
      ),
      ctx.db.query<{ id: string; name: string; created_at: string }>(
        `SELECT id, name, created_at FROM workspaces WHERE owner_id = $1 ORDER BY created_at ASC`,
        [dev.id]
      ),
      ctx.db.query<{
        google_email: string;
        google_name: string | null;
        google_avatar_url: string | null;
        encrypted_refresh_token: string;
        status: string;
      }>(
        `SELECT google_email, google_name, google_avatar_url, encrypted_refresh_token, status
         FROM google_connections WHERE developer_id = $1`,
        [dev.id]
      ),
    ]);

    const devRow = devRes.rows[0];
    const gConn = googleRes.rows[0];
    let googleAvatarUrl = gConn?.status === "connected" ? gConn.google_avatar_url : null;

    if (gConn && gConn.status === "connected" && !googleAvatarUrl) {
      const synced = await syncMissingGoogleAvatar(ctx, dev.id, gConn.encrypted_refresh_token);
      googleAvatarUrl = synced.picture;
    }

    return ok({
      developer: {
        id: dev.id,
        email: dev.email,
        name: devRow?.name ?? dev.name,
        avatarUrl: devRow?.avatar_url || googleAvatarUrl || null,
        googleAvatarUrl,
        googleEmail: gConn?.status === "connected" ? gConn.google_email : null,
      },
      workspaces: wsRes.rows,
    });
  });

  app.patch("/api/v1/auth/profile", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const body = updateProfileSchema.parse(request.body);

    if (body.name !== undefined) {
      await ctx.db.query(
        `UPDATE developers SET name = $1, updated_at = NOW() WHERE id = $2`,
        [body.name.trim(), dev.id]
      );
    }

    if (body.avatarUrl !== undefined) {
      await ctx.db.query(
        `UPDATE developers SET avatar_url = $1, updated_at = NOW() WHERE id = $2`,
        [body.avatarUrl, dev.id]
      );
    }

    const [devRes, googleRes] = await Promise.all([
      ctx.db.query<{ name: string; avatar_url: string | null }>(
        `SELECT name, avatar_url FROM developers WHERE id = $1`,
        [dev.id]
      ),
      ctx.db.query<{ google_email: string; google_avatar_url: string | null; status: string }>(
        `SELECT google_email, google_avatar_url, status FROM google_connections WHERE developer_id = $1`,
        [dev.id]
      ),
    ]);

    const devRow = devRes.rows[0];
    const gConn = googleRes.rows[0];
    const googleAvatarUrl = gConn?.status === "connected" ? gConn.google_avatar_url : null;

    return ok({
      id: dev.id,
      email: dev.email,
      name: devRow?.name ?? dev.name,
      avatarUrl: devRow?.avatar_url || googleAvatarUrl || null,
      googleAvatarUrl,
      googleEmail: gConn?.status === "connected" ? gConn.google_email : null,
    });
  });
}
