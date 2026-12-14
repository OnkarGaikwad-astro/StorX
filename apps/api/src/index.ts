import { buildServer } from "./server.js";

async function main() {
  const server = await buildServer();
  const port = server.ctx.config.API_PORT;

  try {
    await server.app.listen({ port, host: "0.0.0.0" });
    server.app.log.info(`StorX API listening on http://localhost:${port}`);
  } catch (err) {
    server.app.log.error(err);
    process.exit(1);
  }

  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
