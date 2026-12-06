import { Hono } from "hono";
import { Readable } from "node:stream";
import { z } from "zod";
import { all, first, run } from "../db.js";
import type { AppEnv } from "../app-env.js";
import type { AuthUser } from "../middleware/auth.js";
import { requireOwnedTest, requireUser } from "../middleware/auth.js";
import { notFound, parseBody, readJson } from "../lib/http.js";
import { clientIp } from "../lib/http.js";
import { newId, nowIso } from "../lib/ids.js";
import {
  serializeEvent,
  serializeNote,
  serializeParticipant,
  serializeStep,
  serializeStepRun,
} from "../lib/serialize.js";
import type {
  EventRow,
  NoteRow,
  ParticipantRow,
  ReportRow,
  StepRow,
  StepRunRow,
  TestRow,
} from "../types.js";
import { computeReport } from "../services/metrics.js";
import {
  openRecordingRange,
  participantRecording,
  removeRecordingFile,
} from "../services/storage.js";
import {
  generateAiReport,
  getAiConfig,
  getTranscriptConfig,
  transcribeRecording,
} from "../services/ai.js";
import { limiters } from "../lib/rate-limit.js";
import { env } from "../env.js";
import type { AiReportSection } from "../../shared/types.js";

interface SessionListRow extends ParticipantRow {
  tasks_completed: number;
  task_total: number;
  ease_avg: number | null;
  friction_count: number;
}

function ownedParticipant(c: Parameters<typeof requireOwnedTest>[0], participantId: string) {
  const user = c.get("user") as AuthUser;
  return first<
    ParticipantRow & { test_title: string; test_public_token: string; test_settings: string }
  >(
    `SELECT p.*, t.title AS test_title, t.public_token AS test_public_token, t.settings AS test_settings
     FROM participants p JOIN tests t ON t.id = p.test_id
     WHERE p.id = ? AND t.owner_id = ?`,
    participantId,
    user.id,
  );
}

function csvValue(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function csv(rows: unknown[][]): string {
  return rows.map((row) => row.map(csvValue).join(",")).join("\n") + "\n";
}

export const sessionRoutes = new Hono<AppEnv>();

sessionRoutes.get("/tests/:id/sessions", requireUser, (c) => {
  const testId = c.req.param("id");
  requireOwnedTest(c, testId);

  const limit = Math.min(Math.max(Number.parseInt(c.req.query("limit") ?? "50", 10) || 50, 1), 100);
  const offset = Math.max(Number.parseInt(c.req.query("offset") ?? "0", 10) || 0, 0);
  const status = c.req.query("status");
  const statusFilter = status === "completed" || status === "active" ? status : null;

  const where = `${statusFilter ? "AND p.status = ?" : ""} AND p.is_preview = 0`;
  const params: unknown[] = [testId, ...(statusFilter ? [statusFilter] : [])];

  const total =
    first<{ count: number }>(
      `SELECT COUNT(*) AS count FROM participants p WHERE p.test_id = ? ${where}`,
      ...params,
    )?.count ?? 0;

  const rows = all<SessionListRow>(
    `SELECT p.*,
       (SELECT COUNT(*) FROM step_runs sr JOIN steps s ON s.id = sr.step_id
        WHERE sr.participant_id = p.id AND s.kind = 'task' AND sr.outcome = 'completed') AS tasks_completed,
       (SELECT COUNT(*) FROM steps s WHERE s.test_id = p.test_id AND s.kind = 'task') AS task_total,
       (SELECT AVG(sr.ease) FROM step_runs sr WHERE sr.participant_id = p.id AND sr.ease IS NOT NULL) AS ease_avg,
       (SELECT COUNT(*) FROM events e WHERE e.participant_id = p.id AND e.type IN ('rage_click', 'dead_click')) AS friction_count
     FROM participants p
     WHERE p.test_id = ? ${where}
     ORDER BY p.created_at DESC
     LIMIT ? OFFSET ?`,
    ...params,
    limit,
    offset,
  );

  return c.json({
    sessions: rows.map((row) => ({
      participant: serializeParticipant(row),
      tasksCompleted: row.tasks_completed,
      taskTotal: row.task_total,
      averageEase: row.ease_avg === null ? null : Math.round(row.ease_avg * 10) / 10,
      frictionCount: row.friction_count,
    })),
    total,
    limit,
    offset,
  });
});

sessionRoutes.get("/sessions/:id", requireUser, (c) => {
  const participantId = c.req.param("id");
  const participant = ownedParticipant(c, participantId);
  if (!participant) notFound("Session not found.");

  const steps = all<StepRow>(
    "SELECT * FROM steps WHERE test_id = ? ORDER BY position",
    participant.test_id,
  );
  const runs = all<StepRunRow>(
    "SELECT * FROM step_runs WHERE participant_id = ? ORDER BY created_at",
    participantId,
  );
  const events = all<EventRow>(
    "SELECT * FROM events WHERE participant_id = ? ORDER BY at_ms LIMIT 20000",
    participantId,
  );
  const notes = all<NoteRow & { author_name: string }>(
    `SELECT n.*, u.name AS author_name FROM notes n JOIN users u ON u.id = n.author_id
     WHERE n.participant_id = ? ORDER BY n.created_at`,
    participantId,
  );
  const recording = participantRecording(participantId);
  const test = first<TestRow>("SELECT * FROM tests WHERE id = ?", participant.test_id)!;

  const answers: Record<string, unknown> = {};
  for (const run of runs) {
    if (run.answer) {
      try {
        answers[run.step_id] = JSON.parse(run.answer);
      } catch {
        // Ignore malformed answers rather than breaking the whole review page.
      }
    }
  }

  return c.json({
    participant: serializeParticipant(participant),
    test: {
      id: test.id,
      title: test.title,
      publicToken: test.public_token,
      settings: JSON.parse(test.settings),
    },
    steps: steps.map(serializeStep),
    stepRuns: runs.map(serializeStepRun),
    events: events.map(serializeEvent),
    notes: notes.map(serializeNote),
    answers,
    recording: recording
      ? {
          id: recording.id,
          mime: recording.mime,
          bytes: recording.bytes,
          durationMs: recording.duration_ms,
          status: recording.status,
          transcript: recording.transcript,
          offsetMs: recording.offset_ms,
        }
      : null,
  });
});

sessionRoutes.delete("/sessions/:id", requireUser, async (c) => {
  const participantId = c.req.param("id");
  const participant = ownedParticipant(c, participantId);
  if (!participant) notFound("Session not found.");
  const recording = participantRecording(participantId);
  run("DELETE FROM participants WHERE id = ?", participantId);
  if (recording) await removeRecordingFile(recording.path);
  return c.json({ ok: true });
});

sessionRoutes.get("/sessions/:id/recording", requireUser, (c) => {
  const participantId = c.req.param("id");
  const participant = ownedParticipant(c, participantId);
  if (!participant) notFound("Session not found.");
  const recording = participantRecording(participantId);
  if (!recording || recording.status !== "ready") notFound("No recording for this session.");

  const range = openRecordingRange(recording.path, c.req.header("range"));
  if (!range) {
    return c.body(null, 416, {
      "content-range": `bytes */${recording.bytes}`,
      "accept-ranges": "bytes",
    });
  }

  const headers: Record<string, string> = {
    "content-type": recording.mime,
    "accept-ranges": "bytes",
    "content-length": String(range.end - range.start + 1),
    "cache-control": "private, no-store",
  };
  if (range.status === 206) {
    headers["content-range"] = `bytes ${range.start}-${range.end}/${range.size}`;
  }
  return c.body(Readable.toWeb(range.stream) as ReadableStream, range.status, headers);
});

sessionRoutes.post("/sessions/:id/notes", requireUser, async (c) => {
  const participantId = c.req.param("id");
  const user = c.get("user") as AuthUser;
  const participant = ownedParticipant(c, participantId);
  if (!participant) notFound("Session not found.");

  const body = parseBody(
    z.object({
      body: z.string().trim().min(1).max(4000),
      atMs: z
        .number()
        .int()
        .min(0)
        .max(24 * 60 * 60 * 1000)
        .nullable()
        .optional(),
    }),
    await readJson(c),
  );

  const id = newId("not");
  run(
    "INSERT INTO notes (id, participant_id, author_id, at_ms, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    id,
    participantId,
    user.id,
    body.atMs ?? null,
    body.body,
    nowIso(),
  );
  const note = first<NoteRow>("SELECT * FROM notes WHERE id = ?", id)!;
  return c.json({ note: serializeNote({ ...note, author_name: user.name }) }, 201);
});

sessionRoutes.delete("/sessions/:id/notes/:noteId", requireUser, (c) => {
  const participantId = c.req.param("id");
  const noteId = c.req.param("noteId");
  const participant = ownedParticipant(c, participantId);
  if (!participant) notFound("Session not found.");
  const note = first<NoteRow>(
    "SELECT * FROM notes WHERE id = ? AND participant_id = ?",
    noteId,
    participantId,
  );
  if (!note) notFound("Note not found.");
  run("DELETE FROM notes WHERE id = ?", noteId);
  return c.json({ ok: true });
});

sessionRoutes.post("/sessions/:id/transcribe", requireUser, async (c) => {
  const participantId = c.req.param("id");
  const user = c.get("user") as AuthUser;
  const participant = ownedParticipant(c, participantId);
  if (!participant) notFound("Session not found.");
  if (!getTranscriptConfig()) {
    return c.json(
      {
        error: { code: "not_configured", message: "Transcription is not configured in Settings." },
      },
      400,
    );
  }
  if (!limiters.ai.consume(`transcribe:${user.id}:${clientIp(c)}`).allowed) {
    return c.json({ error: { code: "rate_limited", message: "Slow down a little." } }, 429);
  }

  try {
    const transcript = await transcribeRecording(participantId);
    run("UPDATE recordings SET transcript = ? WHERE participant_id = ?", transcript, participantId);
    return c.json({ transcript });
  } catch (error) {
    return c.json(
      {
        error: {
          code: "transcription_failed",
          message: error instanceof Error ? error.message : "Transcription failed.",
        },
      },
      502,
    );
  }
});

sessionRoutes.get("/tests/:id/report", requireUser, (c) => {
  const testId = c.req.param("id");
  requireOwnedTest(c, testId);
  const test = first<TestRow>("SELECT * FROM tests WHERE id = ?", testId)!;
  const report = computeReport(testId);
  const row = first<ReportRow>(
    "SELECT * FROM reports WHERE test_id = ? ORDER BY created_at DESC LIMIT 1",
    testId,
  );

  let ai: { id: string; model: string; content: AiReportSection; createdAt: string } | null = null;
  if (row) {
    try {
      ai = {
        id: row.id,
        model: row.model,
        content: JSON.parse(row.content) as AiReportSection,
        createdAt: row.created_at,
      };
    } catch {
      ai = null;
    }
  }

  return c.json({
    report,
    ai,
    aiConfigured: getAiConfig() !== null,
    transcriptConfigured: getTranscriptConfig() !== null,
    test: {
      id: test.id,
      title: test.title,
      description: test.description,
      publicToken: test.public_token,
    },
    shareUrl: test.report_token ? `${env.baseUrl}/r/${test.report_token}` : null,
  });
});

sessionRoutes.post("/tests/:id/report/ai", requireUser, async (c) => {
  const testId = c.req.param("id");
  const user = c.get("user") as AuthUser;
  requireOwnedTest(c, testId);
  if (!getAiConfig()) {
    return c.json(
      { error: { code: "not_configured", message: "Add an AI endpoint in Settings first." } },
      400,
    );
  }
  if (!limiters.ai.consume(`report:${user.id}:${clientIp(c)}`).allowed) {
    return c.json({ error: { code: "rate_limited", message: "Slow down a little." } }, 429);
  }

  const test = first<TestRow>("SELECT * FROM tests WHERE id = ?", testId)!;
  const report = computeReport(testId);
  if (report.totals.participants === 0) {
    return c.json(
      {
        error: {
          code: "no_data",
          message: "Collect at least one session before asking for analysis.",
        },
      },
      400,
    );
  }

  const notes = all<{ body: string; at_ms: number | null }>(
    `SELECT n.body, n.at_ms FROM notes n JOIN participants p ON p.id = n.participant_id WHERE p.test_id = ?`,
    testId,
  ).map((row) => ({ body: row.body, atMs: row.at_ms }));

  const answers = all<{ title: string; answer: string }>(
    `SELECT s.title, sr.answer FROM step_runs sr
     JOIN steps s ON s.id = sr.step_id
     JOIN participants p ON p.id = sr.participant_id
     WHERE p.test_id = ? AND s.kind = 'question' AND sr.answer IS NOT NULL`,
    testId,
  ).map((row) => {
    let parsed: unknown = row.answer;
    try {
      parsed = JSON.parse(row.answer);
    } catch {
      // keep raw string
    }
    return { question: row.title, answer: parsed };
  });

  const transcripts = all<{ transcript: string }>(
    `SELECT r.transcript FROM recordings r JOIN participants p ON p.id = r.participant_id
     WHERE p.test_id = ? AND r.transcript IS NOT NULL LIMIT 4`,
    testId,
  ).map((row) => row.transcript.slice(0, 8000));

  try {
    const content = await generateAiReport({
      testTitle: test.title,
      testDescription: test.description,
      metrics: report,
      notes,
      answers,
      transcripts,
      localeHint: "English",
    });
    const id = newId("rpt");
    const now = nowIso();
    run(
      "INSERT INTO reports (id, test_id, model, content, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      id,
      testId,
      getAiConfig()!.model,
      JSON.stringify(content),
      user.id,
      now,
    );
    return c.json({ ai: { id, model: getAiConfig()!.model, content, createdAt: now } }, 201);
  } catch (error) {
    return c.json(
      {
        error: {
          code: "ai_failed",
          message: error instanceof Error ? error.message : "The AI request failed.",
        },
      },
      502,
    );
  }
});

sessionRoutes.get("/tests/:id/export.csv", requireUser, (c) => {
  const testId = c.req.param("id");
  requireOwnedTest(c, testId);
  const test = first<TestRow>("SELECT * FROM tests WHERE id = ?", testId)!;
  const type = c.req.query("type") === "tasks" ? "tasks" : "sessions";
  const slug =
    test.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "test";

  if (type === "tasks") {
    const report = computeReport(testId);
    const rows: unknown[][] = [
      [
        "task",
        "attempts",
        "completed",
        "abandoned",
        "completion_rate",
        "median_seconds",
        "average_seconds",
        "average_ease",
        "rage_clicks",
        "dead_clicks",
        "tab_switches",
      ],
      ...report.steps.map((step) => [
        step.title,
        step.attempts,
        step.completed,
        step.abandoned,
        step.completionRate,
        step.medianDurationMs === null ? "" : Math.round(step.medianDurationMs / 100) / 10,
        step.averageDurationMs === null ? "" : Math.round(step.averageDurationMs / 100) / 10,
        step.averageEase ?? "",
        step.friction.rageClicks,
        step.friction.deadClicks,
        step.friction.tabSwitches,
      ]),
    ];
    c.header("content-type", "text/csv; charset=utf-8");
    c.header("content-disposition", `attachment; filename="cue-${slug}-tasks.csv"`);
    return c.body(csv(rows));
  }

  const rows = all<SessionListRow>(
    `SELECT p.*,
       (SELECT COUNT(*) FROM step_runs sr JOIN steps s ON s.id = sr.step_id
        WHERE sr.participant_id = p.id AND s.kind = 'task' AND sr.outcome = 'completed') AS tasks_completed,
       (SELECT COUNT(*) FROM steps s WHERE s.test_id = p.test_id AND s.kind = 'task') AS task_total,
       (SELECT AVG(sr.ease) FROM step_runs sr WHERE sr.participant_id = p.id AND sr.ease IS NOT NULL) AS ease_avg,
       (SELECT COUNT(*) FROM events e WHERE e.participant_id = p.id AND e.type IN ('rage_click', 'dead_click')) AS friction_count
     FROM participants p WHERE p.test_id = ? AND p.is_preview = 0 ORDER BY p.created_at DESC`,
    testId,
  );

  const table: unknown[][] = [
    [
      "session_id",
      "started_at",
      "completed_at",
      "status",
      "device",
      "browser",
      "os",
      "duration_seconds",
      "tasks_completed",
      "task_total",
      "average_ease",
      "friction_events",
      "recording_consent",
      "recording_status",
    ],
    ...rows.map((row) => [
      row.id,
      row.created_at,
      row.completed_at ?? "",
      row.status,
      row.device ?? "",
      row.browser ?? "",
      row.os ?? "",
      row.duration_ms === null ? "" : Math.round(row.duration_ms / 1000),
      row.tasks_completed,
      row.task_total,
      row.ease_avg === null ? "" : Math.round(row.ease_avg * 10) / 10,
      row.friction_count,
      row.recording_consent === 1 ? "yes" : "no",
      row.recording_status,
    ]),
  ];

  c.header("content-type", "text/csv; charset=utf-8");
  c.header("content-disposition", `attachment; filename="cue-${slug}-sessions.csv"`);
  return c.body(csv(table));
});
