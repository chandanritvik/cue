import { useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileText,
  MessageSquare,
  MousePointerClick,
  Radio,
  ScrollText,
  Sparkles,
  StickyNote,
  Trash2,
  TriangleAlert,
  Video,
  XCircle,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import type { SessionEvent, StepRun, TestStep } from "@shared/types";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CopyButton,
  EmptyState,
  Modal,
  Skeleton,
  StatusBadge,
  Textarea,
} from "@/components/ui";
import { PageContainer } from "@/components/AppShell";
import { useConfig, useSession } from "@/lib/queries";
import { api, errorMessage } from "@/lib/api";
import { cn, formatClock, formatDateTime, formatDuration, sessionLabel } from "@/lib/utils";

const FRICTION_TYPES = new Set(["rage_click", "dead_click", "tab_hidden"]);

const eventLabels: Record<string, string> = {
  click: "Click",
  rage_click: "Rage click",
  dead_click: "Dead click",
  scroll_depth: "Scroll depth",
  tab_hidden: "Left the tab",
  tab_visible: "Returned to the tab",
  field_focus: "Field focus",
  task_paused: "Task paused",
  task_resumed: "Task resumed",
  recording_paused: "Recording paused",
  recording_resumed: "Recording resumed",
  recording_stopped: "Recording stopped",
};

export function SessionReview() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isLoading } = useSession(sessionId);
  const config = useConfig();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [tab, setTab] = useState<"notes" | "answers" | "events">("notes");
  const [noteBody, setNoteBody] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [videoTimeMs, setVideoTimeMs] = useState(0);

  const addNote = useMutation({
    mutationFn: (body: { body: string; atMs: number | null }) =>
      api(`/sessions/${sessionId}/notes`, { method: "POST", body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["session", sessionId] });
      setNoteBody("");
      toast.success("Note added");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const deleteNote = useMutation({
    mutationFn: (noteId: string) =>
      api(`/sessions/${sessionId}/notes/${noteId}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["session", sessionId] }),
    onError: (error) => toast.error(errorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: () => api(`/sessions/${sessionId}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Session deleted");
      navigate(`/app/tests/${data?.test.id}/sessions`);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const transcribe = useMutation({
    mutationFn: () =>
      api<{ transcript: string }>(`/sessions/${sessionId}/transcribe`, { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["session", sessionId] });
      toast.success("Transcript ready");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const offsetMs = data?.recording?.offsetMs ?? 0;
  const currentSessionMs = offsetMs + videoTimeMs;

  const seek = (atMs: number) => {
    const video = videoRef.current;
    if (!video) return;
    try {
      video.currentTime = Math.max(0, (atMs - offsetMs) / 1000);
      void video.play().catch(() => undefined);
    } catch {
      // Video may not be ready yet; the click still positions the playhead later.
    }
  };

  const runsByStep = useMemo(() => {
    const map = new Map<string, StepRun>();
    for (const run of data?.stepRuns ?? []) map.set(run.stepId, run);
    return map;
  }, [data?.stepRuns]);

  if (isLoading) {
    return (
      <PageContainer>
        <Skeleton className="mb-4 h-8 w-48" />
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <Skeleton className="aspect-video" />
          <Skeleton className="h-96" />
        </div>
      </PageContainer>
    );
  }

  if (!data) {
    return (
      <PageContainer>
        <Card>
          <EmptyState
            icon={Video}
            title="Session not found"
            description="It may have been deleted."
            action={<Button onClick={() => navigate(-1)}>Go back</Button>}
          />
        </Card>
      </PageContainer>
    );
  }

  const { participant, test, steps, stepRuns, events, notes, recording, answers } = data;
  const hasVideo = Boolean(recording && recording.status === "ready");
  const durationMs =
    recording?.durationMs ?? Math.max(0, ...events.map((event) => event.atMs - offsetMs));
  const frictionCount = events.filter((event) => FRICTION_TYPES.has(event.type)).length;
  const taskStepIds = new Set(steps.filter((step) => step.kind === "task").map((step) => step.id));
  const tasksCompleted = stepRuns.filter(
    (run) => taskStepIds.has(run.stepId) && run.outcome === "completed",
  ).length;
  const easeValues = stepRuns
    .map((run) => run.ease)
    .filter((ease): ease is number => ease !== null);
  const averageEase = easeValues.length
    ? Math.round((easeValues.reduce((sum, value) => sum + value, 0) / easeValues.length) * 10) / 10
    : null;

  return (
    <PageContainer>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to={`/app/tests/${test.id}/sessions`}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-panel text-muted transition-colors hover:text-ink"
            aria-label="Back to sessions"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight">
              {sessionLabel(participant)}
            </h1>
            <p className="text-[11px] text-faint">
              {test.title} · {formatDateTime(participant.createdAt)} ·{" "}
              {participant.browser ?? "Unknown browser"}{" "}
              {participant.os ? `on ${participant.os}` : ""}
            </p>
          </div>
          <StatusBadge status={participant.status} />
        </div>
        <div className="flex items-center gap-2">
          {hasVideo ? (
            <a
              href={`/api/sessions/${participant.id}/recording`}
              download={`cue-${participant.id}.${recording?.mime.includes("mp4") ? "mp4" : "webm"}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-[13px] font-medium shadow-sm hover:bg-panel-2"
            >
              <Download className="h-3.5 w-3.5" /> Video
            </a>
          ) : null}
          <Button variant="danger-ghost" size="sm" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <MiniStat label="Duration" value={formatDuration(participant.durationMs)} icon={Clock} />
        <MiniStat
          label="Tasks"
          value={`${tasksCompleted}/${taskStepIds.size}`}
          icon={CheckCircle2}
        />
        <MiniStat
          label="Average ease"
          value={averageEase ? `${averageEase}/7` : "—"}
          icon={MessageSquare}
        />
        <MiniStat label="Friction events" value={String(frictionCount)} icon={Zap} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-4">
          <Card className="overflow-hidden">
            {hasVideo ? (
              <div className="bg-black">
                <video
                  ref={videoRef}
                  className="aspect-video w-full"
                  controls
                  playsInline
                  preload="metadata"
                  src={`/api/sessions/${participant.id}/recording`}
                  onTimeUpdate={(event) => setVideoTimeMs(event.currentTarget.currentTime * 1000)}
                />
              </div>
            ) : (
              <div className="flex aspect-video flex-col items-center justify-center gap-2 bg-panel-2/60 text-center">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-panel text-muted">
                  <Video className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium">
                  {participant.recordingStatus === "failed"
                    ? "Recording upload failed"
                    : participant.recordingConsent
                      ? "No recording uploaded"
                      : "Participant declined recording"}
                </p>
                <p className="max-w-sm text-xs text-muted">
                  The answers and metrics below are still complete. Ask participants to keep the tab
                  open until the end for the most reliable upload.
                </p>
              </div>
            )}

            {hasVideo && durationMs > 0 ? (
              <div className="border-t border-line px-4 py-3">
                <div className="mb-2 flex items-center justify-between text-[11px] text-faint">
                  <span>Session timeline</span>
                  <span>
                    {formatClock(currentSessionMs)} / {formatClock(durationMs + offsetMs)}
                  </span>
                </div>
                <TimelineBar
                  durationMs={durationMs}
                  offsetMs={offsetMs}
                  events={events}
                  steps={steps}
                  runs={stepRuns}
                  onSeek={seek}
                />
                <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-faint">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-brand" /> Task
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-danger" /> Rage click
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-warning" /> Dead click
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-muted" /> Left tab
                  </span>
                </div>
              </div>
            ) : null}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Task results"
              description="Click a step to jump to that moment."
              icon={ClipboardList}
            />
            <ul className="divide-y divide-line">
              {steps.map((step, index) => (
                <StepResult
                  key={step.id}
                  step={step}
                  index={index}
                  run={runsByStep.get(step.id)}
                  answer={answers[step.id]}
                  events={events.filter((event) => event.stepId === step.id)}
                  onSeek={seek}
                  seekable={hasVideo}
                  participantStart={participant.createdAt}
                />
              ))}
            </ul>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Transcript"
              description={
                recording?.transcript
                  ? "Generated by your configured Whisper-compatible service."
                  : "Optional, local speech-to-text."
              }
              icon={FileText}
              action={
                recording?.transcript ? (
                  <CopyButton value={recording.transcript} label="Copy" />
                ) : recording?.status === "ready" && config.data?.transcriptConfigured ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={transcribe.isPending}
                    onClick={() => transcribe.mutate()}
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Transcribe
                  </Button>
                ) : recording?.status === "ready" ? (
                  <a
                    href="/app/settings"
                    className="text-[11px] font-medium text-brand hover:underline"
                  >
                    Configure transcription
                  </a>
                ) : null
              }
            />
            <div className="p-5">
              {recording?.transcript ? (
                <p className="max-h-64 overflow-y-auto whitespace-pre-wrap text-[13px] leading-relaxed text-muted">
                  {recording.transcript}
                </p>
              ) : (
                <p className="text-[13px] leading-relaxed text-muted">
                  {!recording
                    ? "No recording to transcribe."
                    : "Configure a Whisper-compatible endpoint in Settings, then transcribe this session locally. Audio never leaves your server unless you point it at a remote endpoint."}
                </p>
              )}
            </div>
          </Card>
        </div>

        <div className="min-w-0">
          <Card className="overflow-hidden lg:sticky lg:top-4">
            <div className="flex border-b border-line">
              {(
                [
                  { id: "notes", label: "Notes", icon: StickyNote, count: notes.length },
                  {
                    id: "answers",
                    label: "Answers",
                    icon: MessageSquare,
                    count: Object.keys(answers).length,
                  },
                  { id: "events", label: "Events", icon: ScrollText, count: events.length },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1.5 border-b-2 px-2 py-2.5 text-[12px] font-medium transition-colors",
                    tab === item.id
                      ? "border-brand text-ink"
                      : "border-transparent text-muted hover:text-ink",
                  )}
                >
                  <item.icon className="h-3.5 w-3.5" />
                  {item.label}
                  <span className="text-[10px] text-faint">{item.count}</span>
                </button>
              ))}
            </div>

            {tab === "notes" ? (
              <div>
                <div className="border-b border-line p-3">
                  <Textarea
                    rows={3}
                    value={noteBody}
                    onChange={(event) => setNoteBody(event.target.value)}
                    placeholder="What did you notice? Quote the participant or describe the hesitation."
                    className="text-[13px]"
                  />
                  <div className="mt-2 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] text-faint">
                      <Clock className="h-3 w-3" /> at {formatClock(currentSessionMs)}
                    </span>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={!noteBody.trim()}
                      loading={addNote.isPending}
                      onClick={() =>
                        addNote.mutate({
                          body: noteBody.trim(),
                          atMs: hasVideo ? Math.round(currentSessionMs) : null,
                        })
                      }
                    >
                      Add note
                    </Button>
                  </div>
                </div>
                {notes.length === 0 ? (
                  <div className="px-4 py-8 text-center text-[12px] text-muted">
                    No notes yet. Pause on a moment and write what you see.
                  </div>
                ) : (
                  <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto">
                    {notes.map((note) => (
                      <li key={note.id} className="group px-4 py-3">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => note.atMs !== null && seek(note.atMs)}
                            className="text-left"
                          >
                            <p className="text-[12.5px] leading-relaxed text-ink">{note.body}</p>
                            <p className="mt-1 text-[10.5px] text-faint">
                              {note.authorName} ·{" "}
                              {note.atMs !== null ? formatClock(note.atMs) : "no timestamp"}
                            </p>
                          </button>
                          <button
                            type="button"
                            aria-label="Delete note"
                            onClick={() => deleteNote.mutate(note.id)}
                            className="shrink-0 rounded p-1 text-faint opacity-0 transition-opacity hover:text-danger group-hover:opacity-100"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}

            {tab === "answers" ? (
              <div className="max-h-[32rem] overflow-y-auto">
                {steps.filter((step) => step.kind === "question").length === 0 ? (
                  <p className="px-4 py-8 text-center text-[12px] text-muted">
                    No questions in this study.
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {steps
                      .filter((step) => step.kind === "question")
                      .map((step) => (
                        <li key={step.id} className="px-4 py-3">
                          <p className="text-[11px] text-faint">{step.title}</p>
                          <p className="mt-1 whitespace-pre-wrap text-[13px] text-ink">
                            {answers[step.id] !== undefined
                              ? formatAnswer(answers[step.id])
                              : "No answer"}
                          </p>
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            ) : null}

            {tab === "events" ? (
              <div className="max-h-[32rem] overflow-y-auto">
                {events.length === 0 ? (
                  <p className="px-4 py-8 text-center text-[12px] text-muted">
                    No interaction events captured.
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {events.map((event) => (
                      <li key={event.id}>
                        <button
                          type="button"
                          onClick={() => seek(event.atMs)}
                          className="flex w-full items-center gap-2 px-4 py-2 text-left transition-colors hover:bg-panel-2/60"
                        >
                          <EventIcon type={event.type} />
                          <span className="min-w-0 flex-1 truncate text-[12px] text-ink">
                            {eventLabels[event.type] ?? event.type}
                            {event.type === "scroll_depth" &&
                            event.data &&
                            typeof event.data.depth === "number"
                              ? ` · ${event.data.depth}%`
                              : ""}
                          </span>
                          <span className="shrink-0 font-mono text-[10.5px] text-faint">
                            {formatClock(Math.max(0, event.atMs - offsetMs))}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </Card>
        </div>
      </div>

      <Modal
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this session?"
        description="Recording, events, answers and notes will be permanently removed."
        footer={
          <>
            <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
            <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
              Delete session
            </Button>
          </>
        }
      />
    </PageContainer>
  );
}

function MiniStat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof Clock;
}) {
  return (
    <div className="rounded-xl border border-line bg-panel px-3 py-2.5">
      <p className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-faint">
        <Icon className="h-3 w-3" /> {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-ink">{value}</p>
    </div>
  );
}

function TimelineBar({
  durationMs,
  offsetMs,
  events,
  steps,
  runs,
  onSeek,
}: {
  durationMs: number;
  offsetMs: number;
  events: SessionEvent[];
  steps: TestStep[];
  runs: StepRun[];
  onSeek: (atMs: number) => void;
}) {
  const markers = events.filter(
    (event) => FRICTION_TYPES.has(event.type) || event.type === "recording_paused",
  );

  return (
    <div
      className="relative h-9 cursor-crosshair overflow-hidden rounded-md border border-line bg-panel-2"
      onClick={(clickEvent) => {
        const rect = clickEvent.currentTarget.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (clickEvent.clientX - rect.left) / rect.width));
        onSeek(offsetMs + ratio * durationMs);
      }}
    >
      {runs.map((run) => {
        if (!run.startedAt) return null;
        const step = steps.find((item) => item.id === run.stepId);
        if (!step) return null;
        const start = new Date(run.startedAt).getTime();
        const end = run.finishedAt ? new Date(run.finishedAt).getTime() : start;
        const left = ((start - offsetMs) / Math.max(1, durationMs)) * 100;
        const width = Math.max(1, ((end - start) / Math.max(1, durationMs)) * 100);
        return (
          <div
            key={run.id}
            className={cn(
              "absolute inset-y-0 border-r border-canvas/60",
              step.kind === "task" ? "bg-brand opacity-40" : "bg-muted opacity-15",
            )}
            style={{ left: `${Math.max(0, left)}%`, width: `${Math.min(100, width)}%` }}
            title={step.title}
          />
        );
      })}
      {markers.map((event) => {
        const left = ((event.atMs - offsetMs) / Math.max(1, durationMs)) * 100;
        if (left < 0 || left > 100) return null;
        return (
          <span
            key={event.id}
            title={`${eventLabels[event.type] ?? event.type} at ${formatClock(event.atMs - offsetMs)}`}
            className={cn(
              "absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-canvas",
              event.type === "rage_click"
                ? "bg-danger"
                : event.type === "dead_click"
                  ? "bg-warning"
                  : "bg-muted",
            )}
            style={{ left: `${left}%` }}
          />
        );
      })}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-brand/40" />
      <span className="sr-only">Session timeline. Click to seek.</span>
    </div>
  );
}

function StepResult({
  step,
  index,
  run,
  answer,
  events,
  onSeek,
  seekable,
  participantStart,
}: {
  step: TestStep;
  index: number;
  run?: StepRun;
  answer: unknown;
  events: SessionEvent[];
  onSeek: (atMs: number) => void;
  seekable: boolean;
  participantStart: string;
}) {
  const startedAt = run?.startedAt ? new Date(run.startedAt).getTime() : null;
  const relativeMs = startedAt ? startedAt - new Date(participantStart).getTime() : null;
  const friction = events.filter((event) => FRICTION_TYPES.has(event.type)).length;

  return (
    <li>
      <button
        type="button"
        disabled={!seekable || relativeMs === null}
        onClick={() => relativeMs !== null && onSeek(relativeMs)}
        className="flex w-full items-start gap-3 px-5 py-3 text-left transition-colors enabled:hover:bg-panel-2/60 disabled:cursor-default"
      >
        <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-panel-2 text-[10px] font-medium text-muted">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-[13px] font-medium">{step.title}</span>
            <Badge tone={step.kind === "task" ? "brand" : "neutral"} className="!text-[10px]">
              {step.kind === "task" ? "Task" : "Question"}
            </Badge>
            {run?.outcome === "completed" ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-success">
                <CheckCircle2 className="h-3 w-3" /> Done
              </span>
            ) : run?.outcome === "abandoned" ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-danger">
                <XCircle className="h-3 w-3" /> Gave up
              </span>
            ) : run?.outcome === "skipped" ? (
              <span className="text-[11px] text-muted">Skipped</span>
            ) : null}
          </div>

          {step.kind === "question" ? (
            <p className="mt-1 text-[12px] text-muted">
              {answer !== undefined && answer !== null ? formatAnswer(answer) : "No answer"}
            </p>
          ) : (
            <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-faint">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" /> {formatDuration(run?.durationMs)}
              </span>
              {run?.ease ? <span>Ease {run.ease}/7</span> : null}
              {friction > 0 ? <span className="text-warning">{friction} friction</span> : null}
              {relativeMs !== null && seekable ? (
                <span className="text-brand">Jump to →</span>
              ) : null}
            </div>
          )}
        </div>
      </button>
    </li>
  );
}

function EventIcon({ type }: { type: string }) {
  if (type === "rage_click") return <Zap className="h-3.5 w-3.5 shrink-0 text-danger" />;
  if (type === "dead_click")
    return <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-warning" />;
  if (type === "tab_hidden") return <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-muted" />;
  if (type === "scroll_depth") return <ScrollText className="h-3.5 w-3.5 shrink-0 text-muted" />;
  if (type === "recording_paused") return <Radio className="h-3.5 w-3.5 shrink-0 text-warning" />;
  return <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-faint" />;
}

function formatAnswer(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
