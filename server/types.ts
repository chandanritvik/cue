import type {
  DeviceKind,
  ParticipantStatus,
  QuestionConfig,
  RecordingStatus,
  StepKind,
  StepOutcome,
  TaskConfig,
  TestSettings,
  TestStatus,
  UserRole,
} from "../shared/types.js";

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
  last_login_at: string | null;
}

export interface TestRow {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  status: TestStatus;
  public_token: string;
  report_token: string | null;
  consent_text: string;
  settings: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}

export interface StepRow {
  id: string;
  test_id: string;
  position: number;
  kind: StepKind;
  title: string;
  description: string;
  url: string | null;
  time_limit_sec: number | null;
  config: string;
  created_at: string;
  updated_at: string;
}

export interface ParticipantRow {
  id: string;
  test_id: string;
  token_hash: string;
  status: ParticipantStatus;
  consent_at: string | null;
  recording_consent: number;
  device: DeviceKind | null;
  browser: string | null;
  os: string | null;
  recording_status: RecordingStatus;
  recording_bytes: number;
  is_preview: number;
  duration_ms: number | null;
  created_at: string;
  completed_at: string | null;
  last_seen_at: string;
}

export interface StepRunRow {
  id: string;
  participant_id: string;
  step_id: string;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  outcome: StepOutcome | null;
  ease: number | null;
  answer: string | null;
  attempts: number;
  created_at: string;
}

export interface EventRow {
  id: number;
  participant_id: string;
  step_id: string | null;
  at_ms: number;
  type: string;
  data: string | null;
}

export interface RecordingRow {
  id: string;
  participant_id: string;
  path: string;
  mime: string;
  bytes: number;
  expected_chunks: number | null;
  received_chunks: number;
  duration_ms: number | null;
  offset_ms: number;
  status: RecordingStatus;
  transcript: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface NoteRow {
  id: string;
  participant_id: string;
  author_id: string;
  at_ms: number | null;
  body: string;
  created_at: string;
}

export interface ReportRow {
  id: string;
  test_id: string;
  model: string;
  content: string;
  created_by: string | null;
  created_at: string;
}

export interface SessionRow {
  id: string;
  user_id: string;
  created_at: string;
  expires_at: string;
  user_agent: string | null;
}

export type ParsedTaskConfig = TaskConfig;
export type ParsedQuestionConfig = QuestionConfig;

export interface TestAggregateRow extends TestRow {
  step_count: number;
  participant_count: number;
  completed_count: number;
  recording_count: number;
  last_response_at: string | null;
}

export function parseSettings(value: string): TestSettings {
  try {
    return { ...defaults, ...(JSON.parse(value) as Partial<TestSettings>) };
  } catch {
    return defaults;
  }
}

const defaults: TestSettings = {
  recordScreen: true,
  recordMic: true,
  requireRecording: true,
  collectDeviceInfo: true,
  showProgress: true,
  allowSkipRecording: false,
};
