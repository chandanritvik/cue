import { Hono } from "hono";
import { z } from "zod";
import {
  CLIENT_EVENT_TYPES,
  MAX_EVENT_PAYLOAD_BYTES,
  type PublicTest,
} from "../../shared/types.js";
import { all, first, getSetting, run, tx } from "../db.js";
import type { AppEnv } from "../app-env.js";
import { clientIp, parseBody, readJson } from "../lib/http.js";
import { newId, nowIso, randomToken, safeEqual, sha256 } from "../lib/ids.js";
import { serializeParticipant, serializeStepRun, publicStep } from "../lib/serialize.js";
import type { ParticipantRow, StepRow, StepRunRow, TestRow } from "../types.js";
import { parseSettings } from "../types.js";
import { parseUserAgent } from "../lib/ua.js";
import { limiters } from "../lib/rate-limit.js";
import { env } from "../env.js";
import {
  appendChunk,
  createRecordingFile,
  participantRecording,
  recordingStats,
  removeRecordingFile,
} from "../services/storage.js";
import { computeReport } from "../services/metrics.js";

const RESUME_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_CHUNK_BYTES = 25 * 1024 * 1024;

function findTestByToken(token: string): TestRow | undefined {
  return first<TestRow>("SELECT * FROM tests WHERE public_token = ?", token);
}

function stepBelongsToTest(stepId: string, testId: string): StepRow | undefined {
  return first<StepRow>("SELECT * FROM steps WHERE id = ? AND test_id = ?", stepId, testId);
}

function participantFromToken(
  c: { req: { header: (name: string) => string | undefined } },
  id: string,
) {
  const token = c.req.header("x-participant-token");
  if (!token) return null;
  const participant = first<ParticipantRow>("SELECT * FROM participants WHERE id = ?", id);
  if (!participant) return null;
  if (!safeEqual(participant.token_hash, sha256(token))) return null;
  return participant;
}

function touchParticipant(id: string): void {
  run("UPDATE participants SET last_seen_at = ? WHERE id = ?", nowIso(), id);
}

export const publicRoutes = new Hono<AppEnv>();

publicRoutes.get("/tests/:token", (c) => {
  const limited = limiters.publicRead.consume(clientIp(c));
  if (!limited.allowed) {
    return c.json({ error: { code: "rate_limited", message: "Too many requests." } }, 429);
  }

  const test = findTestByToken(c.req.param("token"));
  if (!test) {
    return c.json({ error: { code: "not_found", message: "This test link is not valid." } }, 404);
  }

  const user = c.get("user") as { id: string } | undefined;
  const preview = c.req.query("preview") === "1" && user?.id === test.owner_id;
  if (test.status !== "live" && !preview) {
    return c.json(
      { error: { code: "not_live", message: "This test is not accepting responses right now." } },
      404,
    );
  }

  const steps = all<StepRow>("SELECT * FROM steps WHERE test_id = ? ORDER BY position", test.id);
  const settings = parseSettings(test.settings);

  const payload: PublicTest & { preview: boolean; hasSteps: boolean } = {
    title: test.title,
    description: test.description,
    consentText: test.consent_text,
    status: test.status,
    settings,
    steps: steps.map(publicStep),
    workspaceName: getSetting("workspace_name") ?? "Cue",
    preview,
    hasSteps: steps.length > 0,
  };
  return c.json({ test: payload });
});

publicRoutes.post("/tests/:token/participants", async (c) => {
  const limited = limiters.participant.consume(clientIp(c));
  if (!limited.allowed) {
    return c.json(
      { error: { code: "rate_limited", message: "Too many attempts. Wait a minute." } },
      429,
    );
  }
  const test = findTestByToken(c.req.param("token"));
  if (!test) {
    return c.json(
      { error: { code: "not_live", message: "This test is not accepting responses." } },
      404,
    );
  }
  const settings = parseSettings(test.settings);
  const body = parseBody(
    z.object({
      consent: z.literal(true),
      recordingConsent: z.boolean(),
      clientToken: z.string().min(10).max(100).optional(),
      restart: z.boolean().optional(),
      preview: z.boolean().optional(),
    }),
    await readJson(c),
  );

  const user = c.get("user") as { id: string } | undefined;
  const isPreview = body.preview === true && user?.id === test.owner_id;
  if (test.status !== "live" && !isPreview) {
    return c.json(
      { error: { code: "not_live", message: "This test is not accepting responses." } },
      404,
    );
  }

  const allowRecording = !isPreview && body.recordingConsent;
  if (settings.requireRecording && !allowRecording && !isPreview) {
    return c.json(
      {
        error: {
          code: "recording_required",
          message: "This study requires screen and microphone recording to continue.",
        },
      },
      400,
    );
  }

  if (body.clientToken && !body.restart && !isPreview) {
    const existing = first<ParticipantRow>(
      "SELECT * FROM participants WHERE test_id = ? AND token_hash = ?",
      test.id,
      sha256(body.clientToken),
    );
    if (existing) {
      if (existing.status === "completed") {
        return c.json(
          { error: { code: "already_completed", message: "You already completed this test." } },
          409,
        );
      }
      const age = Date.now() - new Date(existing.last_seen_at).getTime();
      if (age < RESUME_WINDOW_MS) {
        touchParticipant(existing.id);
        const runs = all<StepRunRow>(
          "SELECT * FROM step_runs WHERE participant_id = ? ORDER BY created_at",
          existing.id,
        );
        return c.json({
          participant: serializeParticipant(existing),
          participantToken: body.clientToken,
          resumed: true,
          stepRuns: runs.map(serializeStepRun),
        });
      }
    }
  }

  const token = randomToken(32);
  const id = newId("par");
  const now = nowIso();
  const ua = settings.collectDeviceInfo ? parseUserAgent(c.req.header("user-agent")) : null;

  if (allowRecording && !settings.recordScreen && !settings.recordMic) {
    return c.json(
      { error: { code: "recording_disabled", message: "Recording is disabled for this test." } },
      400,
    );
  }

  run(
    `INSERT INTO participants
      (id, test_id, token_hash, status, consent_at, recording_consent, device, browser, os, is_preview, created_at, last_seen_at)
     VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    test.id,
    sha256(token),
    now,
    allowRecording ? 1 : 0,
    ua?.device ?? null,
    ua?.browser ?? null,
    ua?.os ?? null,
    isPreview ? 1 : 0,
    now,
    now,
  );

  const participant = first<ParticipantRow>("SELECT * FROM participants WHERE id = ?", id)!;
  return c.json(
    {
      participant: serializeParticipant(participant),
      participantToken: token,
      resumed: false,
      stepRuns: [],
    },
    201,
  );
});

publicRoutes.get("/participants/:id", (c) => {
  const participant = participantFromToken(c, c.req.param("id"));
  if (!participant) {
    return c.json({ error: { code: "not_found", message: "Session not found." } }, 404);
  }
  touchParticipant(participant.id);
  const runs = all<StepRunRow>(
    "SELECT * FROM step_runs WHERE participant_id = ? ORDER BY created_at",
    participant.id,
  );
  return c.json({
    participant: serializeParticipant(participant),
    stepRuns: runs.map(serializeStepRun),
  });
});

publicRoutes.post("/participants/:id/steps/:stepId/start", (c) => {
  const participant = participantFromToken(c, c.req.param("id"));
  if (!participant || participant.status !== "active") {
    return c.json({ error: { code: "not_found", message: "Session not found." } }, 404);
  }
  const stepId = c.req.param("stepId");
  const step = stepBelongsToTest(stepId, participant.test_id);
  if (!step) {
    return c.json({ error: { code: "not_found", message: "Task not found." } }, 404);
  }

  const now = nowIso();
  run(
    `INSERT INTO step_runs (id, participant_id, step_id, started_at, attempts, created_at)
     VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT(participant_id, step_id) DO UPDATE SET
       started_at = COALESCE(step_runs.started_at, excluded.started_at),
       attempts = step_runs.attempts + 1`,
    newId("run"),
    participant.id,
    stepId,
    now,
    now,
  );
  touchParticipant(participant.id);
  const runRow = first<StepRunRow>(
    "SELECT * FROM step_runs WHERE participant_id = ? AND step_id = ?",
    participant.id,
    stepId,
  );
  return c.json({ startedAt: runRow?.started_at ?? now });
});

publicRoutes.post("/participants/:id/steps/:stepId/finish", async (c) => {
  const participant = participantFromToken(c, c.req.param("id"));
  if (!participant) {
    return c.json({ error: { code: "not_found", message: "Session not found." } }, 404);
  }
  const stepId = c.req.param("stepId");
  const step = stepBelongsToTest(stepId, participant.test_id);
  if (!step) {
    return c.json({ error: { code: "not_found", message: "Task not found." } }, 404);
  }

  const body = parseBody(
    z.object({
      outcome: z.enum(["completed", "abandoned", "skipped"]),
      ease: z.number().int().min(1).max(7).nullable().optional(),
      answer: z.unknown().optional(),
      attempts: z.number().int().min(1).max(50).optional(),
    }),
    await readJson(c),
  );

  if (body.answer !== undefined) {
    const encoded = JSON.stringify(body.answer);
    if (encoded.length > 10_000) {
      return c.json(
        { error: { code: "answer_too_large", message: "That answer is too long." } },
        400,
      );
    }
  }

  const now = nowIso();
  const existing = first<StepRunRow>(
    "SELECT * FROM step_runs WHERE participant_id = ? AND step_id = ?",
    participant.id,
    stepId,
  );
  const startedAt = existing?.started_at ?? now;
  const durationMs = Math.max(0, Date.now() - new Date(startedAt).getTime());

  run(
    `INSERT INTO step_runs (id, participant_id, step_id, started_at, finished_at, duration_ms, outcome, ease, answer, attempts, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(participant_id, step_id) DO UPDATE SET
       finished_at = excluded.finished_at,
       duration_ms = excluded.duration_ms,
       outcome = excluded.outcome,
       ease = excluded.ease,
       answer = excluded.answer,
       attempts = excluded.attempts`,
    existing?.id ?? newId("run"),
    participant.id,
    stepId,
    startedAt,
    now,
    durationMs,
    body.outcome,
    body.ease ?? null,
    body.answer === undefined ? null : JSON.stringify(body.answer),
    body.attempts ?? 1,
    existing?.created_at ?? now,
  );
  touchParticipant(participant.id);
  return c.json({ durationMs, finishedAt: now });
});

publicRoutes.post("/participants/:id/events", async (c) => {
  const participant = participantFromToken(c, c.req.param("id"));
  if (!participant) {
    return c.json({ error: { code: "not_found", message: "Session not found." } }, 404);
  }
  if (participant.is_preview === 1) {
    return c.json(
      { error: { code: "preview", message: "Events are disabled in preview mode." } },
      403,
    );
  }
  if (participant.recording_consent !== 1) {
    return c.json(
      { error: { code: "no_consent", message: "Interaction capture was not consented." } },
      403,
    );
  }

  const body = parseBody(
    z.object({
      events: z
        .array(
          z.object({
            stepId: z.string().max(100).nullable().optional(),
            atMs: z
              .number()
              .int()
              .min(0)
              .max(24 * 60 * 60 * 1000),
            type: z.enum(CLIENT_EVENT_TYPES),
            data: z.record(z.string(), z.unknown()).nullable().optional(),
          }),
        )
        .max(120),
    }),
    await readJson(c),
  );

  const validStepIds = new Set(
    all<{ id: string }>("SELECT id FROM steps WHERE test_id = ?", participant.test_id).map(
      (row) => row.id,
    ),
  );

  const insert = tx(() => {
    let accepted = 0;
    for (const event of body.events) {
      let data: string | null = null;
      if (event.data) {
        const encoded = JSON.stringify(event.data);
        if (encoded.length > MAX_EVENT_PAYLOAD_BYTES) continue;
        data = encoded;
      }
      run(
        "INSERT INTO events (participant_id, step_id, at_ms, type, data) VALUES (?, ?, ?, ?, ?)",
        participant.id,
        event.stepId && validStepIds.has(event.stepId) ? event.stepId : null,
        event.atMs,
        event.type,
        data,
      );
      accepted += 1;
    }
    return accepted;
  });
  touchParticipant(participant.id);
  return c.json({ ok: true, accepted: insert });
});

publicRoutes.post("/participants/:id/recording/start", async (c) => {
  const participant = participantFromToken(c, c.req.param("id"));
  if (!participant) {
    return c.json({ error: { code: "not_found", message: "Session not found." } }, 404);
  }
  if (participant.is_preview === 1) {
    return c.json(
      { error: { code: "preview", message: "Recording is disabled in preview mode." } },
      403,
    );
  }
  if (participant.recording_consent !== 1) {
    return c.json({ error: { code: "no_consent", message: "Recording was not consented." } }, 403);
  }

  const body = parseBody(
    z.object({
      mime: z.string().trim().min(1).max(120),
      offsetMs: z
        .number()
        .int()
        .min(0)
        .max(24 * 60 * 60 * 1000)
        .optional(),
    }),
    await readJson(c),
  );

  const extension = body.mime.includes("mp4") ? "mp4" : "webm";
  const filename = `${participant.id}.${extension}`;
  const previous = participantRecording(participant.id);
  if (previous && previous.path !== filename) await removeRecordingFile(previous.path);

  await createRecordingFile(filename, body.mime);
  const now = nowIso();
  run(
    `INSERT INTO recordings
       (id, participant_id, path, mime, bytes, received_chunks, offset_ms, status, created_at)
     VALUES (?, ?, ?, ?, 0, 0, ?, 'uploading', ?)
     ON CONFLICT(participant_id) DO UPDATE SET
       path = excluded.path, mime = excluded.mime, bytes = 0, received_chunks = 0,
       duration_ms = NULL, offset_ms = excluded.offset_ms, status = 'uploading',
       transcript = NULL, created_at = excluded.created_at, completed_at = NULL`,
    newId("rec"),
    participant.id,
    filename,
    body.mime,
    body.offsetMs ?? 0,
    now,
  );
  run(
    "UPDATE participants SET recording_status = 'uploading', recording_bytes = 0, last_seen_at = ? WHERE id = ?",
    now,
    participant.id,
  );
  return c.json({ nextSeq: 0 });
});

publicRoutes.post("/participants/:id/recording/chunk", async (c) => {
  const participant = participantFromToken(c, c.req.param("id"));
  if (!participant) {
    return c.json({ error: { code: "not_found", message: "Session not found." } }, 404);
  }
  if (participant.is_preview === 1) {
    return c.json(
      { error: { code: "preview", message: "Recording is disabled in preview mode." } },
      403,
    );
  }
  const recording = participantRecording(participant.id);
  if (!recording || recording.status !== "uploading") {
    return c.json({ error: { code: "not_recording", message: "No recording in progress." } }, 409);
  }

  const seq = Number.parseInt(c.req.query("seq") ?? "-1", 10);
  if (!Number.isInteger(seq) || seq < 0) {
    return c.json({ error: { code: "invalid_seq", message: "Missing chunk sequence." } }, 400);
  }
  if (seq !== recording.received_chunks) {
    return c.json(
      {
        error: {
          code: "chunk_order",
          message: "Chunk arrived out of order.",
          details: { expected: recording.received_chunks },
        },
      },
      409,
    );
  }

  const declared = Number.parseInt(c.req.header("content-length") ?? "0", 10);
  if (declared > MAX_CHUNK_BYTES) {
    return c.json({ error: { code: "chunk_too_large", message: "Chunk is too large." } }, 413);
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await c.req.arrayBuffer();
  } catch {
    return c.json({ error: { code: "empty_chunk", message: "Chunk body is required." } }, 400);
  }
  if (buffer.byteLength === 0) {
    return c.json({ error: { code: "empty_chunk", message: "Chunk body is required." } }, 400);
  }
  if (buffer.byteLength > MAX_CHUNK_BYTES) {
    return c.json({ error: { code: "chunk_too_large", message: "Chunk is too large." } }, 413);
  }

  let bytes: number;
  try {
    bytes = await appendChunk(recording.path, new Uint8Array(buffer));
  } catch (error) {
    if (error instanceof Error && error.message === "RECORDING_TOO_LARGE") {
      return c.json(
        {
          error: {
            code: "recording_too_large",
            message: `Recordings are limited to ${env.maxRecordingMb} MB.`,
          },
        },
        413,
      );
    }
    throw error;
  }

  run(
    "UPDATE recordings SET received_chunks = received_chunks + 1, bytes = ? WHERE id = ?",
    bytes,
    recording.id,
  );
  run(
    "UPDATE participants SET recording_bytes = ?, last_seen_at = ? WHERE id = ?",
    bytes,
    nowIso(),
    participant.id,
  );
  return c.json({ received: seq + 1, bytes });
});

publicRoutes.post("/participants/:id/recording/finish", async (c) => {
  const participant = participantFromToken(c, c.req.param("id"));
  if (!participant) {
    return c.json({ error: { code: "not_found", message: "Session not found." } }, 404);
  }
  if (participant.is_preview === 1) {
    return c.json(
      { error: { code: "preview", message: "Recording is disabled in preview mode." } },
      403,
    );
  }
  const recording = participantRecording(participant.id);
  if (!recording) {
    return c.json({ error: { code: "not_recording", message: "No recording found." } }, 409);
  }

  const body = parseBody(
    z.object({
      durationMs: z
        .number()
        .int()
        .min(0)
        .max(24 * 60 * 60 * 1000)
        .optional(),
    }),
    await readJson(c),
  );

  const stats = recordingStats(recording.path);
  if (!stats.exists || stats.size === 0) {
    run("DELETE FROM recordings WHERE id = ?", recording.id);
    run(
      "UPDATE participants SET recording_status = 'failed', recording_bytes = 0 WHERE id = ?",
      participant.id,
    );
    return c.json({ ok: false, bytes: 0, message: "No video data was received." });
  }

  const now = nowIso();
  run(
    `UPDATE recordings SET status = 'ready', bytes = ?, duration_ms = ?, completed_at = ? WHERE id = ?`,
    stats.size,
    body.durationMs ?? null,
    now,
    recording.id,
  );
  run(
    "UPDATE participants SET recording_status = 'ready', recording_bytes = ?, last_seen_at = ? WHERE id = ?",
    stats.size,
    now,
    participant.id,
  );
  return c.json({ ok: true, bytes: stats.size });
});

publicRoutes.post("/participants/:id/recording/abort", async (c) => {
  const participant = participantFromToken(c, c.req.param("id"));
  if (!participant) {
    return c.json({ error: { code: "not_found", message: "Session not found." } }, 404);
  }
  const recording = participantRecording(participant.id);
  if (recording) {
    await removeRecordingFile(recording.path);
    run("DELETE FROM recordings WHERE id = ?", recording.id);
  }
  run(
    "UPDATE participants SET recording_status = 'none', recording_bytes = 0 WHERE id = ?",
    participant.id,
  );
  return c.json({ ok: true });
});

publicRoutes.post("/participants/:id/complete", async (c) => {
  const participant = participantFromToken(c, c.req.param("id"));
  if (!participant) {
    return c.json({ error: { code: "not_found", message: "Session not found." } }, 404);
  }
  const body = parseBody(
    z.object({ abandoned: z.boolean().optional() }).default({}),
    await readJson(c),
  );

  const now = nowIso();
  const durationMs = Math.min(
    Math.max(0, Date.now() - new Date(participant.created_at).getTime()),
    12 * 60 * 60 * 1000,
  );
  run(
    "UPDATE participants SET status = ?, completed_at = ?, duration_ms = ?, last_seen_at = ? WHERE id = ?",
    body.abandoned ? "abandoned" : "completed",
    now,
    durationMs,
    now,
    participant.id,
  );
  return c.json({ ok: true, completedAt: now, durationMs });
});

publicRoutes.get("/reports/:token", (c) => {
  const test = first<TestRow>("SELECT * FROM tests WHERE report_token = ?", c.req.param("token"));
  if (!test) {
    return c.json({ error: { code: "not_found", message: "This report link is not valid." } }, 404);
  }
  return c.json({
    test: { title: test.title, description: test.description, createdAt: test.created_at },
    report: computeReport(test.id),
  });
});
