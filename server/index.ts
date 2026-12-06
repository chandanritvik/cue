import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { db, first, getSetting } from "./db.js";
import { env } from "./env.js";
import { startRetentionJob } from "./services/retention.js";

async function main(): Promise<void> {
  const app = createApp();
  const server = serve({ fetch: app.fetch, port: env.port, hostname: env.host }, (info) => {
    const userCount = first<{ count: number }>("SELECT COUNT(*) AS count FROM users")?.count ?? 0;
    const workspace = getSetting("workspace_name") ?? "Cue";
    console.log(`\n  ${workspace} is running at ${env.baseUrl}`);
    console.log(`  Local:   http://localhost:${info.port}`);
    console.log(`  Data:    ${env.dataDir}`);
    console.log(
      userCount === 0
        ? "  Setup:   open the URL above to create the first admin account\n"
        : "  Setup:   complete. Sign in to manage studies\n",
    );
  });

  startRetentionJob();

  const shutdown = (signal: string) => {
    console.log(`\n[cue] ${signal} received, shutting down…`);
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("[cue] failed to start", error);
  process.exit(1);
});
