import type { IncomingMessage, ServerResponse } from "node:http";
import Fastify, { FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import { ZodError } from "zod";
import { AppConfig, loadConfig } from "@storx/config";
import { DatabaseEngine } from "@storx/database-engine";
import { QueryEngine } from "@storx/query-engine";
import { fail, StorXError } from "@storx/shared";
import { StorageEngine } from "@storx/storage-engine";
import { createCoordinator, TransactionManager } from "@storx/transaction-manager";
import { AppContext, createSandboxDrive } from "./context.js";
import { createControlPlaneDb } from "./db/control-plane.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerDatabaseRoutes } from "./routes/database.js";
import { registerHealthRoutes } from "./routes/health.js";
import { registerIntegrationRoutes } from "./routes/integrations.js";
import { registerOpenApiRoutes } from "./routes/openapi.js";
import { registerProjectRoutes } from "./routes/projects.js";
import { registerStorageRoutes } from "./routes/storage.js";
import { registerWorkspaceRoutes } from "./routes/workspaces.js";

export interface BuiltServer {
  app: FastifyInstance;
  ctx: AppContext;
  close(): Promise<void>;
}

export async function buildServer(configOverrides?: Partial<AppConfig>): Promise<BuiltServer> {
  const baseConfig = loadConfig();
  const merged = { ...baseConfig, ...configOverrides };
  const config: AppConfig = {
    ...merged,
    googleOAuthConfigured: Boolean(merged.GOOGLE_CLIENT_ID && merged.GOOGLE_CLIENT_SECRET),
  };

  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers['x-api-key']",
          "*.password",
          "*.refresh_token",
          "*.access_token",
          "*.secret",
        ],
        remove: true,
      },
    },
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  await app.register(multipart, {
    limits: {
      fileSize: 50 * 1024 * 1024,
    },
  });

  await app.register(rateLimit, {
    max: 300,
    timeWindow: "1 minute",
  });

  const db = await createControlPlaneDb(config.DATABASE_URL);
  const coordinator = createCoordinator(config.REDIS_URL);
  const txManager = new TransactionManager(coordinator);
  const dbEngine = new DatabaseEngine(coordinator, txManager);
  const queryEngine = new QueryEngine(dbEngine);
  const storageEngine = new StorageEngine(coordinator);
  const sandboxDrive = createSandboxDrive(config);

  const ctx: AppContext = {
    config,
    db,
    coordinator,
    txManager,
    dbEngine,
    queryEngine,
    storageEngine,
    sandboxDrive,
  };

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof StorXError) {
      return reply.code(err.statusCode).send(fail(err.code, err.message, err.details));
    }
    if (err instanceof ZodError) {
      return reply.code(400).send(
        fail(
          "VALIDATION_ERROR",
          "Request validation failed",
          err.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
        )
      );
    }
    app.log.error(err);
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    return reply.code(status).send(
      fail("INTERNAL_ERROR", status >= 500 ? "Internal server error" : String(err))
    );
  });

  registerHealthRoutes(app, ctx);
  registerAuthRoutes(app, ctx);
  registerWorkspaceRoutes(app, ctx);
  registerIntegrationRoutes(app, ctx);
  registerProjectRoutes(app, ctx);
  registerDatabaseRoutes(app, ctx);
  registerStorageRoutes(app, ctx);
  registerOpenApiRoutes(app, config.API_BASE_URL);

  return {
    app,
    ctx,
    close: async () => {
      await app.close();
      await coordinator.close();
      await db.close();
    },
  };
}

let cachedVercelServer: Promise<BuiltServer> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "*";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,x-api-key");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    if (!cachedVercelServer) {
      cachedVercelServer = buildServer()
        .then(async (srv) => {
          await srv.app.ready();
          return srv;
        })
        .catch((err) => {
          cachedVercelServer = null;
          throw err;
        });
    }
    const srv = await cachedVercelServer;
    srv.app.server.emit("request", req, res);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to initialize StorX API";
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        data: null,
        error: { code: "STARTUP_ERROR", message },
      })
    );
  }
}
