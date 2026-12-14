import crypto from "node:crypto";
import { FastifyInstance } from "fastify";
import { ok } from "@storx/shared";
import { createWorkspaceSchema } from "@storx/validators";
import { AppContext } from "../context.js";
import { requireDeveloper } from "../middleware/auth.js";

export function registerWorkspaceRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get("/api/v1/workspaces", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const res = await ctx.db.query<{ id: string; name: string; created_at: string }>(
      `SELECT id, name, created_at FROM workspaces WHERE owner_id = $1 ORDER BY created_at ASC`,
      [dev.id]
    );
    return ok(res.rows);
  });

  app.post("/api/v1/workspaces", async (request, reply) => {
    const dev = await requireDeveloper(ctx, request);
    const body = createWorkspaceSchema.parse(request.body);
    const id = crypto.randomUUID();
    await ctx.db.query(
      `INSERT INTO workspaces (id, owner_id, name) VALUES ($1, $2, $3)`,
      [id, dev.id, body.name.trim()]
    );
    reply.code(201);
    return ok({ id, name: body.name.trim(), ownerId: dev.id });
  });
}
