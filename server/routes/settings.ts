import { Hono } from "hono";
import { z } from "zod";
import { first, getSetting, run, setSetting } from "../db.js";
import type { AppEnv } from "../app-env.js";
import type { AuthUser } from "../middleware/auth.js";
import { requireUser } from "../middleware/auth.js";
import { clientIp, parseBody, readJson } from "../lib/http.js";
import { limiters } from "../lib/rate-limit.js";
import { env } from "../env.js";
import { getAiConfig, getTranscriptConfig, testAiConnection } from "../services/ai.js";
import type { AppSettingsView } from "../../shared/types.js";

const urlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value === "" || /^https?:\/\/.+/i.test(value), "Use an http(s) URL.");

const aiSchema = z.object({
  baseUrl: urlSchema.optional(),
  model: z.string().trim().max(200).optional(),
  temperature: z.number().min(0).max(2).optional(),
  apiKey: z.string().max(500).nullable().optional(),
});

const transcriptSchema = z.object({
  baseUrl: urlSchema.optional(),
  model: z.string().trim().max(200).optional(),
  apiKey: z.string().max(500).nullable().optional(),
});

function viewSettings(): AppSettingsView {
  return {
    workspaceName: getSetting("workspace_name") ?? "Cue",
    retentionDays:
      Number.parseInt(getSetting("retention_days") ?? String(env.retentionDays), 10) || 0,
    signupEnabled: env.signupEnabled,
    version: env.version,
    ai: {
      baseUrl: getSetting("ai_base_url") ?? "",
      model: getSetting("ai_model") ?? "",
      temperature: Number.parseFloat(getSetting("ai_temperature") ?? "0.2") || 0.2,
      hasApiKey: Boolean(getSetting("ai_api_key")),
      transcriptBaseUrl: getSetting("transcript_base_url") ?? "",
      transcriptModel: getSetting("transcript_model") ?? "",
      hasTranscriptApiKey: Boolean(getSetting("transcript_api_key")),
    },
  };
}

function setSecret(key: string, value: string | null | undefined): void {
  if (value === undefined) return;
  if (value === null || value === "") {
    run("DELETE FROM settings WHERE key = ?", key);
  } else {
    setSetting(key, value);
  }
}

export const settingsRoutes = new Hono<AppEnv>();

settingsRoutes.use("*", requireUser);

settingsRoutes.get("/", (c) => {
  return c.json({ settings: viewSettings() });
});

settingsRoutes.patch("/", async (c) => {
  const body = parseBody(
    z.object({
      workspaceName: z.string().trim().min(1).max(60).optional(),
      retentionDays: z.number().int().min(0).max(3650).optional(),
      ai: aiSchema.optional(),
      transcript: transcriptSchema.optional(),
    }),
    await readJson(c),
  );

  if (body.workspaceName !== undefined) setSetting("workspace_name", body.workspaceName);
  if (body.retentionDays !== undefined) setSetting("retention_days", String(body.retentionDays));

  if (body.ai) {
    if (body.ai.baseUrl !== undefined) setSetting("ai_base_url", body.ai.baseUrl);
    if (body.ai.model !== undefined) setSetting("ai_model", body.ai.model);
    if (body.ai.temperature !== undefined)
      setSetting("ai_temperature", String(body.ai.temperature));
    setSecret("ai_api_key", body.ai.apiKey);
  }
  if (body.transcript) {
    if (body.transcript.baseUrl !== undefined)
      setSetting("transcript_base_url", body.transcript.baseUrl);
    if (body.transcript.model !== undefined) setSetting("transcript_model", body.transcript.model);
    setSecret("transcript_api_key", body.transcript.apiKey);
  }

  return c.json({ settings: viewSettings() });
});

settingsRoutes.post("/ai/test", async (c) => {
  const user = c.get("user") as AuthUser;
  if (!limiters.ai.consume(`aicheck:${user.id}:${clientIp(c)}`).allowed) {
    return c.json({ error: { code: "rate_limited", message: "Slow down a little." } }, 429);
  }
  const config = getAiConfig();
  if (!config) {
    return c.json(
      { error: { code: "not_configured", message: "Add an endpoint URL and model first." } },
      400,
    );
  }
  try {
    const result = await testAiConnection(config);
    return c.json({ ok: true, ...result });
  } catch (error) {
    return c.json(
      {
        error: {
          code: "ai_unreachable",
          message: error instanceof Error ? error.message : "Could not reach the AI endpoint.",
        },
      },
      502,
    );
  }
});

/** Public, non-sensitive configuration used by the landing page and setup flow. */
export const publicConfigRoutes = new Hono<AppEnv>();

publicConfigRoutes.get("/", (c) => {
  const userCount = first<{ count: number }>("SELECT COUNT(*) AS count FROM users")?.count ?? 0;
  return c.json({
    workspaceName: getSetting("workspace_name") ?? "Cue",
    signupEnabled: env.signupEnabled,
    needsSetup: userCount === 0,
    version: env.version,
    aiConfigured: getAiConfig() !== null,
    transcriptConfigured: getTranscriptConfig() !== null,
    maxRecordingMb: env.maxRecordingMb,
  });
});
