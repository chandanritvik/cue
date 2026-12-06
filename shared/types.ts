/**
 * Types shared by the API server and the web client.
 * Keep this file free of runtime dependencies so it can be bundled anywhere.
 */

export type TestStatus = "draft" | "live" | "closed";
export type StepKind = "task" | "question";
export type QuestionKind = "scale" | "single" | "multi" | "text" | "long_text";
export type StepOutcome = "completed" | "abandoned" | "skipped";
export type ParticipantStatus = "active" | "completed" | "abandoned";
export type RecordingStatus = "none" | "uploading" | "ready" | "failed";
export type DeviceKind = "desktop" | "mobile" | "tablet";
export type UserRole = "admin" | "member";

export interface TestSettings {
  /** Capture the participant's screen. */
  recordScreen: boolean;
  /** Capture the participant's microphone. */
  recordMic: boolean;
  /** Block participation when the participant declines recording. */
  requireRecording: boolean;
  /** Gather coarse device/browser metadata. Disable for maximum privacy. */
  collectDeviceInfo: boolean;
  /** Show "Task 2 of 5" progress. */
  showProgress: boolean;
  /** Offer a 1–7 single-ease question after each task. */
  allowSkipRecording: boolean;
}

export const DEFAULT_TEST_SETTINGS: TestSettings = {
  recordScreen: true,
  recordMic: true,
  requireRecording: true,
  collectDeviceInfo: true,
  showProgress: true,
  allowSkipRecording: false,
};

export interface TaskConfig {
  /** Ask the single ease question after the task. */
  ease: boolean;
  /** Hide the "I couldn't do it" button. */
  hideAbandon: boolean;
  /** Optional hint shown under the title. */
  hint: string;
}

export interface QuestionConfig {
  questionKind: QuestionKind;
  options: string[];
  min: number;
  max: number;
  minLabel: string;
  maxLabel: string;
  maxLength: number;
  required: boolean;
}

export const DEFAULT_TASK_CONFIG: TaskConfig = { ease: true, hideAbandon: false, hint: "" };

export const DEFAULT_QUESTION_CONFIG: QuestionConfig = {
  questionKind: "scale",
  options: [],
  min: 1,
  max: 7,
  minLabel: "",
  maxLabel: "",
  maxLength: 500,
  required: true,
};

interface TestStepBase {
  id: string;
  testId: string;
  position: number;
  title: string;
  description: string;
  url: string | null;
  timeLimitSec: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskStep extends TestStepBase {
  kind: "task";
  config: TaskConfig;
}

export interface QuestionStep extends TestStepBase {
  kind: "question";
  config: QuestionConfig;
}

export type TestStep = TaskStep | QuestionStep;

export interface Test {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  status: TestStatus;
  publicToken: string;
  consentText: string;
  settings: TestSettings;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface TestWithSteps extends Test {
  steps: TestStep[];
}

export interface TestSummary extends Test {
  stepCount: number;
  participantCount: number;
  completedCount: number;
  recordingCount: number;
  lastResponseAt: string | null;
}

/** Payload returned to anonymous participants. Never includes internal fields. */
export interface PublicTest {
  title: string;
  description: string;
  consentText: string;
  status: TestStatus;
  settings: TestSettings;
  steps: PublicStep[];
  workspaceName: string;
}

export type PublicStep =
  | {
      id: string;
      kind: "task";
      position: number;
      title: string;
      description: string;
      url: string | null;
      timeLimitSec: number | null;
      config: TaskConfig;
    }
  | {
      id: string;
      kind: "question";
      position: number;
      title: string;
      description: string;
      config: QuestionConfig;
    };

export interface Participant {
  id: string;
  testId: string;
  status: ParticipantStatus;
  consentAt: string | null;
  recordingConsent: boolean;
  recordingStatus: RecordingStatus;
  recordingBytes: number;
  device: DeviceKind | null;
  browser: string | null;
  os: string | null;
  durationMs: number | null;
  createdAt: string;
  completedAt: string | null;
  lastSeenAt: string;
}

export interface StepRun {
  id: string;
  participantId: string;
  stepId: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  outcome: StepOutcome | null;
  ease: number | null;
  answer: unknown;
  attempts: number;
  createdAt: string;
}

export interface SessionEvent {
  id: number;
  participantId: string;
  stepId: string | null;
  atMs: number;
  type: string;
  data: Record<string, unknown> | null;
}

export interface SessionNote {
  id: string;
  participantId: string;
  authorId: string;
  authorName: string;
  atMs: number | null;
  body: string;
  createdAt: string;
}

export interface SessionDetail {
  participant: Participant;
  test: Pick<Test, "id" | "title" | "publicToken" | "settings">;
  steps: TestStep[];
  stepRuns: StepRun[];
  events: SessionEvent[];
  notes: SessionNote[];
  recording: {
    id: string;
    mime: string;
    bytes: number;
    durationMs: number | null;
    status: RecordingStatus;
    transcript: string | null;
    offsetMs: number;
  } | null;
  answers: Record<string, unknown>;
}

export interface TaskMetric {
  stepId: string;
  position: number;
  kind: StepKind;
  title: string;
  attempts: number;
  completed: number;
  abandoned: number;
  completionRate: number;
  abandonRate: number;
  medianDurationMs: number | null;
  averageDurationMs: number | null;
  averageEase: number | null;
  easeResponses: number;
  friction: {
    rageClicks: number;
    deadClicks: number;
    tabSwitches: number;
  };
}

export interface ComputedReport {
  generatedAt: string;
  totals: {
    participants: number;
    completed: number;
    completionRate: number;
    medianDurationMs: number | null;
    averageDurationMs: number | null;
    recordings: number;
  };
  devices: Record<string, number>;
  browsers: Record<string, number>;
  steps: TaskMetric[];
  questions: Array<{
    stepId: string;
    title: string;
    responses: number;
    distribution?: Array<{ label: string; count: number }>;
    average?: number | null;
    answers?: string[];
  }>;
  frictionTotal: number;
}

export interface AiReportSection {
  headline: string;
  summary: string;
  themes: Array<{ title: string; detail: string; severity: "low" | "medium" | "high" }>;
  recommendations: Array<{ title: string; detail: string; priority: "low" | "medium" | "high" }>;
  quotes: Array<{ text: string; context?: string }>;
}

export interface AiReport {
  id: string;
  testId: string;
  model: string;
  content: AiReportSection;
  createdAt: string;
}

export interface AiSettingsView {
  baseUrl: string;
  model: string;
  temperature: number;
  hasApiKey: boolean;
  transcriptBaseUrl: string;
  transcriptModel: string;
  hasTranscriptApiKey: boolean;
}

export interface AppSettingsView {
  workspaceName: string;
  retentionDays: number;
  ai: AiSettingsView;
  signupEnabled: boolean;
  version: string;
}

/** Event types the client may send. Kept small and explicit for privacy. */
export const CLIENT_EVENT_TYPES = [
  "click",
  "rage_click",
  "dead_click",
  "scroll_depth",
  "tab_hidden",
  "tab_visible",
  "field_focus",
  "task_paused",
  "task_resumed",
  "recording_paused",
  "recording_resumed",
  "recording_stopped",
] as const;

export type ClientEventType = (typeof CLIENT_EVENT_TYPES)[number];

export const MAX_EVENT_PAYLOAD_BYTES = 2048;
