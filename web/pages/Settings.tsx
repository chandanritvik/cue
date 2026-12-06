import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  CheckCircle2,
  Database,
  KeyRound,
  Lock,
  LogOut,
  Save,
  Server,
  Sparkles,
  UserRound,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Callout, Card, CardHeader, Field, Input, Skeleton } from "@/components/ui";
import { PageContainer, PageHeading } from "@/components/AppShell";
import { useSettings, useStatus } from "@/lib/queries";
import { api, errorMessage } from "@/lib/api";

interface FormState {
  workspaceName: string;
  retentionDays: string;
  aiBaseUrl: string;
  aiModel: string;
  aiTemperature: string;
  aiApiKey: string;
  transcriptBaseUrl: string;
  transcriptModel: string;
  transcriptApiKey: string;
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useSettings();
  const status = useStatus();
  const [form, setForm] = useState<FormState | null>(null);
  const [aiCheck, setAiCheck] = useState<{ ok: boolean; message: string } | null>(null);
  const [profile, setProfile] = useState({ name: "", email: "" });
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "" });

  useEffect(() => {
    if (!data?.settings) return;
    const settings = data.settings;
    setForm(
      (current) =>
        current ?? {
          workspaceName: settings.workspaceName,
          retentionDays: String(settings.retentionDays),
          aiBaseUrl: settings.ai.baseUrl,
          aiModel: settings.ai.model,
          aiTemperature: String(settings.ai.temperature),
          aiApiKey: "",
          transcriptBaseUrl: settings.ai.transcriptBaseUrl,
          transcriptModel: settings.ai.transcriptModel,
          transcriptApiKey: "",
        },
    );
    setProfile({
      name: status.data?.user?.name ?? "",
      email: status.data?.user?.email ?? "",
    });
  }, [data, status.data?.user?.name, status.data?.user?.email]);

  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/settings", { method: "PATCH", body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      queryClient.invalidateQueries({ queryKey: ["config"] });
      queryClient.invalidateQueries({ queryKey: ["status"] });
      toast.success("Settings saved");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const testAi = useMutation({
    mutationFn: () =>
      api<{ latencyMs: number; sample: string; model: string }>("/settings/ai/test", {
        method: "POST",
      }),
    onSuccess: (result) => {
      setAiCheck({
        ok: true,
        message: `Connected to ${result.model} in ${result.latencyMs} ms. Reply: “${result.sample.trim().slice(0, 80)}”`,
      });
    },
    onError: (error) => setAiCheck({ ok: false, message: errorMessage(error) }),
  });

  const updateProfile = useMutation({
    mutationFn: () => api("/auth/profile", { method: "PATCH", body: profile }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["status"] });
      toast.success("Profile updated");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const changePassword = useMutation({
    mutationFn: () => api("/auth/password", { method: "POST", body: passwords }),
    onSuccess: () => {
      setPasswords({ currentPassword: "", newPassword: "" });
      toast.success("Password changed");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const revokeSessions = useMutation({
    mutationFn: () => api("/auth/sessions/revoke", { method: "POST" }),
    onSuccess: () => toast.success("Other sessions signed out"),
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (isLoading || !form || !data) {
    return (
      <PageContainer>
        <Skeleton className="mb-4 h-8 w-48" />
        <div className="space-y-4">
          <Skeleton className="h-40" />
          <Skeleton className="h-64" />
        </div>
      </PageContainer>
    );
  }

  const settings = data.settings;
  const saveAi = () =>
    patch.mutate({
      ai: {
        baseUrl: form.aiBaseUrl,
        model: form.aiModel,
        temperature: Number(form.aiTemperature) || 0.2,
        ...(form.aiApiKey ? { apiKey: form.aiApiKey } : {}),
      },
    });

  return (
    <PageContainer className="max-w-3xl">
      <PageHeading
        title="Settings"
        description="Everything is stored locally in SQLite. Secrets are never sent anywhere except the endpoint you configure."
      />

      <div className="space-y-4">
        <Card className="overflow-hidden">
          <CardHeader
            title="Workspace"
            description="Shown on the landing page and in participant emails."
            icon={Server}
          />
          <div className="grid gap-4 p-5 sm:grid-cols-[1fr_1fr]">
            <Field label="Workspace name" htmlFor="workspace">
              <Input
                id="workspace"
                value={form.workspaceName}
                maxLength={60}
                onChange={(event) => setForm({ ...form, workspaceName: event.target.value })}
              />
            </Field>
            <Field label="Retention" htmlFor="retention" hint="0 = keep forever">
              <div className="flex items-center gap-2">
                <Input
                  id="retention"
                  type="number"
                  min={0}
                  max={3650}
                  value={form.retentionDays}
                  onChange={(event) => setForm({ ...form, retentionDays: event.target.value })}
                />
                <span className="text-xs text-muted">days</span>
              </div>
            </Field>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-line bg-panel-2/40 px-5 py-3">
            <p className="text-[11px] leading-relaxed text-faint">
              Retention deletes whole sessions and recordings on a six-hour sweep. Off by default.
            </p>
            <Button
              size="sm"
              variant="primary"
              loading={patch.isPending}
              onClick={() =>
                patch.mutate({
                  workspaceName: form.workspaceName,
                  retentionDays: Number(form.retentionDays) || 0,
                })
              }
            >
              <Save className="h-3.5 w-3.5" /> Save
            </Button>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                AI analysis{" "}
                <Badge tone={settings.ai.baseUrl && settings.ai.model ? "success" : "neutral"}>
                  {settings.ai.baseUrl && settings.ai.model ? "Configured" : "Off"}
                </Badge>
              </span>
            }
            description="Any OpenAI-compatible chat endpoint: Ollama, LM Studio, llama.cpp, vLLM, or a hosted API if you choose."
            icon={Bot}
            action={
              settings.ai.hasApiKey ? (
                <Button
                  size="sm"
                  variant="danger-ghost"
                  onClick={() => {
                    patch.mutate({ ai: { apiKey: "" } });
                    setForm({ ...form, aiApiKey: "" });
                  }}
                >
                  Remove key
                </Button>
              ) : null
            }
          />
          <div className="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Base URL" htmlFor="ai-url" hint="http(s)://host:port">
                <Input
                  id="ai-url"
                  value={form.aiBaseUrl}
                  onChange={(event) => setForm({ ...form, aiBaseUrl: event.target.value })}
                  placeholder="http://localhost:11434"
                />
              </Field>
              <Field label="Model" htmlFor="ai-model">
                <Input
                  id="ai-model"
                  value={form.aiModel}
                  onChange={(event) => setForm({ ...form, aiModel: event.target.value })}
                  placeholder="qwen2.5:7b-instruct"
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
              <Field
                label="API key"
                htmlFor="ai-key"
                hint={settings.ai.hasApiKey ? "A key is stored" : "Optional"}
              >
                <Input
                  id="ai-key"
                  type="password"
                  value={form.aiApiKey}
                  onChange={(event) => setForm({ ...form, aiApiKey: event.target.value })}
                  placeholder={
                    settings.ai.hasApiKey
                      ? "•••••••• (leave blank to keep)"
                      : "Only if your server requires one"
                  }
                />
              </Field>
              <Field label="Temperature" htmlFor="ai-temp" hint="0–2">
                <Input
                  id="ai-temp"
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={form.aiTemperature}
                  onChange={(event) => setForm({ ...form, aiTemperature: event.target.value })}
                />
              </Field>
            </div>

            <Callout tone="neutral" icon={Sparkles}>
              Docker tip: if Ollama runs on the same machine, use{" "}
              <code className="rounded bg-panel px-1 py-0.5 text-[11px]">
                http://host.docker.internal:11434
              </code>{" "}
              on macOS/Windows, or the service name on a shared Docker network. Cue appends{" "}
              <code className="rounded bg-panel px-1 py-0.5 text-[11px]">/v1/chat/completions</code>{" "}
              automatically.
            </Callout>

            {aiCheck ? (
              <Callout
                tone={aiCheck.ok ? "success" : "danger"}
                icon={aiCheck.ok ? CheckCircle2 : Wand2}
              >
                {aiCheck.message}
              </Callout>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" loading={patch.isPending} onClick={saveAi}>
                <Save className="h-4 w-4" /> Save AI settings
              </Button>
              <Button
                variant="secondary"
                loading={testAi.isPending}
                onClick={async () => {
                  setAiCheck(null);
                  try {
                    await api("/settings", {
                      method: "PATCH",
                      body: {
                        ai: {
                          baseUrl: form.aiBaseUrl,
                          model: form.aiModel,
                          temperature: Number(form.aiTemperature) || 0.2,
                          ...(form.aiApiKey ? { apiKey: form.aiApiKey } : {}),
                        },
                      },
                    });
                    testAi.mutate();
                  } catch (error) {
                    setAiCheck({ ok: false, message: errorMessage(error) });
                  }
                }}
              >
                Test connection
              </Button>
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title="Speech-to-text"
            description="Optional Whisper-compatible endpoint. Transcribe recordings into text for review and AI analysis."
            icon={Wand2}
            action={
              settings.ai.hasTranscriptApiKey ? (
                <Button
                  size="sm"
                  variant="danger-ghost"
                  onClick={() => patch.mutate({ transcript: { apiKey: "" } })}
                >
                  Remove key
                </Button>
              ) : null
            }
          />
          <div className="grid gap-4 p-5 sm:grid-cols-3">
            <Field label="Base URL" htmlFor="stt-url">
              <Input
                id="stt-url"
                value={form.transcriptBaseUrl}
                onChange={(event) => setForm({ ...form, transcriptBaseUrl: event.target.value })}
                placeholder="http://localhost:8000"
              />
            </Field>
            <Field label="Model" htmlFor="stt-model">
              <Input
                id="stt-model"
                value={form.transcriptModel}
                onChange={(event) => setForm({ ...form, transcriptModel: event.target.value })}
                placeholder="whisper-1"
              />
            </Field>
            <Field
              label="API key"
              htmlFor="stt-key"
              hint={settings.ai.hasTranscriptApiKey ? "Stored" : "Optional"}
            >
              <Input
                id="stt-key"
                type="password"
                value={form.transcriptApiKey}
                onChange={(event) => setForm({ ...form, transcriptApiKey: event.target.value })}
                placeholder={settings.ai.hasTranscriptApiKey ? "••••••••" : "Optional"}
              />
            </Field>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-line bg-panel-2/40 px-5 py-3">
            <p className="text-[11px] leading-relaxed text-faint">
              Uses the <code className="rounded bg-panel px-1">/v1/audio/transcriptions</code>{" "}
              contract (faster-whisper-server, whisper.cpp server, OpenAI-compatible gateways).
            </p>
            <Button
              size="sm"
              variant="primary"
              loading={patch.isPending}
              onClick={() =>
                patch.mutate({
                  transcript: {
                    baseUrl: form.transcriptBaseUrl,
                    model: form.transcriptModel,
                    ...(form.transcriptApiKey ? { apiKey: form.transcriptApiKey } : {}),
                  },
                })
              }
            >
              <Save className="h-3.5 w-3.5" /> Save
            </Button>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title="Account"
            description="Your name and sign-in details."
            icon={UserRound}
          />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Name" htmlFor="account-name">
              <Input
                id="account-name"
                value={profile.name}
                onChange={(event) => setProfile({ ...profile, name: event.target.value })}
              />
            </Field>
            <Field label="Email" htmlFor="account-email">
              <Input
                id="account-email"
                type="email"
                value={profile.email}
                onChange={(event) => setProfile({ ...profile, email: event.target.value })}
              />
            </Field>
          </div>
          <div className="flex justify-end border-t border-line bg-panel-2/40 px-5 py-3">
            <Button
              size="sm"
              variant="primary"
              loading={updateProfile.isPending}
              onClick={() => updateProfile.mutate()}
            >
              <Save className="h-3.5 w-3.5" /> Update profile
            </Button>
          </div>

          <div className="grid gap-4 border-t border-line p-5 sm:grid-cols-2">
            <Field label="Current password" htmlFor="current-password">
              <Input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={passwords.currentPassword}
                onChange={(event) =>
                  setPasswords({ ...passwords, currentPassword: event.target.value })
                }
              />
            </Field>
            <Field label="New password" htmlFor="new-password" hint="10+ characters">
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={passwords.newPassword}
                onChange={(event) =>
                  setPasswords({ ...passwords, newPassword: event.target.value })
                }
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-panel-2/40 px-5 py-3">
            <Button
              size="sm"
              variant="ghost"
              loading={revokeSessions.isPending}
              onClick={() => revokeSessions.mutate()}
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out other sessions
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={changePassword.isPending}
              disabled={!passwords.currentPassword || !passwords.newPassword}
              onClick={() => changePassword.mutate()}
            >
              <KeyRound className="h-3.5 w-3.5" /> Change password
            </Button>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-panel-2 text-muted">
              <Lock className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold">About this instance</p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted">
                Cue v{settings.version} · AGPL-3.0 · no telemetry. Data lives in the{" "}
                <code className="rounded bg-panel-2 px-1 py-0.5">DATA_DIR</code> volume; back up the
                SQLite database and recordings together. Registration is{" "}
                <strong>{settings.signupEnabled ? "open" : "closed"}</strong>.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href="https://github.com/chandanritvik/cue#self-hosting"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-brand hover:underline"
                >
                  <Server className="h-3.5 w-3.5" /> Self-hosting guide
                </a>
                <a
                  href="https://github.com/chandanritvik/cue/blob/main/LICENSE"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-brand hover:underline"
                >
                  <Database className="h-3.5 w-3.5" /> License
                </a>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}
