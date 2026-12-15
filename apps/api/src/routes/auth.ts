import crypto from "node:crypto";
import { FastifyInstance } from "fastify";
import { hashPassword, signDeveloperJwt, verifyPassword } from "@storx/auth-engine";
import { ok, StorXError } from "@storx/shared";
import { loginSchema, registerSchema } from "@storx/validators";
import { AppContext } from "../context.js";
import { requireDeveloper } from "../middleware/auth.js";

export function registerAuthRoutes(app: FastifyInstance, ctx: AppContext): void {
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
    const [wsRes, googleRes] = await Promise.all([
      ctx.db.query<{ id: string; name: string; created_at: string }>(
        `SELECT id, name, created_at FROM workspaces WHERE owner_id = $1 ORDER BY created_at ASC`,
        [dev.id]
      ),
      ctx.db.query<{
        google_email: string;
        google_name: string | null;
        google_avatar_url: string | null;
        status: string;
      }>(
        `SELECT google_email, google_name, google_avatar_url, status
         FROM google_connections WHERE developer_id = $1`,
        [dev.id]
      ),
    ]);
    const gConn = googleRes.rows[0];
    return ok({
      developer: {
        id: dev.id,
        email: dev.email,
        name: dev.name,
        avatarUrl: gConn?.status === "connected" ? gConn.google_avatar_url : null,
        googleEmail: gConn?.status === "connected" ? gConn.google_email : null,
      },
      workspaces: wsRes.rows,
    });
  });
}
