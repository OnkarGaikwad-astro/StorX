import type { IncomingMessage, ServerResponse } from "node:http";
import { buildServer, BuiltServer } from "../src/server.js";

let cachedServerPromise: Promise<BuiltServer> | null = null;

async function getServer(): Promise<BuiltServer> {
  if (!cachedServerPromise) {
    cachedServerPromise = buildServer().then(async (srv) => {
      await srv.app.ready();
      return srv;
    });
  }
  return cachedServerPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const srv = await getServer();
  srv.app.server.emit("request", req, res);
}
