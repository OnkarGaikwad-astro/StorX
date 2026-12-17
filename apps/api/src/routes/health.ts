import { FastifyInstance } from "fastify";
import { ok } from "@storx/shared";
import { AppContext } from "../context.js";

export function registerHealthRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get("/", async () => {
    return ok({
      service: "storx-api",
      status: "running",
      health: "/health",
      readiness: "/health/ready",
      openapi: "/api/v1/openapi.json",
    });
  });

  app.get("/health", async () => {
    return ok({
      status: "healthy",
      service: "storx-api",
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/health/ready", async (_request, reply) => {
    let dbOk = false;
    let cacheOk = false;
    try {
      dbOk = await ctx.db.ping();
    } catch {
      dbOk = false;
    }
    try {
      cacheOk = await ctx.coordinator.ping();
    } catch {
      cacheOk = false;
    }

    const ready = dbOk && cacheOk;
    if (!ready) {
      reply.code(503);
    }

    return ok({
      ready,
      checks: {
        controlPlaneDb: dbOk ? "ok" : "error",
        coordinator: cacheOk ? "ok" : "error",
        googleOAuthConfigured: ctx.config.googleOAuthConfigured,
      },
      cache: ctx.coordinator.getMetrics(),
      timestamp: new Date().toISOString(),
    });
  });
}
