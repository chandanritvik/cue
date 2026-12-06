import { Hono } from "hono";
import { z } from "zod";
import type { QuestionConfig, TaskConfig, TestSettings } from "../../shared/types.js";
import {
  DEFAULT_QUESTION_CONFIG,
  DEFAULT_TASK_CONFIG,
  DEFAULT_TEST_SETTINGS,
} from "../../shared/types.js";
import { all, first, run, tx } from "../db.js";
import type { AppEnv } from "../app-env.js";
import type { AuthUser } from "../middleware/auth.js";
import { requireOwnedTest, requireUser } from "../middleware/auth.js";
import { notFound, parseBody, readJson } from "../lib/http.js";
import { newId, nowIso, randomToken } from "../lib/ids.js";
import { serializeStep, serializeTestSummary, serializeTestWithSteps } from "../lib/serialize.js";
import type { RecordingRow, StepRow, TestAggregateRow, TestRow } from "../types.js";
import { parseSettings } from "../types.js";
import { env } from "../env.js";
import { removeRecordingFile } from "../services/storage.js";

const settingsSchema = z.object({
  recordScreen: z.boolean(),
  recordMic: z.boolean(),
  requireRecording: z.boolean(),
  collectDeviceInfo: z.boolean(),
  showProgress: z.boolean(),
  allowSkipRecording: z.boolean(),
});

const taskConfigSchema = z.object({
  ease: z.boolean(),
  hideAbandon: z.boolean(),
  hint: z.string().max(500),
});

const questionConfigSchema = z.object({
  questionKind: z.enum(["scale", "single", "multi", "text", "long_text"]),
  options: z.array(z.string().trim().min(1).max(200)).max(20),
  min: z.number().int().min(0).max(10),
  max: z.number().int().min(1).max(10),
  minLabel: z.string().max(80),
  maxLabel: z.string().max(80),
  maxLength: z.number().int().min(1).max(5000),
  required: z.boolean(),
});

export const DEFAULT_CONSENT = `Thank you for helping us improve this product.

This session may be recorded: your screen and microphone audio can be captured while you work through the tasks. We also record clicks and interactions on this test page — never the contents of password fields.

Recordings are stored on this organisation's own server and are used only for product research. You can stop at any time, and you can ask for your recording to be deleted.

By continuing you confirm that you are 18 or older and that you consent to the recording described above.`;

const updateTestSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().max(3000).optional(),
  consentText: z.string().trim().min(20).max(6000).optional(),
  status: z.enum(["draft", "live", "closed"]).optional(),
  settings: settingsSchema.partial().optional(),
});

export const testRoutes = new Hono<AppEnv>();

testRoutes.use("*", requireUser);

testRoutes.get("/", (c) => {
  const user = c.get("user") as AuthUser;
  const rows = all<TestAggregateRow>(
    `SELECT t.*,
       (SELECT COUNT(*) FROM steps s WHERE s.test_id = t.id) AS step_count,
       (SELECT COUNT(*) FROM participants p WHERE p.test_id = t.id AND p.is_preview = 0) AS participant_count,
       (SELECT COUNT(*) FROM participants p WHERE p.test_id = t.id AND p.status = 'completed' AND p.is_preview = 0) AS completed_count,
       (SELECT COUNT(*) FROM participants p WHERE p.test_id = t.id AND p.recording_status = 'ready' AND p.is_preview = 0) AS recording_count,
       (SELECT MAX(p.created_at) FROM participants p WHERE p.test_id = t.id AND p.is_preview = 0) AS last_response_at
     FROM tests t
     WHERE t.owner_id = ?
     ORDER BY t.updated_at DESC`,
    user.id,
  );
  return c.json({ tests: rows.map(serializeTestSummary) });
});

testRoutes.post("/", async (c) => {
  const user = c.get("user") as AuthUser;
  const body = parseBody(
    z.object({ title: z.string().trim().min(1).max(160).optional() }).default({}),
    await readJson(c),
  );
  const id = newId("tst");
  const now = nowIso();
  const title = body.title ?? "Untitled usability test";

  tx(() => {
    run(
      `INSERT INTO tests (id, owner_id, title, description, status, public_token, consent_text, settings, created_at, updated_at)
       VALUES (?, ?, ?, '', 'draft', ?, ?, ?, ?, ?)`,
      id,
      user.id,
      title,
      randomToken(18),
      DEFAULT_CONSENT,
      JSON.stringify(DEFAULT_TEST_SETTINGS),
      now,
      now,
    );

    run(
      `INSERT INTO steps (id, test_id, position, kind, title, description, config, created_at, updated_at)
       VALUES (?, ?, 0, 'task', ?, ?, ?, ?, ?)`,
      newId("stp"),
      id,
      "Your first task",
      "Replace this with a realistic goal, such as “Find the annual pricing page”. Add the website you want people to try.",
      JSON.stringify({ ...DEFAULT_TASK_CONFIG } satisfies TaskConfig),
      now,
      now,
    );

    run(
      `INSERT INTO steps (id, test_id, position, kind, title, description, config, created_at, updated_at)
       VALUES (?, ?, 1, 'question', ?, ?, ?, ?, ?)`,
      newId("stp"),
      id,
      "How easy was it to complete this task?",
      "",
      JSON.stringify({
        ...DEFAULT_QUESTION_CONFIG,
        minLabel: "Very difficult",
        maxLabel: "Very easy",
      } satisfies QuestionConfig),
      now,
      now,
    );
  });

  const test = first<TestRow>("SELECT * FROM tests WHERE id = ?", id)!;
  const steps = all<StepRow>("SELECT * FROM steps WHERE test_id = ? ORDER BY position", id);
  return c.json({ test: serializeTestWithSteps(test, steps) }, 201);
});

testRoutes.get("/:id", (c) => {
  const id = c.req.param("id");
  requireOwnedTest(c, id);
  const test = first<TestRow>("SELECT * FROM tests WHERE id = ?", id);
  if (!test) notFound("Test not found.");
  const steps = all<StepRow>("SELECT * FROM steps WHERE test_id = ? ORDER BY position", id);
  return c.json({
    test: serializeTestWithSteps(test, steps),
    publicUrl: `${env.baseUrl}/t/${test.public_token}`,
  });
});

testRoutes.patch("/:id", async (c) => {
  const id = c.req.param("id");
  requireOwnedTest(c, id);
  const body = parseBody(updateTestSchema, await readJson(c));
  const test = first<TestRow>("SELECT * FROM tests WHERE id = ?", id)!;

  if (body.status === "live") {
    const stepCount = first<{ count: number }>(
      "SELECT COUNT(*) AS count FROM steps WHERE test_id = ?",
      id,
    )!.count;
    if (stepCount === 0) {
      return c.json(
        { error: { code: "no_steps", message: "Add at least one task before publishing." } },
        400,
      );
    }
  }

  const settings: TestSettings = {
    ...parseSettings(test.settings),
    ...(body.settings ?? {}),
  };
  if (
    settings.recordScreen === false &&
    settings.recordMic === false &&
    settings.requireRecording
  ) {
    return c.json(
      {
        error: {
          code: "invalid_settings",
          message: "Recording cannot be required when screen and microphone are both off.",
        },
      },
      400,
    );
  }

  const now = nowIso();
  const publishedAt = test.published_at ?? (body.status === "live" ? now : null);
  run(
    `UPDATE tests SET title = ?, description = ?, consent_text = ?, status = ?, settings = ?, updated_at = ?, published_at = ?
     WHERE id = ?`,
    body.title ?? test.title,
    body.description ?? test.description,
    body.consentText ?? test.consent_text,
    body.status ?? test.status,
    JSON.stringify(settings),
    now,
    publishedAt,
    id,
  );

  const updated = first<TestRow>("SELECT * FROM tests WHERE id = ?", id)!;
  const steps = all<StepRow>("SELECT * FROM steps WHERE test_id = ? ORDER BY position", id);
  return c.json({ test: serializeTestWithSteps(updated, steps) });
});

testRoutes.delete("/:id", async (c) => {
  const id = c.req.param("id");
  requireOwnedTest(c, id);
  const recordings = all<RecordingRow>(
    `SELECT r.* FROM recordings r JOIN participants p ON p.id = r.participant_id WHERE p.test_id = ?`,
    id,
  );
  run("DELETE FROM tests WHERE id = ?", id);
  await Promise.all(recordings.map((recording) => removeRecordingFile(recording.path)));
  return c.json({ ok: true });
});

testRoutes.post("/:id/duplicate", (c) => {
  const id = c.req.param("id");
  const user = c.get("user") as AuthUser;
  requireOwnedTest(c, id);
  const test = first<TestRow>("SELECT * FROM tests WHERE id = ?", id)!;
  const steps = all<StepRow>("SELECT * FROM steps WHERE test_id = ? ORDER BY position", id);
  const newTestId = newId("tst");
  const now = nowIso();

  tx(() => {
    run(
      `INSERT INTO tests (id, owner_id, title, description, status, public_token, consent_text, settings, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)`,
      newTestId,
      user.id,
      `${test.title} (copy)`,
      test.description,
      randomToken(18),
      test.consent_text,
      test.settings,
      now,
      now,
    );
    for (const step of steps) {
      run(
        `INSERT INTO steps (id, test_id, position, kind, title, description, url, time_limit_sec, config, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId("stp"),
        newTestId,
        step.position,
        step.kind,
        step.title,
        step.description,
        step.url,
        step.time_limit_sec,
        step.config,
        now,
        now,
      );
    }
  });

  const created = first<TestRow>("SELECT * FROM tests WHERE id = ?", newTestId)!;
  const createdSteps = all<StepRow>(
    "SELECT * FROM steps WHERE test_id = ? ORDER BY position",
    newTestId,
  );
  return c.json({ test: serializeTestWithSteps(created, createdSteps) }, 201);
});

testRoutes.post("/:id/steps", async (c) => {
  const testId = c.req.param("id");
  requireOwnedTest(c, testId);
  const body = parseBody(
    z.object({
      kind: z.enum(["task", "question"]),
      title: z.string().trim().min(1).max(200).optional(),
      position: z.number().int().min(0).optional(),
    }),
    await readJson(c),
  );

  const maxPosition =
    first<{ max: number | null }>(
      "SELECT MAX(position) AS max FROM steps WHERE test_id = ?",
      testId,
    )?.max ?? -1;
  const now = nowIso();
  const id = newId("stp");
  const isTask = body.kind === "task";
  const requested = body.position === undefined ? null : Math.min(body.position, maxPosition + 1);
  const position = requested ?? maxPosition + 1;

  tx(() => {
    if (requested !== null) {
      run(
        "UPDATE steps SET position = position + 1 WHERE test_id = ? AND position >= ?",
        testId,
        requested,
      );
    }
    run(
      `INSERT INTO steps (id, test_id, position, kind, title, description, config, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      testId,
      position,
      body.kind,
      body.title ?? (isTask ? "New task" : "New question"),
      isTask ? "Describe what the participant should try to do." : "",
      JSON.stringify(isTask ? DEFAULT_TASK_CONFIG : DEFAULT_QUESTION_CONFIG),
      now,
      now,
    );
    run("UPDATE tests SET updated_at = ? WHERE id = ?", now, testId);
  });
  const step = first<StepRow>("SELECT * FROM steps WHERE id = ?", id)!;
  return c.json({ step: serializeStep(step) }, 201);
});

testRoutes.patch("/:id/steps/:stepId", async (c) => {
  const testId = c.req.param("id");
  const stepId = c.req.param("stepId");
  requireOwnedTest(c, testId);

  const step = first<StepRow>("SELECT * FROM steps WHERE id = ? AND test_id = ?", stepId, testId);
  if (!step) notFound("Step not found.");

  const body = parseBody(
    z.object({
      title: z.string().trim().min(1).max(200).optional(),
      description: z.string().max(3000).optional(),
      url: z.string().trim().max(2000).nullable().optional(),
      timeLimitSec: z.number().int().min(0).max(7200).nullable().optional(),
      config: z.record(z.string(), z.unknown()).optional(),
    }),
    await readJson(c),
  );

  let config: string = step.config;
  if (body.config) {
    const current = JSON.parse(step.config || "{}") as Record<string, unknown>;
    const merged = { ...current, ...body.config };
    if (step.kind === "task") {
      config = JSON.stringify(parseBody(taskConfigSchema, merged));
    } else {
      const validated = parseBody(questionConfigSchema, merged);
      if (validated.questionKind === "scale" && validated.min >= validated.max) {
        return c.json(
          { error: { code: "invalid_range", message: "Scale max must be greater than min." } },
          400,
        );
      }
      config = JSON.stringify(validated satisfies QuestionConfig);
    }
  }

  const now = nowIso();
  run(
    `UPDATE steps SET title = ?, description = ?, url = ?, time_limit_sec = ?, config = ?, updated_at = ? WHERE id = ?`,
    body.title ?? step.title,
    body.description ?? step.description,
    body.url === undefined ? step.url : body.url || null,
    body.timeLimitSec === undefined ? step.time_limit_sec : body.timeLimitSec,
    config,
    now,
    stepId,
  );
  run("UPDATE tests SET updated_at = ? WHERE id = ?", now, testId);
  const updated = first<StepRow>("SELECT * FROM steps WHERE id = ?", stepId)!;
  return c.json({ step: serializeStep(updated) });
});

testRoutes.delete("/:id/steps/:stepId", (c) => {
  const testId = c.req.param("id");
  const stepId = c.req.param("stepId");
  requireOwnedTest(c, testId);
  const step = first<StepRow>("SELECT * FROM steps WHERE id = ? AND test_id = ?", stepId, testId);
  if (!step) notFound("Step not found.");

  const now = nowIso();
  tx(() => {
    run("DELETE FROM steps WHERE id = ?", stepId);
    const remaining = all<{ id: string }>(
      "SELECT id FROM steps WHERE test_id = ? ORDER BY position",
      testId,
    );
    remaining.forEach((row, index) => {
      run("UPDATE steps SET position = ? WHERE id = ?", index, row.id);
    });
    run("UPDATE tests SET updated_at = ? WHERE id = ?", now, testId);
  });
  return c.json({ ok: true });
});

testRoutes.post("/:id/steps/reorder", async (c) => {
  const testId = c.req.param("id");
  requireOwnedTest(c, testId);
  const body = parseBody(z.object({ ids: z.array(z.string()).min(1).max(200) }), await readJson(c));
  const existing = all<{ id: string }>("SELECT id FROM steps WHERE test_id = ?", testId).map(
    (row) => row.id,
  );
  if (existing.length !== body.ids.length || !existing.every((id) => body.ids.includes(id))) {
    return c.json({ error: { code: "invalid_order", message: "Step list is out of date." } }, 400);
  }
  const now = nowIso();
  tx(() => {
    body.ids.forEach((id, index) => {
      run(
        "UPDATE steps SET position = ?, updated_at = ? WHERE id = ? AND test_id = ?",
        index,
        now,
        id,
        testId,
      );
    });
    run("UPDATE tests SET updated_at = ? WHERE id = ?", now, testId);
  });
  return c.json({ ok: true });
});

testRoutes.post("/:id/report/share", (c) => {
  const id = c.req.param("id");
  requireOwnedTest(c, id);
  const test = first<TestRow>("SELECT * FROM tests WHERE id = ?", id)!;
  const token = test.report_token ?? randomToken(16);
  if (!test.report_token) run("UPDATE tests SET report_token = ? WHERE id = ?", token, id);
  return c.json({ url: `${env.baseUrl}/r/${token}`, token });
});

testRoutes.delete("/:id/report/share", (c) => {
  const id = c.req.param("id");
  requireOwnedTest(c, id);
  run("UPDATE tests SET report_token = NULL WHERE id = ?", id);
  return c.json({ ok: true });
});
