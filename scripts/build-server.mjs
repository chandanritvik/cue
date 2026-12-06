import { build } from "esbuild";
import { rm } from "node:fs/promises";

await rm("dist/server", { recursive: true, force: true });

await build({
  entryPoints: ["server/index.ts"],
  outfile: "dist/server/index.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: true,
  // Native module: resolved at runtime from node_modules.
  external: ["better-sqlite3"],
  logLevel: "info",
});
