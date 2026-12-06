import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Mic,
  MousePointerClick,
  RotateCcw,
  ShieldCheck,
  SquareMousePointer,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import type { Participant, StepRun } from "@shared/types";
import { Button, Callout, Card, Spinner, StatusBadge } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { DeviceCheck } from "@/components/participant/DeviceCheck";
import { Runner, type RunSummary } from "@/components/participant/Runner";
import { SessionRecorder } from "@/lib/recorder";
import { EventCollector } from "@/lib/events";
import { api, errorMessage } from "@/lib/api";
import { usePublicTest } from "@/lib/queries";
import type { ParticipantJoinResponse, ParticipantStateResponse } from "@/lib/types";
import { formatDuration } from "@/lib/utils";

interface StoredSession {
  id: string;
  token: string;
}

function storedKey(testToken: string): string {
  return `cue.participant.${testToken}`;
}

function readStored(testToken: string): StoredSession | null {
  try {
    const raw = localStorage.getItem(storedKey(testToken));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed.id || !parsed.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStored(testToken: string, value: StoredSession): void {
  try {
    localStorage.setItem(storedKey(testToken), JSON.stringify(value));
  } catch {
    // Storage may be unavailable; the session still works.
  }
}

function clearStored(testToken: string): void {
  try {
    localStorage.removeItem(storedKey(testToken));
  } catch {
    // Ignore.
  }
}

function clientToken(testToken: string, regenerate = false): string {
  const key = `cue.client.${testToken}`;
  try {
    if (!regenerate) {
      const existing = localStorage.getItem(key);
      if (existing) return existing;
    }
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const value = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(key, value);
    return value;
  } catch {
    return crypto.randomUUID().replace(/-/g, "");
  }
}

type Phase = "welcome" | "device" | "run" | "done";

export function PublicTest() {
  const { token } = useParams();
  const [searchParams] = useSearchParams();
  const previewRequested = searchParams.get("preview") === "1";
  const { data, isLoading, error } = usePublicTest(token, previewRequested);
  const test = data?.test;

  const [phase, setPhase] = useState<Phase>("welcome");
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [participantToken, setParticipantToken] = useState<string | null>(null);
  const [runs, setRuns] = useState<StepRun[]>([]);
  const [recorder, setRecorder] = useState<SessionRecorder | null>(null);
  const [collector, setCollector] = useState<EventCollector | null>(null);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [consent, setConsent] = useState(false);
  const [recordingConsent, setRecordingConsent] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [resumeOffer, setResumeOffer] = useState<{
    participant: Participant;
    runs: StepRun[];
  } | null>(null);
  const [alreadyCompleted, setAlreadyCompleted] = useState(false);
  const [restartNext, setRestartNext] = useState(false);
  const [checkingResume, setCheckingResume] = useState(true);

  const preview = Boolean(test?.preview);
  const recordingAvailable = Boolean(test?.settings.recordScreen || test?.settings.recordMic);

  const tasks = useMemo(() => test?.steps.filter((step) => step.kind === "task") ?? [], [test]);
  const questions = useMemo(
    () => test?.steps.filter((step) => step.kind === "question") ?? [],
    [test],
  );
  const estimatedMinutes = Math.max(2, Math.ceil(tasks.length * 2 + questions.length * 0.5));

  // Check for an interrupted session on this device.
  useEffect(() => {
    if (!token) return;
    const stored = readStored(token);
    if (!stored) {
      setCheckingResume(false);
      return;
    }
    let cancelled = false;
    api<ParticipantStateResponse>(`/public/participants/${stored.id}`, {
      headers: { "x-participant-token": stored.token },
    })
      .then((result) => {
        if (cancelled) return;
        if (result.participant.status === "completed") {
          setAlreadyCompleted(true);
          clearStored(token);
        } else if (result.participant.status === "active") {
          setResumeOffer({ participant: result.participant, runs: result.stepRuns });
        }
      })
      .catch(() => clearStored(token))
      .finally(() => {
        if (!cancelled) setCheckingResume(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const createRecorder = (current: Participant, currentToken: string): SessionRecorder =>
    new SessionRecorder({
      participantId: current.id,
      participantToken: currentToken,
      onError: (message) => toast.error(message),
    });

  const startRun = (
    current: Participant,
    currentToken: string,
    currentRuns: StepRun[],
    activeRecorder: SessionRecorder | null,
  ) => {
    let eventCollector: EventCollector | null = null;
    if (current.recordingConsent && !preview) {
      eventCollector = new EventCollector({
        participantId: current.id,
        participantToken: currentToken,
        epochMs: new Date(current.createdAt).getTime(),
      });
      eventCollector.start();
    }
    setParticipant(current);
    setParticipantToken(currentToken);
    setRuns(currentRuns);
    setRecorder(activeRecorder);
    setCollector(eventCollector);
    setPhase("run");
  };

  const join = async (options: { recording: boolean; restart?: boolean }) => {
    if (!test || !token) return;
    setJoining(true);
    setJoinError(null);
    try {
      const result = await api<ParticipantJoinResponse>(`/public/tests/${token}/participants`, {
        method: "POST",
        body: {
          consent: true,
          recordingConsent: options.recording && !preview,
          clientToken: clientToken(token, options.restart),
          restart: options.restart ?? false,
          preview,
        },
      });
      const current = result.participant;
      writeStored(token, { id: current.id, token: result.participantToken });
      setParticipant(current);
      setParticipantToken(result.participantToken);
      setRuns(result.stepRuns);
      setResumeOffer(null);
      setAlreadyCompleted(false);
      setRestartNext(false);

      if (current.recordingConsent && recordingAvailable && !preview) {
        setRecorder(createRecorder(current, result.participantToken));
        setPhase("device");
      } else {
        startRun(current, result.participantToken, result.stepRuns, null);
      }
    } catch (joinFailure) {
      setJoinError(errorMessage(joinFailure));
    } finally {
      setJoining(false);
    }
  };

  const continueSession = async () => {
    if (!resumeOffer || !token) return;
    const current = resumeOffer.participant;
    const stored = readStored(token);
    if (!stored) {
      setResumeOffer(null);
      return;
    }
    if (current.recordingConsent && recordingAvailable && !preview) {
      setParticipant(current);
      setParticipantToken(stored.token);
      setRuns(resumeOffer.runs);
      setRecorder(createRecorder(current, stored.token));
      setPhase("device");
    } else {
      startRun(current, stored.token, resumeOffer.runs, null);
    }
  };

  const finish = (result: RunSummary) => {
    setSummary(result);
    setPhase("done");
    if (token) clearStored(token);
    setRecorder(null);
    setCollector(null);
  };

  const restart = () => {
    if (token) clearStored(token);
    setPhase("welcome");
    setParticipant(null);
    setParticipantToken(null);
    setRuns([]);
    setSummary(null);
    setRecorder(null);
    setCollector(null);
    setAlreadyCompleted(false);
    setResumeOffer(null);
    setRestartNext(true);
    setConsent(false);
    setRecordingConsent(false);
  };

  if (isLoading || checkingResume) {
    return (
      <ParticipantShell workspace="Cue">
        <Spinner />
      </ParticipantShell>
    );
  }

  if (error || !test) {
    return (
      <ParticipantShell workspace="Cue">
        <Card className="mx-auto max-w-md p-8 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-panel-2 text-muted">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-lg font-semibold tracking-tight">This study isn’t available</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            The link may have expired, the study may be closed, or the address may be incorrect. Ask
            the researcher for a fresh link.
          </p>
        </Card>
      </ParticipantShell>
    );
  }

  if (!test.hasSteps) {
    return (
      <ParticipantShell workspace={test.workspaceName}>
        <Card className="mx-auto max-w-md p-8 text-center">
          <h1 className="text-lg font-semibold">This study is being prepared</h1>
          <p className="mt-1.5 text-sm text-muted">Please check back in a little while.</p>
        </Card>
      </ParticipantShell>
    );
  }

  if (phase === "device" && recorder && token) {
    return (
      <ParticipantShell workspace={test.workspaceName}>
        <DeviceCheck
          test={test}
          recorder={recorder}
          epochMs={new Date(participant?.createdAt ?? Date.now()).getTime()}
          onReady={() => {
            if (!participant || !participantToken) return;
            startRun(participant, participantToken, runs, recorder);
          }}
          onSkip={() => {
            recorder.dispose();
            if (!participant || !participantToken) return;
            startRun(participant, participantToken, runs, null);
          }}
        />
      </ParticipantShell>
    );
  }

  if (phase === "run" && participant && participantToken) {
    return (
      <Runner
        test={test}
        participant={participant}
        participantToken={participantToken}
        recorder={recorder}
        collector={collector}
        initialRuns={runs}
        preview={preview}
        onComplete={finish}
      />
    );
  }

  if (phase === "done" && summary) {
    return (
      <ParticipantShell workspace={test.workspaceName}>
        <Card className="mx-auto max-w-md overflow-hidden">
          <div className="border-b border-line bg-gradient-to-br from-success-soft/60 to-panel px-6 py-8 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-success/15 text-success">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-xl font-semibold tracking-tight">
              {summary.abandoned ? "Session ended" : "Thank you — that’s everything"}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              {summary.abandoned
                ? "Your answers were saved. You can close this tab."
                : "Your feedback helps make this product clearer for everyone. You can close this tab."}
            </p>
          </div>
          <div className="grid grid-cols-3 divide-x divide-line border-b border-line">
            <SummaryStat label="Tasks" value={`${summary.tasksCompleted}/${summary.taskTotal}`} />
            <SummaryStat label="Time" value={formatDuration(summary.durationMs)} />
            <SummaryStat label="Video" value={summary.recordingBytes > 0 ? "Saved" : "None"} />
          </div>
          <div className="flex flex-col gap-2 p-5 text-center">
            <p className="text-[11px] leading-relaxed text-faint">
              {summary.recordingBytes > 0
                ? "Your recording is stored only on the researcher’s server."
                : "No video was uploaded for this session."}
            </p>
            <Button variant="ghost" size="sm" onClick={restart}>
              <RotateCcw className="h-3.5 w-3.5" /> Take this study again
            </Button>
          </div>
        </Card>
      </ParticipantShell>
    );
  }

  return (
    <ParticipantShell workspace={test.workspaceName}>
      <div className="mx-auto w-full max-w-2xl">
        {preview ? (
          <Callout tone="brand" icon={ShieldCheck} className="mb-4">
            Preview mode — you’re signed in as the researcher. This run won’t appear in your metrics
            and nothing is recorded.
          </Callout>
        ) : null}

        <div className="mb-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={test.status} />
            <span className="text-[11px] text-faint">Usability study</span>
          </div>
          <h1 className="mt-2 text-balance text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
            {test.title}
          </h1>
          {test.description ? (
            <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-muted">
              {test.description}
            </p>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-1">
              <Clock className="h-3.5 w-3.5" /> About {estimatedMinutes} minutes
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-1">
              <MousePointerClick className="h-3.5 w-3.5" /> {tasks.length} task
              {tasks.length === 1 ? "" : "s"}
            </span>
            {questions.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-1">
                {questions.length} question{questions.length === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>
        </div>

        {resumeOffer ? (
          <Callout
            tone="brand"
            icon={Clock}
            className="mb-4"
            action={
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={restart}>
                  Start over
                </Button>
                <Button size="sm" variant="primary" onClick={() => void continueSession()}>
                  Continue
                </Button>
              </div>
            }
          >
            You have an unfinished session on this device (
            {resumeOffer.participant.device ?? "browser"}). Continue where you left off?
          </Callout>
        ) : null}

        {alreadyCompleted ? (
          <Callout
            tone="success"
            icon={CheckCircle2}
            className="mb-4"
            action={
              <Button size="sm" variant="primary" onClick={restart}>
                Start again
              </Button>
            }
          >
            You’ve already completed this study on this device. Thank you!
          </Callout>
        ) : null}

        <Card className="overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold">Before you begin</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              There are no right or wrong answers. We’re testing the product, not you.
            </p>
          </div>

          <div className="grid gap-2 p-5 sm:grid-cols-3">
            <ExpectationCard
              icon={Video}
              title="Screen"
              detail={
                preview
                  ? "Disabled in preview"
                  : test.settings.recordScreen
                    ? "Recorded with consent"
                    : "Not recorded"
              }
              active={test.settings.recordScreen && !preview}
            />
            <ExpectationCard
              icon={Mic}
              title="Microphone"
              detail={
                preview
                  ? "Disabled in preview"
                  : test.settings.recordMic
                    ? "Think aloud if you can"
                    : "Not recorded"
              }
              active={test.settings.recordMic && !preview}
            />
            <ExpectationCard
              icon={SquareMousePointer}
              title="Interactions"
              detail={preview ? "Disabled in preview" : "Clicks and scroll depth"}
              active={!preview}
            />
          </div>

          <div className="px-5 pb-5">
            <div className="whitespace-pre-wrap rounded-xl border border-line bg-panel-2/40 p-4 text-[12.5px] leading-relaxed text-muted">
              {test.consentText}
            </div>

            <div className="mt-4 space-y-3">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-line-strong accent-[var(--brand)]"
                />
                <span className="text-[13px] leading-relaxed text-ink">
                  I have read the information above and agree to take part in this study.
                </span>
              </label>

              {recordingAvailable && !preview ? (
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={recordingConsent}
                    onChange={(event) => setRecordingConsent(event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-line-strong accent-[var(--brand)]"
                  />
                  <span className="text-[13px] leading-relaxed text-ink">
                    I agree to my screen and microphone being recorded for this study.
                    {test.settings.requireRecording ? (
                      <span className="text-muted"> (required)</span>
                    ) : (
                      <span className="text-muted"> (optional)</span>
                    )}
                  </span>
                </label>
              ) : null}
            </div>

            {joinError ? (
              <Callout tone="warning" className="mt-4">
                {joinError}
              </Callout>
            ) : null}

            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button
                variant="primary"
                size="lg"
                className="flex-1"
                loading={joining}
                disabled={
                  !consent ||
                  joining ||
                  (test.settings.requireRecording &&
                    recordingAvailable &&
                    !preview &&
                    !recordingConsent)
                }
                onClick={() =>
                  void join({
                    recording: recordingConsent,
                    restart: restartNext || alreadyCompleted,
                  })
                }
              >
                {preview ? "Begin preview" : "Start study"}
                <ArrowRight className="h-4 w-4" />
              </Button>
              <p className="text-center text-[11px] leading-relaxed text-faint sm:max-w-48 sm:text-left">
                {test.settings.requireRecording && recordingAvailable
                  ? "Screen and microphone access is required for this study."
                  : "You can stop at any time."}
              </p>
            </div>
          </div>
        </Card>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] text-faint">
          <ShieldCheck className="h-3.5 w-3.5" />
          Your data stays on the researcher’s server. Never sold, never shared.
        </p>
      </div>
    </ParticipantShell>
  );
}

function ParticipantShell({
  workspace,
  children,
}: {
  workspace: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-h-screen bg-canvas">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 overflow-hidden opacity-60">
        <div className="hero-glow h-full w-full" />
      </div>
      <header className="relative z-10 mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
        <div className="flex items-center gap-2">
          <Logo compact markClassName="h-6 w-6" />
          <span className="text-[12px] font-medium text-muted">{workspace}</span>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] text-faint">
          <ShieldCheck className="h-3 w-3" /> Consent-first
        </span>
      </header>
      <main className="relative z-10 px-4 pb-16">{children}</main>
    </div>
  );
}

function ExpectationCard({
  icon: Icon,
  title,
  detail,
  active,
}: {
  icon: typeof Video;
  title: string;
  detail: string;
  active: boolean;
}) {
  return (
    <div className="rounded-xl border border-line bg-panel-2/40 p-3">
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${active ? "text-brand" : "text-faint"}`} />
        <p className="text-[12px] font-medium text-ink">{title}</p>
      </div>
      <p className="mt-1 text-[10.5px] leading-relaxed text-faint">{detail}</p>
    </div>
  );
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-3 text-center">
      <p className="text-[10px] font-medium uppercase tracking-wider text-faint">{label}</p>
      <p className="mt-0.5 text-sm font-semibold text-ink">{value}</p>
    </div>
  );
}
