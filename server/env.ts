import { mkdirSync } from "node:fs";
import path from "node:path";

// Load .env for `npm run dev` and bare `node` runs. Containers normally use
// real environment variables; existing values always win.
try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: defaults apply.
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function int(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const dataDir = path.resolve(process.env.DATA_DIR ?? "./data");
export const recordingDir = path.join(dataDir, "recordings");

mkdirSync(dataDir, { recursive: true });
mkdirSync(recordingDir, { recursive: true });

export const env = {
  isProduction: process.env.NODE_ENV === "production",
  port: int(process.env.PORT, 8080),
  host: process.env.HOST ?? "0.0.0.0",
  dataDir,
  dbPath: path.join(dataDir, "cue.db"),
  recordingDir,
  baseUrl: (process.env.BASE_URL ?? `http://localhost:${process.env.PORT ?? 8080}`).replace(
    /\/+$/,
    "",
  ),
  signupEnabled: bool(process.env.SIGNUP_ENABLED, true),
  maxRecordingMb: int(process.env.MAX_RECORDING_MB, 512),
  retentionDays: Math.max(0, int(process.env.RETENTION_DAYS, 0)),
  cookieSecure: bool(
    process.env.COOKIE_SECURE,
    (process.env.BASE_URL ?? "").startsWith("https://"),
  ),
  version: "0.1.0",
} as const;

export const maxRecordingBytes = env.maxRecordingMb * 1024 * 1024;
