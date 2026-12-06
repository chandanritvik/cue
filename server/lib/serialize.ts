import type {
  Participant,
  PublicStep,
  SessionEvent,
  SessionNote,
  StepRun,
  Test,
  TestStep,
  TestSummary,
  TestWithSteps,
} from "../../shared/types.js";
import {
  DEFAULT_QUESTION_CONFIG,
  DEFAULT_TASK_CONFIG,
  DEFAULT_TEST_SETTINGS,
} from "../../shared/types.js";
import type {
  EventRow,
  NoteRow,
  ParticipantRow,
  StepRow,
  StepRunRow,
  TestAggregateRow,
  TestRow,
} from "../types.js";

function safeJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function serializeStep(row: StepRow): TestStep {
  const base = {
    id: row.id,
    testId: row.test_id,
    position: row.position,
    kind: row.kind,
    title: row.title,
    description: row.description,
    url: row.url,
    timeLimitSec: row.time_limit_sec,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.kind === "task") {
    return {
      ...base,
      kind: "task",
      config: { ...DEFAULT_TASK_CONFIG, ...safeJson(row.config, {}) },
    };
  }
  return {
    ...base,
    kind: "question",
    config: { ...DEFAULT_QUESTION_CONFIG, ...safeJson(row.config, {}) },
  };
}

export function serializeTest(row: TestRow): Test {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    description: row.description,
    status: row.status,
    publicToken: row.public_token,
    consentText: row.consent_text,
    settings: { ...DEFAULT_TEST_SETTINGS, ...safeJson(row.settings, {}) },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
  };
}

export function serializeTestWithSteps(row: TestRow, steps: StepRow[]): TestWithSteps {
  return { ...serializeTest(row), steps: steps.map(serializeStep) };
}

export function serializeTestSummary(row: TestAggregateRow): TestSummary {
  return {
    ...serializeTest(row),
    stepCount: row.step_count,
    participantCount: row.participant_count,
    completedCount: row.completed_count,
    recordingCount: row.recording_count,
    lastResponseAt: row.last_response_at,
  };
}

export function publicStep(row: StepRow): PublicStep {
  const step = serializeStep(row);
  if (step.kind === "task") {
    return {
      id: step.id,
      kind: "task",
      position: step.position,
      title: step.title,
      description: step.description,
      url: step.url,
      timeLimitSec: step.timeLimitSec,
      config: step.config,
    };
  }
  return {
    id: step.id,
    kind: "question",
    position: step.position,
    title: step.title,
    description: step.description,
    config: step.config,
  };
}

export function serializeParticipant(row: ParticipantRow): Participant {
  return {
    id: row.id,
    testId: row.test_id,
    status: row.status,
    consentAt: row.consent_at,
    recordingConsent: row.recording_consent === 1,
    recordingStatus: row.recording_status,
    recordingBytes: row.recording_bytes,
    device: row.device,
    browser: row.browser,
    os: row.os,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
    completedAt: row.completed_at,
    lastSeenAt: row.last_seen_at,
  };
}

export function serializeStepRun(row: StepRunRow): StepRun {
  return {
    id: row.id,
    participantId: row.participant_id,
    stepId: row.step_id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    durationMs: row.duration_ms,
    outcome: row.outcome,
    ease: row.ease,
    answer: safeJson<unknown>(row.answer, null),
    attempts: row.attempts,
    createdAt: row.created_at,
  };
}

export function serializeEvent(row: EventRow): SessionEvent {
  return {
    id: row.id,
    participantId: row.participant_id,
    stepId: row.step_id,
    atMs: row.at_ms,
    type: row.type,
    data: safeJson<Record<string, unknown> | null>(row.data, null),
  };
}

export function serializeNote(row: NoteRow & { author_name?: string }): SessionNote {
  return {
    id: row.id,
    participantId: row.participant_id,
    authorId: row.author_id,
    authorName: row.author_name ?? "Researcher",
    atMs: row.at_ms,
    body: row.body,
    createdAt: row.created_at,
  };
}
