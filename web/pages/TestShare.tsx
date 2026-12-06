import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  Lock,
  Mic,
  Monitor,
  QrCode,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import type { TestSettings } from "@shared/types";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardHeader,
  CopyButton,
  Input,
  Skeleton,
  StatusBadge,
  Switch,
  Textarea,
} from "@/components/ui";
import { PageContainer } from "@/components/AppShell";
import { useTest } from "@/lib/queries";
import { api, errorMessage } from "@/lib/api";

const settingRows: Array<{
  key: keyof TestSettings;
  title: string;
  description: string;
  disabled?: (settings: TestSettings) => boolean;
}> = [
  {
    key: "recordScreen",
    title: "Record the screen",
    description: "Captures the whole screen or a chosen tab, including other websites.",
  },
  {
    key: "recordMic",
    title: "Record the microphone",
    description: "Voice is the most valuable part of a think-aloud study.",
  },
  {
    key: "requireRecording",
    title: "Require recording",
    description: "Participants cannot continue if they decline screen or mic access.",
  },
  {
    key: "allowSkipRecording",
    title: "Allow continuing without recording",
    description: "Useful for quick surveys; task answers are still collected.",
    disabled: (settings) => settings.requireRecording,
  },
  {
    key: "collectDeviceInfo",
    title: "Collect device information",
    description: "Coarse device, browser and OS only. Never IP addresses.",
  },
  {
    key: "showProgress",
    title: "Show progress",
    description: "Display “Task 2 of 5” while participants work.",
  },
];

export function TestShare() {
  const { testId } = useParams();
  const queryClient = useQueryClient();
  const { data, isLoading } = useTest(testId);
  const [settings, setSettings] = useState<TestSettings | null>(null);
  const [consent, setConsent] = useState("");
  const [consentDirty, setConsentDirty] = useState(false);

  const test = data?.test;
  const publicUrl = test ? `${window.location.origin}/t/${test.publicToken}` : "";

  useEffect(() => {
    if (test && !settings) setSettings(test.settings);
    if (test && !consentDirty) setConsent(test.consentText);
  }, [test, settings, consentDirty]);

  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api(`/tests/${testId}`, { method: "PATCH", body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["test", testId] });
      queryClient.invalidateQueries({ queryKey: ["tests"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const publish = useMutation({
    mutationFn: (status: "live" | "closed" | "draft") =>
      api(`/tests/${testId}`, { method: "PATCH", body: { status } }),
    onSuccess: (_result, status) => {
      queryClient.invalidateQueries({ queryKey: ["test", testId] });
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      toast.success(
        status === "live"
          ? "Study published"
          : status === "closed"
            ? "Study closed"
            : "Moved to draft",
      );
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (isLoading || !test || !settings) {
    return (
      <PageContainer>
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </PageContainer>
    );
  }

  const toggle = (key: keyof TestSettings, value: boolean) => {
    const next = { ...settings, [key]: value };
    if (key === "requireRecording" && value) next.allowSkipRecording = false;
    setSettings(next);
    patch.mutate({ settings: next });
  };

  return (
    <PageContainer>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <CardHeader
              title="Testing link"
              description="Anyone with this link can take the study. No account required."
              icon={Link2}
              action={<StatusBadge status={test.status} />}
            />
            <div className="grid gap-5 p-5 sm:grid-cols-[1fr_auto]">
              <div className="min-w-0">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    readOnly
                    value={publicUrl}
                    onFocus={(event) => event.currentTarget.select()}
                    className="font-mono text-xs"
                  />
                  <CopyButton value={publicUrl} label="Copy link" className="shrink-0" />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => window.open(publicUrl, "_blank")}
                    disabled={test.status !== "live"}
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Open live test
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => window.open(`${publicUrl}?preview=1`, "_blank")}
                  >
                    Preview as participant
                  </Button>
                </div>

                {test.status === "live" ? (
                  <Callout tone="success" icon={CheckCircle2} className="mt-4">
                    The study is live. Responses and recordings appear under Sessions.
                  </Callout>
                ) : (
                  <Callout
                    tone="warning"
                    icon={Lock}
                    className="mt-4"
                    action={
                      <Button
                        size="sm"
                        variant="primary"
                        loading={publish.isPending}
                        onClick={() => publish.mutate("live")}
                      >
                        Publish
                      </Button>
                    }
                  >
                    {test.status === "draft"
                      ? "This study is a draft. The link only works for you in preview mode."
                      : "This study is closed and no longer accepts responses."}
                  </Callout>
                )}
              </div>

              <div className="mx-auto rounded-xl border border-line bg-white p-2.5">
                <QRCodeSVG
                  value={publicUrl}
                  size={104}
                  bgColor="#ffffff"
                  fgColor="#1a1916"
                  level="M"
                />
                <p className="mt-1.5 flex items-center justify-center gap-1 text-[10px] text-neutral-500">
                  <QrCode className="h-3 w-3" /> Scan to test
                </p>
              </div>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Recording & participation"
              description="Changes apply to new sessions immediately."
              icon={ShieldCheck}
            />
            <div className="divide-y divide-line">
              {settingRows.map((row) => {
                const disabled = row.disabled?.(settings) ?? false;
                return (
                  <div key={row.key} className="flex items-start justify-between gap-6 px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-ink">{row.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted">{row.description}</p>
                    </div>
                    <Switch
                      checked={Boolean(settings[row.key])}
                      disabled={disabled}
                      onCheckedChange={(value) => toggle(row.key, value)}
                      aria-label={row.title}
                    />
                  </div>
                );
              })}
            </div>
            <div className="border-t border-line bg-panel-2/40 px-5 py-3 text-[11px] leading-relaxed text-faint">
              Consent is recorded with a timestamp for every session. If screen and microphone are
              both off, recording is automatically skipped.
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Consent text"
              description="Shown before participants join. Be explicit about what is captured and why."
              icon={ShieldCheck}
              action={
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!consentDirty}
                  loading={patch.isPending}
                  onClick={() => {
                    patch.mutate(
                      { consentText: consent },
                      {
                        onSuccess: () => {
                          setConsentDirty(false);
                          toast.success("Consent text saved");
                        },
                      },
                    );
                  }}
                >
                  Save
                </Button>
              }
            />
            <div className="p-5">
              <Textarea
                value={consent}
                rows={9}
                maxLength={6000}
                onChange={(event) => {
                  setConsent(event.target.value);
                  setConsentDirty(true);
                }}
                className="font-mono text-[12px] leading-relaxed"
              />
              <p className="mt-2 text-[11px] text-faint">
                {consent.length}/6000 characters. Not legal advice — adapt it to your jurisdiction
                and your organisation’s data policy.
              </p>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-faint">
              Getting responses
            </p>
            <ul className="mt-3 space-y-3 text-[12.5px] leading-relaxed text-muted">
              <li className="flex gap-2">
                <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                <span>
                  <strong className="font-medium text-ink">Five participants</strong> usually
                  surface the majority of serious usability problems in a flow (Nielsen, 2000).
                </span>
              </li>
              <li className="flex gap-2">
                <Send className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                <span>
                  Send the link directly. Avoid explaining the tasks — the study does that.
                </span>
              </li>
              <li className="flex gap-2">
                <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                <span>
                  Ask people to think aloud. A microphone recording with narration beats a silent
                  screen.
                </span>
              </li>
              <li className="flex gap-2">
                <Monitor className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                <span>Desktop Chrome and Edge give the most reliable screen capture.</span>
              </li>
            </ul>
          </Card>

          <Card className="p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-faint">
              <Sparkles className="h-3.5 w-3.5" /> Optional AI
            </p>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Cue works without any external service. If you run Ollama, LM Studio or vLLM, point
              Cue at it in Settings to summarise sessions and draft reports on your own hardware.
            </p>
            <Badge tone="neutral" className="mt-3">
              Off by default
            </Badge>
          </Card>

          <Card className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-faint">
              What is captured
            </p>
            <ul className="mt-2 space-y-1 text-[11.5px] leading-relaxed text-muted">
              <li>· Screen video and microphone audio (with consent)</li>
              <li>· Clicks, dead clicks, rage clicks, scroll depth</li>
              <li>· Task timings, outcomes and ease ratings</li>
              <li>· Device, browser and OS (coarse)</li>
              <li>· Never: keystrokes, passwords, IP addresses</li>
            </ul>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
