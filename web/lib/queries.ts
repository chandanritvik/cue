import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type {
  ConfigResponse,
  ParticipantStateResponse,
  PublicTestResponse,
  ReportResponse,
  SessionsResponse,
  SessionListItem,
  SessionDetail,
  SettingsResponse,
  StatusResponse,
  TestResponse,
  TestsResponse,
} from "./types";

export const keys = {
  status: ["status"] as const,
  config: ["config"] as const,
  tests: ["tests"] as const,
  test: (id: string) => ["test", id] as const,
  sessions: (testId: string, status: string) => ["sessions", testId, status] as const,
  session: (id: string) => ["session", id] as const,
  report: (testId: string) => ["report", testId] as const,
  settings: ["settings"] as const,
  publicTest: (token: string) => ["public-test", token] as const,
};

export function useStatus() {
  return useQuery({
    queryKey: keys.status,
    queryFn: () => api<StatusResponse>("/auth/status"),
    staleTime: 30_000,
  });
}

export function useConfig() {
  return useQuery({
    queryKey: keys.config,
    queryFn: () => api<ConfigResponse>("/config"),
    staleTime: 60_000,
  });
}

export function useTests() {
  return useQuery({
    queryKey: keys.tests,
    queryFn: () => api<TestsResponse>("/tests"),
  });
}

export function useTest(testId: string | undefined) {
  return useQuery({
    queryKey: keys.test(testId ?? ""),
    queryFn: () => api<TestResponse>(`/tests/${testId}`),
    enabled: Boolean(testId),
  });
}

export function useSessions(testId: string | undefined, status = "all") {
  return useQuery({
    queryKey: keys.sessions(testId ?? "", status),
    queryFn: () =>
      api<SessionsResponse>(
        `/tests/${testId}/sessions?limit=100${status === "all" ? "" : `&status=${status}`}`,
      ),
    enabled: Boolean(testId),
  });
}

export function useSession(sessionId: string | undefined) {
  return useQuery({
    queryKey: keys.session(sessionId ?? ""),
    queryFn: () => api<SessionDetail>(`/sessions/${sessionId}`),
    enabled: Boolean(sessionId),
  });
}

export function useReport(testId: string | undefined) {
  return useQuery({
    queryKey: keys.report(testId ?? ""),
    queryFn: () => api<ReportResponse>(`/tests/${testId}/report`),
    enabled: Boolean(testId),
  });
}

export function useSettings() {
  return useQuery({
    queryKey: keys.settings,
    queryFn: () => api<SettingsResponse>("/settings"),
  });
}

export function usePublicTest(token: string | undefined, preview = false) {
  return useQuery({
    queryKey: [...keys.publicTest(token ?? ""), preview],
    queryFn: () => api<PublicTestResponse>(`/public/tests/${token}${preview ? "?preview=1" : ""}`),
    enabled: Boolean(token),
    retry: false,
    staleTime: 60_000,
  });
}

export function useParticipantState(
  participantId: string | null | undefined,
  participantToken: string | null | undefined,
) {
  return useQuery({
    queryKey: ["participant", participantId],
    queryFn: () =>
      api<ParticipantStateResponse>(`/public/participants/${participantId}`, {
        headers: { "x-participant-token": participantToken ?? "" },
      }),
    enabled: Boolean(participantId && participantToken),
    retry: false,
  });
}

export type { SessionListItem };
