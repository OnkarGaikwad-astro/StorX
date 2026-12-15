import type { IncomingMessage, ServerResponse } from "node:http";
import { buildServer, BuiltServer } from "../dist/server.js";

let cachedServerPromise: Promise<BuiltServer> | null = null;

function setCorsHeaders(req: IncomingMessage, res: ServerResponse) {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "*";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,x-api-key");
}

async function getServer(): Promise<BuiltServer> {
  if (!cachedServerPromise) {
    cachedServerPromise = buildServer()
      .then(async (srv) => {
        await srv.app.ready();
        return srv;
      })
      .catch((err) => {
        cachedServerPromise = null;
        throw err;
      });
  }
  return cachedServerPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setCorsHeaders(req, res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const srv = await getServer();
    srv.app.server.emit("request", req, res);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to initialize StorX API";
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        data: null,
        error: {
          code: "STARTUP_ERROR",
          message,
        },
      })
    );
  }
}
