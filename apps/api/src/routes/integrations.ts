import { FastifyInstance } from "fastify";
import { ok, StorXError } from "@storx/shared";
import { AppContext } from "../context.js";
import { requireDeveloper } from "../middleware/auth.js";
import { GoogleDriveConnectionService } from "../services/google-drive-connection.service.js";

export function registerIntegrationRoutes(app: FastifyInstance, ctx: AppContext): void {
  const service = new GoogleDriveConnectionService(ctx);

  app.get("/api/v1/integrations/google/status", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    return ok(await service.getStatus(dev.id));
  });

  app.get("/api/v1/integrations/google/connect", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const query = request.query as { operation?: string };
    const operation = query.operation === "reconnect" ? "reconnect" : "connect";
    const { authUrl } = await service.startConnection(dev.id, operation);
    return ok({ authUrl });
  });

  app.get("/api/v1/integrations/google/callback", async (request, reply) => {
    const query = request.query as { code?: string; state?: string; error?: string };
    if (query.error) {
      return reply.redirect(
        `${ctx.config.DASHBOARD_URL}/integrations?error=${encodeURIComponent(query.error)}`
      );
    }
    if (!query.code || !query.state) {
      throw new StorXError("VALIDATION_ERROR", "Missing OAuth code or state", 400);
    }

    try {
      await service.completeCallback(query.code, query.state);
      return reply.redirect(`${ctx.config.DASHBOARD_URL}/integrations?connected=true`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "OAuth connection failed";
      return reply.redirect(
        `${ctx.config.DASHBOARD_URL}/integrations?error=${encodeURIComponent(msg)}`
      );
    }
  });

  app.post("/api/v1/integrations/google/verify", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    return ok(await service.verifyConnection(dev.id));
  });

  app.delete("/api/v1/integrations/google/disconnect", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    return ok(await service.disconnect(dev.id));
  });
}
