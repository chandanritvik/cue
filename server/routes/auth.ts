import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { z } from "zod";
import { first, run } from "../db.js";
import type { UserRow } from "../types.js";
import type { AppEnv } from "../app-env.js";
import type { AuthUser } from "../middleware/auth.js";
import {
  createSession,
  destroySession,
  requireUser,
  SESSION_COOKIE,
  toAuthUser,
} from "../middleware/auth.js";
import { newId, nowIso, sha256 } from "../lib/ids.js";
import { hashPassword, passwordProblems, verifyPassword } from "../lib/password.js";
import { clientIp, parseBody, readJson } from "../lib/http.js";
import { limiters } from "../lib/rate-limit.js";
import { env } from "../env.js";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(320)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address.");

const signupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: emailSchema,
  password: z.string().min(1).max(300),
});

function countUsers(): number {
  return first<{ count: number }>("SELECT COUNT(*) AS count FROM users")?.count ?? 0;
}

export const authRoutes = new Hono<AppEnv>();

authRoutes.get("/status", (c) => {
  return c.json({
    needsSetup: countUsers() === 0,
    signupEnabled: env.signupEnabled,
    user: c.get("user") ?? null,
    version: env.version,
  });
});

authRoutes.post("/setup", async (c) => {
  if (countUsers() > 0) {
    return c.json({ error: { code: "setup_complete", message: "Cue is already set up." } }, 403);
  }
  if (!limiters.setup.consume(clientIp(c)).allowed) {
    return c.json({ error: { code: "rate_limited", message: "Too many attempts." } }, 429);
  }

  const body = parseBody(signupSchema, await readJson(c));
  const problem = passwordProblems(body.password);
  if (problem) return c.json({ error: { code: "weak_password", message: problem } }, 400);

  const id = newId("usr");
  run(
    "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'admin', ?)",
    id,
    body.email,
    body.name,
    await hashPassword(body.password),
    nowIso(),
  );
  const row = first<UserRow>("SELECT * FROM users WHERE id = ?", id)!;
  createSession(c, id, c.req.header("user-agent") ?? null);
  return c.json({ user: toAuthUser(row) }, 201);
});

authRoutes.post("/register", async (c) => {
  if (!env.signupEnabled) {
    return c.json({ error: { code: "signup_disabled", message: "Registration is closed." } }, 403);
  }
  if (countUsers() === 0) {
    return c.json(
      {
        error: { code: "setup_required", message: "Create the first administrator account first." },
      },
      400,
    );
  }
  if (!limiters.setup.consume(`register:${clientIp(c)}`).allowed) {
    return c.json({ error: { code: "rate_limited", message: "Too many attempts." } }, 429);
  }

  const body = parseBody(signupSchema, await readJson(c));
  const problem = passwordProblems(body.password);
  if (problem) return c.json({ error: { code: "weak_password", message: problem } }, 400);
  if (first<{ id: string }>("SELECT id FROM users WHERE email = ?", body.email)) {
    return c.json(
      { error: { code: "email_taken", message: "That email is already in use." } },
      409,
    );
  }

  const id = newId("usr");
  run(
    "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'member', ?)",
    id,
    body.email,
    body.name,
    await hashPassword(body.password),
    nowIso(),
  );
  const row = first<UserRow>("SELECT * FROM users WHERE id = ?", id)!;
  createSession(c, id, c.req.header("user-agent") ?? null);
  return c.json({ user: toAuthUser(row) }, 201);
});

authRoutes.post("/login", async (c) => {
  const body = parseBody(
    z.object({ email: emailSchema, password: z.string().min(1).max(300) }),
    await readJson(c),
  );
  if (!limiters.login.consume(`${clientIp(c)}:${body.email}`).allowed) {
    return c.json(
      { error: { code: "rate_limited", message: "Too many attempts. Try again in a minute." } },
      429,
    );
  }

  const row = first<UserRow>("SELECT * FROM users WHERE email = ?", body.email);
  const valid = row ? await verifyPassword(body.password, row.password_hash) : false;
  if (!row || !valid) {
    return c.json(
      { error: { code: "invalid_credentials", message: "Email or password is incorrect." } },
      401,
    );
  }
  run("UPDATE users SET last_login_at = ? WHERE id = ?", nowIso(), row.id);
  createSession(c, row.id, c.req.header("user-agent") ?? null);
  return c.json({ user: toAuthUser(row) });
});

authRoutes.post("/logout", (c) => {
  destroySession(c);
  return c.json({ ok: true });
});

authRoutes.get("/me", requireUser, (c) => {
  return c.json({ user: c.get("user") });
});

authRoutes.patch("/profile", requireUser, async (c) => {
  const user = c.get("user") as AuthUser;
  const body = parseBody(
    z.object({
      name: z.string().trim().min(1).max(80).optional(),
      email: emailSchema.optional(),
    }),
    await readJson(c),
  );

  if (body.email && body.email !== user.email) {
    const existing = first<{ id: string }>("SELECT id FROM users WHERE email = ?", body.email);
    if (existing) {
      return c.json(
        { error: { code: "email_taken", message: "That email is already in use." } },
        409,
      );
    }
  }

  run(
    "UPDATE users SET name = COALESCE(?, name), email = COALESCE(?, email) WHERE id = ?",
    body.name ?? null,
    body.email ?? null,
    user.id,
  );
  const row = first<UserRow>("SELECT * FROM users WHERE id = ?", user.id)!;
  return c.json({ user: toAuthUser(row) });
});

authRoutes.post("/password", requireUser, async (c) => {
  const user = c.get("user") as AuthUser;
  const body = parseBody(
    z.object({
      currentPassword: z.string().min(1).max(300),
      newPassword: z.string().min(1).max(300),
    }),
    await readJson(c),
  );
  const row = first<UserRow>("SELECT * FROM users WHERE id = ?", user.id);
  if (!row || !(await verifyPassword(body.currentPassword, row.password_hash))) {
    return c.json(
      { error: { code: "invalid_password", message: "Current password is incorrect." } },
      400,
    );
  }
  const problem = passwordProblems(body.newPassword);
  if (problem) return c.json({ error: { code: "weak_password", message: problem } }, 400);

  const token = getCookie(c, SESSION_COOKIE);
  run(
    "UPDATE users SET password_hash = ? WHERE id = ?",
    await hashPassword(body.newPassword),
    user.id,
  );
  run(
    "DELETE FROM auth_sessions WHERE user_id = ? AND id != ?",
    user.id,
    token ? sha256(token) : "",
  );
  return c.json({ ok: true });
});

/** Sign out every other browser session for this account. */
authRoutes.post("/sessions/revoke", requireUser, (c) => {
  const user = c.get("user") as AuthUser;
  const token = getCookie(c, SESSION_COOKIE);
  run(
    "DELETE FROM auth_sessions WHERE user_id = ? AND id != ?",
    user.id,
    token ? sha256(token) : "",
  );
  return c.json({ ok: true });
});

export { countUsers };
