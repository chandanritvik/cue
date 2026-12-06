import type { ComputedReport, TaskMetric } from "../../shared/types.js";
import { all, first } from "../db.js";
import type { StepRow } from "../types.js";
import { median, percentage } from "../lib/stats.js";

interface StepAggregateRow {
  id: string;
  position: number;
  kind: "task" | "question";
  title: string;
  attempts: number;
  completed: number;
  abandoned: number;
  avg_duration: number | null;
  avg_ease: number | null;
  ease_responses: number;
}

interface DurationRow {
  step_id: string;
  duration_ms: number;
}

interface FrictionRow {
  step_id: string | null;
  type: string;
  count: number;
}

interface AnswerRow {
  step_id: string;
  answer: string;
  outcome: string;
}

export { median };

export function computeReport(testId: string): ComputedReport {
  const participants = first<{ total: number; completed: number; recordings: number }>(
    `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN p.status = 'completed' THEN 1 ELSE 0 END), 0) AS completed,
              COALESCE(SUM(CASE WHEN p.recording_status = 'ready' THEN 1 ELSE 0 END), 0) AS recordings
       FROM participants p WHERE p.test_id = ? AND p.is_preview = 0`,
    testId,
  ) ?? { total: 0, completed: 0, recordings: 0 };

  const durations = all<{ duration_ms: number }>(
    "SELECT duration_ms FROM participants WHERE test_id = ? AND duration_ms IS NOT NULL AND is_preview = 0",
    testId,
  ).map((row) => row.duration_ms);

  const stepRows = all<StepAggregateRow>(
    `SELECT st.id, st.position, st.kind, st.title,
            COUNT(sr.id) AS attempts,
            COALESCE(SUM(CASE WHEN sr.outcome = 'completed' THEN 1 ELSE 0 END), 0) AS completed,
            COALESCE(SUM(CASE WHEN sr.outcome = 'abandoned' THEN 1 ELSE 0 END), 0) AS abandoned,
            AVG(CASE WHEN sr.outcome = 'completed' THEN sr.duration_ms END) AS avg_duration,
            AVG(sr.ease) AS avg_ease,
            COALESCE(SUM(CASE WHEN sr.ease IS NOT NULL THEN 1 ELSE 0 END), 0) AS ease_responses
     FROM steps st
     LEFT JOIN step_runs sr ON sr.step_id = st.id AND sr.finished_at IS NOT NULL
       AND EXISTS (SELECT 1 FROM participants p WHERE p.id = sr.participant_id AND p.is_preview = 0)
     WHERE st.test_id = ?
     GROUP BY st.id
     ORDER BY st.position`,
    testId,
  );

  const durationsByStep = new Map<string, number[]>();
  for (const row of all<DurationRow>(
    `SELECT sr.step_id, sr.duration_ms
     FROM step_runs sr JOIN steps st ON st.id = sr.step_id
     JOIN participants p ON p.id = sr.participant_id
     WHERE st.test_id = ? AND p.is_preview = 0 AND sr.outcome = 'completed' AND sr.duration_ms IS NOT NULL`,
    testId,
  )) {
    const list = durationsByStep.get(row.step_id) ?? [];
    list.push(row.duration_ms);
    durationsByStep.set(row.step_id, list);
  }

  const frictionByStep = new Map<
    string,
    { rage_click: number; dead_click: number; tab_hidden: number }
  >();
  let frictionTotal = 0;
  for (const row of all<FrictionRow>(
    `SELECT e.step_id, e.type, COUNT(*) AS count
     FROM events e JOIN participants p ON p.id = e.participant_id
     WHERE p.test_id = ? AND p.is_preview = 0 AND e.type IN ('rage_click', 'dead_click', 'tab_hidden')
     GROUP BY e.step_id, e.type`,
    testId,
  )) {
    if (row.type !== "tab_hidden") frictionTotal += row.count;
    if (!row.step_id) continue;
    const entry = frictionByStep.get(row.step_id) ?? {
      rage_click: 0,
      dead_click: 0,
      tab_hidden: 0,
    };
    if (row.type === "rage_click") entry.rage_click = row.count;
    if (row.type === "dead_click") entry.dead_click = row.count;
    if (row.type === "tab_hidden") entry.tab_hidden = row.count;
    frictionByStep.set(row.step_id, entry);
  }

  const steps: TaskMetric[] = stepRows
    .filter((row) => row.kind === "task")
    .map((row) => {
      const friction = frictionByStep.get(row.id) ?? {
        rage_click: 0,
        dead_click: 0,
        tab_hidden: 0,
      };
      return {
        stepId: row.id,
        position: row.position,
        kind: row.kind,
        title: row.title,
        attempts: row.attempts,
        completed: row.completed,
        abandoned: row.abandoned,
        completionRate: percentage(row.completed, row.attempts),
        abandonRate: percentage(row.abandoned, row.attempts),
        medianDurationMs: median(durationsByStep.get(row.id) ?? []),
        averageDurationMs: row.avg_duration === null ? null : Math.round(row.avg_duration),
        averageEase: row.avg_ease === null ? null : Math.round(row.avg_ease * 10) / 10,
        easeResponses: row.ease_responses,
        friction: {
          rageClicks: friction.rage_click,
          deadClicks: friction.dead_click,
          tabSwitches: friction.tab_hidden,
        },
      };
    });

  const questionSteps = stepRows.filter((row) => row.kind === "question");
  const questions: ComputedReport["questions"] = [];
  for (const step of questionSteps) {
    const answers = all<AnswerRow>(
      `SELECT sr.step_id, sr.answer, sr.outcome FROM step_runs sr
       WHERE sr.step_id = ? AND sr.finished_at IS NOT NULL AND sr.answer IS NOT NULL
       AND EXISTS (SELECT 1 FROM participants p WHERE p.id = sr.participant_id AND p.is_preview = 0)`,
      step.id,
    );
    const parsed = answers
      .map((row) => {
        try {
          return { value: JSON.parse(row.answer) as unknown, outcome: row.outcome };
        } catch {
          return null;
        }
      })
      .filter((entry): entry is { value: unknown; outcome: string } => entry !== null);

    const question = {
      stepId: step.id,
      title: step.title,
      responses: parsed.length,
    } as ComputedReport["questions"][number];

    const values = parsed.map((entry) => entry.value);
    const numeric = values.filter((value): value is number => typeof value === "number");
    if (numeric.length > 0 && numeric.length === values.length) {
      question.average =
        Math.round((numeric.reduce((sum, value) => sum + value, 0) / numeric.length) * 10) / 10;
      const counts = new Map<number, number>();
      for (const value of numeric) counts.set(value, (counts.get(value) ?? 0) + 1);
      question.distribution = [...counts.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([label, count]) => ({ label: String(label), count }));
    } else {
      const counts = new Map<string, number>();
      for (const value of values) {
        const list = Array.isArray(value) ? value : [value];
        for (const item of list) {
          if (typeof item === "string" && item.trim()) {
            counts.set(item.trim(), (counts.get(item.trim()) ?? 0) + 1);
          }
        }
      }
      if (counts.size > 0) {
        question.distribution = [...counts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 12)
          .map(([label, count]) => ({ label, count }));
      }
      const texts = values.filter(
        (value): value is string => typeof value === "string" && value.trim().length > 0,
      );
      if (texts.length > 0)
        question.answers = texts.slice(0, 100).map((text) => text.slice(0, 1000));
    }
    questions.push(question);
  }

  const devices: Record<string, number> = {};
  const browsers: Record<string, number> = {};
  for (const row of all<{ device: string | null; browser: string | null }>(
    "SELECT device, browser FROM participants WHERE test_id = ? AND is_preview = 0",
    testId,
  )) {
    const device = row.device ?? "unknown";
    devices[device] = (devices[device] ?? 0) + 1;
    const browser = row.browser ?? "unknown";
    browsers[browser] = (browsers[browser] ?? 0) + 1;
  }

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      participants: participants.total,
      completed: participants.completed,
      completionRate: percentage(participants.completed, participants.total),
      medianDurationMs: median(durations),
      averageDurationMs:
        durations.length > 0
          ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
          : null,
      recordings: participants.recordings,
    },
    devices,
    browsers,
    steps,
    questions,
    frictionTotal,
  };
}

export function stepsForTest(testId: string): StepRow[] {
  return all<StepRow>("SELECT * FROM steps WHERE test_id = ? ORDER BY position", testId);
}
