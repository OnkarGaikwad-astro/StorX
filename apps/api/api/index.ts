import type { IncomingMessage, ServerResponse } from "node:http";
import { buildServer, BuiltServer } from "../dist/server.js";

let cachedServerPromise: Promise<BuiltServer> | null = null;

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
