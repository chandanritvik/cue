import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { MiddlewareHandler } from "hono";
import { createMiddleware } from "hono/factory";
import { first, run } from "../db.js";
import type { UserRow } from "../types.js";
import { addDays, nowIso, randomToken, sha256 } from "../lib/ids.js";
import { env } from "../env.js";
import { notFound, unauthorized } from "../lib/http.js";

export const SESSION_COOKIE = "cue_session";
const SESSION_DAYS = 30;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRow["role"];
  createdAt: string;
}

export function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: row.created_at,
  };
}

export function createSession(c: Context, userId: string, userAgent: string | null): void {
  const token = randomToken(32);
  const now = new Date();
  run(
    "INSERT INTO auth_sessions (id, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)",
    sha256(token),
    userId,
    now.toISOString(),
    addDays(now, SESSION_DAYS).toISOString(),
    userAgent,
  );
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    secure: env.cookieSecure,
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export function destroySession(c: Context): void {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) run("DELETE FROM auth_sessions WHERE id = ?", sha256(token));
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: env.cookieSecure });
}

export const loadUser: MiddlewareHandler = createMiddleware(async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const row = first<UserRow>(
      `SELECT u.* FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > ?`,
      sha256(token),
      nowIso(),
    );
    if (row) c.set("user", toAuthUser(row));
  }
  await next();
});

export const requireUser: MiddlewareHandler = createMiddleware(async (c, next) => {
  if (!c.get("user")) unauthorized();
  await next();
});

/** Throws 404 unless the signed-in user owns the test. */
export function requireOwnedTest(c: Context, testId: string): { id: string; owner_id: string } {
  const user = c.get("user") as AuthUser | undefined;
  if (!user) unauthorized();
  const row = first<{ id: string; owner_id: string }>(
    "SELECT id, owner_id FROM tests WHERE id = ? AND owner_id = ?",
    testId,
    user.id,
  );
  if (!row) notFound("Test not found.");
  return row;
}

export function cleanupSessions(): void {
  run("DELETE FROM auth_sessions WHERE expires_at < ?", nowIso());
}

// Keep the auth table tidy without an external scheduler.
setInterval(cleanupSessions, 6 * 60 * 60 * 1000).unref();
