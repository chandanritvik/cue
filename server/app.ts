import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { serveStatic } from "@hono/node-server/serve-static";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppEnv } from "./app-env.js";
import { loadUser } from "./middleware/auth.js";
import { authRoutes } from "./routes/auth.js";
import { testRoutes } from "./routes/tests.js";
import { sessionRoutes } from "./routes/sessions.js";
import { settingsRoutes, publicConfigRoutes } from "./routes/settings.js";
import { publicRoutes } from "./routes/public.js";
import { env } from "./env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const webCandidates = [path.resolve(here, "../web"), path.resolve(process.cwd(), "dist/web")];
const webRoot =
  webCandidates.find((dir) => existsSync(path.join(dir, "index.html"))) ?? webCandidates[0]!;
const indexHtmlPath = path.join(webRoot, "index.html");

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    await next();
    c.header("x-content-type-options", "nosniff");
    c.header("x-frame-options", "DENY");
    c.header("referrer-policy", "strict-origin-when-cross-origin");
    c.header(
      "permissions-policy",
      "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=()",
    );
    if (!c.req.path.startsWith("/api/") && !c.req.path.startsWith("/assets/")) {
      c.header("cache-control", "no-cache");
    }
    c.header(
      "content-security-policy",
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "media-src 'self' blob:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
      ].join("; "),
    );
  });

  app.use("*", loadUser);

  // Participant and report links are capability URLs: keep them out of indexes.
  app.use("*", async (c, next) => {
    await next();
    if (c.req.path.startsWith("/t/") || c.req.path.startsWith("/r/")) {
      c.header("x-robots-tag", "noindex, nofollow, noarchive");
    }
  });

  // Lightweight CSRF protection: browsers always send Origin on cross-site
  // state changes, so reject mismatches. SameSite=Lax cookies add a second layer.
  app.use("/api/*", async (c, next) => {
    const method = c.req.method.toUpperCase();
    if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
      const origin = c.req.header("origin");
      if (origin && origin !== "null") {
        const host = c.req.header("x-forwarded-host") ?? c.req.header("host") ?? "";
        const proto =
          c.req.header("x-forwarded-proto") ?? new URL(c.req.url).protocol.replace(":", "");
        const expected = new Set([`${proto}://${host}`, env.baseUrl]);
        if (!expected.has(origin)) {
          return c.json(
            { error: { code: "bad_origin", message: "Cross-origin request blocked." } },
            403,
          );
        }
      }
    }
    await next();
  });

  app.get("/api/health", (c) =>
    c.json({ ok: true, version: env.version, uptime: Math.round(process.uptime()) }),
  );

  app.route("/api/auth", authRoutes);
  app.route("/api/tests", testRoutes);
  app.route("/api", sessionRoutes);
  app.route("/api/settings", settingsRoutes);
  app.route("/api/public", publicRoutes);
  app.route("/api/config", publicConfigRoutes);

  if (existsSync(indexHtmlPath)) {
    app.use("/assets/*", serveStatic({ root: webRoot }));
    app.use("/*", serveStatic({ root: webRoot }));
  }

  app.notFound((c) => {
    if (c.req.path.startsWith("/api/")) {
      return c.json({ error: { code: "not_found", message: "Endpoint not found." } }, 404);
    }
    if (c.req.method !== "GET" && c.req.method !== "HEAD") {
      return c.json({ error: { code: "not_found", message: "Not found." } }, 404);
    }
    if (!existsSync(indexHtmlPath)) {
      return c.text(
        "The Cue web client has not been built. Run `npm run build` or use `npm run dev`.",
        503,
      );
    }
    return c.html(readFileSync(indexHtmlPath, "utf8"));
  });

  app.onError((error, c) => {
    if (error instanceof HTTPException) {
      const details = error.cause;
      return c.json(
        {
          error: {
            code:
              error.status === 401
                ? "unauthorized"
                : error.status === 400
                  ? "invalid_request"
                  : "request_failed",
            message: error.message,
            ...(details ? { details } : {}),
          },
        },
        error.status,
      );
    }
    console.error("[cue] unhandled error", error);
    return c.json(
      { error: { code: "server_error", message: "Something went wrong on the server." } },
      500,
    );
  });

  return app;
}
