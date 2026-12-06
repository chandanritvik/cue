import type {
  AiReport,
  AiReportSection,
  AppSettingsView,
  ComputedReport,
  Participant,
  PublicStep,
  SessionDetail,
  StepRun,
  TestSettings,
  TestStatus,
  TestSummary,
  TestWithSteps,
} from "@shared/types";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: "admin" | "member";
  createdAt: string;
}

export interface StatusResponse {
  needsSetup: boolean;
  signupEnabled: boolean;
  user: AuthUser | null;
  version: string;
}

export interface ConfigResponse {
  workspaceName: string;
  signupEnabled: boolean;
  needsSetup: boolean;
  version: string;
  aiConfigured: boolean;
  transcriptConfigured: boolean;
  maxRecordingMb: number;
}

export interface TestResponse {
  test: TestWithSteps;
  publicUrl: string;
}

export interface TestsResponse {
  tests: TestSummary[];
}

export interface SessionListItem {
  participant: Participant;
  tasksCompleted: number;
  taskTotal: number;
  averageEase: number | null;
  frictionCount: number;
}

export interface SessionsResponse {
  sessions: SessionListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface ReportResponse {
  report: ComputedReport;
  ai: (AiReport & { content: AiReportSection }) | null;
  aiConfigured: boolean;
  transcriptConfigured: boolean;
  test: { id: string; title: string; description: string; publicToken: string };
  shareUrl: string | null;
}

export interface SettingsResponse {
  settings: AppSettingsView;
}

export interface PublicTestPayload {
  title: string;
  description: string;
  consentText: string;
  status: TestStatus;
  settings: TestSettings;
  steps: PublicStep[];
  workspaceName: string;
  preview: boolean;
  hasSteps: boolean;
}

export interface PublicTestResponse {
  test: PublicTestPayload;
}

export interface ParticipantJoinResponse {
  participant: Participant;
  participantToken: string;
  resumed: boolean;
  stepRuns: StepRun[];
}

export interface ParticipantStateResponse {
  participant: Participant;
  stepRuns: StepRun[];
}

export type { SessionDetail };
